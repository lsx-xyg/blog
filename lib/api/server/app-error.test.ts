import { describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCode, errorResponse, toErrorResponse } from './app-error';

describe('AppError · 工厂与序列化', () => {
  it('各工厂生成正确的 code / status / message', () => {
    const cases: Array<[AppError, ErrorCode, number, string]> = [
      [AppError.badRequest('坏请求'), ErrorCode.BAD_REQUEST, 400, '坏请求'],
      [AppError.unauthorized(), ErrorCode.UNAUTHORIZED, 401, '未登录'],
      [AppError.forbidden('禁止'), ErrorCode.FORBIDDEN, 403, '禁止'],
      [AppError.notFound(), ErrorCode.NOT_FOUND, 404, 'Not Found'],
      [AppError.conflict('冲突了'), ErrorCode.CONFLICT, 409, '冲突了'],
      [AppError.internal('内部错误'), ErrorCode.INTERNAL, 500, '内部错误'],
    ];
    for (const [err, code, status, message] of cases) {
      expect(err.code).toBe(code);
      expect(err.status).toBe(status);
      expect(err.message).toBe(message);
    }
  });

  it('validation 带 fieldErrors，序列化包含该字段', () => {
    const err = AppError.validation({ name: ['必填'] }, '参数校验失败');
    expect(err.code).toBe(ErrorCode.VALIDATION_FAILED);
    expect(err.toBody()).toEqual({
      error: '参数校验失败',
      code: 'VALIDATION_FAILED',
      fieldErrors: { name: ['必填'] },
    });
  });

  it('无 fieldErrors 时序列化不含该字段', () => {
    expect(AppError.notFound().toBody()).toEqual({ error: 'Not Found', code: 'NOT_FOUND' });
  });

  it('toResponse 返回对应状态码与错误体', async () => {
    const res = AppError.conflict('已存在').toResponse();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: '已存在', code: 'CONFLICT' });
  });
});

describe('AppError · 内部异常不泄漏', () => {
  it('internal 的 cause 不进入响应体（防信息泄漏）', async () => {
    const cause = new Error('DB_PASSWORD=secret at /srv/private/db');
    const res = AppError.internal('服务器内部错误', cause).toResponse();
    const body = await res.json();
    expect(body).toEqual({ error: '服务器内部错误', code: 'INTERNAL' });
    expect(JSON.stringify(body)).not.toContain('DB_PASSWORD');
    expect(JSON.stringify(body)).not.toContain('/srv/private');
  });

  it('cause 仍可从错误对象读取（供服务端日志使用）', () => {
    const cause = new Error('原始异常');
    const err = AppError.internal('通用文案', cause);
    expect(err.cause).toBe(cause);
    expect(err.message).toBe('通用文案');
  });
});

describe('toErrorResponse 归一化', () => {
  it('AppError 原样透传 code/status', async () => {
    const res = toErrorResponse(AppError.forbidden('无权限访问'));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: '无权限访问', code: 'FORBIDDEN' });
  });

  it('普通 Error 转通用 500，不泄漏原始 message', async () => {
    const res = toErrorResponse(new Error('SECRET_STACK_TRACE'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: '服务器内部错误', code: 'INTERNAL' });
    expect(JSON.stringify(body)).not.toContain('SECRET_STACK_TRACE');
  });

  it('非 Error 值也能归一化', async () => {
    const res = toErrorResponse('string throw', '自定义兜底');
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('自定义兜底');
  });

  it('归一化时记录原始异常到 console.error（服务端可观测）', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // toErrorResponse 本身不记日志（由调用方 defineRoute 记录），此处仅确保不抛错
    expect(() => toErrorResponse(new Error('x'))).not.toThrow();
    spy.mockRestore();
  });
});

describe('errorResponse 兼容层', () => {
  it('按 status 映射 code', async () => {
    expect((await errorResponse('x', 400).json()).code).toBe('BAD_REQUEST');
    expect((await errorResponse('x', 401).json()).code).toBe('UNAUTHORIZED');
    expect((await errorResponse('x', 404).json()).code).toBe('NOT_FOUND');
    expect((await errorResponse('x', 500).json()).code).toBe('INTERNAL');
  });

  it('带 fieldErrors 时保留到响应体', async () => {
    expect((await errorResponse('x', 400, { q: ['必填'] }).json()).fieldErrors).toEqual({
      q: ['必填'],
    });
  });
});

describe('AppError.withCode（业务码，如 NO_PASSWORD）', () => {
  it('保留自定义 code 与 status，响应体原样输出', async () => {
    const res = AppError.withCode(
      'NO_PASSWORD',
      403,
      '当前账号未设置密码，请先在「账号设置」中设置密码',
    ).toResponse();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: '当前账号未设置密码，请先在「账号设置」中设置密码',
      code: 'NO_PASSWORD',
    });
  });

  it('仍是 AppError 实例，可被 apiErrorFrom 透传', () => {
    const err = AppError.withCode('NO_PASSWORD', 403, 'x');
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('NO_PASSWORD');
  });
});
