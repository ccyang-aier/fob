import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createPermissionsFixture, type PermissionsFixture, type PermissionTestActor } from '../../permissions/permissions-test-fixture';
import { invokeKnowledgeAgentTool } from './index';

let fixture: PermissionsFixture;
beforeAll(async () => { fixture = await createPermissionsFixture(); }, 60_000);
afterAll(async () => { await fixture?.close(); }, 30_000);

async function context(actor: PermissionTestActor) {
  const authority = await fixture.authenticator.authenticate(new Request(fixture.server.origin, {
    headers: { cookie: actor.cookie, origin: fixture.server.webOrigin },
  }), fixture.alpha.id);
  return { authority, pool: fixture.pool };
}

test('authorized metadata maintenance uses the normal page tree and rejects other callers', async () => {
  const { root, teamspace } = await fixture.tree({ defaultAccess: 'edit', parents: [null] });
  await fixture.drain();
  const create = { knowledgeBaseId: fixture.alpha.id, teamspaceId: teamspace.id, parentId: root.pageId, kind: 'doc', title: 'Maintained page' };
  const owner = await context(fixture.owner), reader = await context(fixture.reader);
  await expect(invokeKnowledgeAgentTool('create_page', create, reader)).rejects.toMatchObject({ code: 'TARGET_NOT_ACCESSIBLE' });
  await expect(invokeKnowledgeAgentTool('update_properties', { ...root, patch: { title: 'Forbidden' } }, reader)).rejects.toMatchObject({ code: 'TARGET_NOT_ACCESSIBLE' });
  const created = await invokeKnowledgeAgentTool('create_page', create, owner) as { pageId: string; parentId: string };
  expect(created.parentId).toBe(root.pageId);
  await invokeKnowledgeAgentTool('update_properties', { knowledgeBaseId: root.knowledgeBaseId, pageId: created.pageId, patch: { title: 'New title' } }, owner);
  const api = fixture.apiClient({ cookie: fixture.owner.cookie, origin: fixture.server.webOrigin });
  expect((await api.page.list.query({ knowledgeBaseId: root.knowledgeBaseId })).find(page => page.id === created.pageId)?.title).toBe('New title');
});
