'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { safeKnowledgeUrl } from '@fob/shared/knowledge/schema';
import { downloadAssetWithRetry } from '../../../assets/download-with-retry';
import { knowledgeMessages } from './media-block-view.messages';

export interface ResolvedMedia {
  url: string;
  name: string;
  mime: string;
  size: number | null;
}

export function useResolvedMedia(source: string, knowledgeBaseId?: string) {
  const { t: knowledgeT } = useTranslation(knowledgeMessages);
  const [retryCount, setRetryCount] = useState(0);
  const retry = useCallback(() => setRetryCount(count => count + 1), []);
  const sourceKey = JSON.stringify([knowledgeBaseId, source, retryCount]);
  const [result, setResult] = useState<{
    sourceKey: string;
    value: ResolvedMedia | null;
    error: keyof typeof knowledgeMessages | null;
  }>({ sourceKey: '', value: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const safe = safeKnowledgeUrl(source, 'media');
    if (!knowledgeBaseId || !safe?.startsWith('asset:')) return;
    const refresh = () =>
      downloadAssetWithRetry(knowledgeBaseId, safe.slice(6), signal)
        .then((grant) => {
          if (signal.aborted) return;
          setResult({
            sourceKey,
            value: { url: grant.url, name: '', mime: '', size: null },
            error: null,
          });
          refreshTimer = setTimeout(
            refresh,
            Math.max(10_000, new Date(grant.expiresAt).getTime() - Date.now() - 60_000),
          );
        })
        .catch(() => {
          if (!signal.aborted)
            setResult({
              sourceKey,
              value: null,
              error: 'unableToReadTeamAssetCheckPermissionsOr',
            });
        });
    void refresh();
    return () => {
      controller.abort();
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [source, sourceKey, knowledgeBaseId]);
  if (!source) return { value: null, error: null, retry };
  const safe = safeKnowledgeUrl(source, 'media');
  if (!safe) return { value: null, error: knowledgeT('assetUrlIsUnsafeOrInvalid'), retry };
  if (!safe.startsWith('asset:'))
    return { value: { url: safe, name: '', mime: '', size: null }, error: null, retry };
  if (!knowledgeBaseId)
    return { value: null, error: knowledgeT('thisAssetIsNotConnectedToAnAccessible'), retry };
  return result.sourceKey === sourceKey
    ? { ...result, error: result.error ? knowledgeT(result.error) : null, retry }
    : { value: null, error: null, retry };
}
