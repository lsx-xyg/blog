/**
 * 引导步骤失效监控 · 共享契约与聚合纯函数（#29）
 *
 * 职责：
 * 1. report-miss 请求体的 zod 契约（路由与测试共用，消除手写 typeof 校验）
 * 2. MissRow 面板展示类型（前后端共用，消除 route / panel 各写一份）
 * 3. aggregateMissRows 聚合纯函数（按 guideKey+stepId 合并，修正跨页面/跨选择器拆行）
 *
 * 依赖方向：zero DOM / zero DB，前后端与 vitest 均可直接引入。
 */
import { z } from 'zod';

/** report-miss 请求体：必填三项 + 可选 source/page（缺省兜底，兼容旧前端） */
export const missReportSchema = z.object({
  guideKey: z.string().trim().min(1, 'guideKey 必填'),
  stepId: z.string().trim().min(1, 'stepId 必填'),
  selector: z.string().trim().min(1, 'selector 必填'),
  source: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || 'unknown'),
  page: z
    .string()
    .optional()
    .transform((v) => v ?? ''),
});

/** 面板展示行（前端契约：lastMissAt 为 JSON 序列化后的 ISO 字符串） */
export interface MissRow {
  guideKey: string;
  stepId: string;
  selector: string;
  selectorSource: string;
  count: number;
  lastMissAt: string | null;
}

/** DB 按 guideKey+stepId+selector+selectorSource 分组后的输入行 */
export interface MissGroupRow {
  guideKey: string;
  stepId: string;
  selector: string;
  selectorSource: string;
  count: number;
  lastMissAt: Date;
}

/**
 * 把「按 guideKey+stepId+selector+selectorSource 分组」的 DB 行合并为
 * 「按 guideKey+stepId 聚合」的面板行（issue #29 验收口径）。
 *
 * 同一引导步骤因选择器变更 / 跨页面会产生多行，这里合并为一行：
 * - count：各分组求和
 * - selector / selectorSource / lastMissAt：取最近一次失效的分组（诊断价值最高）
 *
 * 结果按 lastMissAt 降序，最近的失效排在最前。
 */
export function aggregateMissRows(rows: MissGroupRow[]): MissRow[] {
  const byStep = new Map<string, MissRow & { ts: number }>();

  for (const row of rows) {
    const key = `${row.guideKey}\u0000${row.stepId}`;
    const ts = row.lastMissAt.getTime();
    const prev = byStep.get(key);

    if (!prev) {
      byStep.set(key, {
        guideKey: row.guideKey,
        stepId: row.stepId,
        selector: row.selector,
        selectorSource: row.selectorSource,
        count: row.count,
        lastMissAt: row.lastMissAt.toISOString(),
        ts,
      });
      continue;
    }

    prev.count += row.count;
    if (ts > prev.ts) {
      prev.selector = row.selector;
      prev.selectorSource = row.selectorSource;
      prev.lastMissAt = row.lastMissAt.toISOString();
      prev.ts = ts;
    }
  }

  return Array.from(byStep.values())
    .sort((a, b) => b.ts - a.ts)
    .map((m) => ({
      guideKey: m.guideKey,
      stepId: m.stepId,
      selector: m.selector,
      selectorSource: m.selectorSource,
      count: m.count,
      lastMissAt: m.lastMissAt,
    }));
}
