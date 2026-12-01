import { createTranslator, type Locale } from '@/lib/i18n';
import { knowledgeMessages } from './editor-boundary-options.messages';
/** The document reader loads its browser view only when a page opens. */
export function editorClientBoundary(locale?: Locale) {
  const knowledgeT = createTranslator(knowledgeMessages, locale);
  return {
    /** No server-side rendering: the Tiptap view is created strictly after mount. */
    ssr: false,
    /** `role="status"` copy of the fallback while the editor chunk streams in. */
    loadingLabel: knowledgeT('loadingEditor'),
  } as const;
}
