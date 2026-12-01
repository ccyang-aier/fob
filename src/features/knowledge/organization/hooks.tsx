'use client';

import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { knowledgeCatalogClient, type TeamspaceAccess } from '../data/knowledge-catalog-client';
import { applyOptimisticList, restoreOptimisticList, type OptimisticSnapshot } from './cache';
import { organizationQueryKeys } from './keys';
import { applyTeamspacePatch, patchByKey, removeByKey, upsertByKey, type TeamspaceRow } from './list-mutations';

/** One optimistic list mutation: snapshot, apply reducer, rollback on failure, re-sync on settle. */
function useOptimisticListMutation<TInput, TResult, TRow>(
  key: readonly unknown[],
  call: (input: TInput) => Promise<TResult>,
  optimistic: (input: TInput) => (items: TRow[]) => TRow[],
  applyResult?: (result: TResult, queryClient: QueryClient) => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: call,
    onMutate: (input: TInput) => ({ snapshot: applyOptimisticList<TRow>(queryClient, key, optimistic(input)) }),
    onError: (_error: unknown, _input: TInput, context: { snapshot: OptimisticSnapshot } | undefined) =>
      restoreOptimisticList(queryClient, context?.snapshot ?? null),
    ...(applyResult
      ? { onSuccess: (result: TResult) => applyResult(result, queryClient) }
      : {}),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useCreateTeamspaceMutation(knowledgeBaseId: string) {
  const queryClient = useQueryClient();
  const key = organizationQueryKeys.teamspaces(knowledgeBaseId);
  return useMutation({
    mutationFn: (input: { name: string; defaultAccess: TeamspaceAccess; parentId?: string | null }) => knowledgeCatalogClient.createTeamspace(knowledgeBaseId, input),
    onMutate: ({ name, defaultAccess, parentId }) => {
      const optimistic: TeamspaceRow = { knowledgeBaseId, id: pendingId(), name: name.trim(), defaultAccess, parentId: parentId ?? null };
      return { tempId: optimistic.id, snapshot: applyOptimisticList<TeamspaceRow>(queryClient, key, (items) => [...items, optimistic]) };
    },
    onSuccess: (created, _input, context) => {
      applyOptimisticList<TeamspaceRow>(queryClient, key, (items) => upsertByKey(removeByKey(items, (row) => row.id, context.tempId), (row) => row.id, created));
    },
    onError: (_error, _input, context) => restoreOptimisticList(queryClient, (context as { snapshot: OptimisticSnapshot } | undefined)?.snapshot ?? null),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useUpdateTeamspaceMutation(knowledgeBaseId: string) {
  return useOptimisticListMutation(
    organizationQueryKeys.teamspaces(knowledgeBaseId),
    (input: { id: string; patch: { name?: string; defaultAccess?: TeamspaceAccess } }) => knowledgeCatalogClient.updateTeamspace(knowledgeBaseId, input.id, input.patch),
    ({ id, patch }) => (items: TeamspaceRow[]) => applyTeamspacePatch(items, id, patch),
    (teamspace, queryClient) => {
      applyOptimisticList<TeamspaceRow>(queryClient, organizationQueryKeys.teamspaces(knowledgeBaseId), (items) => patchByKey(items, (row) => row.id, teamspace.id, { name: teamspace.name, defaultAccess: teamspace.defaultAccess }));
    },
  );
}

export function useRemoveTeamspaceMutation(knowledgeBaseId: string) {
  return useOptimisticListMutation(
    organizationQueryKeys.teamspaces(knowledgeBaseId),
    (teamspaceId: string) => knowledgeCatalogClient.removeTeamspace(knowledgeBaseId, teamspaceId),
    (teamspaceId) => (items: TeamspaceRow[]) => removeByKey(items, (row) => row.id, teamspaceId),
  );
}

function pendingId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? `pending-${crypto.randomUUID()}` : `pending-${Date.now()}-${Math.random()}`;
}
