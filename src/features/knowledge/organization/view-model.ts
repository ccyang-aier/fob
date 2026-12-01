import { createTranslator, type Locale } from '@/lib/i18n';
import type { TeamspaceAccess } from '../data/knowledge-catalog-client';
import { knowledgeMessages } from './view-model.messages';

export type DefaultAccessOption = {
  value: TeamspaceAccess;
  label: string;
  description: string;
};

export function defaultAccessOptions(locale?: Locale): readonly DefaultAccessOption[] {
  const knowledgeT = createTranslator(knowledgeMessages, locale);
  return [
    {
      value: null,
      label: knowledgeT('explicitGrantsOnly'),
      description: knowledgeT('rootPagesHaveNoDefaultAccessOnlyExplicitly'),
    },
    {
      value: 'view',
      label: knowledgeT('canView'),
      description: knowledgeT('knowledgeBaseMembersCanViewPagesInThis'),
    },
    {
      value: 'edit',
      label: knowledgeT('canEdit'),
      description: knowledgeT('knowledgeBaseMembersCanEditPageContentBy'),
    },
    {
      value: 'full',
      label: knowledgeT('fullControl'),
      description: knowledgeT('knowledgeBaseMembersCanEditMoveAndShare'),
    },
  ];
}

/**
 * P02 semantics: changing the root default access fences every page of the
 * teamspace in the same transaction — existing grants stop working immediately
 * and an asynchronous rebuild restores access under the new default.
 */
export function defaultAccessRebuildNotice(locale?: Locale) {
  const knowledgeT = createTranslator(knowledgeMessages, locale);
  return knowledgeT('changingDefaultAccessImmediatelyInvalidatesExistingPermissionsFor');
}
