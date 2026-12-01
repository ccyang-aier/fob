import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { z } from 'zod';
import { entityIdSchema } from '@fob/shared/resources';
import { KnowledgePermissionError } from '../src/modules/knowledge/permissions/errors';
import { lockPermissionKnowledgeBase } from '../src/modules/knowledge/permissions/locking';
import { authUser } from '../src/platform/database/identity/schema';
import { fobDatabaseErrorMessage, readFobDatabaseConnections } from '../src/platform/database/initialize-config';
import { member } from '../src/platform/database/resources/schema';
import { withKnowledgeBase } from '../src/platform/database/resources/transaction';

const inputSchema = z.object({
  knowledgeBaseId: entityIdSchema,
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});

class ProvisionReaderError extends Error {}

/** Operator-side provisioning uses the live knowledge-base lock and leaves all existing roles intact. */
export async function provisionKnowledgeReader(pool: Pool, input: { knowledgeBaseId: string; email: string }) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new ProvisionReaderError('Provide a knowledge-base UUID and a valid email address.');
  const { knowledgeBaseId, email } = parsed.data;
  return withKnowledgeBase(pool, knowledgeBaseId, async (db) => {
    await lockPermissionKnowledgeBase(db, knowledgeBaseId);
    const [account] = await db.select({ id: authUser.id }).from(authUser)
      .where(and(eq(authUser.email, email), eq(authUser.emailVerified, true))).for('share');
    if (!account) throw new ProvisionReaderError('A verified account with this email was not found.');

    const [created] = await db.insert(member).values({ knowledgeBaseId, userId: account.id, role: 'viewer' })
      .onConflictDoNothing({ target: [member.knowledgeBaseId, member.userId] }).returning({ role: member.role });
    if (created) return { knowledgeBaseId, status: 'granted', role: created.role } as const;

    const [existing] = await db.select({ role: member.role }).from(member)
      .where(and(eq(member.knowledgeBaseId, knowledgeBaseId), eq(member.userId, account.id)));
    if (!existing) throw new ProvisionReaderError('The existing access changed. Run the command again.');
    return { knowledgeBaseId, status: 'existing', role: existing.role } as const;
  });
}

async function main() {
  const [knowledgeBaseId, email, ...extra] = process.argv.slice(2);
  if (!knowledgeBaseId || !email || extra.length) {
    throw new ProvisionReaderError('Usage: bun --env-file=.env.fob.local backend/server/scripts/provision-knowledge-reader.ts <knowledge-base-id> <verified-email>');
  }
  const { admin } = await readFobDatabaseConnections();
  const pool = new Pool({ connectionString: admin, max: 1, connectionTimeoutMillis: 10_000 });
  pool.on('error', () => {});
  try {
    console.log(JSON.stringify(await provisionKnowledgeReader(pool, { knowledgeBaseId, email })));
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    if (error instanceof ProvisionReaderError) console.error(error.message);
    else if (error instanceof KnowledgePermissionError && error.code === 'PERMISSION_SCOPE_NOT_FOUND') console.error('Knowledge base was not found.');
    else console.error(fobDatabaseErrorMessage(error));
    process.exitCode = 1;
  });
}
