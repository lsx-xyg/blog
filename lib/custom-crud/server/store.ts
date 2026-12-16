/**
 * 低代码自定义资源 · 数据访问层（custom_resources / custom_records 表）
 *
 * 资源定义与记录的读写；记录校验由 API 层用 buildRecordSchema(fields) 动态生成，
 * store 只负责持久化。删除资源级联删记录（FK ON DELETE CASCADE）。
 */
import { and, desc, eq } from 'drizzle-orm';
import { AppError } from '@/lib/api/server/app-error';
import { db } from '@/db';
import { customRecords, customResources } from '@/db/schema';
import type { FieldDef, RecordData, ResourceDef } from '../shared';

/** 资源视图（fields 经 JSONB 读出后按契约结构透传） */
export interface CustomResourceView extends ResourceDef {
  id: string;
  description?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

function toResourceView(row: typeof customResources.$inferSelect): CustomResourceView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description ?? undefined,
    fields: row.fields as FieldDef[],
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toRecordView(row: typeof customRecords.$inferSelect) {
  return {
    id: row.id,
    data: row.data as RecordData,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/* ---------- 资源定义 ---------- */

export async function listResources(): Promise<CustomResourceView[]> {
  const rows = await db.select().from(customResources).orderBy(desc(customResources.createdAt));
  return rows.map(toResourceView);
}

export async function getResourceByKey(key: string): Promise<CustomResourceView | null> {
  const [row] = await db.select().from(customResources).where(eq(customResources.key, key));
  return row ? toResourceView(row) : null;
}

export async function createResource(def: ResourceDef): Promise<CustomResourceView> {
  const existing = await getResourceByKey(def.key);
  if (existing) throw AppError.conflict(`资源 key「${def.key}」已存在`);
  const [row] = await db
    .insert(customResources)
    .values({
      key: def.key,
      name: def.name,
      description: def.description ?? null,
      fields: def.fields,
    })
    .returning();
  return toResourceView(row);
}

export async function updateResource(
  key: string,
  patch: { name: string; description?: string; fields: FieldDef[] },
): Promise<CustomResourceView> {
  const [row] = await db
    .update(customResources)
    .set({
      name: patch.name,
      description: patch.description ?? null,
      fields: patch.fields,
      updatedAt: new Date(),
    })
    .where(eq(customResources.key, key))
    .returning();
  if (!row) throw AppError.notFound('资源不存在');
  return toResourceView(row);
}

export async function deleteResource(key: string): Promise<void> {
  const result = await db
    .delete(customResources)
    .where(eq(customResources.key, key))
    .returning({ id: customResources.id });
  if (result.length === 0) throw AppError.notFound('资源不存在');
}

/* ---------- 记录（data 由 API 层按资源字段动态校验后传入） ---------- */

export async function listRecords(resourceId: string) {
  const rows = await db
    .select()
    .from(customRecords)
    .where(eq(customRecords.resourceId, resourceId))
    .orderBy(desc(customRecords.createdAt));
  return rows.map(toRecordView);
}

export async function createRecord(resourceId: string, data: RecordData) {
  const [row] = await db.insert(customRecords).values({ resourceId, data }).returning();
  return toRecordView(row);
}

export async function updateRecord(resourceId: string, recordId: string, data: RecordData) {
  // resourceId 一并进 WHERE，防止跨资源改写他人记录
  const [row] = await db
    .update(customRecords)
    .set({ data, updatedAt: new Date() })
    .where(and(eq(customRecords.id, recordId), eq(customRecords.resourceId, resourceId)))
    .returning();
  if (!row) throw AppError.notFound('记录不存在');
  return toRecordView(row);
}

export async function deleteRecord(resourceId: string, recordId: string): Promise<void> {
  const result = await db
    .delete(customRecords)
    .where(and(eq(customRecords.id, recordId), eq(customRecords.resourceId, resourceId)))
    .returning({ id: customRecords.id });
  if (result.length === 0) throw AppError.notFound('记录不存在');
}
