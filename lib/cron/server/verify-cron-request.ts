/**
 * Cron 接口统一鉴权（P1 安全加固）
 *
 * 背景：两个 cron 路由各自实现鉴权，行为不一致——
 * - backup：同时接受 header 与 query
 * - publish-scheduled：只接受 header（与注释声称的「header 或 query」不符）
 * 且使用普通 `===` 比较密钥，存在时序侧信道（timing attack）风险。
 *
 * 本模块提供唯一入口：
 * - 统一从 header（x-cron-secret）或 query（secret）提取密钥
 * - 用 SHA-256 + timingSafeEqual 做恒定时间比较，避免逐字节比较泄露信息
 * - 区分「未配置密钥」（403）与「校验失败」（401）两种拒绝原因
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { getCronSettings } from '@/lib/settings/server';

export type CronAuthResult = { ok: true } | { ok: false; status: 403 | 401; error: string };

/**
 * 恒定时间比较两段字符串。
 * 先各自做 SHA-256 得到等长摘要，再交给 timingSafeEqual，
 * 这样连「长度不同」都不会造成可观测的提前返回。
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a, 'utf8').digest();
  const hashB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * 从请求中提取 cron 密钥：请求头优先，其次 query 参数。
 * 抽成纯函数便于单测。
 */
export function extractCronSecret(request: Request): string | null {
  const headerSecret = request.headers.get('x-cron-secret');
  if (headerSecret) return headerSecret;
  const querySecret = new URL(request.url).searchParams.get('secret');
  return querySecret || null;
}

/** 校验 cron 请求的密钥，返回统一的结果对象 */
export async function verifyCronRequest(request: Request): Promise<CronAuthResult> {
  const { secret: expected } = await getCronSettings();
  if (!expected) {
    return { ok: false, status: 403, error: 'CRON_SECRET 未配置' };
  }

  const provided = extractCronSecret(request);
  if (!provided || !constantTimeEqual(provided, expected)) {
    return { ok: false, status: 401, error: '密钥验证失败' };
  }

  return { ok: true };
}
