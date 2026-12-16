import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// mock 鉴权模块，避免加载 db（defineRoute 顶层 import 会触发 DATABASE_URL 校验）
const mockState = vi.hoisted(() => ({
  adminSession: null as unknown,
  sessionResult: null as unknown,
}));

vi.mock('@/lib/auth/server', () => ({
  requireAdmin: vi.fn(async () => mockState.adminSession),
  auth: { api: { getSession: vi.fn(async () => mockState.sessionResult) } },
}));

// mock 审计写入（defineRoute audit 选项），断言动作名与状态码
const auditMock = vi.hoisted(() => ({ recordAdminAudit: vi.fn(async () => undefined) }));
vi.mock('@/lib/audit/server', () => auditMock);

import { defineRoute, routeError } from './define-route';

function makeRequest(url = 'http://localhost/api/test', init?: RequestInit): Request {
  return new Request(url, init);
}

/** 模拟 Next 传入的路由 context（Next 调用 handler 时总会传） */
const EMPTY_CTX = { params: Promise.resolve({}) };

describe('defineRoute · 鉴权', () => {
  beforeEach(() => {
    mockState.adminSession = null;
    mockState.sessionResult = null;
  });

  it('public：无需会话即可执行', async () => {
    const handler = vi.fn(async () => ({ ok: true }));
    const route = defineRoute({ auth: 'public', handler });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('admin：未授权返回 404 伪装，handler 不执行', async () => {
    const handler = vi.fn(async () => ({ ok: true }));
    const route = defineRoute({ auth: 'admin', handler });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not Found', code: 'NOT_FOUND' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('admin：授权成功把 session 传给 handler', async () => {
    mockState.adminSession = { user: { id: 'u1', isAdmin: true } };
    const handler = vi.fn(async ({ session }) => ({ userId: session?.user?.id }));
    const route = defineRoute({ auth: 'admin', handler });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: 'u1' });
  });

  it('session：未登录返回 401', async () => {
    const route = defineRoute({ auth: 'session', handler: async () => ({ ok: true }) });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: '未登录', code: 'UNAUTHORIZED' });
  });
});

describe('defineRoute · 入参校验', () => {
  beforeEach(() => {
    mockState.adminSession = null;
    mockState.sessionResult = null;
  });

  it('query：合法参数按 schema coerce 后传给 handler', async () => {
    const route = defineRoute({
      query: z.object({ page: z.coerce.number().int().positive(), q: z.string().optional() }),
      handler: async ({ query }) => ({ page: query.page, q: query.q ?? null }),
    });
    const res = await route(makeRequest('http://localhost/api/test?page=3&q=hello'), EMPTY_CTX);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ page: 3, q: 'hello' });
  });

  it('query：校验失败返回 400 并带 fieldErrors', async () => {
    const route = defineRoute({
      query: z.object({ page: z.coerce.number().int().positive() }),
      handler: async () => ({ ok: true }),
    });
    const res = await route(makeRequest('http://localhost/api/test?page=abc'), EMPTY_CTX);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('查询参数无效');
    expect(body.fieldErrors).toHaveProperty('page');
  });

  it('body：合法 JSON 按 schema 校验后传给 handler', async () => {
    const route = defineRoute({
      body: z.object({ name: z.string().min(1), age: z.coerce.number().optional() }),
      handler: async ({ body }) => ({ name: body.name, age: body.age ?? null }),
    });
    const res = await route(
      makeRequest('http://localhost/api/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Tom', age: '20' }),
      }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: 'Tom', age: 20 });
  });

  it('body：非法 JSON 返回 400', async () => {
    const route = defineRoute({
      body: z.object({ name: z.string() }),
      handler: async () => ({ ok: true }),
    });
    const res = await route(
      makeRequest('http://localhost/api/test', {
        method: 'POST',
        body: 'not-json',
      }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('请求体不是合法 JSON');
  });

  it('body：字段校验失败返回 400 带 fieldErrors', async () => {
    const route = defineRoute({
      body: z.object({ name: z.string().min(1) }),
      handler: async () => ({ ok: true }),
    });
    const res = await route(
      makeRequest('http://localhost/api/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: '' }),
      }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).fieldErrors).toHaveProperty('name');
  });

  it('params：从 context.params 解析并校验', async () => {
    const route = defineRoute({
      params: z.object({ slug: z.string().min(1) }),
      handler: async ({ params }) => ({ slug: params.slug }),
    });
    const res = await route(makeRequest(), { params: Promise.resolve({ slug: 'hello' }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ slug: 'hello' });
  });
});

describe('defineRoute · 响应与错误', () => {
  it('handler 返回 Response 时原样透传', async () => {
    const route = defineRoute({
      handler: async () => new Response('redirected', { status: 302, headers: { location: '/x' } }),
    });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(302);
    expect(await res.text()).toBe('redirected');
    expect(res.headers.get('location')).toBe('/x');
  });

  it('handler 抛异常返回 500 且不泄漏内部信息', async () => {
    const route = defineRoute({
      handler: async () => {
        throw new Error('SECRET_DATABASE_PASSWORD leaked');
      },
    });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('服务器内部错误');
    expect(JSON.stringify(body)).not.toContain('SECRET_DATABASE_PASSWORD');
  });

  it('routeError 生成统一错误体（含 code）', async () => {
    const res = routeError('自定义错误', 409, { field: ['冲突'] });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CONFLICT');
  });

  it('handler 抛 AppError 时按 code/status 透传', async () => {
    const { AppError } = await import('./app-error');
    const route = defineRoute({
      handler: async () => {
        throw AppError.conflict('文章已存在');
      },
    });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: '文章已存在', code: 'CONFLICT' });
  });

  it('handler 抛带 fieldErrors 的 AppError 时透传字段错误', async () => {
    const { AppError } = await import('./app-error');
    const route = defineRoute({
      handler: async () => {
        throw AppError.validation({ title: ['必填'] });
      },
    });
    const res = await route(makeRequest(), EMPTY_CTX);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: '参数校验失败',
      code: 'VALIDATION_FAILED',
      fieldErrors: { title: ['必填'] },
    });
  });

  it('校验失败响应带 VALIDATION_FAILED code', async () => {
    const route = defineRoute({
      query: z.object({ page: z.coerce.number().int().positive() }),
      handler: async () => ({ ok: true }),
    });
    const res = await route(makeRequest('http://localhost/api/test?page=abc'), EMPTY_CTX);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('VALIDATION_FAILED');
  });
});

describe('defineRoute · 审计', () => {
  beforeEach(() => {
    mockState.adminSession = { user: { id: 'u1', isAdmin: true } };
    auditMock.recordAdminAudit.mockClear();
  });

  it('配置 audit 后成功请求写一条审计（含操作者 / 方法 / 路径 / 状态）', async () => {
    const route = defineRoute({
      auth: 'admin',
      audit: 'nav.create',
      handler: async () => ({ ok: true }),
    });
    const res = await route(
      new Request('http://localhost/api/admin/nav-items?dry=1', { method: 'POST' }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(200);
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith({
      actorId: 'u1',
      action: 'nav.create',
      method: 'POST',
      path: '/api/admin/nav-items',
      status: 200,
    });
  });

  it('handler 抛 AppError 时记录对应状态码', async () => {
    const { AppError } = await import('./app-error');
    const route = defineRoute({
      auth: 'admin',
      audit: 'nav.update',
      handler: async () => {
        throw AppError.notFound('导航不存在');
      },
    });
    const res = await route(
      new Request('http://localhost/api/admin/nav-items/1', { method: 'PUT' }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(404);
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'u1',
        action: 'nav.update',
        method: 'PUT',
        path: '/api/admin/nav-items/1',
        status: 404,
      }),
    );
  });

  it('handler 抛未知异常时记录 500', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const route = defineRoute({
      auth: 'admin',
      audit: 'nav.remove',
      handler: async () => {
        throw new Error('boom');
      },
    });
    const res = await route(
      new Request('http://localhost/api/admin/nav-items/1', { method: 'DELETE' }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(500);
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ status: 500, action: 'nav.remove' }),
    );
    spy.mockRestore();
  });

  it('未配置 audit 时不写审计', async () => {
    const route = defineRoute({ handler: async () => ({ ok: true }) });
    await route(makeRequest(), EMPTY_CTX);
    expect(auditMock.recordAdminAudit).not.toHaveBeenCalled();
  });
});
