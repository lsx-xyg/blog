/**
 * 浏览量去重逻辑（P1：防止公开上报接口被脚本无限刷）
 *
 * 策略：用一个 httpOnly Cookie 记录当前浏览器「已计过数」的文章 slug，
 * 同一篇文章在窗口期内只计一次。Cookie 可被清除，无法做到绝对防刷，
 * 但能以极低成本挡住绝大多数脚本/重复上报，避免浏览量数据明显失真。
 */

export const VIEW_DEDUP_COOKIE = 'blog_viewed_posts';
/** 去重窗口：24 小时（秒），与 Cookie Max-Age 对齐 */
export const VIEW_DEDUP_MAX_AGE = 24 * 60 * 60;
/** Cookie 最多记录的文章数，超出后丢弃最旧的，避免 Cookie 无限膨胀 */
const MAX_TRACKED = 100;

/** 解析 Cookie 值为 slug 数组（去重且保序） */
export function parseViewedSlugs(cookieValue: string | undefined): string[] {
  if (!cookieValue) return [];
  try {
    const decoded = decodeURIComponent(cookieValue);
    const slugs = decoded
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return [...new Set(slugs)];
  } catch {
    return [];
  }
}

/** 判断 slug 是否已计过数 */
export function hasViewed(cookieValue: string | undefined, slug: string): boolean {
  return parseViewedSlugs(cookieValue).includes(slug);
}

/**
 * 将 slug 加入「已浏览」列表，返回新的 Cookie 值。
 * 超过上限时保留最近浏览的 MAX_TRACKED 条（数组尾部为最新）。
 */
export function markViewed(cookieValue: string | undefined, slug: string): string {
  const slugs = parseViewedSlugs(cookieValue).filter((s) => s !== slug);
  slugs.push(slug);
  const trimmed = slugs.length > MAX_TRACKED ? slugs.slice(-MAX_TRACKED) : slugs;
  return encodeURIComponent(trimmed.join(','));
}
