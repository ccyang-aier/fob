import { KnowledgeLibrary } from '@/components/icons';
import type { WorkbenchView } from './workbench-view';

export type WorkbenchPage = Exclude<WorkbenchView, 'settings'>;
export const workbenchPages = {
  knowledge: { label: '知识库', icon: KnowledgeLibrary },
} as const;
