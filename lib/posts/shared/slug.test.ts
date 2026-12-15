import { describe, it, expect } from 'vitest';
import { slugifyPostTitle } from './slug';

describe('slugifyPostTitle', () => {
  it('中文标题保留汉字', () => {
    expect(slugifyPostTitle('我的 SEO 学习笔记')).toBe('我的-seo-学习笔记');
  });

  it('英文大写转小写，空格转连字符', () => {
    expect(slugifyPostTitle('Hello World Blog')).toBe('hello-world-blog');
  });

  it('去除标点等特殊字符', () => {
    expect(slugifyPostTitle('Next.js 15: 全栈开发（上）！')).toBe('nextjs-15-全栈开发上');
  });

  it('压缩连续空白与连字符，去首尾连字符', () => {
    expect(slugifyPostTitle('  A   B---C  ')).toBe('a-b-c');
  });

  it('全非法字符返回空串', () => {
    expect(slugifyPostTitle('！！！？。')).toBe('');
  });

  it('空串返回空串', () => {
    expect(slugifyPostTitle('')).toBe('');
  });
});
