import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { createPermissionsFixture, type PermissionsFixture } from '../permissions/permissions-test-fixture';
import { docCheckpoint, docState } from '../../../platform/database/resources/schema';
import { withKnowledgeBase } from '../../../platform/database/resources/transaction';
import { knowledgeSchema } from '@fob/shared/knowledge/schema';
import { prosemirrorDocToYDoc, yStateToProseMirrorDoc } from '../import-export/y-encoding';

let fixture: PermissionsFixture;
beforeAll(async () => { fixture = await createPermissionsFixture(); }, 60_000);
afterAll(async () => { await fixture?.close(); }, 30_000);
beforeEach(async () => { await fixture.resetJobs(); });
const owner = () => fixture.apiClient({ cookie: fixture.owner.cookie, origin: fixture.server.webOrigin });

test('text and Markdown imports atomically create readable ordinary pages', async () => {
  const { teamspace } = await fixture.tree();
  for (const format of ['text', 'markdown'] as const) {
    const input = { knowledgeBaseId: fixture.alpha.id, id: randomUUID(), teamspaceId: teamspace.id, parentId: null, title: `Imported ${format}`, text: '# Hello\n\n内容 **strong**', format };
    const placed = await owner().page.importText.mutate(input);
    expect(placed.pageId).toBe(input.id);
    const metadata = (await owner().page.list.query({ knowledgeBaseId: input.knowledgeBaseId })).find(row => row.id === input.id)!;
    expect(metadata).toMatchObject({ kind: 'doc', title: input.title, properties: {} });
    expect((await owner().page.access.query({ knowledgeBaseId: input.knowledgeBaseId, pageId: input.id, action: 'edit' })).authorized).toBe(true);
    const [saved] = await withKnowledgeBase(fixture.pool, input.knowledgeBaseId, db => db.select().from(docState).where(and(eq(docState.knowledgeBaseId, input.knowledgeBaseId), eq(docState.pageId, input.id))));
    const body = yStateToProseMirrorDoc(new Uint8Array(saved!.state), knowledgeSchema)!;
    expect(body.firstChild!.type.name).toBe(format === 'text' ? 'paragraph' : 'heading');
    expect(body.textContent).toContain(format === 'text' ? '内容 **strong**' : '内容 strong');
    await owner().page.importText.mutate({ ...input, text: 'A retry must not replace the existing body' });
    const [retried] = await withKnowledgeBase(fixture.pool, input.knowledgeBaseId, db => db.select().from(docState).where(and(eq(docState.knowledgeBaseId, input.knowledgeBaseId), eq(docState.pageId, input.id))));
    expect(Buffer.from(retried!.state)).toEqual(Buffer.from(saved!.state));
  }
});

test('legacy bodies remain readable and only an administrator with document access may replace them', async () => {
  const { root } = await fixture.tree({ defaultAccess: 'edit', parents: [null] });
  await fixture.drain();
  const source = prosemirrorDocToYDoc(knowledgeSchema.node('doc', null, [
    knowledgeSchema.node('paragraph', { blockId: 'stable-anchor' }, [knowledgeSchema.text('Retain this paragraph')]),
    knowledgeSchema.node('paragraph', { blockId: 'old-anchor' }, [knowledgeSchema.text('Previous body')]),
  ]));
  const checkpointId = randomUUID();
  try {
    await withKnowledgeBase(fixture.pool, root.knowledgeBaseId, async db => {
      await db.insert(docState).values({ ...root, state: source.state, stateVector: source.stateVector });
      await db.insert(docCheckpoint).values({ ...root, id: checkpointId, state: source.state, stateVector: source.stateVector });
    });
  } finally { source.ydoc.destroy(); }

  const reader = fixture.apiClient({ cookie: fixture.reader.cookie, origin: fixture.server.webOrigin });
  const outsider = fixture.apiClient({ cookie: fixture.foreign.cookie, origin: fixture.server.webOrigin });
  expect((await reader.page.access.query({ ...root, action: 'edit' })).authorized).toBe(true);
  expect(knowledgeSchema.nodeFromJSON((await reader.page.content.query(root)).body).textContent).toContain('Previous body');
  await expect(outsider.page.content.query(root)).rejects.toMatchObject({ data: { code: 'UNAUTHORIZED' } });

  const replacement = { ...root, format: 'text' as const, text: 'Retain this paragraph\nNew body' };
  await expect(reader.page.replaceText.mutate(replacement)).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
  await fixture.setMembership(root.knowledgeBaseId, fixture.reader.identity.userId, 'viewer');
  await expect(reader.page.replaceText.mutate(replacement)).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
  await fixture.setMembership(root.knowledgeBaseId, fixture.reader.identity.userId, 'admin');
  try {
    expect((await reader.page.replaceText.mutate(replacement)).id).toBe(root.pageId);
    const current = knowledgeSchema.nodeFromJSON((await owner().page.content.query(root)).body);
    expect(current.firstChild!.attrs.blockId).toBe('stable-anchor');
    expect(current.lastChild!.textContent).toBe('New body');
    const beforeRetry = await fixture.admin.query("SELECT count(*) AS count FROM resources.outbox WHERE knowledge_base_id = $1 AND topic = 'doc.changed' AND payload->>'pageId' = $2", [root.knowledgeBaseId, root.pageId]);
    await owner().page.replaceText.mutate(replacement);
    const afterRetry = await fixture.admin.query("SELECT count(*) AS count FROM resources.outbox WHERE knowledge_base_id = $1 AND topic = 'doc.changed' AND payload->>'pageId' = $2", [root.knowledgeBaseId, root.pageId]);
    expect(afterRetry.rows).toEqual(beforeRetry.rows);
    await owner().page.replaceText.mutate({ ...replacement, text: 'Owner revision' });
    const [retained] = await withKnowledgeBase(fixture.pool, root.knowledgeBaseId, db => db.select().from(docCheckpoint).where(eq(docCheckpoint.id, checkpointId)));
    expect(yStateToProseMirrorDoc(retained!.state, knowledgeSchema)!.lastChild!.textContent).toBe('Previous body');
  } finally {
    await fixture.setMembership(root.knowledgeBaseId, fixture.reader.identity.userId, 'member');
  }
}, 20_000);

test('invalid Markdown and unauthorized imports leave no blank document behind', async () => {
  const { teamspace } = await fixture.tree({ defaultAccess: 'view' });
  const input = { knowledgeBaseId: fixture.alpha.id, id: randomUUID(), teamspaceId: teamspace.id, parentId: null, title: 'Must not appear', text: '::unknown-directive{a="1"}', format: 'markdown' as const };
  await expect(owner().page.importText.mutate(input)).rejects.toMatchObject({ data: { code: 'BAD_REQUEST' } });
  await expect(owner().page.importText.mutate({ ...input, text: `![Hidden](asset:${'a'.repeat(64)})` })).rejects.toMatchObject({ data: { code: 'BAD_REQUEST' } });
  const reader = fixture.apiClient({ cookie: fixture.reader.cookie, origin: fixture.server.webOrigin });
  await expect(reader.page.importText.mutate({ ...input, format: 'text' })).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
  const foreign = await fixture.tree({ resource: 'beta' });
  await expect(owner().page.importText.mutate({ ...input, format: 'text', teamspaceId: foreign.teamspace.id })).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
  const authorization = await fixture.createToken(fixture.owner, ['read']);
  await expect(fixture.apiClient({ authorization }).page.importText.mutate({ ...input, format: 'text' })).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
  expect((await owner().page.list.query({ knowledgeBaseId: input.knowledgeBaseId })).some(row => row.id === input.id)).toBe(false);
});
