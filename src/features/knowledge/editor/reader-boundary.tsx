'use client';

import { useLocale } from '@/lib/i18n';
import dynamic from 'next/dynamic';
import { editorClientBoundary } from './editor-boundary-options';

function PageReaderLoading() {
  const locale = useLocale();

  return (
    <div
      role="status"
      aria-label={editorClientBoundary(locale).loadingLabel}
      className="mx-auto w-full max-w-[720px] px-10 py-10"
    >
      <div aria-hidden className="h-[22px] w-[42%] animate-pulse rounded-[6px] bg-[var(--raise)]" />
      <div className="mt-7 space-y-3">
        {[94, 100, 88, 96, 61].map((width, index) => (
          <div
            key={index}
            className="h-[13px] animate-pulse rounded bg-[var(--raise)]"
            style={{ width: `${width}%` }}
          />
        ))}
      </div>
      <span className="sr-only">{editorClientBoundary(locale).loadingLabel}</span>
    </div>
  );
}

export const KnowledgePageReader = dynamic(
  () => import('./page-reader').then((module) => module.PageReader),
  {
    ssr: editorClientBoundary().ssr,
    loading: PageReaderLoading,
  },
);
