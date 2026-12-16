/**
 * 可视化页面设计器 · 数据访问层（custom_pages 表）
 *
 * 页面配置（PageConfig JSONB）的持久化；config 结构校验由 API 层
 * pageCreateSchema / pageUpdateSchema 完成。删除页面为独立操作（无级联）。
 */
import { desc, eq } from 'drizzle-orm';
import { AppError } from '@/lib/api/server/app-error';
import { db } from '@/db';
import { customPages } from '@/db/schema';
import type { PageConfig } from '../shared';

/** 页面视图（config 经 JSONB 读出后按契约结构透传） */
export interface CustomPageView {
  id: string;
  key: string;
  name: string;
  description?: string;
  config: PageConfig;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

function toPageView(row: typeof customPages.$inferSelect): CustomPageView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description ?? undefined,
    config: row.config as PageConfig,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPages(): Promise<CustomPageView[]> {
  const rows = await db.select().from(customPages).orderBy(desc(customPages.createdAt));
  return rows.map(toPageView);
}

export async function getPageByKey(key: string): Promise<CustomPageView | null> {
  const [row] = await db.select().from(customPages).where(eq(customPages.key, key));
  return row ? toPageView(row) : null;
}

export async function createPage(def: {
  key: string;
  name: string;
  description?: string;
  config: PageConfig;
}): Promise<CustomPageView> {
  const existing = await getPageByKey(def.key);
  if (existing) throw AppError.conflict(`页面 key「${def.key}」已存在`);
  const [row] = await db
    .insert(customPages)
    .values({
      key: def.key,
      name: def.name,
      description: def.description ?? null,
      config: def.config,
    })
    .returning();
  return toPageView(row);
}

export async function updatePage(
  key: string,
  patch: { name: string; description?: string; config: PageConfig; enabled?: boolean },
): Promise<CustomPageView> {
  const [row] = await db
    .update(customPages)
    .set({
      name: patch.name,
      description: patch.description ?? null,
      config: patch.config,
      ...(patch.enabled === undefined ? {} : { enabled: patch.enabled }),
      updatedAt: new Date(),
    })
    .where(eq(customPages.key, key))
    .returning();
  if (!row) throw AppError.notFound('页面不存在');
  return toPageView(row);
}

export async function deletePage(key: string): Promise<void> {
  const result = await db
    .delete(customPages)
    .where(eq(customPages.key, key))
    .returning({ id: customPages.id });
  if (result.length === 0) throw AppError.notFound('页面不存在');
}
