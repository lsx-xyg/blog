/**
 * 低代码自定义资源 · 记录 API（集合，按资源 key 定位）
 * GET  /api/admin/custom-resources/[key]/records - 记录列表
 * POST /api/admin/custom-resources/[key]/records - 新建记录（按资源字段动态校验）
 */
import { z } from 'zod';
import { AppError, defineRoute } from '@/lib/api/server';
import { buildRecordSchema } from '@/lib/custom-crud/shared';
import { createRecord, getResourceByKey, listRecords } from '@/lib/custom-crud/server';

const paramsSchema = z.object({ key: z.string().min(1) });

/** 按资源 key 取资源定义；不存在 → 404（与后台 404 伪装口径一致） */
async function requireResource(key: string) {
  const resource = await getResourceByKey(key);
  if (!resource) throw AppError.notFound('资源不存在');
  return resource;
}

export const GET = defineRoute({
  auth: 'admin',
  audit: 'record.list',
  params: paramsSchema,
  handler: async ({ params }) => {
    const resource = await requireResource(params.key);
    return { items: await listRecords(resource.id) };
  },
});

export const POST = defineRoute({
  auth: 'admin',
  audit: 'record.create',
  params: paramsSchema,
  body: z.record(z.string(), z.unknown()),
  handler: async ({ params, body }) => {
    const resource = await requireResource(params.key);
    // 动态校验：字段元数据 → zod（strip 未知键，防越权写任意 JSON）
    const parsed = buildRecordSchema(resource.fields).safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), [issue.message]]),
        ),
      );
    }
    return { item: await createRecord(resource.id, parsed.data) };
  },
});
