import { afterAll, beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act, StrictMode, useEffect, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import type { useKnowledgeBaseResources as ReadResources } from './knowledge-base-resources';

type Resources = ReturnType<typeof ReadResources>;
type Base = { id: string; name: string };
type Page = { items: Base[]; nextCursor: string | null };
type Session = { status: 'anonymous' | 'checking' } | { status: 'authenticated'; user: { id: string } };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}

let browser: Window, root: Root, resources: Resources;
let session: Session;
let listRequests: { cursor?: string | null; signal?: AbortSignal; pending: ReturnType<typeof deferred<Page>> }[];
let pendingCreate: ReturnType<typeof deferred<Base>> | null;
let pendingRename: ReturnType<typeof deferred<Base>> | null;
let createFailure: Error | null, renameFailure: Error | null, removeFailure: Error | null;
let renderResources: () => ReactNode;
let renderedDialogs = 0, signInRequests = 0;
let mutations: { created: { name: string }[]; renamed: string[]; removed: string[] };

let serverRole = 'owner';
let roleFailure = false;
beforeAll(async () => {
  browser = new Window({ url: 'http://localhost:3001/' });
  const globals = globalThis as Record<string, unknown>;
  for (const name of ['document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MutationObserver', 'getComputedStyle', 'localStorage']) globals[name] = (browser as unknown as Record<string, unknown>)[name];
  globals.window = browser; globals.IS_REACT_ACT_ENVIRONMENT = true;
  mock.module('@/components/app-alert-provider', () => ({ useAppAlert: () => ({ notify: () => {} }) }));
  mock.module('@/features/identity/identity-context', () => ({ useIdentity: () => ({ session, openSignIn: () => { signInRequests++; } }) }));
  mock.module('../knowledge-base-dialog', () => ({ KnowledgeBaseDialog: () => { renderedDialogs++; return <div role="dialog">Shared creation form</div>; } }));
  mock.module('./knowledge-catalog-client', () => ({ knowledgeCatalogClient: {
    listKnowledgeBases: (options: { cursor?: string | null; signal?: AbortSignal }) => { const pending = deferred<Page>(); listRequests.push({ ...options, pending }); return pending.promise; },
    getKnowledgeBase: async (id: string) => { if (roleFailure) throw new Error('Access unavailable'); return { id, name: id, role: serverRole }; },
    createKnowledgeBase: async (input: { name: string }) => { mutations.created.push(input); if (createFailure) throw createFailure; return pendingCreate ? pendingCreate.promise : { id: 'created-server', name: input.name }; },
    updateKnowledgeBase: async (id: string, input: { name: string }) => { mutations.renamed.push(id); if (renameFailure) throw renameFailure; return pendingRename ? pendingRename.promise : { id, name: input.name }; },
    removeKnowledgeBase: async (id: string) => { mutations.removed.push(id); if (removeFailure) throw removeFailure; return { removed: true }; },
  } }));
  const { KnowledgeBaseProvider, useKnowledgeBaseResources } = await import('./knowledge-base-resources');
  function Capture() { const value = useKnowledgeBaseResources(); useEffect(() => { resources = value; }, [value]); return null; }
  renderResources = () => <KnowledgeBaseProvider><Capture /></KnowledgeBaseProvider>;
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
beforeEach(async () => {
  await act(async () => root.render(null));
  browser.history.replaceState({}, '', 'http://localhost:3001/'); localStorage.clear();
  serverRole = 'owner'; roleFailure = false; session = { status: 'anonymous' }; listRequests = []; pendingCreate = pendingRename = null;
  createFailure = renameFailure = removeFailure = null; mutations = { created: [], renamed: [], removed: [] }; renderedDialogs = 0; signInRequests = 0;
});
afterAll(async () => { await act(async () => root.unmount()); await browser.happyDOM.abort(); mock.restore(); });
async function render(strict = false) { await act(async () => root.render(strict ? <StrictMode>{renderResources()}</StrictMode> : renderResources())); }
async function user(id: string | null) { session = id ? { status: 'authenticated', user: { id } } : { status: 'anonymous' }; await render(); }
async function publish(items: Base[], request = listRequests.at(-1)!, nextCursor: string | null = null) { await act(async () => request.pending.resolve({ items, nextCursor })); }
async function select(id: string) { await act(async () => resources.selectKnowledgeBase(id)); }

test('an inbound document retains its target while online membership loads', async () => {
  browser.history.replaceState({}, '', '/?knowledgeBase=server-target&source=server&document=page&comment=thread');
  await user('alice'); expect(resources.selectedKnowledgeBase).toBeNull();
  expect(new URL(browser.location.href).searchParams.get('knowledgeBase')).toBe('server-target');
  await publish([{ id: 'server-target', name: 'Authorized target' }]);
  expect(resources.scopeKey).toBe('alice:server:server-target'); expect(new URL(browser.location.href).searchParams.get('document')).toBe('page');
});

test('server creation sends name only and invalidates a catalog request started before the write', async () => {
  await user('alice'); const oldRequest = listRequests.at(-1)!;
  await act(async () => { await resources.createKnowledgeBase('Team knowledge'); });
  expect(mutations.created).toEqual([{ name: 'Team knowledge' }]); expect(resources.selectedKnowledgeBase?.id).toBe('created-server');
  await publish([], oldRequest); expect(resources.knowledgeBases.some(item => item.id === 'created-server')).toBe(true);
  await publish([{ id: 'created-server', name: 'Team knowledge' }]); expect(resources.serverDirectoryStatus).toBe('ready');
});

test('old identity responses and pending writes cannot populate a new account', async () => {
  await user('alice'); const oldRequest = listRequests.at(-1)!; pendingCreate = deferred<Base>();
  const creating = resources.createKnowledgeBase('Alice private');
  await user('bob'); await publish([{ id: 'bob-base', name: 'Bob knowledge' }]);
  await publish([{ id: 'alice-base', name: 'Alice knowledge' }], oldRequest);
  await act(async () => pendingCreate!.resolve({ id: 'alice-created', name: 'Alice private' }));
  expect(await creating).toBeNull(); expect(resources.knowledgeBases.map(item => item.id)).toEqual(['bob-base']);
});

test('failed server writes retain resources and never pretend a rename or deletion succeeded', async () => {
  await user('alice'); await publish([{ id: 'server-a', name: 'Original' }]); renameFailure = new Error('Rename rejected'); removeFailure = new Error('Removal rejected');
  await act(async () => { expect(await resources.renameKnowledgeBase('server-a', 'Wrong')).toBe(false); });
  expect(resources.selectedKnowledgeBase?.name).toBe('Original');
  await act(async () => { expect(await resources.removeKnowledgeBase('server-a')).toBe(false); });
  expect(resources.knowledgeBases).toHaveLength(1); expect(resources.error).toBeTruthy();
});

test('the provider owns one creation dialog for every create entry point and StrictMode keeps an active directory', async () => {
  session = { status: 'authenticated', user: { id: 'alice' } };
  await render(true); await act(async () => { resources.openCreateKnowledgeBase(); resources.openCreateKnowledgeBase(); });
  expect(document.querySelectorAll('[role=dialog]')).toHaveLength(1); expect(renderedDialogs).toBeGreaterThan(0);
  await act(async () => { expect(await resources.createKnowledgeBase('Created under StrictMode')).not.toBeNull(); });
  expect(resources.selectedKnowledgeBase?.name).toBe('Created under StrictMode');
});

test('revoked knowledge membership never silently opens a different accessible workspace', async () => {
  await user('alice'); await publish([{ id: 'server-a', name: 'Private knowledge' }]);
  await select('server-a');
  let refreshing!: Promise<boolean>;
  await act(async () => { refreshing = resources.refreshKnowledgeBases(); });
  expect(resources.selectedKnowledgeBase?.id).toBe('server-a');
  await publish([]); await refreshing;
  expect(resources.selectedKnowledgeBase).toBeNull();
  expect(resources.unavailableSelection).toBe(true);
  expect(resources.requestedKnowledgeBase).toEqual({ id: 'server-a', source: 'server' });
  await act(async () => resources.clearUnavailableSelection());
  expect(resources.selectedKnowledgeBase).toBeNull();
});

test('focus revalidates ownership and failures clear stale management authority', async () => {
  browser.history.replaceState({}, '', '/?knowledgeBase=server-a&source=server');
  await user('alice'); await publish([{ id: 'server-a', name: 'Team' }]);
  expect(resources.selectedKnowledgeBaseRole).toBe('owner');
  serverRole = 'admin';
  await act(async () => { browser.dispatchEvent(new browser.Event('focus')); });
  expect(resources.selectedKnowledgeBaseRole).toBe('admin');
  roleFailure = true;
  await act(async () => { browser.dispatchEvent(new browser.Event('focus')); });
  expect(resources.selectedKnowledgeBaseRole).toBeNull();
});

test('guests must sign in before creating a knowledge base', async () => {
  await render();
  expect(resources.knowledgeBases).toEqual([]);
  await act(async () => resources.openCreateKnowledgeBase());
  expect(signInRequests).toBe(1);
  expect(document.querySelector('[role=dialog]')).toBeNull();
  expect(listRequests).toHaveLength(0);
});

test('a stored local selection is ignored and prior browser data is left intact', async () => {
  localStorage.setItem('fob.knowledge-base.active.alice', JSON.stringify({ id: 'old-local', source: 'local' }));
  localStorage.setItem('fob.local-library', 'retained');
  await user('alice');
  await publish([{ id: 'server-a', name: 'Online knowledge' }]);
  expect(resources.scopeKey).toBe('alice:server:server-a');
  expect(localStorage.getItem('fob.local-library')).toBe('retained');
});

test('logging out hides the online directory and signing in restores the selected knowledge base', async () => {
  const items = [{ id: 'server-a', name: 'First online base' }, { id: 'server-b', name: 'Second online base' }];
  await user('alice');
  await publish(items);
  await select('server-b');
  await user(null);
  expect(resources.selectedKnowledgeBase).toBeNull();
  expect(resources.knowledgeBases).toEqual([]);
  await user('alice');
  await publish(items);
  expect(resources.scopeKey).toBe('alice:server:server-b');
});
