'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpenText, Keyboard, Question, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { defineMessages, useTranslation } from '@/lib/i18n';
import type { WorkbenchView } from './workbench-view';
import styles from './sidebar-footer.module.css';
import help from './sidebar-help.module.css';

const messages = defineMessages({
  help: ['帮助', 'Help'], title: ['Fob 使用指南', 'Fob guide'], close: ['关闭帮助', 'Close help'],
  knowledgeBase: ['切换与管理知识库', 'Switch and manage knowledge bases'],
  knowledgeBaseHint: ['侧栏顶部菜单可创建、切换知识库。文档和权限属于当前知识库。', 'Use the menu at the top of the sidebar to create or switch knowledge bases. Documents and permissions belong to the selected knowledge base.'],
  search: ['搜索当前知识库', 'Search this knowledge base'],
  searchHint: ['使用顶栏搜索查找文档标题和正文。', 'Find document titles and content using search in the top bar.'],
  openKnowledge: ['打开知识库', 'Open knowledge'],
});

export function SidebarHelp({ compact, onNavigate }: { compact: boolean; onNavigate: (view: WorkbenchView) => void }) {
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  return <>
    <Tooltip><TooltipTrigger asChild><button type="button" className={`fob-action ${styles.utilityIcon}`} data-compact={compact} aria-label={t('help')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Question size={16} aria-hidden /></button></TooltipTrigger><TooltipContent side={compact ? 'right' : 'top'}>{t('help')}</TooltipContent></Tooltip>
    {open && <HelpDialog onClose={() => setOpen(false)} onNavigate={onNavigate} />}
  </>;
}

function HelpDialog({ onClose, onNavigate }: { onClose: () => void; onNavigate: (view: WorkbenchView) => void }) {
  const { t } = useTranslation(messages);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  function navigate(view: WorkbenchView) { onClose(); onNavigate(view); }
  return <dialog ref={dialogRef} className={help.dialog} aria-labelledby="fob-help-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={help.content}>
      <header className={help.header}><h2 id="fob-help-title">{t('title')}</h2><button type="button" className={`fob-action ${help.close}`} aria-label={t('close')} onClick={onClose}><X size={14} aria-hidden /></button></header>
      <div className={help.guide}>
        <section><BookOpenText size={16} aria-hidden /><div><h3>{t('knowledgeBase')}</h3><p>{t('knowledgeBaseHint')}</p></div></section>
        <section><Keyboard size={16} aria-hidden /><div><h3>{t('search')}<kbd>Ctrl / ⌘ K</kbd></h3><p>{t('searchHint')}</p></div></section>
      </div>
      <footer className={help.footer}><Button onClick={() => navigate('knowledge')}>{t('openKnowledge')}</Button></footer>
    </div>
  </dialog>;
}
