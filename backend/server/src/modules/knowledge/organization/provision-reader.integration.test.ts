import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { provisionKnowledgeReader } from '../../../../scripts/provision-knowledge-reader';
import { testPassword } from '../../../platform/identity/auth-test-server';
import { createPermissionsFixture, type PermissionsFixture } from '../permissions/permissions-test-fixture';

let fixture: PermissionsFixture;
beforeAll(async () => { fixture = await createPermissionsFixture(); }, 60_000);
afterAll(async () => { await fixture?.close(); }, 30_000);

test('operator provisioning is scoped, requires a verified account, and never changes an existing role', async () => {
  const { admin, alpha, beta, foreign, owner, organization } = fixture;
  const input = { knowledgeBaseId: alpha.id, email: foreign.identity.email.toUpperCase() };
  expect((await organization.listKnowledgeBases(foreign.identity)).items.map(base => base.id)).toEqual([beta.id]);
  expect(await provisionKnowledgeReader(admin, input)).toMatchObject({ status: 'granted', role: 'viewer' });
  expect(await provisionKnowledgeReader(admin, input)).toMatchObject({ status: 'existing', role: 'viewer' });
  expect(await provisionKnowledgeReader(admin, { ...input, email: owner.identity.email })).toMatchObject({ status: 'existing', role: 'owner' });
  expect((await organization.listKnowledgeBases(foreign.identity)).items.map(base => base.id).sort()).toEqual([alpha.id, beta.id].sort());
  await expect(provisionKnowledgeReader(admin, { ...input, knowledgeBaseId: randomUUID() })).rejects.toMatchObject({ code: 'PERMISSION_SCOPE_NOT_FOUND' });
  const email = 'unverified-reader@permission.test';
  expect((await fixture.server.request('/sign-up/email', { email, name: 'Unverified reader', password: testPassword })).status).toBe(200);
  await expect(provisionKnowledgeReader(admin, { ...input, email })).rejects.toThrow('A verified account with this email was not found.');
}, 30_000);
