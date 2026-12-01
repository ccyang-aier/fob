import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { closeSettings } from '@/lib/settings-navigation';
import { pushWorkbenchLocation } from '@/lib/navigation-history';
import { useWorkbenchView } from './workbench-view';

let browser: Window;
let root: Root;
let current: ReturnType<typeof useWorkbenchView>;
let scope = 'principal:server:project-a';
function Capture() {
  const value = useWorkbenchView(scope);
  useEffect(() => { current = value; }, [value]);
  return null;
}

beforeAll(() => {
  browser = new Window({ url: 'http://localhost:3100/' });
  const globals = globalThis as Record<string, unknown>;
  for (const name of ['document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event']) globals[name] = (browser as unknown as Record<string, unknown>)[name];
  globals.window = browser;
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterAll(async () => { await act(async () => root.unmount()); await browser.happyDOM.abort(); });

test('knowledge is the entry, settings stay over the current page, and project history remains scoped', async () => {
  await act(async () => root.render(<Capture />));
  expect(current[0]).toBe('knowledge');
  await act(async () => pushWorkbenchLocation(new URL('/?document=one', browser.location.href)));
  const length = browser.history.length;
  await act(async () => current[1]('settings'));
  expect(current[0]).toBe('knowledge');
  expect(current[2]).toBe(true);
  await act(async () => closeSettings());
  expect(current[2]).toBe(false);
  expect(browser.location.search).toBe('?document=one');
  expect(browser.history.length).toBe(length);
  await act(async () => {
    await new Promise<void>(resolve => {
      browser.addEventListener('popstate', () => resolve(), { once: true });
      current[3].goBack();
    });
  });
  expect(current[0]).toBe('knowledge');
  expect(current[3].canGoForward).toBe(true);
  scope = 'other-principal:server:project-b';
  await act(async () => root.render(<Capture />));
  expect(current[3].canGoBack).toBe(false);
  expect(current[3].canGoForward).toBe(false);
});

test('old profile URLs fall back to knowledge without changing their document or knowledge-base scope', async () => {
  await act(async () => {
    browser.history.replaceState(null, '', '/?knowledgeBase=base&source=server&document=doc&view=profile&tab=profile');
    browser.dispatchEvent(new browser.Event('popstate'));
  });
  expect(current[0]).toBe('knowledge');
  const params = new URLSearchParams(browser.location.search);
  expect(params.get('view')).toBeNull();
  expect(params.get('tab')).toBeNull();
  expect(params.get('knowledgeBase')).toBe('base');
  expect(params.get('document')).toBe('doc');
});

test('retired member URLs return to knowledge without losing document scope', async () => {
  await act(async () => {
    browser.history.replaceState(null, '', '/?knowledgeBase=personal&source=server&document=doc&view=members&tab=members');
    browser.dispatchEvent(new browser.Event('popstate'));
    root.render(<Capture />);
  });
  expect(current[0]).toBe('knowledge');
  const params = new URLSearchParams(browser.location.search);
  expect(params.get('view')).toBeNull(); expect(params.get('tab')).toBeNull();
  expect(params.get('knowledgeBase')).toBe('personal'); expect(params.get('document')).toBe('doc');
});
