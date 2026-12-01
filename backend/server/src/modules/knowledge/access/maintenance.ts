import { and, eq, isNull, sql } from 'drizzle-orm';
import type { MemberRole } from '@fob/shared/resources';
import { member, personalAccessToken } from '../../../platform/database/resources/schema';
import { authUser } from '../../../platform/database/identity/schema';
import type { ResourceTransaction } from '../../../platform/database/resources/transaction';
import { KnowledgeAccessError } from './access-policy';
import type { KnowledgeRequestContext } from './request-context';
import { activeSessionMember } from './session-access';

export function canMaintainKnowledge(role: MemberRole) {
  return role === 'owner' || role === 'admin';
}

/** Recheck and hold the live role and credential for the mutation's transaction. */
export async function requireKnowledgeMaintainer(db: ResourceTransaction, authority: KnowledgeRequestContext) {
  if (authority.credential.kind === 'session') {
    const role = await activeSessionMember(db, authority.knowledgeBaseId, { userId: authority.userId, sessionId: authority.credential.sessionId }, true);
    if (canMaintainKnowledge(role) && authority.scopes.includes('write')) return;
  } else {
    const [token] = await db.select({ scopes: personalAccessToken.scopes, role: member.role }).from(personalAccessToken)
      .innerJoin(authUser, eq(authUser.id, personalAccessToken.userId))
      .innerJoin(member, and(eq(member.knowledgeBaseId, personalAccessToken.knowledgeBaseId), eq(member.userId, personalAccessToken.userId)))
      .where(and(eq(personalAccessToken.knowledgeBaseId, authority.knowledgeBaseId), eq(personalAccessToken.id, authority.credential.tokenId),
        eq(personalAccessToken.userId, authority.userId), eq(authUser.emailVerified, true), isNull(personalAccessToken.revokedAt),
        sql`(${personalAccessToken.expiresAt} is null or ${personalAccessToken.expiresAt} > clock_timestamp())`)).for('share');
    if (token && canMaintainKnowledge(token.role) && token.scopes.includes('read') && token.scopes.includes('write')) return;
  }
  throw new KnowledgeAccessError('INSUFFICIENT_SCOPE');
}
