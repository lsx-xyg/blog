/**
 * 敏感配置查看审计日志
 *
 * 职责：将「谁、何时、查看了哪个敏感字段」落库。
 * 与备份审计（lib/backup/server/audit.ts）保持一致：审计失败不影响主流程，只记错误。
 */
import { db } from '@/db';
import { secretRevealLogs } from '@/db/schema';
import { extractClientIp } from './client-ip';

/**
 * 记录一次敏感配置查看审计。
 *
 * @param userEmail 操作人邮箱（敏感查看必须登录）
 * @param fieldKey 查看的字段白名单 key（如 storage.github.token）
 * @param request 当前请求，用于采集 IP 与 User-Agent
 */
export async function logSecretReveal(
  userEmail: string,
  fieldKey: string,
  request: Request,
): Promise<void> {
  const ipAddress = extractClientIp(request.headers);
  const userAgent = request.headers.get('user-agent') || null;

  try {
    await db.insert(secretRevealLogs).values({
      userEmail,
      fieldKey,
      ipAddress,
      userAgent,
    });
  } catch (e) {
    // 审计失败不影响查看主流程，只记录错误
    console.error('[settings] 记录敏感配置查看审计失败：', e);
  }
}
