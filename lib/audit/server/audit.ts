/**
 * 管理操作审计（admin_audit_logs）
 *
 * 写入方：defineRoute 的 `audit` 选项（环绕 handler，成功/失败各记一条）。
 * 读取方：后台「操作审计」只读页（GET /api/admin/audit-logs）。
 * 只记录动作/路径/结果，不落请求体，避免敏感信息进日志。
 */
import { desc } from 'drizzle-orm';
import { db } from '@/db';
import { adminAuditLogs, type AdminAuditLog } from '@/db/schema';

export interface AdminAuditInput {
  actorId?: string | null;
  /** 动作名，如 nav.create / nav.update / nav.delete */
  action: string;
  method: string;
  path: string;
  status: number;
}

/** 写一条审计记录；失败只打日志不抛出（审计不能拖垮主流程） */
export async function recordAdminAudit(input: AdminAuditInput): Promise<void> {
  try {
    await db.insert(adminAuditLogs).values({
      actorId: input.actorId ?? null,
      action: input.action,
      method: input.method,
      path: input.path,
      status: input.status,
    });
  } catch (error) {
    console.error('[audit] 写审计日志失败：', error);
  }
}

export const AUDIT_LOG_DEFAULT_LIMIT = 100;
export const AUDIT_LOG_MAX_LIMIT = 500;

/** 最近的审计记录（时间倒序） */
export async function listAdminAuditLogs(
  options: { limit?: number } = {},
): Promise<AdminAuditLog[]> {
  const limit = Math.min(
    Math.max(options.limit ?? AUDIT_LOG_DEFAULT_LIMIT, 1),
    AUDIT_LOG_MAX_LIMIT,
  );
  return db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(limit);
}
