/**
 * OG 分享图文案组装（纯函数，可单测）。
 *
 * Satori（next/og 底层）不支持 CSS 的 line-clamp / text-overflow，
 * 所以标题与简介必须在传给 ImageResponse 前按字符数截断、手动分行。
 * 中文按字符计宽（一个汉字约等于两个英文字符的宽度），这里统一按
 * 「视觉宽度」计算：ASCII 记 1，其余记 2。
 */

/** 1200×630 下标题单行最大视觉宽度（px 折算后的经验值） */
const TITLE_MAX_WIDTH = 40;
/** 简介每行视觉宽度，手动换行 */
const DESC_LINE_WIDTH = 38;
/** 最多显示行数 */
const DESC_MAX_LINES = 2;

/** 计算视觉宽度：ASCII 半角记 1，全角（中文/标点）记 2 */
export function visualWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) < 0x80 ? 1 : 2;
  }
  return width;
}

/** 按视觉宽度截断，超出时末尾加省略号 */
export function truncateByWidth(text: string, maxWidth: number): string {
  if (visualWidth(text) <= maxWidth) return text;

  let width = 0;
  let result = '';
  for (const ch of text) {
    const w = ch.charCodeAt(0) < 0x80 ? 1 : 2;
    if (width + w > maxWidth - 2) break; // 预留省略号的宽度
    result += ch;
    width += w;
  }
  return `${result.trimEnd()}…`;
}

/**
 * 把简介按视觉宽度手动折行，最多 DESC_MAX_LINES 行，超出在末行加省略号。
 */
export function wrapDescription(description: string): string[] {
  const clean = description.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const lines: string[] = [];
  let line = '';
  let width = 0;

  for (const ch of clean) {
    const w = ch.charCodeAt(0) < 0x80 ? 1 : 2;
    if (width + w > DESC_LINE_WIDTH) {
      lines.push(line.trimEnd());
      line = '';
      width = 0;
      if (lines.length === DESC_MAX_LINES) break;
    }
    line += ch;
    width += w;
  }
  if (lines.length < DESC_MAX_LINES && line.trim()) {
    lines.push(line.trimEnd());
  }

  // 若还有剩余内容，末行加省略号
  const consumed = lines.join('').length;
  if (consumed < clean.length) {
    lines[lines.length - 1] = `${truncateByWidth(lines[lines.length - 1], DESC_LINE_WIDTH)}`;
  }
  return lines;
}

export interface OgTexts {
  title: string;
  descriptionLines: string[];
}

/** 从站点设置组装 OG 图文案：标题截断 + 简介折行 */
export function buildOgTexts(name: string, description: string): OgTexts {
  return {
    title: truncateByWidth(name.trim() || '技术博客', TITLE_MAX_WIDTH),
    descriptionLines: wrapDescription(description).slice(0, DESC_MAX_LINES),
  };
}
