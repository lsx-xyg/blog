/**
 * 低代码自定义资源 API（单条，按 key 定位）
 * PUT    /api/admin/custom-resources/[key] - 更新资源定义（key 不可改）
 * DELETE /api/admin/custom-resources/[key] - 删除资源（级联删除全部记录）
 */
import { z } from 'zod';
import { defineRoute } from '@/lib/api/server';
import { resourceUpdateSchema } from '@/lib/custom-crud/shared';
import { deleteResource, updateResource } from '@/lib/custom-crud/server';

const paramsSchema = z.object({ key: z.string().min(1) });

export const PUT = defineRoute({
  auth: 'admin',
  audit: 'resource.update',
  params: paramsSchema,
  body: resourceUpdateSchema,
  handler: async ({ params, body }) => ({
    item: await updateResource(params.key, body),
  }),
});

export const DELETE = defineRoute({
  auth: 'admin',
  audit: 'resource.delete',
  params: paramsSchema,
  handler: async ({ params }) => {
    await deleteResource(params.key);
    return { success: true };
  },
});
