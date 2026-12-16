/**
 * 导航排序 API
 * POST /api/admin/nav-items/reorder - body: { ids: string[] }，按数组顺序重排 sortOrder
 */
import { defineRoute } from '@/lib/api/server';
import { navReorderSchema } from '@/lib/nav/shared';
import { reorderNavItems } from '@/lib/nav/server';

export const POST = defineRoute({
  auth: 'admin',
  audit: 'nav.reorder',
  body: navReorderSchema,
  handler: async ({ body }) => {
    await reorderNavItems(body.ids);
    return { success: true };
  },
});
