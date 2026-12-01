import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { pageScopeSchema } from '@fob/shared/knowledge/contracts';
import type { PageScope } from '@fob/shared/knowledge/contracts';
import { createMarkdownPipeline } from '@fob/shared/knowledge/markdown';
import { isKnowledgeBlock } from '@fob/shared/knowledge/schema';
import { blockIndex, docState, page } from '../../../platform/database/resources/schema';
import type { ResourceTransaction } from '../../../platform/database/resources/transaction';
import { withKnowledgeBase } from '../../../platform/database/resources/transaction';
import { withPermissionIndexWrite } from '../permissions/projection';
import type { KnowledgeConsumer } from '../workers/types';
import { refreshPageBacklinks } from './backlinks';
import { repairPersistedBlockIds } from '../import-export/y-encoding';
import { lockPermissionKnowledgeBase } from '../permissions/locking';

const pipeline = createMarkdownPipeline();
const schema = pipeline.schema;
type KnowledgeNode = ReturnType<(typeof schema)['node']>;


/** 短块的 AI Markdown 不超过该长度时，附带标题路径作为检索呈现上下文（设计 §7.1）。 */
const SHORT_BLOCK_CONTEXT_LIMIT = 120;
const writeBatchSize = 250;

const sha256Hex = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

export interface BlockIndexDraft {
  readonly blockId: string;
  readonly blockType: string;
  readonly contentMd: string;
  readonly contentHash: string;
  readonly titlePath: string | null;
}

interface BlockProjection { readonly drafts: readonly BlockIndexDraft[]; readonly skipped: number }

/**
 * 经 M02 的 AI 方言上下文生成每块索引文本：read() 的切片是该块权威载体
 * Markdown（含 `{#b:id}` 锚点与派生文本），即规范化的哈希输入。注册表
 * `index.mode==='skip'` 的布局容器（列表/表格/分栏等）不落行——它们的
 * 内容就是子块，逐块落行会重复；子块（列表项、单元格等）全部落行。
 * 标题路径按大纲语义维护：块所属标题 = 文档顺序中其上方最近的标题链
 * （标题是 textblock，不可能成为结构祖先，§4.1 块模型的嵌套容器均非标题）。
 */
function projectBlocks(document: KnowledgeNode, pageTitlePath: readonly string[]): BlockProjection {
  const context = pipeline.createAiContext(document);
  const reads = context.read();
  if (reads.length !== context.blocks.length) throw new Error('AI Markdown context lost block alignment');
  const headings = new Map<string, { level: number; title: string }>();
  document.descendants((node) => {
    if (node.type.name === 'heading' && isKnowledgeBlock(node) && typeof node.attrs.blockId === 'string') {
      headings.set(node.attrs.blockId, { level: typeof node.attrs.level === 'number' ? node.attrs.level : 2, title: node.textContent });
    }
  });
  const drafts: BlockIndexDraft[] = [];
  const outline: { level: number; title: string }[] = [];
  let skipped = 0;
  context.blocks.forEach((binding, index) => {
    const definition = pipeline.registry.get(binding.type);
    if (!definition) throw new Error(`Page body contains an unregistered block: ${binding.type}`);
    const contentMd = reads[index].markdown.trim();
    let titlePath: string | null = null;
    if (contentMd.length <= SHORT_BLOCK_CONTEXT_LIMIT) {
      titlePath = [...pageTitlePath, ...outline.map((entry) => entry.title)].filter((segment) => segment.length > 0).join(' > ') || null;
    }
    if (definition.index.mode === 'skip') skipped += 1;
    else drafts.push({ blockId: binding.blockId, blockType: binding.type, contentMd, contentHash: sha256Hex(contentMd), titlePath });
    if (binding.type === 'heading') {
      const heading = headings.get(binding.blockId);
      while (outline.length && outline[outline.length - 1]!.level >= (heading?.level ?? 2)) outline.pop();
      outline.push({ level: heading?.level ?? 2, title: heading?.title ?? '' });
    }
  });
  return { drafts, skipped };
}

/** 从页面自身沿 parentId 上溯收集标题（去空），构成短块的页面标题路径。 */
async function readPageTitlePath(db: ResourceTransaction, scope: PageScope): Promise<string[]> {
  const titles: string[] = [];
  const seen = new Set<string>();
  let cursor: string | null = scope.pageId;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const [row] = await db.select({ parentId: page.parentId, title: page.title }).from(page)
      .where(and(eq(page.knowledgeBaseId, scope.knowledgeBaseId), eq(page.id, cursor)));
    if (!row) break;
    titles.unshift(row.title);
    cursor = row.parentId;
  }
  return titles.filter((title) => title.length > 0);
}

export interface PageBlockIndexRefresh {
  /** 新增的块行数。 */
  readonly inserted: number;
  /** contentHash/blockType/titlePath 任一变化的块行数。 */
  readonly updated: number;
  /** 正文已不存在（含差量删除）而清理的块行数。 */
  readonly deleted: number;
  /** 本次修复的 blockId 数量。 */
  readonly repaired: number;
  /** skip 容器块数（不落行，仅观测）。 */
  readonly skipped: number;
}

/**
 * 先锁知识库再锁正文，和管理员替换正文按同一顺序串行。只写索引差量。
 * 旧正文的块标识修复与反链、索引一起提交。
 */
export async function refreshPageBlockIndex(db: ResourceTransaction, scope: PageScope, signal?: AbortSignal): Promise<PageBlockIndexRefresh> {
  if (!pageScopeSchema.safeParse(scope).success) throw new TypeError('Invalid page scope');
  signal?.throwIfAborted();
  await lockPermissionKnowledgeBase(db, scope.knowledgeBaseId);
  const [stored] = await db.select({ state: docState.state }).from(docState)
    .where(and(eq(docState.knowledgeBaseId, scope.knowledgeBaseId), eq(docState.pageId, scope.pageId))).for('update');
  let drafts: BlockIndexDraft[] = [];
  let repaired = 0;
  let skipped = 0;
  if (stored) {
    const model = repairPersistedBlockIds(stored.state, schema);
    if (model.document) {
      if (model.repaired) {
        const { count, state, stateVector } = model.repaired;
        repaired = count;
        await db.update(docState).set({ state, stateVector, updatedAt: sql`clock_timestamp()` })
          .where(and(eq(docState.knowledgeBaseId, scope.knowledgeBaseId), eq(docState.pageId, scope.pageId)));
      }
      signal?.throwIfAborted();
      const projection = projectBlocks(model.document, await readPageTitlePath(db, scope));
      drafts = [...projection.drafts];
      skipped = projection.skipped;
    }
  }
  signal?.throwIfAborted();
  const existing = await db.select({
    blockId: blockIndex.blockId, blockType: blockIndex.blockType, contentHash: blockIndex.contentHash, titlePath: blockIndex.titlePath,
  }).from(blockIndex).where(and(eq(blockIndex.knowledgeBaseId, scope.knowledgeBaseId), eq(blockIndex.pageId, scope.pageId)));
  const current = new Map(existing.map((row) => [row.blockId, row]));
  const desired = new Set(drafts.map((draft) => draft.blockId));
  const insert = drafts.filter((draft) => !current.has(draft.blockId));
  const update = drafts.filter((draft) => {
    const row = current.get(draft.blockId);
    return row !== undefined && (row.contentHash !== draft.contentHash || row.blockType !== draft.blockType || (row.titlePath ?? null) !== draft.titlePath);
  });
  const remove = existing.flatMap((row) => (desired.has(row.blockId) ? [] : [row.blockId]));
  if (insert.length || update.length || remove.length) {
    await withPermissionIndexWrite(db, scope, async (projection) => {
      if (remove.length) await db.delete(blockIndex).where(and(
        eq(blockIndex.knowledgeBaseId, scope.knowledgeBaseId), eq(blockIndex.pageId, scope.pageId), inArray(blockIndex.blockId, remove)));
      for (let offset = 0; offset < insert.length; offset += writeBatchSize) {
        await db.insert(blockIndex).values(insert.slice(offset, offset + writeBatchSize).map((draft) => ({
          knowledgeBaseId: scope.knowledgeBaseId, pageId: scope.pageId, ...draft,
          principals: projection.principals, aclRevision: projection.aclRevision,
        }))).onConflictDoNothing();
      }
      for (const draft of update) {
        await db.update(blockIndex).set({
          blockType: draft.blockType, contentMd: draft.contentMd, contentHash: draft.contentHash, titlePath: draft.titlePath, updatedAt: sql`clock_timestamp()`,
        }).where(and(
          eq(blockIndex.knowledgeBaseId, scope.knowledgeBaseId), eq(blockIndex.pageId, scope.pageId), eq(blockIndex.blockId, draft.blockId)));
      }
    });
  }
  if (repaired) await refreshPageBacklinks(db, scope, signal);
  return { inserted: insert.length, updated: update.length, deleted: remove.length, repaired, skipped };
}

/** H01 的 doc.changed 消费者：正文每次权威持久化后重算该页块索引。 */
export function createBlockIndexConsumer(pool: Pool): KnowledgeConsumer {
  return {
    name: 'index_page_blocks',
    topic: 'doc.changed',
    async handle(event, context) {
      if (event.topic !== 'doc.changed') throw new TypeError('Unexpected event topic');
      await withKnowledgeBase(pool, event.knowledgeBaseId, (db) =>
        refreshPageBlockIndex(db, { knowledgeBaseId: event.knowledgeBaseId, pageId: event.pageId }, context.signal));
    },
  };
}

/** 测试与验收脚本使用的行级观察口；生产检索走 H03 的权限过滤查询。 */
export async function readPageBlockIndexRows(db: ResourceTransaction, scope: PageScope) {
  if (!pageScopeSchema.safeParse(scope).success) throw new TypeError('Invalid page scope');
  return db.select({
    blockId: blockIndex.blockId, blockType: blockIndex.blockType, contentMd: blockIndex.contentMd,
    contentHash: blockIndex.contentHash, titlePath: blockIndex.titlePath, principals: blockIndex.principals,
    aclRevision: blockIndex.aclRevision, rowId: blockIndex.id,
  }).from(blockIndex)
    .where(and(eq(blockIndex.knowledgeBaseId, scope.knowledgeBaseId), eq(blockIndex.pageId, scope.pageId)))
    .orderBy(asc(blockIndex.blockId));
}
