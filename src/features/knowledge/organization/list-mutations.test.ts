import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { applyOptimisticList, readListItems, restoreOptimisticList } from './cache';
import { organizationQueryKeys } from './keys';
import { applyTeamspacePatch, removeByKey, upsertByKey } from './list-mutations';
import type { TeamspaceRow } from './list-mutations';

const ws = '10000000-0000-4000-8000-000000000001';

describe('pure list reducers', () => {
  test('teamspace patches cover both rename and default access', () => {
    const teamspace: TeamspaceRow = {  knowledgeBaseId: ws, id: '40000000-0000-4000-8000-000000000004', name: '文档', defaultAccess: null };
    expect(applyTeamspacePatch([teamspace], teamspace.id, { defaultAccess: 'edit' })[0]?.defaultAccess).toBe('edit');
    expect(applyTeamspacePatch([teamspace], teamspace.id, { name: '文档库' })[0]?.name).toBe('文档库');
    expect(applyTeamspacePatch([teamspace], teamspace.id, { name: '文档库' })[0]?.defaultAccess).toBe(null);
  });
});

/** The real rollback path: snapshot → optimistic apply → restore through QueryClient. */
describe('optimistic cache rollback', () => {
  test('a failed create rolls its optimistic row back out of the cache', () => {
    const queryClient = new QueryClient();
    const key = organizationQueryKeys.teamspaces(ws);
    queryClient.setQueryData(key, { pages: [{ items: [], nextCursor: null }], pageParams: [null] });
    const tempRow = { knowledgeBaseId: ws, id: 'pending-create', name: '设计文档' };

    const snapshot = applyOptimisticList(queryClient, key, (items: typeof tempRow[]) => [...items, tempRow]);
    expect(readListItems<typeof tempRow>(queryClient.getQueryData(key))).toHaveLength(1);

    // The server row replaces the temp id on success…
    const serverRow = { knowledgeBaseId: ws, id: '50000000-0000-4000-8000-000000000005', name: '设计文档' };
    applyOptimisticList(queryClient, key, (items: typeof tempRow[]) => upsertByKey(removeByKey(items, (row) => row.id, tempRow.id), (row) => row.id, serverRow));
    expect(readListItems<typeof tempRow>(queryClient.getQueryData(key))[0]?.id).toBe(serverRow.id);

    // …and on failure the snapshot drops the optimistic row entirely.
    restoreOptimisticList(queryClient, snapshot);
    expect(readListItems<typeof tempRow>(queryClient.getQueryData(key))).toHaveLength(0);
  });

  test('a cache miss yields a null snapshot and restoring it is a no-op', () => {
    const queryClient = new QueryClient();
    const key = organizationQueryKeys.teamspaces(ws);
    const snapshot = applyOptimisticList<TeamspaceRow>(queryClient, key, (items) => items);
    expect(snapshot).toBe(null);
    expect(queryClient.getQueryData(key)).toBe(undefined);
    restoreOptimisticList(queryClient, snapshot);
    expect(queryClient.getQueryData(key)).toBe(undefined);
  });
});
