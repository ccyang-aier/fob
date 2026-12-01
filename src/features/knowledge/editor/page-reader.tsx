'use client';
import { createTranslator, useTranslation, type Locale } from '@/lib/i18n';
import { knowledgeMessages } from './page-editor.messages';

import { useKnowledgePagesQuery } from '../data/pages-queries';
import { documentFileFormat } from '../documents/previews/file-format';
import { KnowledgeBaseFileDocument } from '../documents/previews/file-document-surface';
import { usePageContent } from '../data/page-content';

import type { PageScope } from '@fob/shared/knowledge/contracts';
import type { FobAuthUser } from '../../identity/auth-api';
import { CanvasError, CanvasForbidden, CanvasSpinner } from '../canvas-states';
import { Button } from '@/components/ui/button';
import { knowledgeErrorCodeOf } from '../entry-state';
import { DocumentReader } from './document-reader';
import { usePageAccessQuery, usePageCommentAccessQuery } from './page-access';

function pageAccessErrorText(error: unknown, locale: Locale): string {
  const knowledgeT = createTranslator(knowledgeMessages, locale);
  const copy: Record<string, string> = {
    UNAVAILABLE: knowledgeT('knowledgeServiceUnavailableRetryLater'),
    NETWORK: knowledgeT('unableToConnectToKnowledgeServiceCheckYour'),
    TIMEOUT: knowledgeT('knowledgeServiceConnectionTimedOutPleaseRetry'),
    RATE_LIMITED: knowledgeT('tooManyRequestsRetryLater'),
    ENDPOINT: knowledgeT('knowledgeServiceAddressIsNotConfigured'),
    PAYMENT_REQUIRED: knowledgeT('thisActionRequiresAHigherAccessLevel'),
  };
  const code = knowledgeErrorCodeOf(error);
  return (code && copy[code]) ?? knowledgeT('unableToVerifyPageAccessPleaseRetry');
}

export function PageReader({
  scope,
  user,
  onBack,
  onCreateDocument,
  canCreateDocument,
}: {
  scope: PageScope;
  user: FobAuthUser | null;
  onBack: () => void;
  onCreateDocument: () => void;
  canCreateDocument: boolean;
}) {
  const { locale, t: knowledgeT } = useTranslation(knowledgeMessages);

  const pages = useKnowledgePagesQuery(scope.knowledgeBaseId);
  const page = pages.data?.find((item) => item.id === scope.pageId);
  const format = page ? documentFileFormat(page.title) : null;
  const isFile = Boolean(page?.properties.fileAsset || (format && format !== 'markdown' && format !== 'text'));
  const access = usePageAccessQuery(scope.knowledgeBaseId, scope.pageId);
  const level = access.data?.authorized ? access.data.level : null;
  const canMaintain = canCreateDocument && (level === 'edit' || level === 'full');
  const commentAccess = usePageCommentAccessQuery(scope.knowledgeBaseId, scope.pageId, isFile && Boolean(level));
  const content = usePageContent(scope, Boolean(page && level && !isFile));

  if (access.isPending) {
    return <CanvasSpinner label={knowledgeT('checkingPageAccess')} />;
  }
  if (access.isError) {
    return (
      <CanvasError
        title={knowledgeT('unableToVerifyPageAccess')}
        detail={pageAccessErrorText(access.error, locale)}
        onRetry={() => void access.refetch()}
      />
    );
  }
  if (!level || knowledgeErrorCodeOf(content.error) === 'FORBIDDEN') {
    return (
      <CanvasForbidden
        title={knowledgeT('youDoNotHaveAccessToThisPage')}
        detail={knowledgeT('yourCredentialsCannotViewThisPageContactIts')}
        actions={
          <Button variant="outline" onClick={onBack}>
            {knowledgeT('backToKnowledgeBase')}
          </Button>
        }
      />
    );
  }
  if (pages.isPending) return <CanvasSpinner label={knowledgeT('readingDocumentInformation')} />;
  if (pages.isError || !page)
    return (
      <CanvasError
        title={knowledgeT('unableToReadDocumentInformation')}
        detail={knowledgeT('checkYourConnectionAndRetry')}
        onRetry={() => {
          void pages.refetch();
        }}
      />
    );
  if (isFile)
    return (
      <KnowledgeBaseFileDocument
        knowledgeBaseId={scope.knowledgeBaseId}
        page={page}
        canComment={commentAccess.data?.authorized === true}
        canEdit={canMaintain}
        canMove={canMaintain}
        onBack={onBack}
        onCreateDocument={onCreateDocument}
      />
    );
  if (content.isError) {
    return (
      <CanvasError
        title={knowledgeT('unableToOpenPageDocument')}
        detail={pageAccessErrorText(content.error, locale)}
        onRetry={() => void content.refetch()}
      />
    );
  }
  if (content.isPending) {
    return <CanvasSpinner label={knowledgeT('openingDocument')} />;
  }
  return (
    <DocumentReader
      scope={scope}
      page={page}
      body={content.data.body}
      user={user}
      canMaintain={canMaintain}
      onBack={onBack}
      onCreateDocument={onCreateDocument}
      canCreateDocument={canCreateDocument}
    />
  );
}
