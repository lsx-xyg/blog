/**
 * slug 统一内核（#30 后续优化）
 *
 * 收敛此前散落三处的 slugify 规则（tags / toc / posts）：
 * - 保留中文/Unicode 字母数字，去除标点等非法字符
 * - 空白与连续连字符归一为单个连字符，去首尾连字符
 * - 可选小写与长度上限
 *
 * 设计取舍（经实测）：
 * - 不引入 @sindresorhus/slugify / slugify：两者会丢弃中文（"你好世界" → 空串），
 *   对中文博客是语义灾难；github-slugger 行为与本实现几乎一致但带状态，跨请求去重仍需查库。
 * - pinyin-pro 体积约 1.2MB 且逐字母拆解英文单词，得不偿失。
 * - 故保留内置纯函数实现，规则集中于此一处。
 */

/** 非法字符：保留单词字符、中日韩统一表意文字、空白与连字符 */
export const SLUG_STRIP_RE = /[^\w\u4e00-\u9fa5\s-]/g;

export interface SlugifyOptions {
  /** 是否转小写，默认 true */
  lower?: boolean;
  /** 最大长度（按 UTF-16 码元计），0/undefined 表示不截断；截断后去掉尾部连字符 */
  maxLength?: number;
}

/** 把任意文本归一为 URL/锚点友好的 slug */
export function slugifyCore(text: string, options: SlugifyOptions = {}): string {
  const { lower = true, maxLength } = options;
  let result = text;

  if (lower) result = result.toLowerCase();

  result = result
    .replace(SLUG_STRIP_RE, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (maxLength && maxLength > 0 && result.length > maxLength) {
    result = result.slice(0, maxLength).replace(/-+$/g, '');
  }

  return result;
}

/**
 * 生成不与已有值冲突的 slug。
 * 调用方提供 isTaken 判定（异步查 DB 或同步查内存集合均可），冲突时依次追加 -1、-2…
 * tags / posts 共用这一份去重算法，避免各写一份循环。
 */
export async function uniqueSlug(
  base: string,
  isTaken: (candidate: string) => boolean | Promise<boolean>,
): Promise<string> {
  if (!(await isTaken(base))) return base;
  let suffix = 1;
  while (await isTaken(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

/**
 * 查库结果 → 是否被占用（排除自身）。DB 去重函数的纯判定部分，便于单测。
 * rows 为命中的行（至少含 id）；excludeId 为编辑时排除的自身 id。
 */
export function isSlugTaken(rows: { id: string }[], excludeId?: string): boolean {
  return rows.length > 0 && !(excludeId && rows[0].id === excludeId);
}

/** 识别 PostgreSQL 唯一约束冲突（23505），用于路由兜底转成 409 */
export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  return code === '23505';
}
