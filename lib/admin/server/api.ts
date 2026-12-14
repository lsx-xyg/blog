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

/** ErrorCode → HTTP status（仅用于 apiErrorFrom 的 options.code 分支） */
const STATUS_BY_CODE: Partial<Record<ErrorCode, number>> = {
  [ErrorCode.BAD_REQUEST]: 400,
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.CONFLICT]: 409,
  [ErrorCode.VALIDATION_FAILED]: 422,
  [ErrorCode.INTERNAL]: 500,
};

/**
 * 未知异常 → 统一错误响应。
 *
 * - `AppError`：按其自身 code/status 透传
 * - 已知业务错误（如存储驱动抛出的配置类异常）：传 `code` 指定语义，文案用 `message`
 * - 其余一律 500 + 固定安全文案，原始异常（可能含 SQL、路径、凭证片段）只进服务端日志
 */
export function apiErrorFrom(
  error: unknown,
  fallbackMessage = '操作失败',
  logLabel?: string,
  options?: { message?: string; code?: ErrorCode },
): NextResponse {
  if (error instanceof AppError) return error.toResponse();
  if (options?.code) {
    console.error(logLabel ?? fallbackMessage, error);
    const status = STATUS_BY_CODE[options.code] ?? 500;
    return apiError(options.message ?? fallbackMessage, status);
  }
  console.error(logLabel ?? fallbackMessage, error);
  return apiError(fallbackMessage, 500);
}

/**
 * 管理员鉴权守卫（与 `lib/auth/server` 的 `requireAdmin(req)` 同语义）。
 *
 * 未登录 / 非管理员一律 **404 伪装**（SPEC §6，防后台接口探测），响应形态与
 * `defineRoute` 的 `auth: 'admin'` 完全一致：`{ error: 'Not Found', code: 'NOT_FOUND' }`。
 * 此前这里返回 401，等于主动告诉扫描者「这里有个后台 API，只是你没登录」。
 *
 * @returns 通过时返回 null；未通过时返回可直接 return 的 404 响应
 */
export async function requireAdmin(): Promise<NextResponse | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return AppError.notFound().toResponse();
  }
  return null;
}
