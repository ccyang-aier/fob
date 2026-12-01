import { pageScopeSchema, permissionLevelSchema, knowledgeBaseScopeSchema } from '@fob/shared/knowledge/contracts';
import { authorizePageAccess } from '../permissions';
import { createKnowledgeRouter, knowledgeQuery } from './procedures';
import { knowledgeCommentRouterRecord } from './comment-routes';
import { knowledgePageRouterRecord } from './page-routes';
import { knowledgeDatabaseRouterRecord } from './database-routes';
import { knowledgeAssetRouterRecord } from './asset-routes';

/** Authenticated page content, metadata, ACL and comments. */
/** N02 (§4.6): the sidebar's comment thread lifecycle over the shared comment contracts. */
export const knowledgeApiRouter = createKnowledgeRouter({
  comment: knowledgeCommentRouterRecord,
  database: knowledgeDatabaseRouterRecord,
  asset: knowledgeAssetRouterRecord,
  access: knowledgeQuery({
    input: knowledgeBaseScopeSchema,
    scopes: ['read'],
    resolve: ({ ctx }) => ({
      knowledgeBaseId: ctx.authority.knowledgeBaseId,
      userId: ctx.authority.userId,
      role: ctx.authority.role,
      actor: ctx.authority.actor,
      credentialKind: ctx.authority.credential.kind,
      scopes: ctx.authority.scopes,
    }),
  }),
  page: {
    ...knowledgePageRouterRecord,
    /** One authorization per action. Denied, rebuilding and missing pages share one shape. */
    access: knowledgeQuery({
      input: pageScopeSchema.extend({ action: permissionLevelSchema }),
      scopes: ['read'],
      resolve: ({ ctx, input }) => ctx.withResource(async (db, authority) => {
        const decision = await authorizePageAccess(db, { userId: authority.userId, scope: { knowledgeBaseId: input.knowledgeBaseId, pageId: input.pageId }, required: input.action });
        if (decision.decision !== 'allow') return { knowledgeBaseId: input.knowledgeBaseId, pageId: input.pageId, authorized: false, level: null };
        return { knowledgeBaseId: input.knowledgeBaseId, pageId: input.pageId, authorized: true, level: decision.level };
      }),
    }),
  },
});

export type KnowledgeApiRouter = typeof knowledgeApiRouter;
