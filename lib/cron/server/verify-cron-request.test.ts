import { describe, it, expect, vi } from 'vitest';

// mock settings 层，避免模块加载时触发 db/index.ts 的 DATABASE_URL 校验
vi.mock('@/lib/settings/server', () => ({
  getCronSettings: vi.fn(),
}));

import { constantTimeEqual, extractCronSecret, verifyCronRequest } from './verify-cron-request';
import { getCronSettings } from '@/lib/settings/server';

const getCronSettingsMock = vi.mocked(getCronSettings);

describe('constantTimeEqual', () => {
  it('相同字符串返回 true', () => {
    expect(constantTimeEqual('s3cr3t', 's3cr3t')).toBe(true);
  });

  it('不同字符串返回 false', () => {
    expect(constantTimeEqual('s3cr3t', 's3cr4t')).toBe(false);
  });

  it('长度不同的字符串也稳定返回 false（不抛异常）', () => {
    expect(constantTimeEqual('a', 'a-much-longer-secret')).toBe(false);
    expect(constantTimeEqual('', 'x')).toBe(false);
  });

  it('空字符串相等返回 true', () => {
    expect(constantTimeEqual('', '')).toBe(true);
  });
});

describe('extractCronSecret', () => {
  it('请求头优先于 query 参数', () => {
    const req = new Request('https://example.com/api/cron?secret=from-query', {
      headers: { 'x-cron-secret': 'from-header' },
    });
    expect(extractCronSecret(req)).toBe('from-header');
  });

  it('无请求头时回退到 query 参数', () => {
    const req = new Request('https://example.com/api/cron?secret=from-query');
    expect(extractCronSecret(req)).toBe('from-query');
  });

  it('都没有时返回 null', () => {
    const req = new Request('https://example.com/api/cron');
    expect(extractCronSecret(req)).toBeNull();
  });
});

describe('verifyCronRequest', () => {
  it('未配置密钥时返回 403', async () => {
    getCronSettingsMock.mockResolvedValueOnce({ secret: '' } as never);
    const req = new Request('https://example.com/api/cron');
    const result = await verifyCronRequest(req);
    expect(result).toEqual({ ok: false, status: 403, error: 'CRON_SECRET 未配置' });
  });

  it('密钥正确（header）时通过', async () => {
    getCronSettingsMock.mockResolvedValueOnce({ secret: 'correct-secret' } as never);
    const req = new Request('https://example.com/api/cron', {
      headers: { 'x-cron-secret': 'correct-secret' },
    });
    expect(await verifyCronRequest(req)).toEqual({ ok: true });
  });

  it('密钥正确（query）时通过', async () => {
    getCronSettingsMock.mockResolvedValueOnce({ secret: 'correct-secret' } as never);
    const req = new Request('https://example.com/api/cron?secret=correct-secret');
    expect(await verifyCronRequest(req)).toEqual({ ok: true });
  });

  it('密钥错误时返回 401', async () => {
    getCronSettingsMock.mockResolvedValueOnce({ secret: 'correct-secret' } as never);
    const req = new Request('https://example.com/api/cron?secret=wrong');
    const result = await verifyCronRequest(req);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it('缺少密钥时返回 401', async () => {
    getCronSettingsMock.mockResolvedValueOnce({ secret: 'correct-secret' } as never);
    const req = new Request('https://example.com/api/cron');
    const result = await verifyCronRequest(req);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });
});
