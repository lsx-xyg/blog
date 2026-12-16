/**
 * 声明式 CRUD 路由工厂（服务端）
 *
 * 把「单表标准 CRUD」的 4 个路由处理器收口成声明式配置，内置：
 * - defineRoute（鉴权 / zod 校验 / 统一错误 / 审计）
 * - defineRoute 的 audit 选项：`audit: 'nav'` → nav.list / nav.create / nav.update / nav.delete
 *
 * 用法（app/api/admin/nav-items/route.ts）：
 *   export const { GET, POST } = createCollectionRoutes({
 *     audit: 'nav',
 *     list: async () => ({ items: await listNavItems() }),
 *     create: { schema: navItemCreateSchema, run: async (data) => ({ item: await createNavItem(data) }) },
 *   });
 *
 * 仅覆盖单表标准 CRUD；带事务/跨表副作用/文件上传的业务不适用，直接写 defineRoute。
 */
import { z } from 'zod';
import { AppError, defineRoute } from '@/lib/api/server';

type CrudAuth = 'admin' | 'session';

export interface CrudRouteBaseOptions {
  /** 鉴权级别，默认 admin（404 伪装） */
  auth?: CrudAuth;
  /** 审计动作前缀，如 'nav' → nav.list / nav.create / nav.update / nav.delete */
  audit?: string;
}

export interface CollectionCrudOptions<C extends z.ZodTypeAny> extends CrudRouteBaseOptions {
  /** 列表：返回值原样 JSON 序列化（约定 { items: [...] } 供 useCrudResource 消费） */
  list: () => Promise<unknown>;
  create: {
    schema: C;
    run: (data: z.infer<C>) => Promise<unknown>;
  };
}

export interface ItemCrudOptions<U extends z.ZodTypeAny> extends CrudRouteBaseOptions {
  update: {
    schema: U;
    /** 返回 null 表示记录不存在 → 404 */
    run: (id: string, data: z.infer<U>) => Promise<unknown | null>;
    notFoundMessage?: string;
  };
  remove: (id: string) => Promise<unknown>;
}

/**
 * 集合路由：GET（列表）+ POST（新建）
 * 注意 Next App Router 要求路由处理器导出签名与 defineRoute 一致，工厂返回值可直接导出。
 */
export function createCollectionRoutes<C extends z.ZodTypeAny>(options: CollectionCrudOptions<C>) {
  const auth = options.auth ?? 'admin';
  const auditOf = (verb: string) => (options.audit ? `${options.audit}.${verb}` : undefined);

  const GET = defineRoute({
    auth,
    audit: auditOf('list'),
    handler: async () => options.list(),
  });

  const POST = defineRoute({
    auth,
    audit: auditOf('create'),
    body: options.create.schema,
    // defineRoute 已按 schema 校验，这里的 body 必为 schema 输出（泛型推导会带 undefined）
    handler: async ({ body }) => options.create.run(body as z.infer<C>),
  });

  return { GET, POST };
}

/** 资源路由：PUT（更新）+ DELETE（删除），路径参数固定为 [id] */
export function createItemRoutes<U extends z.ZodTypeAny>(options: ItemCrudOptions<U>) {
  const auth = options.auth ?? 'admin';
  const auditOf = (verb: string) => (options.audit ? `${options.audit}.${verb}` : undefined);
  const paramsSchema = z.object({ id: z.string().min(1) });

  const PUT = defineRoute({
    auth,
    audit: auditOf('update'),
    params: paramsSchema,
    body: options.update.schema,
    handler: async ({ params, body }) => {
      const result = await options.update.run(params.id, body as z.infer<U>);
      if (result === null) {
        throw AppError.notFound(options.update.notFoundMessage ?? '资源不存在');
      }
      return result;
    },
  });

  const DELETE = defineRoute({
    auth,
    audit: auditOf('delete'),
    params: paramsSchema,
    handler: async ({ params }) => options.remove(params.id),
  });

  return { PUT, DELETE };
}
