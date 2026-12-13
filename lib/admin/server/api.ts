/**
 * 后台 API 公共壳：鉴权 + 统一错误响应。
 *
 * 目标：让每个 route.ts 只写「业务」，样板（鉴权、错误包装）收敛在这一处。
 */
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth/server';
import { isAdminUser } from '@/lib/shared';
import { AppError, ErrorCode, type ErrorBody } from '@/lib/api/server/app-error';

/** status → 稳定错误码（前端可据此分支，不必匹配中文文案） */
const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHORIZED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  422: ErrorCode.VALIDATION_FAILED,
};

function codeForStatus(status: number): ErrorCode {
  if (status >= 500) return ErrorCode.INTERNAL;
  return CODE_BY_STATUS[status] ?? ErrorCode.BAD_REQUEST;
}

/**
 * 统一错误响应（所有后台 API 同构）。
 *
 * 响应体 `{ error, code }`：
 * - `error` 是给人看的中文文案（既有前端全部读这个字段，保持不变）
 * - `code` 是稳定机器码，前端按它分支、日志按它聚合
 */
export function apiError(message: string, status: number): NextResponse<ErrorBody> {
  return NextResponse.json({ error: message, code: codeForStatus(status) }, { status });
}

/**
 * 未知异常 → 统一 500 响应。
 *
 * 5xx 只返回固定安全文案：原始异常（可能含 SQL、路径、凭证片段）仅进服务端日志，
 * 绝不序列化给客户端。已知 AppError 按其自身 code/status 透传。
 */
export function apiErrorFrom(
  error: unknown,
  fallbackMessage = '操作失败',
  logLabel?: string,
): NextResponse {
  if (error instanceof AppError) return error.toResponse();
  console.error(logLabel ?? fallbackMessage, error);
  return apiError(fallbackMessage, 500);
}

/**
 * 管理员鉴权守卫。
 * @returns 通过时返回 null；未通过时返回可直接 return 的 401 响应
 */
export async function requireAdmin(): Promise<NextResponse | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return apiError('未授权', 401);
  }
  return null;
}
