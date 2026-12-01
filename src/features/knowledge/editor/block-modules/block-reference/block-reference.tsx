'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { Extensions, JSONContent } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { DOMSerializer, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import type { PageScope } from '@fob/shared/knowledge/contracts';
import { isValidBlockId } from '@fob/shared/knowledge/schema';
import { Link } from '@/components/icons';
import { useTranslation } from '@/lib/i18n';
import { usePageContent } from '../../../data/page-content';
import { knowledgeErrorCodeOf } from '../../../entry-state';
import { withNodeView } from '../../extensions/with-node-view';
import { requestOpenPageBlock } from '../../open-target';
import { knowledgeMessages } from './block-reference.messages';

export function applyBlockReferenceView(extensions: Extensions, scope: PageScope) {
  return withNodeView(extensions, 'blockReference', () => ReactNodeViewRenderer(
    (props: NodeViewProps) => <BlockReferenceCard {...props} scope={scope} />,
  ));
}

function renderBlock(body: JSONContent, blockId: string, schema: Schema): HTMLElement | null {
  let found: ProseMirrorNode | undefined;
  try {
    schema.nodeFromJSON(body).descendants(node => {
      if (found) return false;
      if (node.isBlock && node.attrs.blockId === blockId) found = node;
      return !found;
    });
    if (!found) return null;
    const element = DOMSerializer.fromSchema(schema).serializeNode(found);
    return element instanceof HTMLElement ? element : null;
  } catch {
    return null;
  }
}

function BlockReferenceCard({ node, editor, scope }: NodeViewProps & { scope: PageScope }) {
  const { t } = useTranslation(knowledgeMessages);
  const { knowledgeBaseId, pageId, targetBlockId } = node.attrs;
  const configured = typeof knowledgeBaseId === 'string' && typeof pageId === 'string' && isValidBlockId(targetBlockId);
  const cyclic = knowledgeBaseId === scope.knowledgeBaseId && pageId === scope.pageId;
  const target = { knowledgeBaseId: knowledgeBaseId ?? '', pageId: pageId ?? '' };
  const content = usePageContent(target, configured && !cyclic);
  const body = configured && !cyclic && content.isSuccess ? content.data.body : null;
  const element = useMemo(() => body ? renderBlock(body, targetBlockId, editor.schema) : null, [body, targetBlockId, editor.schema]);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    host.current?.replaceChildren(...(element ? [element] : []));
  }, [element]);
  const notice = !configured ? t('referenceNotConfigured') : cyclic ? t('circularReferenceTheSourceIsThisPage')
    : content.isError ? t(knowledgeErrorCodeOf(content.error) === 'FORBIDDEN' ? 'sourcePageAccessDenied' : 'unableToConnectToSourcePage')
      : content.isPending ? t('loadingSourceBlock') : t('sourceBlockDeleted');

  return <NodeViewWrapper draggable={false} contentEditable={false} className="my-3 rounded-[10px] border border-[var(--line)] bg-[var(--panel)] p-3">
    {element ? <>
      <button type="button" className="fob-action mb-1 inline-flex items-center gap-2 text-sm" data-surface="plain"
        onClick={() => requestOpenPageBlock({ ...target, blockId: targetBlockId })}>
        <Link size={14} aria-hidden />{t('goToOriginal')}
      </button>
      <div className="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0" ref={host} />
    </> : <p className="my-0 text-sm text-[var(--muted)]" role={content.isFetching ? 'status' : undefined}>{notice}</p>}
  </NodeViewWrapper>;
}
