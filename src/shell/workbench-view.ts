'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { getNavigationSnapshot, getServerNavigationSnapshot, goBack, goForward, pushWorkbenchLocation, replaceWorkbenchLocation, startNavigationHistory, subscribeNavigationHistory, WORKBENCH_VIEW_CHANGED } from '@/lib/navigation-history';

export type WorkbenchView = 'knowledge' | 'settings';
const viewChanged = WORKBENCH_VIEW_CHANGED;
function subscribe(listener: () => void) {
  window.addEventListener('popstate', listener);
  window.addEventListener(viewChanged, listener);
  return () => { window.removeEventListener('popstate', listener); window.removeEventListener(viewChanged, listener); };
}
export function useWorkbenchView(scopeKey: string | null) {
  useEffect(() => startNavigationHistory(scopeKey), [scopeKey]);
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => '');
  useEffect(() => {
    const url = new URL(window.location.href);
    const retired = url.searchParams.get('view');
    if (retired === null || retired === 'settings' || retired === 'knowledge') return;
    url.searchParams.delete('view');
    if (url.searchParams.get('tab') === retired) url.searchParams.delete('tab');
    replaceWorkbenchLocation(url);
  }, [search]);
  const navigation = useSyncExternalStore(subscribeNavigationHistory, getNavigationSnapshot, getServerNavigationSnapshot);
  const settingsOpen = new URLSearchParams(search).get('view') === 'settings';
  return ['knowledge', (next: WorkbenchView) => {
    const url = new URL(window.location.href);
    if (next === 'knowledge') url.searchParams.delete('view');
    else url.searchParams.set('view', next);
    if (next !== 'settings') { url.searchParams.delete('section'); url.searchParams.delete('returnView'); }
    if (next === 'settings' || settingsOpen) replaceWorkbenchLocation(url);
    else pushWorkbenchLocation(url);
  }, settingsOpen, { ...navigation, goBack, goForward }, search] as const;
}
