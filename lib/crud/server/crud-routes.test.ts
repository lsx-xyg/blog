import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const state = vi.hoisted(() => ({ adminSession: null as unknown }));
const auditMock = vi.hoisted(() => ({ recordAdminAudit: vi.fn(async () => undefined) }));

vi.mock('@/lib/auth/server', () => ({
  requireAdmin: vi.fn(async () => state.adminSession),
  auth: { api: { getSession: vi.fn(async () => null) } },
}));
vi.mock('@/lib/audit/server', () => auditMock);

import { createCollectionRoutes, createItemRoutes } from './crud-routes';

const EMPTY_CTX = { params: Promise.resolve({}) };
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) });
const createSchema = z.object({ name: z.string().min(1) });
const updateSchema = z.object({ name: z.string().min(1).optional() });

beforeEach(() => {
  state.adminSession = { user: { id: 'admin-1', isAdmin: true } };
  auditMock.recordAdminAudit.mockClear();
});

describe('CRUD 脚手架 · createCollectionRoutes', () => {
  it('GET 返回 list 结果', async () => {
    const { GET } = createCollectionRoutes({
      list: async () => ({ items: [{ id: '1' }] }),
      create: { schema: createSchema, run: async (d) => ({ item: d }) },
    });
    const res = await GET(new Request('http://localhost/api/items'), EMPTY_CTX);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: '1' }] });
  });

  it('POST 按 schema 校验，非法入参 400 且不执行 run', async () => {
    const run = vi.fn(async (d: z.infer<typeof createSchema>) => ({ item: d }));
    const { POST } = createCollectionRoutes({
      list: async () => ({ items: [] }),
      create: { schema: createSchema, run },
    });
    const res = await POST(
      new Request('http://localhost/api/items', { method: 'POST', body: '{}' }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('POST 合法入参交给 run 并返回结果', async () => {
    const run = vi.fn(async (d: z.infer<typeof createSchema>) => ({ item: { id: 'x', ...d } }));
    const { POST } = createCollectionRoutes({
      list: async () => ({ items: [] }),
      create: { schema: createSchema, run },
    });
    const res = await POST(
      new Request('http://localhost/api/items', {
        method: 'POST',
        body: JSON.stringify({ name: 'hi' }),
      }),
      EMPTY_CTX,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ item: { id: 'x', name: 'hi' } });
    expect(run).toHaveBeenCalledWith({ name: 'hi' });
  });

  it('默认 admin 鉴权：未登录返回 404 伪装', async () => {
    state.adminSession = null;
    const list = vi.fn(async () => ({ items: [] }));
    const { GET } = createCollectionRoutes({
      list,
      create: { schema: createSchema, run: async () => ({}) },
    });
    const res = await GET(new Request('http://localhost/api/items'), EMPTY_CTX);
    expect(res.status).toBe(404);
    expect(list).not.toHaveBeenCalled();
  });

  it('配置 audit 前缀后 GET/POST 分别记录 nav.list / nav.create', async () => {
    const { GET, POST } = createCollectionRoutes({
      audit: 'nav',
      list: async () => ({ items: [] }),
      create: { schema: createSchema, run: async () => ({ item: {} }) },
    });
    await GET(new Request('http://localhost/api/admin/nav-items'), EMPTY_CTX);
    await POST(
      new Request('http://localhost/api/admin/nav-items', {
        method: 'POST',
        body: JSON.stringify({ name: 'a' }),
      }),
      EMPTY_CTX,
    );
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'nav.list', status: 200 }),
    );
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'nav.create', status: 200 }),
    );
  });
});

describe('CRUD 脚手架 · createItemRoutes', () => {
  it('PUT 把路径参数 id 与校验后的 body 传给 update.run', async () => {
    const run = vi.fn(async (id: string, d: z.infer<typeof updateSchema>) => ({
      item: { id, ...d },
    }));
    const { PUT } = createItemRoutes({
      update: { schema: updateSchema, run },
      remove: async () => ({ success: true }),
    });
    const res = await PUT(
      new Request('http://localhost/api/items/abc', {
        method: 'PUT',
        body: JSON.stringify({ name: 'new' }),
      }),
      idCtx('abc'),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ item: { id: 'abc', name: 'new' } });
    expect(run).toHaveBeenCalledWith('abc', { name: 'new' });
  });

  it('PUT 找不到记录（run 返回 null）→ 404 自定义文案', async () => {
    const { PUT } = createItemRoutes({
      update: {
        schema: updateSchema,
        run: async () => null,
        notFoundMessage: '导航项不存在',
      },
      remove: async () => ({ success: true }),
    });
    const res = await PUT(
      new Request('http://localhost/api/items/missing', { method: 'PUT', body: '{}' }),
      idCtx('missing'),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: '导航项不存在', code: 'NOT_FOUND' });
  });

  it('DELETE 调用 remove 并返回结果', async () => {
    const remove = vi.fn(async () => ({ success: true }));
    const { DELETE } = createItemRoutes({
      update: { schema: updateSchema, run: async () => null },
      remove,
    });
    const res = await DELETE(
      new Request('http://localhost/api/items/abc', { method: 'DELETE' }),
      idCtx('abc'),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(remove).toHaveBeenCalledWith('abc');
  });

  it('配置 audit 后 PUT/DELETE 记录 nav.update / nav.delete', async () => {
    const { PUT, DELETE } = createItemRoutes({
      audit: 'nav',
      update: { schema: updateSchema, run: async (id: string) => ({ item: { id } }) },
      remove: async () => ({ success: true }),
    });
    await PUT(
      new Request('http://localhost/api/items/1', { method: 'PUT', body: '{}' }),
      idCtx('1'),
    );
    await DELETE(new Request('http://localhost/api/items/1', { method: 'DELETE' }), idCtx('1'));
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'nav.update', status: 200 }),
    );
    expect(auditMock.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'nav.delete', status: 200 }),
    );
  });
});
