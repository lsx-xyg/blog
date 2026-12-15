/**
 * 文章标题 → 语义化 slug（#30）
 *
 * 规则统一到 lib/shared/slug.ts 内核；此处保留 posts 域的语义入口与
 * 文章专属的长度上限（避免过长 URL），供编辑器客户端直接调用。
 */
import { slugifyCore, uniqueSlug } from '@/lib/shared/slug';

/** 文章 slug 最大长度（URL 友好） */
export const POST_SLUG_MAX_LENGTH = 80;

/** 由文章标题生成语义化 slug（保留中文、长度封顶） */
export function slugifyPostTitle(title: string): string {
  return slugifyCore(title, { maxLength: POST_SLUG_MAX_LENGTH });
}

/**
 * 存量文章 slug 回填计划（issue #30）
 *
 * 无 slug 的文章按标题生成语义化 slug，并在「现有 slug + 本批已分配」范围内去重，
 * 复用 uniqueSlug 算法，保证与后台新建/编辑时的分配规则一致。
 * 标题全为非法字符时兜底 `post-{id 前 8 位}`，避免生成空 slug。
 */
export async function planSlugBackfill(
  candidates: { id: string; title: string }[],
  takenSlugs: Iterable<string>,
): Promise<{ id: string; slug: string }[]> {
  const taken = new Set(takenSlugs);
  const plan: { id: string; slug: string }[] = [];

  for (const candidate of candidates) {
    const base = slugifyPostTitle(candidate.title) || `post-${candidate.id.slice(0, 8)}`;
    const slug = await uniqueSlug(base, (s) => taken.has(s));
    taken.add(slug);
    plan.push({ id: candidate.id, slug });
  }

  return plan;
}

/**
 * 旧 UUID 链接 → 新语义化 slug 链接的重定向目标。
 *
 * 请求参数是文章 id（历史 UUID 链接）且文章已配置 slug 时返回新路径，
 * 否则返回 null（访问的已经是 slug、或文章本就没有 slug）。
 */
export function legacyPostRedirectPath(
  requested: string,
  post: { id: string; slug: string | null },
): string | null {
  if (!post.slug || requested === post.slug || requested !== post.id) return null;
  return `/posts/${encodeURIComponent(post.slug)}`;
}
