import type { Page } from '@fob/shared/knowledge/contracts';
import type { HybridSearchOutcome } from './search-api';

export type KnowledgeSearchHit = {
  knowledgeBaseId: string;
  pageId: string;
  blockId?: string | null;
  source: 'server';
  title: string;
  snippet: string;
  folderId?: string; folderName?: string; creatorName?: string; updatedAt?: string;
};
export type KnowledgeSearchOutcome = { hits: KnowledgeSearchHit[]; incomplete: boolean; hasMore?: boolean };
export type KnowledgeSearchServices = {
  listPages(knowledgeBaseId: string, signal: AbortSignal): Promise<Page[]>;
  search(knowledgeBaseId: string, query: string, signal: AbortSignal): Promise<HybridSearchOutcome>;
};

function accessDenied(error: unknown): boolean {
  const failure = error as { status?: number; code?: string; data?: { code?: string; httpStatus?: number } } | null;
  return failure?.status === 401 || failure?.status === 403 || failure?.data?.httpStatus === 401 || failure?.data?.httpStatus === 403 ||
    ['FORBIDDEN', 'UNAUTHORIZED', 'UNAUTHENTICATED', 'AUTH_REQUIRED'].includes(failure?.code ?? failure?.data?.code ?? '');
}

/** Both title and content reads retain the selected knowledge base's existing ACL checks. */
export async function searchServerKnowledge(
  input: { knowledgeBaseId: string; query: string; signal: AbortSignal },
  services: KnowledgeSearchServices,
): Promise<KnowledgeSearchOutcome> {
  const { knowledgeBaseId, signal } = input, query = input.query.trim();
  if (query.length < 2) return { hits: [], incomplete: false };
  signal.throwIfAborted();
  const [pages, content] = await Promise.allSettled([
    services.listPages(knowledgeBaseId, signal), services.search(knowledgeBaseId, query, signal),
  ]);
  signal.throwIfAborted();
  const rejected = [pages, content].filter(result => result.status === 'rejected');
  // A concurrent revocation invalidates both reads, even when a title request arrived first.
  if (rejected.some(result => accessDenied((result as PromiseRejectedResult).reason)) || rejected.length === 2) {
    throw new Error('SEARCH_UNAVAILABLE');
  }
  const visible = new Map((pages.status === 'fulfilled' ? pages.value : []).filter(page => !page.deletedAt).map(page => [page.id, page]));
  const matches = new Map<string, KnowledgeSearchHit>();
  for (const page of visible.values()) {
    if (page.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())) matches.set(page.id, {
      knowledgeBaseId, pageId: page.id, source: 'server', title: page.title, snippet: '',
    });
  }
  if (content.status === 'fulfilled') for (const hit of content.value.hits) {
    if (pages.status === 'fulfilled' && !visible.has(hit.pageId)) continue;
    if (!matches.get(hit.pageId)?.snippet) matches.set(hit.pageId, {
      knowledgeBaseId, pageId: hit.pageId, blockId: hit.blockId, source: 'server',
      title: visible.get(hit.pageId)?.title || hit.titlePath || hit.snippet, snippet: hit.snippet,
    });
  }
  return { hits: [...matches.values()].slice(0, 40), incomplete: rejected.length > 0 };
}
