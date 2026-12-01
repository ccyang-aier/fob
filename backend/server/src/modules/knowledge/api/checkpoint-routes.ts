import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { and, desc, eq, sql } from 'drizzle-orm';
import { entityIdSchema, pageScopeSchema } from '@fob/shared/knowledge/contracts';
import { compareDocumentBlocks } from '@fob/shared/knowledge/document-insights';
import { knowledgeSchema } from '@fob/shared/knowledge/schema';
import type { Context } from 'hono';
import type { Pool } from 'pg';
import { hasTrustedFobOrigin } from '../../../platform/identity/config';
import { requireFobIdentity } from '../../../platform/identity/identity';
import type { FobIdentity } from '../../../platform/identity/identity';
import type { FobAuth } from '../../../platform/identity/service';
import { authorizePageAccess } from '../permissions';
import { listPageCheckpointPage, readPageCheckpoint, PageHistoryError } from '../documents/history';
import { withKnowledgeBase } from '../../../platform/database/resources/transaction';
import { docCheckpoint, docState, page } from '../../../platform/database/resources/schema';
import { yStateToProseMirrorDoc } from '../import-export/y-encoding';

type CheckpointEnvironment = { Variables: { identity: FobIdentity } };
const base = '/api/knowledge/:knowledgeBaseId/pages/:pageId/checkpoints';

/** View the retained page snapshots through the same ACL as the current body. */
export function createKnowledgeCheckpointRoutes(dependencies: {
  auth: FobAuth;
  pool: Pool;
}): Hono<CheckpointEnvironment> {
  const app = new Hono<CheckpointEnvironment>();
  const origins = dependencies.auth.options.trustedOrigins as string[];

  app.use(`${base}*`, cors({ origin: origin => origins.includes(origin) ? origin : undefined, credentials: true, allowMethods: ['GET', 'OPTIONS'], allowHeaders: ['Content-Type'] }));

  app.use(`${base}/*`, async (context, next) => {
    context.header('Cache-Control', 'no-store');
    context.header('Referrer-Policy', 'no-referrer');
    if (!hasTrustedFobOrigin(context.req.raw, origins)) return context.json({ code: 'INVALID_ORIGIN', message: 'A trusted Origin is required.' }, 403);
    await next();
  });
  app.use(`${base}/*`, requireFobIdentity(dependencies.auth));

  async function authorize(context: Context<CheckpointEnvironment>) {
    const { knowledgeBaseId, pageId } = context.req.param();
    const scope = { knowledgeBaseId: knowledgeBaseId!, pageId: pageId! };
    if (!pageScopeSchema.safeParse(scope).success) return context.json({ code: 'INVALID_INPUT' }, 400);
    const decision = await withKnowledgeBase(dependencies.pool, knowledgeBaseId!, (db) =>
      authorizePageAccess(db, { userId: context.get('identity').userId, scope, required: 'view' }));
    if (decision.decision !== 'allow') return context.json({ code: 'FORBIDDEN', message: 'This page history is not available at this permission level.' }, 403);
    return scope;
  }

  app.get(`${base}`, async (context) => {
    const scope = await authorize(context);
    if (scope instanceof Response) return scope;
    const cursor = context.req.query('cursor');
    if (cursor && !entityIdSchema.safeParse(cursor).success) return context.json({ code: 'INVALID_INPUT' }, 400);
    try { return context.json(await listPageCheckpointPage(dependencies.pool, scope, cursor)); }
    catch (error) {
      if (error instanceof PageHistoryError) return context.json({ code: error.code }, 404);
      return context.json({ code: 'HISTORY_UNAVAILABLE', message: 'Page history is temporarily unavailable.' }, 503);
    }
  });

  app.get(`${base}/:checkpointId`, async (context) => {
    const scope = await authorize(context);
    if (scope instanceof Response) return scope;
    if (!entityIdSchema.safeParse(context.req.param('checkpointId')).success) return context.json({ code: 'CHECKPOINT_NOT_FOUND' }, 404);
    try {
      return context.json(await readPageCheckpoint(dependencies.pool, scope, context.req.param('checkpointId')!));
    } catch (error) {
      if (error instanceof PageHistoryError) {
        const status = error.code === 'CHECKPOINT_NOT_FOUND' ? 404 : 503;
        return context.json({ code: error.code, message: error.message }, status);
      }
      return context.json({ code: 'HISTORY_UNAVAILABLE', message: 'Page history is temporarily unavailable.' }, 503);
    }
  });

  app.get(`${base}/:checkpointId/compare`, async context => {
    const scope = await authorize(context);
    if (scope instanceof Response) return scope;
    const id = context.req.param('checkpointId')!, reference = context.req.query('with') ?? 'previous';
    if (!entityIdSchema.safeParse(id).success || !['previous', 'current'].includes(reference) && !entityIdSchema.safeParse(reference).success) return context.json({ code: 'INVALID_INPUT' }, 400);
    try {
      const selected = await readPageCheckpoint(dependencies.pool, scope, id);
      let before: unknown = { type: 'doc', content: [] }, after: unknown = selected.body;
      let beforeTitle: string | null = null, afterTitle = selected.title ?? null;
      if (reference === 'current') {
        before = selected.body; beforeTitle = selected.title ?? null;
        const current = await withKnowledgeBase(dependencies.pool, scope.knowledgeBaseId, async db => {
          const [metadata] = await db.select({ title: page.title }).from(page).where(and(eq(page.knowledgeBaseId, scope.knowledgeBaseId), eq(page.id, scope.pageId)));
          const [state] = await db.select().from(docState).where(and(eq(docState.knowledgeBaseId, scope.knowledgeBaseId), eq(docState.pageId, scope.pageId)));
          return { title: metadata?.title ?? '', body: state ? yStateToProseMirrorDoc(state.state, knowledgeSchema)?.toJSON() : { type: 'doc', content: [] } };
        });
        after = current.body; afterTitle = current.title;
      } else {
        const previousId = reference !== 'previous' ? reference : await withKnowledgeBase(dependencies.pool, scope.knowledgeBaseId, async db => {
          const [previous] = await db.select({ id: docCheckpoint.id }).from(docCheckpoint).where(and(eq(docCheckpoint.knowledgeBaseId, scope.knowledgeBaseId), eq(docCheckpoint.pageId, scope.pageId),
            sql`(${docCheckpoint.createdAt}, ${docCheckpoint.id}) < (${selected.createdAt}::timestamptz, ${id}::uuid)`)).orderBy(desc(docCheckpoint.createdAt), desc(docCheckpoint.id)).limit(1);
          return previous?.id;
        });
        if (previousId) { const previous = await readPageCheckpoint(dependencies.pool, scope, previousId); before = previous.body; beforeTitle = previous.title ?? null; }
      }
      return context.json({ differences: compareDocumentBlocks(before, after), beforeTitle, afterTitle });
    } catch { return context.json({ code: 'CHECKPOINT_NOT_FOUND' }, 404); }
  });

  return app;
}
