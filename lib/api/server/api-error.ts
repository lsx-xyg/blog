/**
 * 通用 API 错误响应壳：status → 稳定错误码。
 *
 * 原先放在 `lib/admin/server/api.ts`，但公开路由（如 `/api/posts/[slug]/views`）
 * 同样需要，故上提到通用的 `lib/api/server`；admin 侧保留 re-export 兼容旧导入。
 */
import { NextResponse } from 'next/server';
import { AppError, ErrorCode, type ErrorBody } from './app-error';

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
 * 统一错误响应。
 *
 * 响应体 `{ error, code }`：
 * - `error` 是给人看的中文文案（既有前端全部读这个字段，保持不变）
 * - `code` 是稳定机器码，前端按它分支、日志按它聚合
 */
export function apiError(message: string, status: number): NextResponse<ErrorBody> {
  return NextResponse.json({ error: message, code: codeForStatus(status) }, { status });
}

/**
 * 未知异常 → 统一错误响应。
 *
 * 只有两条出路，不存在「把 error.message 透出去」的第三条：
 * - `AppError`（含服务层主动抛的配置类错误）：按其自身 code/status 与安全文案透传
 * - 其余一律 500 + `fallbackMessage`，原始异常（可能含 SQL、路径、凭证片段）只进服务端日志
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
