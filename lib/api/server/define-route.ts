/**
 * defineRoute —— 轻量 API 路由框架（高阶函数 + zod，零装饰器）
 *
 * 把 55 个 API 路由里重复的「鉴权 / 入参解析校验 / try-catch / 错误响应」收口到一处：
 *
 *   export const GET = defineRoute({
 *     auth: 'admin',
 *     query: z.object({ withCount: z.coerce.boolean().default(false) }),
 *     handler: async ({ query }) => ({ tags: await listTagsWithCount() }),
 *   });
 *
 * 设计原则：
 * - 复用现有鉴权封装（requireAdmin 的 404 伪装，SPEC §6），不另造一套。
 * - handler 入参类型由 zod schema 自动推导，消灭 `as Xxx` 强转。
 * - handler 返回普通对象 → NextResponse.json；返回 Response → 原样透传（重定向等）。
 * - zod 校验失败 → 400（带 fieldErrors，不泄漏堆栈）；未知异常 → 500（只回通用文案）。
 * - 不引入 TS 装饰器 / DI 容器：与 Next15 路由导出机制冲突，且维护成本过高。
 */
import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { requireAdmin, auth } from '@/lib/auth/server';
import { AppError, errorResponse, toErrorResponse, type ErrorBody } from './app-error';

/** 鉴权级别：admin=管理员（404 伪装）/ session=需登录 / public=公开 */
export type RouteAuth = 'admin' | 'session' | 'public';

/** 统一错误响应体（与 AppError 共用，避免两套结构） */
export type RouteErrorBody = ErrorBody;

type AnySchema = z.ZodType<any, any, any>;
type Infer<T extends AnySchema | undefined> = T extends AnySchema ? z.output<T> : undefined;

export interface DefineRouteOptions<
  Q extends AnySchema | undefined = undefined,
  B extends AnySchema | undefined = undefined,
  P extends AnySchema | undefined = undefined,
> {
  /** 鉴权级别，默认 public */
  auth?: RouteAuth;
  /** 查询参数 schema（从 request.nextUrl.searchParams 解析） */
  query?: Q;
  /** 请求体 schema（从 request.json() 解析） */
  body?: B;
  /** 路径参数 schema（从 Next 传入的 params Promise 解析） */
  params?: P;
  /**
   * 审计动作名（如 nav.create）。配置后环绕 handler 记录一条 admin_audit_logs：
   * 成功记 2xx（Responses 取其 status，普通返回值记 200），抛错记对应状态码。
   * 写入失败只打日志，不影响响应。
   */
  audit?: string;
  /** 业务逻辑，只关心校验后的强类型入参 */
  handler: (ctx: {
    request: Request;
    session: Awaited<ReturnType<typeof requireAdmin>>;
    query: Infer<Q>;
    body: Infer<B>;
    params: Infer<P>;
  }) => Promise<unknown> | unknown;
}

/** 统一错误响应（兼容层，供测试与 handler 主动返回使用；内部统一走 AppError） */
export function routeError(
  error: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): NextResponse<RouteErrorBody> {
  return errorResponse(error, status, fieldErrors);
}

/**
 * Next.js 路由处理器签名（兼容 App Router 的 GET/POST 等导出）。
 *
 * 注意：第二个参数必须保持「非可选」且 params 也非可选。Next15 的路由类型校验
 * （build 时生成到 .next/types/app/**\/route.ts）用
 * `type RouteContext = { params: Promise<SegmentParams> }` 做 `Diff` 约束检查，
 * 一旦写成 `context?` 或 `params?`，推断类型会带上 `| undefined`，
 * 导致 `next build` 报 `Route ... has an invalid "GET" export`。
 * 运行时的可选兼容由下方实现里的默认参数提供，不影响此处的声明签名。
 */
type RouteHandler = (
  request: Request,
  context: { params: Promise<Record<string, string | string[]>> },
) => Promise<Response>;

function parseSearchParams(searchParams: URLSearchParams): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  searchParams.forEach((value, key) => {
    // 同名参数取数组，便于 zod 声明 z.array()
    const existing = result[key];
    if (existing === undefined) result[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else result[key] = [existing, value];
  });
  return result;
}

/**
 * 定义一个 API 路由处理器。
 */
export function defineRoute<
  Q extends AnySchema | undefined = undefined,
  B extends AnySchema | undefined = undefined,
  P extends AnySchema | undefined = undefined,
>(options: DefineRouteOptions<Q, B, P>): RouteHandler {
  const {
    auth: authLevel = 'public',
    query: querySchema,
    body: bodySchema,
    params: paramsSchema,
    audit: auditAction,
    handler,
  } = options;

  return async (request, context = { params: Promise.resolve({}) }) => {
    // 1) 鉴权
    let session: Awaited<ReturnType<typeof requireAdmin>> = null;
    if (authLevel === 'admin') {
      session = await requireAdmin(request);
      if (!session) return AppError.notFound().toResponse(); // 404 伪装，防后台探测
    } else if (authLevel === 'session') {
      const s = await auth.api.getSession({ headers: request.headers });
      if (!s) return AppError.unauthorized().toResponse();
      session = s;
    }
    // public：不查询会话（避免读 cookie/DB 的无谓开销）；session 保持 null

    /** 审计记录（audit 未配置时直接跳过；动态 import 避免无 DATABASE_URL 的测试/构建期加载 db） */
    const writeAudit = async (status: number) => {
      if (!auditAction) return;
      try {
        const { recordAdminAudit } = await import('@/lib/audit/server');
        await recordAdminAudit({
          actorId: session?.user?.id ?? null,
          action: auditAction,
          method: request.method,
          path: new URL(request.url).pathname,
          status,
        });
      } catch (error) {
        console.error('[defineRoute] 审计写入失败：', error);
      }
    };

    // 2) 解析 + 校验入参
    let query: Infer<Q> = undefined as Infer<Q>;
    let body: Infer<B> = undefined as Infer<B>;
    let params: Infer<P> = undefined as Infer<P>;

    try {
      if (querySchema) {
        const parsed = querySchema.safeParse(parseSearchParams(new URL(request.url).searchParams));
        if (!parsed.success) {
          return AppError.validation(
            parsed.error.flatten().fieldErrors as Record<string, string[]>,
            '查询参数无效',
          ).toResponse();
        }
        query = parsed.data;
      }
      if (paramsSchema) {
        const rawParams = (await context?.params) ?? {};
        const parsed = paramsSchema.safeParse(rawParams);
        if (!parsed.success) {
          return AppError.validation(
            parsed.error.flatten().fieldErrors as Record<string, string[]>,
            '路径参数无效',
          ).toResponse();
        }
        params = parsed.data;
      }
      if (bodySchema) {
        let rawBody: unknown;
        try {
          rawBody = await request.json();
        } catch {
          return AppError.badRequest('请求体不是合法 JSON').toResponse();
        }
        const parsed = bodySchema.safeParse(rawBody);
        if (!parsed.success) {
          return AppError.validation(
            parsed.error.flatten().fieldErrors as Record<string, string[]>,
            '请求参数无效',
          ).toResponse();
        }
        body = parsed.data;
      }
    } catch (error) {
      // 入参解析阶段的未知异常（如 URL 构造失败）
      console.error('[defineRoute] 入参解析失败：', error);
      return AppError.internal('请求处理失败', error).toResponse();
    }

    // 3) 执行业务
    try {
      const result = await handler({ request, session, query, body, params });
      await writeAudit(result instanceof Response ? result.status : 200);
      // handler 主动返回 Response（重定向/自定义状态）时原样透传
      if (result instanceof Response) return result;
      return NextResponse.json(result);
    } catch (error) {
      await writeAudit(error instanceof AppError ? error.status : 500);
      // AppError 按业务码/状态透传；未知异常一律转 500 通用文案，原始异常不泄漏
      if (!(error instanceof AppError)) {
        console.error('[defineRoute] 处理失败：', error);
      }
      return toErrorResponse(error);
    }
  };
}
