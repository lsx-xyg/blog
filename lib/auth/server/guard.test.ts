/**
 * 后台鉴权守卫测试
 *
 * 锁住「未登录 / 非管理员 → 404 伪装」的契约，并与 defineRoute(`auth: 'admin'`)
 * 保持同一响应形态：`{ error: 'Not Found', code: 'NOT_FOUND' }`。
 */
import { describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '@/lib/api/server/app-error';

const sessionMock = vi.hoisted(() => ({ getSession: vi.fn() }));
const adminMock = vi.hoisted(() => ({ isAdminUser: vi.fn() }));

vi.mock('@/lib/auth/server', () => ({ auth: { api: { getSession: sessionMock.getSession } } }));
vi.mock('@/lib/shared', () => ({ isAdminUser: adminMock.isAdminUser }));

import { adminDenied, requireAdmin } from './guard';

describe('requireAdmin(req)', () => {
  it('未登录返回 null（调用方走 adminDenied）', async () => {
    sessionMock.getSession.mockResolvedValue(null);
    await expect(requireAdmin(new Request('http://localhost/api/admin/x'))).resolves.toBeNull();
  });

  it('已登录但非管理员返回 null', async () => {
    sessionMock.getSession.mockResolvedValue({ user: { id: 'u1' } });
    adminMock.isAdminUser.mockReturnValue(false);
    await expect(requireAdmin(new Request('http://localhost/api/admin/x'))).resolves.toBeNull();
  });

  it('管理员返回 session', async () => {
    const session = { user: { id: 'u1', isAdmin: true } };
    sessionMock.getSession.mockResolvedValue(session);
    adminMock.isAdminUser.mockReturnValue(true);
    await expect(requireAdmin(new Request('http://localhost/api/admin/x'))).resolves.toBe(session);
  });
});

describe('adminDenied()', () => {
  it('固定 404 + { error: "Not Found", code: "NOT_FOUND" }', async () => {
    const res = adminDenied();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not Found', code: ErrorCode.NOT_FOUND });
  });
});
