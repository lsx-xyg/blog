import { describe, expect, it } from 'vitest';
import { shouldRewriteToIndexNow } from './indexnow-rewrite';

describe('shouldRewriteToIndexNow', () => {
  it('站点所有权验证文件放行，不被改写（否则 public 静态文件被 indexnow 路由拦截）', () => {
    expect(shouldRewriteToIndexNow('/116292ebd0f81ef0334e0a6f85f03ed9.txt')).toBe(false);
  });

  it('合法 IndexNow 密钥文件仍改写到 API 路由', () => {
    expect(shouldRewriteToIndexNow('/a1b2c3d4e5f60718293a4b5c6d7e8f90.txt')).toBe(true);
  });

  it('robots.txt / llms.txt 等非 hex 文件名放行', () => {
    expect(shouldRewriteToIndexNow('/robots.txt')).toBe(false);
    expect(shouldRewriteToIndexNow('/llms.txt')).toBe(false);
  });

  it('路径中带目录（非根路径单段）放行', () => {
    expect(shouldRewriteToIndexNow('/api/indexnow/a1b2c3d4.txt')).toBe(false);
  });

  it('长度不足或超长、含非 hex 字符的放行', () => {
    expect(shouldRewriteToIndexNow('/abc.txt')).toBe(false);
    expect(shouldRewriteToIndexNow('/xyz12345.txt')).toBe(false);
  });
});
