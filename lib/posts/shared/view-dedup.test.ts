import { describe, it, expect } from 'vitest';
import { hasViewed, markViewed, parseViewedSlugs } from './view-dedup';

describe('parseViewedSlugs', () => {
  it('空值返回空数组', () => {
    expect(parseViewedSlugs(undefined)).toEqual([]);
    expect(parseViewedSlugs('')).toEqual([]);
  });

  it('解析逗号分隔并去重保序', () => {
    expect(parseViewedSlugs(encodeURIComponent('a,b,a,c'))).toEqual(['a', 'b', 'c']);
  });

  it('非法编码时安全返回空数组', () => {
    expect(parseViewedSlugs('%E0%A4%A')).toEqual([]);
  });
});

describe('hasViewed', () => {
  it('已浏览返回 true', () => {
    expect(hasViewed(encodeURIComponent('a,b,c'), 'b')).toBe(true);
  });

  it('未浏览返回 false', () => {
    expect(hasViewed(encodeURIComponent('a,b'), 'z')).toBe(false);
  });
});

describe('markViewed', () => {
  it('新增 slug 后能被识别', () => {
    const next = markViewed(undefined, 'first-post');
    expect(hasViewed(next, 'first-post')).toBe(true);
  });

  it('重复标记不产生重复项', () => {
    const once = markViewed(undefined, 'a');
    const twice = markViewed(once, 'a');
    expect(parseViewedSlugs(twice)).toEqual(['a']);
  });

  it('保留多个不同 slug', () => {
    const once = markViewed(undefined, 'a');
    const twice = markViewed(once, 'b');
    expect(parseViewedSlugs(twice)).toEqual(['a', 'b']);
  });

  it('超过 100 条时丢弃最旧的', () => {
    let cookie: string | undefined;
    for (let i = 0; i < 105; i++) cookie = markViewed(cookie, `post-${i}`);
    const slugs = parseViewedSlugs(cookie);
    expect(slugs).toHaveLength(100);
    expect(slugs[0]).toBe('post-5');
    expect(slugs[99]).toBe('post-104');
  });
});
