'use client';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/lib/i18n';
import { DocumentModal } from '../../sharing/document-modal';
import { KnowledgeBaseDocumentImport } from './server-document-import';
import { messages } from '../management/document-management.messages';
import styles from '../management/document-management.module.css';

export function FolderImportDialog({ knowledgeBaseId, folder, onClose }: { knowledgeBaseId: string; folder: { id: string; name: string }; onClose(): void }) {
  const { t } = useTranslation(messages);
  return <DocumentModal title={t('import')} onClose={onClose}><div className={styles.body}>
    <p className={styles.location}>{t('importInto', { folder: folder.name })}</p>
    <KnowledgeBaseDocumentImport knowledgeBaseId={knowledgeBaseId} teamspaceId={folder.id} />
    <div className={styles.actions}><Button size="sm" variant="outline" onClick={onClose}>{t('close')}</Button></div>
  </div></DocumentModal>;
}
