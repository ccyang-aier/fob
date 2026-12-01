"use client";

import { DotsThree } from '@/components/icons';

import {
  DocumentActionMenuContent,
  type DocumentAction,
} from "@/features/knowledge/dense-sidebar/document-action-menu-content";
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/features/knowledge/dense-sidebar/use-i18n";
import { IconButton } from "./icon-button";
import styles from "./sidebar-interactions.module.css";

export function SidebarDocumentMenu({
  documentId,
  starred,
  canEdit,
  onAction,
}: {
  documentId: string;
  starred: boolean;
  canEdit: boolean;
  onAction: (documentId: string, action: DocumentAction) => void;
}) {
  const { t } = useI18n();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          label={t("sidebar.documentActions")}
          className={styles.actionButton}
          onClick={(event) => event.stopPropagation()}
        >
          <DotsThree aria-hidden="true" size={14} />
        </IconButton>
      </DropdownMenuTrigger>
      <DocumentActionMenuContent documentId={documentId} starred={starred} canEdit={canEdit} onAction={onAction} />
    </DropdownMenu>
  );
}
