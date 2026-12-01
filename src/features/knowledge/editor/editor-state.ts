import { createTranslator, type Locale } from '@/lib/i18n';
import type { PermissionLevel } from '@fob/shared/knowledge/contracts';
import { knowledgeMessages } from './editor-state.messages';

export function permissionLevelLabel(level: PermissionLevel, locale?: Locale): string {
  const keys = { view: 'view', comment: 'comments', edit: 'edit', full: 'fullAccess' } as const;
  return createTranslator(knowledgeMessages, locale)(keys[level]);
}
