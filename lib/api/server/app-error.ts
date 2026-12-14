/**
 * AppError —— 轻量统一错误模型（零依赖）
 *
 * 把散落在 55 个 API 路由里的错误响应收敛为稳定结构：
 *   { error: 面向客户端的安全文案, code: 稳定机器码, fieldErrors?: 字段错误 }
 *
 * 设计原则：
 * - code 是稳定契约（前端可据其分支），message 是可读文案，两者分离。
 * - 5xx 的原始异常只放进 cause 供服务端日志使用，绝不序列化给客户端（防信息泄漏）。
 * - 不引入复杂继承体系；常用错误用静态工厂构造。
 * - 与 defineRoute 集成：handler 抛 AppError 按 code/status 响应，未知异常转 internal()。
 */
import { NextResponse } from 'next/server';

/** 稳定错误码（前端可据此分支处理） */
export const ErrorCode = {
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  INTERNAL: 'INTERNAL',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** 统一错误响应体 */
export interface ErrorBody {
  error: string;
  /** 稳定错误码；绝大多数为 ErrorCode 枚举，少数接口带业务码（如 NO_PASSWORD） */
  code: ErrorCode | (string & {});
  fieldErrors?: Record<string, string[]>;
}

export interface AppErrorOptions {
  /** 字段级校验错误（zod flatten 结果） */
  fieldErrors?: Record<string, string[]>;
  /** 原始异常，仅用于服务端日志，不进入响应体 */
  cause?: unknown;
}

export class AppError extends Error {
  /** 错误码是稳定契约；默认取 ErrorCode 枚举，少数接口可带「业务码」（如 NO_PASSWORD 需前端分支） */
  readonly code: ErrorCode | (string & {});
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    code: ErrorCode | (string & {}),
    status: number,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.fieldErrors = options.fieldErrors;
  }

  /** 序列化为对外的安全响应体（不含 cause） */
  toBody(): ErrorBody {
    return this.fieldErrors
      ? { error: this.message, code: this.code, fieldErrors: this.fieldErrors }
      : { error: this.message, code: this.code };
  }

  /** 生成 NextResponse */
  toResponse(): NextResponse<ErrorBody> {
    return NextResponse.json(this.toBody(), { status: this.status });
  }

  /** 请求参数不合法（400） */
  static badRequest(message = '请求参数无效', options?: AppErrorOptions): AppError {
    return new AppError(ErrorCode.BAD_REQUEST, 400, message, options);
  }

  /** zod 等校验失败（400，带字段错误） */
  static validation(fieldErrors: Record<string, string[]>, message = '参数校验失败'): AppError {
    return new AppError(ErrorCode.VALIDATION_FAILED, 400, message, { fieldErrors });
  }

  /** 未登录（401） */
  static unauthorized(message = '未登录'): AppError {
    return new AppError(ErrorCode.UNAUTHORIZED, 401, message);
  }

  /** 已登录但无权限（403） */
  static forbidden(message = '无权限'): AppError {
    return new AppError(ErrorCode.FORBIDDEN, 403, message);
  }

  /** 资源不存在（404；也用于后台 404 伪装防探测） */
  static notFound(message = 'Not Found'): AppError {
    return new AppError(ErrorCode.NOT_FOUND, 404, message);
  }

  /** 资源冲突（409） */
  static conflict(message = '资源冲突'): AppError {
    return new AppError(ErrorCode.CONFLICT, 409, message);
  }

  /**
   * 服务器内部错误（500）。
   * message 必须是固定安全文案；原始异常放入 cause 仅供日志，不会出现在响应体。
   */
  static internal(message = '服务器内部错误', cause?: unknown): AppError {
    return new AppError(ErrorCode.INTERNAL, 500, message, { cause });
  }

  /**
   * 带自定义业务码的错误（需前端按 code 分支的场景，如 NO_PASSWORD）。
   * 仅在确实需要前端识别时使用，普通错误请用上面的语义化工厂。
   */
  static withCode(code: string, status: number, message: string): AppError {
    return new AppError(code, status, message);
  }
}

/** HTTP 状态 → 错误码的兜底映射（供 routeError 兼容层使用） */
function statusToCode(status: number): ErrorCode {
  if (status >= 500) return ErrorCode.INTERNAL;
  switch (status) {
    case 400:
      return ErrorCode.BAD_REQUEST;
    case 401:
      return ErrorCode.UNAUTHORIZED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT;
    default:
      return ErrorCode.INTERNAL;
  }
}

/**
 * 把任意异常归一化为 AppError 响应。
 * - AppError 原样响应（保留其 code/status/安全文案）。
 * - 其他异常一律转 internal(500)，原始异常进 cause 不泄漏。
 */
export function toErrorResponse(
  error: unknown,
  fallbackMessage = '服务器内部错误',
): NextResponse<ErrorBody> {
  const appError = error instanceof AppError ? error : AppError.internal(fallbackMessage, error);
  return appError.toResponse();
}

/** 兼容层：按旧签名构造错误响应，内部统一走 AppError（响应体新增 code 字段） */
export function errorResponse(
  error: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): NextResponse<ErrorBody> {
  return new AppError(statusToCode(status), status, error, { fieldErrors }).toResponse();
}
