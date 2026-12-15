import { db } from '@/db';
import { guideStepEvents } from '@/db/schema';
import { defineRoute } from '@/lib/api/server';
import { missReportSchema } from '@/lib/guides/shared/miss-aggregate';

/**
 * 引导步骤定位失败上报 API（guide_step_events 表，#29 失效监控）
 *
 * POST /api/admin/guides/report-miss
 * 运行时 pickStepSelector / waitForElement 未命中时上报，后台按 guideKey+stepId 聚合展示。
 * 前端已做节流（同步骤 5 分钟内不重复上报）。
 */
export const POST = defineRoute({
  auth: 'admin',
  body: missReportSchema,
  handler: async ({ body }) => {
    await db.insert(guideStepEvents).values({
      guideKey: body.guideKey,
      stepId: body.stepId,
      selector: body.selector,
      selectorSource: body.source,
      page: body.page.trim(),
    });
    return { ok: true };
  },
});
