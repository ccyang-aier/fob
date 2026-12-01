import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { authUser } from '../../identity/schema';
import { resourcesNamespace } from './namespaces';
import { page } from './pages';
import { instant } from './types';

/** One read per account and 30-minute interval. Repeated renders do not inflate views. */
export const documentVisit = resourcesNamespace.table('document_visit', {
  knowledgeBaseId: uuid('knowledge_base_id').notNull(), pageId: uuid('page_id').notNull(),
  userId: uuid('user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
  views: integer('views').notNull().default(1), lastViewedAt: instant('last_viewed_at').notNull().defaultNow(),
  studySeconds: integer('study_seconds').notNull().default(0), studyHeartbeatAt: instant('study_heartbeat_at'),
}, table => [
  primaryKey({ columns: [table.knowledgeBaseId, table.pageId, table.userId] }),
  foreignKey({ name: 'document_visit_page_fk', columns: [table.knowledgeBaseId, table.pageId], foreignColumns: [page.knowledgeBaseId, page.id] }).onDelete('cascade'),
  check('document_visit_views_positive', sql`${table.views} > 0`),
  check('document_visit_study_nonnegative', sql`${table.studySeconds} >= 0`),
  index('document_visit_recent_idx').on(table.knowledgeBaseId, table.pageId, table.lastViewedAt, table.userId),
]);

/** A persisted content change, independent of the durable job/outbox dedup log. */
export const documentEdit = resourcesNamespace.table('document_edit', {
  knowledgeBaseId: uuid('knowledge_base_id').notNull(), pageId: uuid('page_id').notNull(),
  id: uuid('id').notNull(),
  userId: uuid('user_id').references(() => authUser.id, { onDelete: 'set null' }),
  createdAt: instant('created_at').notNull().defaultNow(),
}, table => [
  primaryKey({ columns: [table.knowledgeBaseId, table.id] }),
  foreignKey({ name: 'document_edit_page_fk', columns: [table.knowledgeBaseId, table.pageId], foreignColumns: [page.knowledgeBaseId, page.id] }).onDelete('cascade'),
  index('document_edit_recent_idx').on(table.knowledgeBaseId, table.pageId, table.createdAt, table.id),
]);
