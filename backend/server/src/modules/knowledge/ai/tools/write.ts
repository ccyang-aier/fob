import { requireKnowledgeMaintainer } from '../../access/maintenance';
import { randomUUID } from 'node:crypto';
import { agentCreatePageToolInputSchema, agentUpdatePagePropertiesToolInputSchema, principal } from '@fob/shared/knowledge/contracts';
import { withKnowledgeBase } from '../../../../platform/database/resources/transaction';
import type { ResourceTransaction } from '../../../../platform/database/resources/transaction';
import { pageAcl } from '../../../../platform/database/resources/schema';
import { requirePageAccess, requirePageDestination, refreshPagePermissions } from '../../api/page-route-guards';
import { createAuthorizedPage, updateAuthorizedPage } from '../../pages/tree';
import { lockPermissionKnowledgeBase } from '../../permissions';
import { KnowledgeAgentToolError } from './errors';
import { defineKnowledgeAgentTool } from './registry';
import type { KnowledgeAgentToolContext } from './types';

function withMaintenance<T>(context: KnowledgeAgentToolContext, action: string, operation: (db: ResourceTransaction) => Promise<T>) {
  return withKnowledgeBase(context.pool, context.authority.knowledgeBaseId, async db => {
    await lockPermissionKnowledgeBase(db, context.authority.knowledgeBaseId);
    try { await requireKnowledgeMaintainer(db, context.authority); }
    catch { throw new KnowledgeAgentToolError('TARGET_NOT_ACCESSIBLE', action); }
    return operation(db);
  });
}

export const knowledgeAgentWriteTools = [
  defineKnowledgeAgentTool({
    name: 'create_page',
    description: '由知识库管理员创建页面，设置标题、图标与封面',
    scopes: ['write'],
    inputSchema: agentCreatePageToolInputSchema,
    handler(input, context) {
      return withMaintenance(context, 'create_page', async db => {
        try { await requirePageDestination(db, context.authority.userId, input); }
        catch { throw new KnowledgeAgentToolError('TARGET_NOT_ACCESSIBLE', 'create_page'); }
        const id = randomUUID();
        const result = await createAuthorizedPage(db, {
          id, knowledgeBaseId: input.knowledgeBaseId, teamspaceId: input.teamspaceId, parentId: input.parentId,
          title: input.title, kind: input.kind, databaseId: null, properties: {}, icon: input.icon ?? null, cover: input.cover ?? null,
          inheritsPermissions: true, afterPageId: input.afterPageId ?? null,
        }, context.authority.userId);
        const scope = { knowledgeBaseId: input.knowledgeBaseId, pageId: id };
        await db.insert(pageAcl).values({ ...scope, principal: principal('user', context.authority.userId), level: 'full', inherited: false });
        await refreshPagePermissions(db, scope);
        return result;
      });
    },
  }),
  defineKnowledgeAgentTool({
    name: 'update_properties',
    description: '由知识库管理员更新页面标题、图标或封面',
    scopes: ['write'],
    inputSchema: agentUpdatePagePropertiesToolInputSchema,
    handler(input, context) {
      return withMaintenance(context, 'update_properties', async db => {
        try { await requirePageAccess(db, context.authority.userId, input, 'edit'); }
        catch { throw new KnowledgeAgentToolError('TARGET_NOT_ACCESSIBLE', 'update_properties'); }
        return updateAuthorizedPage(db, { knowledgeBaseId: input.knowledgeBaseId, pageId: input.pageId, patch: input.patch }, context.authority.userId);
      });
    },
  }),
] as const;
