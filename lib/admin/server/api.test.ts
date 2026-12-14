/**
 * 后台鉴权守卫测试
 *
 * 未登录 / 非管理员一律 404 伪装（SPEC §6），与 `defineRoute` 的
 * `auth: 'admin'` 同形态：`{ error: 'Not Found', code: 'NOT_FOUND' }`。
 *
 * apiError / apiErrorFrom 已上提到 `lib/api/server/api-error`，测试见
 * `lib/api/server/api-error.test.ts`。
 */
import { describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '@/lib/api/server/app-error';

const sessionMock = vi.hoisted(() => ({ getSession: vi.fn() }));
const adminMock = vi.hoisted(() => ({ isAdminUser: vi.fn() }));

vi.mock('@/lib/auth/server', () => ({ auth: { api: { getSession: sessionMock.getSession } } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/shared', () => ({ isAdminUser: adminMock.isAdminUser }));

import { requireAdmin } from './api';

async function body(res: Response) {
  return (await res.json()) as { error: string; code: string };
}

describe('requireAdmin', () => {
  it('未登录返回 404 伪装（不再用 401 暴露后台接口存在）', async () => {
    sessionMock.getSession.mockResolvedValue(null);
    const res = await requireAdmin();
    expect(res?.status).toBe(404);
    expect(await body(res as Response)).toEqual({
      error: 'Not Found',
      code: ErrorCode.NOT_FOUND,
    });
  });

  it('非管理员同样按 404 处理（不区分"未登录"与"已登录但无权限"）', async () => {
    sessionMock.getSession.mockResolvedValue({ user: { id: 'u1' } });
    adminMock.isAdminUser.mockReturnValue(false);
    const res = await requireAdmin();
    expect(res?.status).toBe(404);
    expect((await body(res as Response)).code).toBe(ErrorCode.NOT_FOUND);
  });

  it('管理员放行返回 null', async () => {
    sessionMock.getSession.mockResolvedValue({ user: { id: 'u1' } });
    adminMock.isAdminUser.mockReturnValue(true);
    await expect(requireAdmin()).resolves.toBeNull();
  });
});
