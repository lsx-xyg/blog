/**
 * 文章标题 → 语义化 slug（#30）
 *
 * 规则统一到 lib/shared/slug.ts 内核；此处保留 posts 域的语义入口与
 * 文章专属的长度上限（避免过长 URL），供编辑器客户端直接调用。
 */
import { slugifyCore } from '@/lib/shared/slug';

/** 文章 slug 最大长度（URL 友好） */
export const POST_SLUG_MAX_LENGTH = 80;

/** 由文章标题生成语义化 slug（保留中文、长度封顶） */
export function slugifyPostTitle(title: string): string {
  return slugifyCore(title, { maxLength: POST_SLUG_MAX_LENGTH });
}
