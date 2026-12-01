'use client';

import { useEffect, useMemo, useState } from 'react';
import type { JSONContent } from '@tiptap/core';
import { useEditor } from '@tiptap/react';
import { useQueryClient } from '@tanstack/react-query';
import type { Page, PageScope } from '@fob/shared/knowledge/contracts';
import { createKnowledgeExtensions } from '@fob/shared/knowledge/schema';
import { AppAlert } from '@/components/app-alert';
import { Button } from '@/components/ui/button';
import { usePublishCompanionDocument } from '@/features/companion/chat/companion-context';
import { formatRelativeTime } from '@/lib/relative-time';
import { useTranslation } from '@/lib/i18n';
import { usePageVisible } from '@/lib/page-visibility';
import type { FobAuthUser } from '../../identity/auth-api';
import { recycleKnowledgePage } from '../data/pages-api';
import { knowledgeQueryKeys } from '../data/query-keys';
import { activityMessages } from '../history/activity.messages';
import { HistoryPanel } from '../history/history-panel';
import historyStyles from '../history/history-panel.module.css';
import { useDocumentVersion } from '../history/use-document-version';
import { VersionDocument } from '../history/version-document';
import { PageIcon } from '../navigation/page-icon';
import { useSidebarCollections } from '../navigation/sidebar-collections';
import { useKnowledgeNavigationActive } from '../navigation/system-navigation';
import { useProfileLearning } from '../profile/use-profile-learning';
import { collaborationRequest, mutationReply } from '../sharing/collaboration-api';
import { applyEditorBlockModules } from './block-modules';
import { createCommentsEditorExtension, PageCommentsLayer } from './comments-integration';
import { DocumentEditorHeader } from './components/document-editor-header';
import { DocumentInteractions } from './components/document-interactions';
import { DocumentSidebar } from './components/document-sidebar';
import { useDocumentReference } from './document-reference';
import { DocumentEditorBody, DocumentEditorFrame, DocumentHeading } from './editor-layout';
import { DocumentSearch } from './extensions/document-search';
import { knowledgeMessages } from './editor-surface.messages';
import { revealBlockInEditor, subscribeOpenPageTarget, takeStagedBlockHighlight } from './open-target';
import { useEditorLocale } from './use-editor-locale';

export function DocumentReader({
  scope, page, body, user, canMaintain, onBack, onCreateDocument, canCreateDocument,
}: {
  scope: PageScope;
  page: Page;
  body: JSONContent | null;
  user: FobAuthUser | null;
  canMaintain: boolean;
  onBack: () => void;
  onCreateDocument: () => void;
  canCreateDocument: boolean;
}) {
  const { locale, t } = useTranslation(knowledgeMessages);
  const { t: activityT } = useTranslation(activityMessages);
  const { knowledgeBaseId, pageId } = scope;
  const userId = user?.id;
  const extensions = useMemo(() => [
    ...applyEditorBlockModules(createKnowledgeExtensions(), { scope: { knowledgeBaseId, pageId }, cacheIdentity: userId ?? 'anonymous' }),
    createCommentsEditorExtension(),
    DocumentSearch,
  ], [knowledgeBaseId, pageId, userId]);
  const editor = useEditor({
    extensions,
    content: body ?? '',
    immediatelyRender: false,
    editable: false,
    editorProps: { attributes: { 'aria-label': t('pageContent') } },
  }, [extensions]);
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.commands.setContent(body ?? '', { emitUpdate: false });
  }, [body, editor]);
  useEditorLocale(editor, locale, t('pageContent'));

  const version = useDocumentVersion(scope);
  const navigationActive = useKnowledgeNavigationActive();
  const pageVisible = usePageVisible();
  const fixedPane = Boolean(useDocumentReference()?.fixed);
  useProfileLearning(scope, navigationActive && Boolean(user));
  useEffect(() => {
    if (!editor || fixedPane || !navigationActive || version.selectedId) return;
    const staged = takeStagedBlockHighlight({ knowledgeBaseId, pageId });
    const reveal = (blockId: string) => {
      if (!editor.isDestroyed && editor.view.dom?.isConnected) revealBlockInEditor(editor.view, blockId);
    };
    const frame = staged ? requestAnimationFrame(() => reveal(staged.blockId)) : null;
    const unsubscribe = subscribeOpenPageTarget(target => {
      if (target.knowledgeBaseId === knowledgeBaseId && target.pageId === pageId && target.blockId) reveal(target.blockId);
    });
    return () => { if (frame !== null) cancelAnimationFrame(frame); unsubscribe(); };
  }, [editor, fixedPane, navigationActive, knowledgeBaseId, pageId, version.selectedId]);
  useEffect(() => {
    if (!navigationActive) return;
    const controller = new AbortController();
    void collaborationRequest({ knowledgeBaseId, pageId }, '/visits', mutationReply, {}, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [knowledgeBaseId, pageId, navigationActive]);

  const queryClient = useQueryClient();
  const { collections, toggleStar } = useSidebarCollections(userId ?? '', knowledgeBaseId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const displayEditor = version.selectedId ? version.editor : editor;
  const displayTitle = version.selectedId ? version.preview.data?.title ?? page.title : page.title;
  const target = { knowledgeBaseId, pageId, source: 'server' } as const;
  usePublishCompanionDocument(navigationActive && pageVisible && userId && !version.selectedId
    ? { userId, knowledgeBaseId, document: { pageId, title: displayTitle } }
    : null);

  const openComments = (open: boolean) => {
    version.select(null);
    setHistoryOpen(false);
    setCommentsOpen(open);
  };
  return (
    <DocumentEditorFrame
      appearanceScope={`knowledgeBase:${userId ?? 'guest'}:${knowledgeBaseId}:${pageId}`}
      navigation={{ editor: displayEditor, title: displayTitle, target }}
      sidebar={
        <PageCommentsLayer scope={scope} knowledgeBaseId={knowledgeBaseId} editor={version.selectedId ? null : editor}
          currentUser={user} railOpen={commentsOpen} onRailOpenChange={setCommentsOpen}>
          {historyOpen && (
            <DocumentSidebar panel="history" defaultWidth={400} className={historyStyles.rail}>
              <HistoryPanel knowledgeBaseId={knowledgeBaseId} pageId={pageId} selectedVersionId={version.selectedId}
                onSelectVersion={version.select} onClose={() => { version.select(null); setHistoryOpen(false); }} />
            </DocumentSidebar>
          )}
        </PageCommentsLayer>
      }
      header={
        <DocumentEditorHeader editor={displayEditor} title={displayTitle}
          starred={collections.starred.includes(pageId)} onToggleStar={() => toggleStar(pageId)}
          onCreateDocument={onCreateDocument} canCreateDocument={canCreateDocument}
          interactions={<DocumentInteractions scope={scope} commentsOpen={commentsOpen} onComments={() => openComments(!commentsOpen)} />}
          menuActions={{
            target,
            canReplaceContent: canMaintain && !version.selectedId,
            canMove: canMaintain,
            onComments: () => openComments(true),
            onHistory: () => { setCommentsOpen(false); setHistoryOpen(true); },
            onDelete: canMaintain ? async () => {
              await recycleKnowledgePage(knowledgeBaseId, { pageId });
              await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.pages(knowledgeBaseId) });
              onBack();
            } : undefined,
          }}
        />
      }
    >
      {version.selectedId ? version.preview.isPending ? <p role="status" className={historyStyles.versionState}>{activityT('loadingVersion')}</p>
        : version.preview.isError ? <div className={historyStyles.versionState}><AppAlert tone="error" title={activityT('failedVersion')} /><Button variant="outline" size="sm" onClick={() => void version.preview.refetch()}>{activityT('retry')}</Button></div>
          : <VersionDocument key={version.selectedId} scope={scope} version={version.preview.data} identity={userId ?? 'anonymous'} onEditor={version.bindEditor} onCurrent={() => version.select(null)} />
        : <DocumentEditorBody editor={editor} before={
          <DocumentHeading title={page.title}
            icon={<PageIcon value={page.icon} size={24} />}
            metadata={page.updatedAt ? t('updatedAt', { time: formatRelativeTime(Date.parse(page.updatedAt), locale) }) : undefined}
          />
        } />}
    </DocumentEditorFrame>
  );
}
