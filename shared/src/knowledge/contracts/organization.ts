import { z } from 'zod';
import { entityIdSchema, paginationSchema, permissionLevelSchema, principalSchema, timestampSchema, knowledgeBaseScopeSchema, pageScopeSchema, memberRoleSchema } from './primitives';

const resourceNameSchema = z.string().trim().min(1).max(120);
export const knowledgeBaseSchema = z.strictObject({ id: entityIdSchema, name: resourceNameSchema });
export const createKnowledgeBaseInputSchema = knowledgeBaseSchema.pick({ name: true });
export const renameKnowledgeBaseInputSchema = knowledgeBaseScopeSchema.extend({ name: resourceNameSchema });
export const listKnowledgeBasesInputSchema = paginationSchema;
export const memberSchema = knowledgeBaseScopeSchema.extend({ userId: entityIdSchema, role: memberRoleSchema });
export const teamspaceSchema = knowledgeBaseScopeSchema.extend({
  id: entityIdSchema, name: resourceNameSchema, defaultAccess: permissionLevelSchema.nullable(),
  parentId: entityIdSchema.nullable().optional(),
  icon: z.string().max(200).nullable().optional(),
});
export const teamspaceScopeSchema = knowledgeBaseScopeSchema.extend({ teamspaceId: entityIdSchema });
export const createTeamspaceInputSchema = teamspaceSchema.omit({ id: true, icon: true }).extend({ defaultAccess: teamspaceSchema.shape.defaultAccess.default(null), parentId: entityIdSchema.nullable().default(null) });
export const listTeamspacesInputSchema = paginationSchema.extend({ knowledgeBaseId: entityIdSchema });
export const updateTeamspaceInputSchema = teamspaceScopeSchema.extend({
  name: resourceNameSchema.optional(), defaultAccess: teamspaceSchema.shape.defaultAccess.optional(),
}).refine((value) => value.name !== undefined || value.defaultAccess !== undefined, { message: 'At least one teamspace field is required' });
export const removeTeamspaceInputSchema = teamspaceScopeSchema;
export const moveTeamspaceInputSchema = teamspaceScopeSchema.extend({ parentId: entityIdSchema.nullable() });
export const pageAclSchema = pageScopeSchema.extend({
  principal: principalSchema, level: permissionLevelSchema, inherited: z.boolean().default(false),
});
export const effectivePermissionsSchema = z.strictObject({
  view: z.array(principalSchema), comment: z.array(principalSchema), edit: z.array(principalSchema), full: z.array(principalSchema),
});
export const actorSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('human'), userId: entityIdSchema }),
  z.strictObject({ kind: z.literal('agent'), userId: entityIdSchema, taskId: entityIdSchema }),
  z.strictObject({ kind: z.literal('mcp'), userId: entityIdSchema, taskId: entityIdSchema, clientName: z.string().min(1).max(120) }),
]);
export const sessionSummarySchema = z.strictObject({
  user: z.strictObject({ id: entityIdSchema, name: z.string(), email: z.email(), image: z.url().nullable() }), expiresAt: timestampSchema,
});
export type KnowledgeBase = z.infer<typeof knowledgeBaseSchema>;
export type KnowledgeBaseMember = z.infer<typeof memberSchema>;
export type Teamspace = z.infer<typeof teamspaceSchema>;
export type TeamspaceScope = z.infer<typeof teamspaceScopeSchema>;
export type PageAcl = z.infer<typeof pageAclSchema>;
export type EffectivePermissions = z.infer<typeof effectivePermissionsSchema>;
export type Actor = z.infer<typeof actorSchema>;
