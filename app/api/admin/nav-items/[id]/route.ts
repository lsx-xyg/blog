/**
 * 导航管理 API（单条）
 * PUT    /api/admin/nav-items/[id] - 更新导航项
 * DELETE /api/admin/nav-items/[id] - 删除导航项
 */
import { createItemRoutes } from '@/lib/crud/server';
import { navItemUpdateSchema } from '@/lib/nav/shared';
import { deleteNavItem, updateNavItem } from '@/lib/nav/server';

export const { PUT, DELETE } = createItemRoutes({
  audit: 'nav',
  update: {
    schema: navItemUpdateSchema,
    run: async (id, data) => {
      const item = await updateNavItem(id, data);
      return item ? { item } : null;
    },
    notFoundMessage: '导航项不存在',
  },
  remove: async (id) => {
    await deleteNavItem(id);
    return { success: true };
  },
});
