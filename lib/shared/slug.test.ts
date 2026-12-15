import { describe, it, expect } from 'vitest';
import { slugifyCore, uniqueSlug, isSlugTaken, isUniqueViolation } from './slug';

describe('slugifyCore', () => {
  it('保留中文，去除标点，空白转连字符', () => {
    expect(slugifyCore('我的 SEO 学习笔记！')).toBe('我的-seo-学习笔记');
  });

  it('压缩连续连字符并去首尾', () => {
    expect(slugifyCore('  A   B---C  ')).toBe('a-b-c');
  });

  it('lower=false 保留大小写', () => {
    expect(slugifyCore('Hello World', { lower: false })).toBe('Hello-World');
  });

  it('maxLength 截断且不留下尾部连字符', () => {
    expect(slugifyCore('abcdefghij', { maxLength: 5 })).toBe('abcde');
    expect(slugifyCore('ab-cd-ef', { maxLength: 5 })).toBe('ab-cd');
  });

  it('全非法字符返回空串', () => {
    expect(slugifyCore('！！！')).toBe('');
  });
});

describe('uniqueSlug', () => {
  it('无冲突直接返回', async () => {
    await expect(uniqueSlug('abc', () => false)).resolves.toBe('abc');
  });

  it('冲突时追加 -1 / -2', async () => {
    const taken = new Set(['abc', 'abc-1']);
    await expect(uniqueSlug('abc', (s) => taken.has(s))).resolves.toBe('abc-2');
  });

  it('支持异步 isTaken（查库场景）', async () => {
    const taken = new Set(['abc']);
    await expect(uniqueSlug('abc', async (s) => taken.has(s))).resolves.toBe('abc-1');
  });
});

describe('isSlugTaken', () => {
  it('无命中行 → 未被占用', () => {
    expect(isSlugTaken([])).toBe(false);
  });

  it('有命中行 → 被占用', () => {
    expect(isSlugTaken([{ id: 'other' }])).toBe(true);
  });

  it('命中行是自身 → 不视为占用（编辑场景）', () => {
    expect(isSlugTaken([{ id: 'self' }], 'self')).toBe(false);
    expect(isSlugTaken([{ id: 'other' }], 'self')).toBe(true);
  });
});

describe('isUniqueViolation', () => {
  it('识别 23505', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
  });

  it('其他错误返回 false', () => {
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation('23505')).toBe(false);
  });
});
