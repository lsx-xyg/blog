/**
 * 后台 API 公共壳测试
 *
 * 锁住两件事：
 * 1. status → code 的映射（前端据此分支，不能被随意改动）
 * 2. 5xx 响应绝不携带原始异常信息（防 SQL / 路径 / 凭证片段外泄）
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCode } from '@/lib/api/server/app-error';

const sessionMock = vi.hoisted(() => ({ getSession: vi.fn() }));
const adminMock = vi.hoisted(() => ({ isAdminUser: vi.fn() }));

vi.mock('@/lib/auth/server', () => ({ auth: { api: { getSession: sessionMock.getSession } } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/shared', () => ({ isAdminUser: adminMock.isAdminUser }));

import { apiError, apiErrorFrom, requireAdmin } from './api';

async function body(res: Response) {
  return (await res.json()) as { error: string; code: string };
}

describe('apiError', () => {
  it.each([
    [400, ErrorCode.BAD_REQUEST],
    [401, ErrorCode.UNAUTHORIZED],
    [403, ErrorCode.FORBIDDEN],
    [404, ErrorCode.NOT_FOUND],
    [409, ErrorCode.CONFLICT],
    [422, ErrorCode.VALIDATION_FAILED],
    [500, ErrorCode.INTERNAL],
    [502, ErrorCode.INTERNAL],
  ])('status %i → code %s', async (status, code) => {
    const res = apiError('出错了', status);
    expect(res.status).toBe(status);
    expect(await body(res)).toEqual({ error: '出错了', code });
  });

  it('未知 4xx 归一到 BAD_REQUEST，而不是给出空 code', async () => {
    expect((await body(apiError('怪状态', 418))).code).toBe(ErrorCode.BAD_REQUEST);
  });

  it('保留既有 error 字段（前端全部读这个字段）', async () => {
    expect((await body(apiError('媒体不存在', 404))).error).toBe('媒体不存在');
  });
});

describe('apiErrorFrom', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('AppError 按自身 code/status 透传，不再包一层 500', async () => {
    const res = apiErrorFrom(AppError.notFound('媒体不存在'), '删除失败');
    expect(res.status).toBe(404);
    expect(await body(res)).toMatchObject({ error: '媒体不存在', code: ErrorCode.NOT_FOUND });
  });

  it('未知异常统一 500 + 固定文案，原始信息不进响应体', async () => {
    const res = apiErrorFrom(
      new Error('insert into users ... password=hunter2'),
      '删除失败',
      '删除媒体失败：',
    );
    expect(res.status).toBe(500);
    const json = await body(res);
    expect(json.error).toBe('删除失败');
    expect(json.code).toBe(ErrorCode.INTERNAL);
    expect(JSON.stringify(json)).not.toContain('hunter2');
    expect(JSON.stringify(json)).not.toContain('insert into');
  });

  it('原始异常只进服务端日志', () => {
    const err = new Error('boom');
    apiErrorFrom(err, '删除失败', '删除媒体失败：');
    expect(console.error).toHaveBeenCalledWith('删除媒体失败：', err);
  });

  describe('options.code（已知业务错误，如存储驱动配置异常）', () => {
    it('按指定语义返回 400，而不是笼统的 500', async () => {
      const err = new Error('S3 档案未配置 accessKey');
      const res = apiErrorFrom(err, '预签名失败', '视频预签名失败：', {
        message: err.message,
        code: ErrorCode.BAD_REQUEST,
      });
      expect(res.status).toBe(400);
      expect(await body(res)).toEqual({
        error: 'S3 档案未配置 accessKey',
        code: ErrorCode.BAD_REQUEST,
      });
    });

    it('未给 message 时回落到 fallbackMessage', async () => {
      const res = apiErrorFrom(new Error('x'), '上传失败', '视频上传失败：', {
        code: ErrorCode.BAD_REQUEST,
      });
      expect((await body(res)).error).toBe('上传失败');
    });

    it('仍然记录原始异常（排障需要）', () => {
      const err = new Error('credential expired');
      apiErrorFrom(err, '上传失败', '视频上传失败：', {
        code: ErrorCode.BAD_REQUEST,
      });
      expect(console.error).toHaveBeenCalledWith('视频上传失败：', err);
    });

    it('传了 code 也不影响 AppError 的透传优先级', async () => {
      const res = apiErrorFrom(AppError.conflict('同名档案已存在'), '保存失败', undefined, {
        code: ErrorCode.BAD_REQUEST,
      });
      expect(res.status).toBe(409);
      expect((await body(res)).code).toBe(ErrorCode.CONFLICT);
    });
  });
});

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
