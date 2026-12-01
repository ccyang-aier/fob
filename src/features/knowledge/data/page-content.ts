'use client';

import { useQuery } from '@tanstack/react-query';
import type { PageScope } from '@fob/shared/knowledge/contracts';
import { knowledgeQueryKeys } from './query-keys';
import { runKnowledgeCall } from './trpc-client';

export function pageContentKey({ knowledgeBaseId, pageId }: PageScope) {
  return [...knowledgeQueryKeys.pages(knowledgeBaseId), 'content', pageId] as const;
}

export function readPageContent(scope: PageScope, signal?: AbortSignal) {
  return runKnowledgeCall(scope.knowledgeBaseId, signal, client => client.page.content.query(scope, { signal }));
}

export function usePageContent(scope: PageScope, enabled = true) {
  return useQuery({
    queryKey: pageContentKey(scope),
    queryFn: ({ signal }) => readPageContent(scope, signal),
    enabled,
    throwOnError: false,
  });
}
