/**
 * Query keys of the organization surface (O02). The knowledgeBaseId namespaces
 * every knowledge-base-scoped list so switching or invalidating one knowledgeBase can
 * never leak into another knowledgeBase's cache entries.
 */

export const organizationQueryKeys = {
  knowledgeBases: ['organization', 'knowledge-bases'] as const,
  teamspaces: (knowledgeBaseId: string) => ['organization', knowledgeBaseId, 'teamspaces'] as const,
};
