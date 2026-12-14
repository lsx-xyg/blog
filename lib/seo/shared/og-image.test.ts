import { describe, expect, it } from 'vitest';
import { buildOgTexts, truncateByWidth, visualWidth, wrapDescription } from './og-image';

describe('visualWidth', () => {
  it('ASCII 记 1，全角记 2', () => {
    expect(visualWidth('abc')).toBe(3);
    expect(visualWidth('技术博客')).toBe(8);
    expect(visualWidth('Next.js 全栈')).toBe(7 + 1 + 4);
  });
});

describe('truncateByWidth', () => {
  it('未超限时原样返回', () => {
    expect(truncateByWidth('林圣轩', 40)).toBe('林圣轩');
  });

  it('超限时按视觉宽度截断并加省略号', () => {
    const result = truncateByWidth('这是一个非常非常长的站点名称用于测试截断', 20);
    expect(visualWidth(result)).toBeLessThanOrEqual(20);
    expect(result.endsWith('…')).toBe(true);
  });

  it('空串安全', () => {
    expect(truncateByWidth('', 10)).toBe('');
  });
});

describe('wrapDescription', () => {
  it('空描述返回空数组', () => {
    expect(wrapDescription('   ')).toEqual([]);
  });

  it('短描述单行返回', () => {
    expect(wrapDescription('记录技术与生活')).toEqual(['记录技术与生活']);
  });

  it('折叠空白字符', () => {
    expect(wrapDescription('  Next.js   全栈\n开发 ')).toEqual(['Next.js 全栈 开发']);
  });

  it('长描述最多两行且每行不超视觉宽度', () => {
    const lines = wrapDescription(
      '这是一段很长的站点简介用来测试自动折行效果确保每行视觉宽度不会超过上限并且最多只显示两行',
    );
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(visualWidth(line)).toBeLessThanOrEqual(38);
    }
  });
});

describe('buildOgTexts', () => {
  it('用站点名与简介组装，空站名有兜底', () => {
    const texts = buildOgTexts('', '记录技术写作与生活随笔');
    expect(texts.title).toBe('技术博客');
    expect(texts.descriptionLines).toEqual(['记录技术写作与生活随笔']);
  });

  it('简介过长时被限制在两行内', () => {
    const texts = buildOgTexts(
      '林圣轩的技术博客',
      '分享 Next.js、全栈开发与 AI 工程实践，记录踩过的坑、做过的优化与读过的书。' +
        '这里有关于前端性能、后端架构、数据库调优的长期系列文章，也有关于写作与技术成长的随笔。',
    );
    expect(texts.title).toBe('林圣轩的技术博客');
    expect(texts.descriptionLines.length).toBeLessThanOrEqual(2);
  });
});
