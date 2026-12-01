'use client';

import { SidebarSimple } from '@/components/icons';
import { GearSix } from '@/components/icons';
import { AccountItem } from '@/features/identity/components/account-item';
import { KnowledgeBaseSwitcher } from '@/features/knowledge/knowledge-base-switcher';
import { KnowledgeNavigationOutlet } from '@/features/knowledge/navigation/system-navigation';
import { SidebarResizeHandle, useSidebarWidth } from '@/components/sidebar-resize';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { WorkbenchView } from './workbench-view';
import { messages } from './i18n/navigation-sidebar.messages';
import { SidebarHelp } from './sidebar-help';
import styles from './sidebar-footer.module.css';
import layout from './navigation-sidebar.module.css';

export function NavigationSidebar({ open, onCollapse, onExpand, onViewChange, onKnowledgeBaseChange }: {
  open: boolean; onCollapse: () => void; onExpand: () => void;
  onViewChange: (view: WorkbenchView) => void;
  onKnowledgeBaseChange: () => void;
}) {
  const { t } = useTranslation(messages);
  const { width, dragging, startResize } = useSidebarWidth(272);
  const settingsButton = <Tooltip>
    <TooltipTrigger asChild><button type="button" className={cn('fob-action', styles.utilityIcon)} data-compact={!open} aria-label={t('设置')} aria-haspopup="dialog" onClick={() => onViewChange('settings')}><GearSix size={16} aria-hidden /></button></TooltipTrigger>
    <TooltipContent side={open ? 'top' : 'right'}>{t('设置')}</TooltipContent>
  </Tooltip>;
  const helpButton = <SidebarHelp compact={!open} onNavigate={onViewChange} />;
  return <aside aria-label={t(open ? '主导航' : '主导航（已收起）')} style={{ width: open ? width : 52 }} className={cn('sidebar-material relative flex h-full shrink-0 flex-col', !dragging && 'transition-[width] duration-200 ease-out')}>
    <header className={layout.header} data-compact={!open}>
      {open && <div className={layout.switcher}><KnowledgeBaseSwitcher onSwitch={onKnowledgeBaseChange} /></div>}
      <Tooltip>
        <TooltipTrigger asChild><button type="button" className={`fob-action ${layout.toggle}`} aria-label={t(open ? '收起主导航' : '展开主导航')} onClick={open ? onCollapse : onExpand}>
          <SidebarSimple size={16} aria-hidden />
        </button></TooltipTrigger>
        <TooltipContent side="bottom">{t(open ? '收起主导航' : '展开主导航')}</TooltipContent>
      </Tooltip>
    </header>
    <KnowledgeNavigationOutlet compact={!open} />
    <footer className={cn(styles.footer, open ? 'px-3' : 'px-1')}>
      <div className={styles.workspaceBar} data-compact={!open}>
        <div className={styles.workspaceSwitcher}><AccountItem hidden={!open} /></div>
        {helpButton}{settingsButton}
      </div>
    </footer>
    {open && <SidebarResizeHandle className={layout.resizeHandle} dragging={dragging} onPointerDown={startResize} />}
  </aside>;
}
