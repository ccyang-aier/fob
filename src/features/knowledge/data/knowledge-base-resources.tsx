'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MemberRole } from '@fob/shared/resources';
import { useIdentity } from '@/features/identity/identity-context';
import { createTranslator } from '@/lib/i18n';
import { replaceWorkbenchLocation, WORKBENCH_VIEW_CHANGED } from '@/lib/navigation-history';
import { knowledgeCatalogClient } from './knowledge-catalog-client';
import { organizationErrorTextOf } from '../organization/errors';
import { KnowledgeBaseDialog } from '../knowledge-base-dialog';
import { messages } from '../knowledge-base-switcher.messages';
import type { KnowledgeBaseResource } from '../knowledge-base';

export type { KnowledgeBaseResource } from '../knowledge-base';
type Status = 'loading' | 'ready' | 'error';
type Selection = { id: string; source: 'server' };
export type KnowledgeBaseResources = {
  knowledgeBases: KnowledgeBaseResource[]; selectedKnowledgeBase: KnowledgeBaseResource | null;
  selectedKnowledgeBaseRole: MemberRole | null; principal: string; scopeKey: string | null;
  status: Status; serverDirectoryStatus: Status; error: string | null;
  requestedKnowledgeBase: Selection | null; unavailableSelection: boolean; clearUnavailableSelection: () => void;
  selectKnowledgeBase: (id: string, options?: { preserveDocument?: boolean }) => void;
  refreshKnowledgeBases: (selectId?: string) => Promise<boolean>;
  createKnowledgeBase: (name: string) => Promise<KnowledgeBaseResource | null>;
  renameKnowledgeBase: (id: string, name: string) => Promise<boolean>;
  removeKnowledgeBase: (id: string) => Promise<boolean>;
  openCreateKnowledgeBase: () => void;
};
const Context = createContext<KnowledgeBaseResources | null>(null);
const resourceT = createTranslator(messages);
const selectionKey = (principal: string) => 'fob.knowledge-base.active.' + principal;
function inboundSelection(): Selection | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const id = params.get('knowledgeBase'), source = params.get('source');
  return id && (!source || source === 'server') ? { id, source: 'server' } : null;
}

function readSelection(principal: string): Selection | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(selectionKey(principal)) ?? 'null');
    return value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && 'source' in value && value.source === 'server'
      ? { id: value.id, source: 'server' } : null;
  } catch { return null; }
}

function writeLocation(resource: Selection | null, preserveDocument = false) {
  const url = new URL(window.location.href);
  url.searchParams.delete('project');
  if (resource) {
    url.searchParams.set('knowledgeBase', resource.id);
    url.searchParams.set('source', 'server');
  } else {
    url.searchParams.delete('knowledgeBase');
    url.searchParams.delete('source');
  }
  if (!preserveDocument) for (const key of ['document', 'comment', 'block', 'folder', 'tab']) url.searchParams.delete(key);
  if (url.href !== window.location.href) replaceWorkbenchLocation(url);
}

export function KnowledgeBaseProvider({ children }: { children: ReactNode }) {
  const { session } = useIdentity();
  const principal = session.status === 'authenticated' ? session.user.id : 'guest';
  const [initialTarget, setInitialTarget] = useState(inboundSelection);
  const consumeTarget = useCallback(() => {
    if (session.status !== 'checking') setInitialTarget(null);
  }, [session.status]);
  return <KnowledgeBaseScope key={principal} principal={principal} initialTarget={initialTarget} onConsumeTarget={consumeTarget}>{children}</KnowledgeBaseScope>;
}

function KnowledgeBaseScope({ children, principal, initialTarget, onConsumeTarget }: { children: ReactNode; principal: string; initialTarget: Selection | null; onConsumeTarget: () => void }) {
  const { session, openSignIn } = useIdentity();
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseResource[]>([]);
  const [selection, setSelection] = useState<Selection | null>(() => initialTarget ?? readSelection(principal));
  const [inbound, setInbound] = useState(initialTarget !== null);
  const [serverDirectoryStatus, setServerDirectoryStatus] = useState<Status>(principal === 'guest' ? 'ready' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [role, setRole] = useState<{ key: string; value: MemberRole } | null>(null);
  const scope = useRef<AbortController | null>(null);
  const catalogRevision = useRef(0);
  const writingLocation = useRef(false);
  const navigationReady = useRef(false);
  const selectedKnowledgeBase = selection ? knowledgeBases.find(item => item.id === selection.id) ?? null : knowledgeBases[0] ?? null;
  const selectedId = selectedKnowledgeBase?.id;
  const key = selectedId ? principal + ':server:' + selectedId : null;

  const writeCurrentLocation = useCallback((value: Selection | null, preserveDocument = false) => {
    writingLocation.current = true;
    try { writeLocation(value, preserveDocument); } finally { writingLocation.current = false; }
  }, []);
  const persistSelection = useCallback((value: Selection | null, preserveDocument = false) => {
    const locator = value ? { id: value.id, source: 'server' as const } : null;
    setSelection(locator);
    setInbound(false);
    navigationReady.current = true;
    onConsumeTarget();
    try { window.localStorage.setItem(selectionKey(principal), JSON.stringify(locator)); }
    catch { setError(resourceT('selectionSessionOnly')); }
    writeCurrentLocation(locator, preserveDocument);
  }, [principal, onConsumeTarget, writeCurrentLocation]);
  const refreshKnowledgeBases = useCallback(async (selectId?: string) => {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted || principal === 'guest') return false;
    const revision = ++catalogRevision.current;
    setServerDirectoryStatus('loading');
    try {
      const bases: KnowledgeBaseResource[] = [];
      let cursor: string | null = null;
      do {
        const page = await knowledgeCatalogClient.listKnowledgeBases({ cursor, signal });
        if (signal.aborted || revision !== catalogRevision.current) return false;
        bases.push(...page.items.map(({ id, name }) => ({ id, name, source: 'server' as const })));
        cursor = page.nextCursor;
      } while (cursor);
      setKnowledgeBases(bases);
      setServerDirectoryStatus('ready');
      setError(null);
      if (selectId && bases.some(item => item.id === selectId)) persistSelection({ id: selectId, source: 'server' });
      return true;
    } catch (cause) {
      if (!signal.aborted && revision === catalogRevision.current) {
        setServerDirectoryStatus('error');
        setError(organizationErrorTextOf(cause));
      }
      return false;
    }
  }, [principal, persistSelection]);

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    if (principal !== 'guest') queueMicrotask(() => {
      if (!controller.signal.aborted) void refreshKnowledgeBases();
    });
    return () => controller.abort();
  }, [principal, refreshKnowledgeBases]);

  useEffect(() => {
    if (!selectedId || !key) return;
    const controller = new AbortController();
    let refreshing = false;
    const refreshRole = () => {
      if (refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      void knowledgeCatalogClient.getKnowledgeBase(selectedId, controller.signal).then(base => {
        if (!controller.signal.aborted) setRole({ key, value: base.role });
      }).catch(() => {
        if (!controller.signal.aborted) setRole(null);
      }).finally(() => { refreshing = false; });
    };
    refreshRole();
    const timer = setInterval(refreshRole, 30_000);
    window.addEventListener('focus', refreshRole);
    document.addEventListener('visibilitychange', refreshRole);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refreshRole);
      document.removeEventListener('visibilitychange', refreshRole);
    };
  }, [key, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    const resource = { id: selectedId, source: 'server' as const };
    if (inbound) {
      navigationReady.current = true;
      onConsumeTarget();
      try { window.localStorage.setItem(selectionKey(principal), JSON.stringify(resource)); }
      catch { queueMicrotask(() => setError(resourceT('selectionSessionOnly'))); }
      return;
    }
    writeCurrentLocation(resource, navigationReady.current);
    navigationReady.current = true;
  }, [selectedId, inbound, onConsumeTarget, principal, writeCurrentLocation]);

  useEffect(() => {
    function syncFromLocation() {
      if (writingLocation.current) return;
      const target = inboundSelection();
      if (target?.id === selection?.id) return;
      setSelection(target);
      setInbound(target !== null);
      navigationReady.current = target !== null;
    }
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener(WORKBENCH_VIEW_CHANGED, syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener(WORKBENCH_VIEW_CHANGED, syncFromLocation);
    };
  }, [selection]);

  const selectKnowledgeBase = useCallback((id: string, options?: { preserveDocument?: boolean }) => {
    const resource = knowledgeBases.find(item => item.id === id);
    if (resource) persistSelection(resource, options?.preserveDocument);
  }, [knowledgeBases, persistSelection]);
  const createKnowledgeBase = useCallback(async (name: string) => {
    const title = name.trim(), signal = scope.current?.signal;
    if (!title || title.length > 120) { setError(resourceT('invalidName')); return null; }
    if (!signal || signal.aborted) return null;
    if (principal === 'guest') { setError(resourceT('signInRequired')); return null; }
    setError(null);
    try {
      const base = await knowledgeCatalogClient.createKnowledgeBase({ name: title });
      if (signal.aborted) return null;
      const created: KnowledgeBaseResource = { id: base.id, name: base.name, source: 'server' };
      ++catalogRevision.current;
      setKnowledgeBases(current => [...current.filter(item => item.id !== created.id), created]);
      void refreshKnowledgeBases();
      persistSelection(created);
      return created;
    } catch (cause) {
      if (!signal.aborted) setError(organizationErrorTextOf(cause));
      return null;
    }
  }, [persistSelection, principal, refreshKnowledgeBases]);
  const renameKnowledgeBase = useCallback(async (id: string, name: string) => {
    const title = name.trim(), signal = scope.current?.signal;
    if (!knowledgeBases.some(item => item.id === id) || !signal || signal.aborted) return false;
    if (!title || title.length > 120) { setError(resourceT('invalidName')); return false; }
    setError(null);
    try {
      const updated = await knowledgeCatalogClient.updateKnowledgeBase(id, { name: title });
      if (signal.aborted) return false;
      ++catalogRevision.current;
      setKnowledgeBases(current => current.map(item => item.id === id ? { id: updated.id, name: updated.name, source: 'server' } : item));
      void refreshKnowledgeBases();
      return true;
    } catch (cause) {
      if (!signal.aborted) setError(organizationErrorTextOf(cause));
      return false;
    }
  }, [knowledgeBases, refreshKnowledgeBases]);
  const removeKnowledgeBase = useCallback(async (id: string) => {
    const signal = scope.current?.signal;
    if (!knowledgeBases.some(item => item.id === id) || !signal || signal.aborted) return false;
    setError(null);
    try {
      await knowledgeCatalogClient.removeKnowledgeBase(id);
      if (signal.aborted) return false;
      ++catalogRevision.current;
      setKnowledgeBases(current => current.filter(item => item.id !== id));
      void refreshKnowledgeBases();
      if (selectedId === id) persistSelection(knowledgeBases.find(item => item.id !== id) ?? null);
      return true;
    } catch (cause) {
      if (!signal.aborted) setError(organizationErrorTextOf(cause));
      return false;
    }
  }, [knowledgeBases, persistSelection, refreshKnowledgeBases, selectedId]);
  const openCreateKnowledgeBase = useCallback(() => {
    if (principal === 'guest') openSignIn();
    else setCreating(true);
  }, [openSignIn, principal]);
  const clearUnavailableSelection = useCallback(() => persistSelection(knowledgeBases[0] ?? null), [knowledgeBases, persistSelection]);
  const status: Status = session.status === 'checking' || (!selectedKnowledgeBase && serverDirectoryStatus === 'loading')
    ? 'loading' : !knowledgeBases.length && serverDirectoryStatus === 'error' ? 'error' : 'ready';
  const value = useMemo<KnowledgeBaseResources>(() => ({
    knowledgeBases, selectedKnowledgeBase, selectedKnowledgeBaseRole: role?.key === key ? role.value : null,
    principal, scopeKey: key, status, serverDirectoryStatus, error,
    requestedKnowledgeBase: selectedKnowledgeBase === null ? selection : null,
    unavailableSelection: selection !== null && selectedKnowledgeBase === null && status !== 'loading', clearUnavailableSelection,
    selectKnowledgeBase, refreshKnowledgeBases, createKnowledgeBase, renameKnowledgeBase, removeKnowledgeBase, openCreateKnowledgeBase,
  }), [knowledgeBases, selectedKnowledgeBase, role, key, principal, status, serverDirectoryStatus, error, selection, clearUnavailableSelection, selectKnowledgeBase, refreshKnowledgeBases, createKnowledgeBase, renameKnowledgeBase, removeKnowledgeBase, openCreateKnowledgeBase]);
  return <Context.Provider value={value}>{children}{creating && <KnowledgeBaseDialog action={{ kind: 'create' }} resources={value} onClose={() => setCreating(false)} />}</Context.Provider>;
}

export function useKnowledgeBaseResources() {
  const value = useContext(Context);
  if (!value) throw new Error('KnowledgeBaseProvider is required');
  return value;
}
