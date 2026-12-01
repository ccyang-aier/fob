'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { PageScope } from '@fob/shared/knowledge/contracts';
import { MAX_TEXT_IMPORT_BYTES, textDocumentFormat } from '@fob/shared/knowledge/text-import';
import { AppAlert } from '@/components/app-alert';
import { useAppAlert } from '@/components/app-alert-provider';
import { defineMessages, useTranslation } from '@/lib/i18n';
import { knowledgeQueryKeys } from '../../data/query-keys';
import { runKnowledgeCall } from '../../data/trpc-client';
import { DialogButton, ModalDialog } from '../../organization/ui';
import { decodeDocumentText } from '../previews/file-format';

const messages = defineMessages({
  title: ['替换文档正文', 'Replace document content'],
  description: ['上传 Markdown 或文本文件，覆盖当前正文。', 'Upload a Markdown or plain text file to replace the current content.'],
  file: ['新正文文件', 'New content file'],
  cancel: ['取消', 'Cancel'],
  replace: ['替换正文', 'Replace content'],
  replacing: ['正在替换正文', 'Replacing content'],
  invalid: ['请选择不超过 1 MB 的 Markdown 或文本文件。', 'Choose a Markdown or plain text file no larger than 1 MB.'],
  failed: ['无法替换正文，请检查权限和文件后重试。', 'Unable to replace content. Check your permissions and the file, then retry.'],
  replaced: ['文档正文已替换', 'Document content replaced'],
});

export function ReplaceDocumentContent({ scope, onClose }: { scope: PageScope; onClose(): void }) {
  const { t } = useTranslation(messages);
  const { notify } = useAppAlert();
  const queryClient = useQueryClient();
  const formId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'invalid' | 'failed' | null>(null);
  const pending = useRef(false);

  async function replace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !file) return;
    const format = textDocumentFormat(file.name);
    if (!format || file.size > MAX_TEXT_IMPORT_BYTES) {
      setError('invalid');
      return;
    }
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const text = await decodeDocumentText(file);
      const { knowledgeBaseId, pageId } = scope;
      await runKnowledgeCall(knowledgeBaseId, undefined, client => client.page.replaceText.mutate({ knowledgeBaseId, pageId, format, text }));
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.pages(knowledgeBaseId) });
      notify('success', t('replaced'));
      onClose();
    } catch {
      setError('failed');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <ModalDialog open title={t('title')} description={t('description')} onClose={() => { if (!pending.current) onClose(); }}
    footer={<>
      <DialogButton disabled={busy} onClick={onClose}>{t('cancel')}</DialogButton>
      <DialogButton type="submit" form={formId} variant="danger" disabled={!file} loading={busy}>{t(busy ? 'replacing' : 'replace')}</DialogButton>
    </>}>
    <form id={formId} onSubmit={event => void replace(event)} className="grid gap-4">
      <label className="grid gap-2 text-sm">
        {t('file')}
        <input type="file" accept=".md,.markdown,.mdown,.mkd,.txt,text/plain,text/markdown" disabled={busy} onChange={event => { setFile(event.target.files?.[0] ?? null); setError(null); }} />
      </label>
      {error && <AppAlert tone="error" title={t(error)} />}
    </form>
  </ModalDialog>;
}
