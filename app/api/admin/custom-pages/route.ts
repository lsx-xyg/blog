/**
 * 可视化页面设计器 API（集合）
 * GET  /api/admin/custom-pages - 页面列表
 * POST /api/admin/custom-pages - 新建页面（名称 + key + PageConfig）
 */
import { createCollectionRoutes } from '@/lib/crud/server';
import { pageCreateSchema } from '@/lib/page-designer/shared';
import { createPage, listPages } from '@/lib/page-designer/server';

export const { GET, POST } = createCollectionRoutes({
  audit: 'page',
  list: async () => ({ items: await listPages() }),
  create: {
    schema: pageCreateSchema,
    run: async (data) => ({ item: await createPage(data) }),
  },
});
