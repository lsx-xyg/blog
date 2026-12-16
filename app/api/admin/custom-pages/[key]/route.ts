/**
 * 可视化页面设计器 API（单条，按 key 定位）
 * PUT    /api/admin/custom-pages/[key] - 更新页面（key 不可改；enabled 启停）
 * DELETE /api/admin/custom-pages/[key] - 删除页面
 */
import { z } from 'zod';
import { defineRoute } from '@/lib/api/server';
import { pageUpdateSchema } from '@/lib/page-designer/shared';
import { deletePage, updatePage } from '@/lib/page-designer/server';

const paramsSchema = z.object({ key: z.string().min(1) });

/** 启停开关走同一 PUT，enabled 可选（编辑器保存时不传） */
export const PUT = defineRoute({
  auth: 'admin',
  audit: 'page.update',
  params: paramsSchema,
  body: pageUpdateSchema.extend({ enabled: z.boolean().optional() }),
  handler: async ({ params, body }) => ({
    item: await updatePage(params.key, body),
  }),
});

export const DELETE = defineRoute({
  auth: 'admin',
  audit: 'page.delete',
  params: paramsSchema,
  handler: async ({ params }) => {
    await deletePage(params.key);
    return { success: true };
  },
});
