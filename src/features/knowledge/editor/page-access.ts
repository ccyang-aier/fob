'use client';

import { useQuery } from '@tanstack/react-query';
import type { KnowledgeApiOutputs } from '../data/api-types';
import { runKnowledgeCall } from '../data/trpc-client';

export type PageAccessSnapshot = KnowledgeApiOutputs['page']['access'];

export function pageAccessQueryKey(knowledgeBaseId: string, pageId: string) {
  return [knowledgeBaseId, 'knowledge', 'pages', 'access', pageId] as const;
}

export function usePageAccessQuery(knowledgeBaseId: string, pageId: string) {
  return useQuery({
    queryKey: pageAccessQueryKey(knowledgeBaseId, pageId),
    queryFn: ({ signal }) => runKnowledgeCall(knowledgeBaseId, signal, (client) =>
      client.page.access.query({ knowledgeBaseId, pageId, action: 'view' }, { signal })),
    enabled: knowledgeBaseId.length > 0 && pageId.length > 0,
  });
}

/** Commenting is a member capability, not a fourth resource grant; ask the authoritative policy. */
export function usePageCommentAccessQuery(knowledgeBaseId: string, pageId: string, enabled = true) {
  return useQuery({
    queryKey: [...pageAccessQueryKey(knowledgeBaseId, pageId), 'comment'],
    queryFn: ({ signal }) => runKnowledgeCall(knowledgeBaseId, signal, client =>
      client.page.access.query({ knowledgeBaseId, pageId, action: 'comment' }, { signal })),
    enabled: enabled && knowledgeBaseId.length > 0 && pageId.length > 0,
    refetchInterval: 5_000,
  });
}
