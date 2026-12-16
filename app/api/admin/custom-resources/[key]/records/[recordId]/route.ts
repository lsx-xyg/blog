/**
 * 低代码自定义资源 · 记录 API（单条）
 * PUT    /api/admin/custom-resources/[key]/records/[recordId] - 更新记录（动态校验）
 * DELETE /api/admin/custom-resources/[key]/records/[recordId] - 删除记录
 */
import { z } from 'zod';
import { AppError, defineRoute } from '@/lib/api/server';
import { buildRecordSchema } from '@/lib/custom-crud/shared';
import { deleteRecord, getResourceByKey, updateRecord } from '@/lib/custom-crud/server';

const paramsSchema = z.object({ key: z.string().min(1), recordId: z.string().min(1) });

async function requireResource(key: string) {
  const resource = await getResourceByKey(key);
  if (!resource) throw AppError.notFound('资源不存在');
  return resource;
}

export const PUT = defineRoute({
  auth: 'admin',
  audit: 'record.update',
  params: paramsSchema,
  body: z.record(z.string(), z.unknown()),
  handler: async ({ params, body }) => {
    const resource = await requireResource(params.key);
    const parsed = buildRecordSchema(resource.fields).safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), [issue.message]]),
        ),
      );
    }
    return { item: await updateRecord(resource.id, params.recordId, parsed.data) };
  },
});

export const DELETE = defineRoute({
  auth: 'admin',
  audit: 'record.delete',
  params: paramsSchema,
  handler: async ({ params }) => {
    const resource = await requireResource(params.key);
    await deleteRecord(resource.id, params.recordId);
    return { success: true };
  },
});
