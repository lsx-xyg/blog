/**
 * 低代码自定义资源 API（集合）
 * GET  /api/admin/custom-resources - 资源列表
 * POST /api/admin/custom-resources - 新建资源（在线建表：定义名称 + 字段元数据）
 */
import { createCollectionRoutes } from '@/lib/crud/server';
import { resourceDefSchema } from '@/lib/custom-crud/shared';
import { createResource, listResources } from '@/lib/custom-crud/server';

export const { GET, POST } = createCollectionRoutes({
  audit: 'resource',
  list: async () => ({ items: await listResources() }),
  create: {
    schema: resourceDefSchema,
    run: async (data) => ({ item: await createResource(data) }),
  },
});
