/**
 * 导航管理 API（nav_items 表）
 * GET  /api/admin/nav-items - 全部导航项（含隐藏，按 sortOrder 升序）
 * POST /api/admin/nav-items - 新建导航项
 *
 * 使用 CRUD 脚手架（createCollectionRoutes）：鉴权 / zod 校验 / 审计由框架收口。
 */
import { createCollectionRoutes } from '@/lib/crud/server';
import { navItemCreateSchema } from '@/lib/nav/shared';
import { createNavItem, listNavItems } from '@/lib/nav/server';

export const { GET, POST } = createCollectionRoutes({
  audit: 'nav',
  list: async () => ({ items: await listNavItems() }),
  create: {
    schema: navItemCreateSchema,
    run: async (data) => ({ item: await createNavItem(data) }),
  },
});
