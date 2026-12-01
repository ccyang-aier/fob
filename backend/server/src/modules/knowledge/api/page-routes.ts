import { requireKnowledgeMaintainer } from '../access/maintenance';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import { Fragment } from '@tiptap/pm/model';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  createPageInputSchema, importTextPageInputSchema, listPagesInputSchema, movePageInputSchema, pageSchema, pageScopeSchema,
  recyclePageInputSchema, restorePageInputSchema, updatePageInputSchema, transferPageInputSchema, principal,
} from '@fob/shared/knowledge/contracts';
import { docState, page, pageAcl } from '../../../platform/database/resources/schema';
import { parseTextDocument } from '@fob/shared/knowledge/text-import';
import { knowledgeSchema } from '@fob/shared/knowledge/schema';
import { prosemirrorDocToYDoc, yStateToProseMirrorDoc } from '../import-export/y-encoding';
import { collectAssetReferences } from '../import-export/body';
import { appendKnowledgeOutbox } from '../workers/outbox';
import { ResourceRequestError } from '../../../platform/resources/errors';
import { effectivePageAccessCondition, expandRequestPrincipals, lockPermissionKnowledgeBase } from '../permissions';
import { requirePageAccess, requirePageDestination, refreshPagePermissions } from './page-route-guards';
import { canRestorePageAccess } from '../permissions/authorization';
import { createAuthorizedPage, moveAuthorizedPage, recycleAuthorizedPage, restoreAuthorizedPage, updateAuthorizedPage, transferAuthorizedPage } from '../pages/tree';
import { KnowledgePageError } from '../pages/errors';
import { apiError } from './errors';
import { knowledgeMutation, knowledgeQuery } from './procedures';
import { pagePeopleQuery } from './page-people';

function serializePage(row: typeof page.$inferSelect) {
  const record = { ...row };
  Reflect.deleteProperty(record, 'aclRevision');
  return pageSchema.parse({ ...record, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), deletedAt: row.deletedAt?.toISOString() ?? null });
}

async function guarded<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof KnowledgePageError) throw new TRPCError({ code: error.code === 'PAGE_NOT_FOUND' ? 'NOT_FOUND' : 'BAD_REQUEST' });
    if (error instanceof ResourceRequestError) throw new TRPCError({ code: 'FORBIDDEN' });
    throw apiError(error);
  }
}

function parseImportedBody(text: string, format: 'text' | 'markdown') {
  let document;
  try { document = parseTextDocument(text, format); }
  catch { throw new TRPCError({ code: 'BAD_REQUEST' }); }
  // An uploaded text file cannot claim access to another document's assets.
  if (collectAssetReferences(document).length) throw new TRPCError({ code: 'BAD_REQUEST' });
  return document;
}

/** Retain links and block references when an uploaded file repeats an unchanged block. */
function retainUnchangedBlocks(previous: ProseMirrorNode, imported: ProseMirrorNode) {
  const key = (block: ProseMirrorNode) => JSON.stringify(block.toJSON(), (field, value) => field === 'blockId' ? undefined : value);
  const byContent = new Map<string, { blocks: ProseMirrorNode[]; matched: number }>();
  previous.forEach(block => {
    const signature = key(block);
    const same = byContent.get(signature) ?? { blocks: [], matched: 0 };
    same.blocks.push(block);
    byContent.set(signature, same);
  });
  const blocks: ProseMirrorNode[] = [];
  imported.forEach(block => {
    const same = byContent.get(key(block));
    blocks.push(same?.blocks[same.matched++] ?? block);
  });
  return imported.copy(Fragment.from(blocks));
}

/** All writes authorize under the same knowledgeBase lock used by tree/ACL changes. */
export const knowledgePageRouterRecord = {
  people: pagePeopleQuery,
  content: knowledgeQuery({
    input: pageScopeSchema, scopes: ['read'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await requirePageAccess(db, authority.userId, input, 'view');
      const [stored] = await db.select({ state: docState.state }).from(docState)
        .where(and(eq(docState.knowledgeBaseId, input.knowledgeBaseId), eq(docState.pageId, input.pageId)));
      return { body: stored ? yStateToProseMirrorDoc(stored.state, knowledgeSchema)?.toJSON() ?? null : null };
    })),
  }),
  list: knowledgeQuery({
    input: listPagesInputSchema, scopes: ['read'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      const principals = await expandRequestPrincipals(db, input.knowledgeBaseId, authority.userId);
      const filter = and(
        eq(page.knowledgeBaseId, input.knowledgeBaseId),
        input.teamspaceId ? eq(page.teamspaceId, input.teamspaceId) : undefined,
        input.parentId === undefined ? undefined : input.parentId === null ? isNull(page.parentId) : eq(page.parentId, input.parentId),
      );
      const rows = await db.select().from(page).where(and(filter, effectivePageAccessCondition({ knowledgeBaseId: input.knowledgeBaseId, principals, required: 'view' })))
        .orderBy(asc(page.teamspaceId), asc(page.position), asc(page.id));
      const recycled = await db.select().from(page).where(and(filter, isNotNull(page.deletedAt))).orderBy(asc(page.teamspaceId), asc(page.position), asc(page.id));
      for (const record of recycled) {
        if (await canRestorePageAccess(db, { knowledgeBaseId: input.knowledgeBaseId, pageId: record.id }, authority.userId)) rows.push(record);
      }
      return rows.map(serializePage);
    })),
  }),
  create: knowledgeMutation({
    input: createPageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      const [existing] = await db.select().from(page).where(and(eq(page.knowledgeBaseId, input.knowledgeBaseId), eq(page.id, input.id)));
      if (existing) await requirePageAccess(db, authority.userId, { knowledgeBaseId: input.knowledgeBaseId, pageId: input.id }, 'edit');
      else await requirePageDestination(db, authority.userId, input);
      const result = await createAuthorizedPage(db, input, authority.userId);
      if (!existing) await db.insert(pageAcl).values({ knowledgeBaseId: input.knowledgeBaseId, pageId: input.id, principal: principal('user', authority.userId), level: 'full', inherited: false });
      await refreshPagePermissions(db, { knowledgeBaseId: input.knowledgeBaseId, pageId: input.id });
      return result;
    })),
  }),
  importText: knowledgeMutation({
    input: importTextPageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      const scope = { knowledgeBaseId: input.knowledgeBaseId, pageId: input.id };
      const [existing] = await db.select().from(page).where(and(eq(page.knowledgeBaseId, scope.knowledgeBaseId), eq(page.id, scope.pageId)));
      if (existing) await requirePageAccess(db, authority.userId, scope, 'edit');
      else await requirePageDestination(db, authority.userId, input);
      const document = parseImportedBody(input.text, input.format);
      const result = await createAuthorizedPage(db, {
        knowledgeBaseId: input.knowledgeBaseId, id: input.id, teamspaceId: input.teamspaceId,
        parentId: input.parentId, title: input.title, kind: 'doc', databaseId: null,
        properties: {}, icon: null, cover: null, inheritsPermissions: true, afterPageId: null,
      }, authority.userId);
      // A retried request must never overwrite edits made since the first import.
      if (!existing) {
        await db.insert(pageAcl).values({ ...scope, principal: principal('user', authority.userId), level: 'full', inherited: false });
        const encoded = prosemirrorDocToYDoc(document);
        try { await db.insert(docState).values({ ...scope, state: Buffer.from(encoded.state), stateVector: Buffer.from(encoded.stateVector) }); }
        finally { encoded.ydoc.destroy(); }
        await refreshPagePermissions(db, scope);
        await appendKnowledgeOutbox(db, { topic: 'doc.changed', ...scope, actor: authority.actor, occurredAt: new Date().toISOString() });
      }
      return result;
    })),
  }),
  replaceText: knowledgeMutation({
    input: pageScopeSchema.extend(importTextPageInputSchema.pick({ text: true, format: true }).shape), scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      const { knowledgeBaseId, pageId } = input;
      const scope = { knowledgeBaseId, pageId };
      await lockPermissionKnowledgeBase(db, knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      await requirePageAccess(db, authority.userId, scope, 'edit');
      const condition = and(eq(page.knowledgeBaseId, knowledgeBaseId), eq(page.id, pageId));
      const [record] = await db.select().from(page).where(condition);
      if (record?.kind !== 'doc' || typeof record.properties.fileAsset === 'string') throw new TRPCError({ code: 'BAD_REQUEST' });
      const [stored] = await db.select({ state: docState.state }).from(docState)
        .where(and(eq(docState.knowledgeBaseId, knowledgeBaseId), eq(docState.pageId, pageId)));
      const previous = stored && yStateToProseMirrorDoc(stored.state, knowledgeSchema);
      const imported = parseImportedBody(input.text, input.format);
      const document = previous ? retainUnchangedBlocks(previous, imported) : imported;
      if (previous?.eq(document)) return serializePage(record);
      const encoded = prosemirrorDocToYDoc(document);
      try {
        const state = Buffer.from(encoded.state);
        const stateVector = Buffer.from(encoded.stateVector);
        await db.insert(docState).values({ ...scope, state, stateVector }).onConflictDoUpdate({
          target: [docState.knowledgeBaseId, docState.pageId],
          set: { state, stateVector, updatedAt: sql`clock_timestamp()` },
        });
      } finally { encoded.ydoc.destroy(); }
      const [updated] = await db.update(page).set({ updatedAt: sql`clock_timestamp()` }).where(condition).returning();
      await appendKnowledgeOutbox(db, { topic: 'doc.changed', ...scope, actor: authority.actor, occurredAt: updated!.updatedAt.toISOString() });
      return serializePage(updated!);
    })),
  }),
  update: knowledgeMutation({
    input: updatePageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      await requirePageAccess(db, authority.userId, input, 'edit');
      const { knowledgeBaseId, pageId, ...patch } = input;
      await updateAuthorizedPage(db, { knowledgeBaseId, pageId, patch }, authority.userId);
      const [updated] = await db.select().from(page).where(and(eq(page.knowledgeBaseId, knowledgeBaseId), eq(page.id, pageId)));
      return serializePage(updated!);
    })),
  }),
  move: knowledgeMutation({
    input: movePageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      await requirePageAccess(db, authority.userId, input, 'edit');
      await requirePageDestination(db, authority.userId, input);
      const result = await moveAuthorizedPage(db, input);
      await refreshPagePermissions(db, input);
      return result;
    })),
  }),
  transfer: knowledgeMutation({
    input: transferPageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      await requirePageAccess(db, authority.userId, input, 'edit');
      await requirePageDestination(db, authority.userId, { knowledgeBaseId: input.knowledgeBaseId, teamspaceId: input.targetTeamspaceId, parentId: null });
      const result = await transferAuthorizedPage(db, input);
      await refreshPagePermissions(db, input);
      return result;
    })),
  }),
  recycle: knowledgeMutation({
    input: recyclePageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      await requirePageAccess(db, authority.userId, input, 'edit');
      const result = await recycleAuthorizedPage(db, input);
      await refreshPagePermissions(db, input);
      return result;
    })),
  }),
  restore: knowledgeMutation({
    input: restorePageInputSchema, scopes: ['read', 'write'],
    resolve: ({ ctx, input }) => guarded(() => ctx.withResource(async (db, authority) => {
      await lockPermissionKnowledgeBase(db, input.knowledgeBaseId);
      await requireKnowledgeMaintainer(db, authority);
      const [record] = await db.select().from(page).where(and(eq(page.knowledgeBaseId, input.knowledgeBaseId), eq(page.id, input.pageId)));
      if (!record) throw new TRPCError({ code: 'FORBIDDEN' });
      if (!await canRestorePageAccess(db, input, authority.userId)) throw new TRPCError({ code: 'FORBIDDEN' });
      await requirePageDestination(db, authority.userId, record);
      const result = await restoreAuthorizedPage(db, input);
      await refreshPagePermissions(db, input);
      return result;
    })),
  }),
};
