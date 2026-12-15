import { db } from '@/db';
import { guideStepEvents } from '@/db/schema';
import { count, desc, max } from 'drizzle-orm';
import { defineRoute } from '@/lib/api/server';
import { aggregateMissRows } from '@/lib/guides/shared/miss-aggregate';

/**
 * 引导步骤失效汇总 API（#29 失效监控）
 *
 * GET  /api/admin/guides/misses  按 guideKey+stepId 聚合，返回失效次数与最后失效时间
 * DELETE /api/admin/guides/misses 清空全部失效记录（处置后清理）
 *
 * SQL 先按 guideKey+stepId+selector+selectorSource 分组压缩行数，
 * 再由 aggregateMissRows 纯函数按 guideKey+stepId 二次合并，避免跨页面/选择器拆行。
 */
export const GET = defineRoute({
  auth: 'admin',
  handler: async () => {
    const rows = await db
      .select({
        guideKey: guideStepEvents.guideKey,
        stepId: guideStepEvents.stepId,
        selector: guideStepEvents.selector,
        selectorSource: guideStepEvents.selectorSource,
        count: count(),
        lastMissAt: max(guideStepEvents.createdAt),
      })
      .from(guideStepEvents)
      .groupBy(
        guideStepEvents.guideKey,
        guideStepEvents.stepId,
        guideStepEvents.selector,
        guideStepEvents.selectorSource,
      )
      .orderBy(desc(max(guideStepEvents.createdAt)))
      .limit(200);

    const misses = aggregateMissRows(
      rows.flatMap((r) =>
        r.lastMissAt
          ? [
              {
                guideKey: r.guideKey,
                stepId: r.stepId,
                selector: r.selector,
                selectorSource: r.selectorSource,
                count: r.count,
                lastMissAt: r.lastMissAt,
              },
            ]
          : [],
      ),
    );

    return { misses };
  },
});

export const DELETE = defineRoute({
  auth: 'admin',
  handler: async () => {
    await db.delete(guideStepEvents);
    return { ok: true };
  },
});
