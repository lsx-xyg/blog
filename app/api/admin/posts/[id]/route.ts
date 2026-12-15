import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { posts } from '@/db/schema';
import { setPostTags } from '@/lib/posts/server';
import { uniqueSlug, isSlugTaken, isUniqueViolation } from '@/lib/shared/slug';

/** 查库去重并排除自身（编辑场景） */
async function dedupeSlug(base: string, excludeId: string) {
  return uniqueSlug(base, async (candidate) => {
    const rows = await db
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.slug, candidate))
      .limit(1);
    return isSlugTaken(rows, excludeId);
  });
}
import { requireAdmin, adminDenied } from '@/lib/auth/server';
import { notifyPostsChanged } from '@/lib/seo/server';
import { normalizeCoverUrl } from '@/lib/media/server';
import { POST_STATUS_VALUES, PostStatus } from '@/lib/types/posts';
import { apiError } from '@/lib/admin/server';

export const dynamic = 'force-dynamic';

/** 后台：更新文章（slug 留空 → 用 ID 兜底；置为 PUBLISHED 时补 publishedAt） */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin(req))) return adminDenied();
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) {
    return apiError('请求体无效', 400);
  }

  const existing = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  if (!existing[0]) {
    return apiError('文章不存在', 404);
  }

  const status = POST_STATUS_VALUES.includes(body.status) ? body.status : existing[0].status;

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string') patch.title = body.title.trim();
  if (typeof body.summary === 'string') patch.summary = body.summary;
  if (typeof body.content === 'string') patch.content = body.content;
  if (typeof body.coverUrl === 'string') {
    // 封面统一存媒体库相对路径（/m/xxx），避免 CDN 直链与 media.url 前缀不一致
    patch.coverUrl = await normalizeCoverUrl(body.coverUrl);
  }
  if (typeof body.featured === 'boolean') patch.featured = body.featured;
  if (
    body.scheduledAt === null ||
    (typeof body.scheduledAt === 'string' && !Number.isNaN(Date.parse(body.scheduledAt)))
  ) {
    patch.scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
  }
  // slug：显式传空串 → 用 ID 兜底；传值 → 去重（排除自身）；未传 → 保持原值
  if (typeof body.slug === 'string') {
    const trimmed = body.slug.trim();
    patch.slug = trimmed ? await dedupeSlug(trimmed, id) : id;
  }
  // 发布时补 publishedAt（已发布则保持）
  if (status === PostStatus.PUBLISHED && !existing[0].publishedAt) {
    patch.publishedAt = new Date();
  } else if (status !== PostStatus.PUBLISHED && existing[0].status === PostStatus.PUBLISHED) {
    patch.publishedAt = null;
  }
  patch.status = status;
  patch.updatedAt = new Date();

  const hasTags = Array.isArray(body.tags);

  // 更新文章 + 写入标签在同一个事务内，保证原子性（tags 非数组时保持原逻辑，兼容批量改状态）
  let updated: (typeof existing)[0] | undefined;
  try {
    if (hasTags) {
      const tags = body.tags.filter((t: unknown) => typeof t === 'string');
      updated = await db.transaction(async (tx) => {
        const [row] = await tx.update(posts).set(patch).where(eq(posts.id, id)).returning();
        await setPostTags(id, tags, tx);
        return row;
      });
    } else {
      const [row] = await db.update(posts).set(patch).where(eq(posts.id, id)).returning();
      updated = row;
    }
  } catch (error) {
    // 并发撞唯一索引 → 409（去重查重与插入间仍有极小竞态窗口）
    if (isUniqueViolation(error)) return apiError('slug 已被占用，请换一个', 409);
    throw error;
  }

  // 首页 + 文章页即时失效（旧 slug 页也可能已缓存）
  revalidatePath('/');
  revalidatePath(`/posts/${existing[0].slug ?? existing[0].id}`);
  revalidatePath(`/posts/${updated.slug ?? updated.id}`);

  // IndexNow 旁路推送：已发布的文章更新即通知（slug 变更时新旧 URL 都推，加速旧 URL 重抓）
  if (updated.status === PostStatus.PUBLISHED) {
    after(() => {
      const changed = [{ id: updated.id, slug: updated.slug }];
      const oldSlug = existing[0].slug;
      if (oldSlug && oldSlug !== updated.slug) changed.push({ id: updated.id, slug: oldSlug });
      return notifyPostsChanged(changed);
    });
  }

  return NextResponse.json({ post: updated });
}

/** 后台：删除文章（关联 post_tags 由外键 CASCADE 清理） */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin(req))) return adminDenied();
  const { id } = await params;
  const existing = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  const [deleted] = await db.delete(posts).where(eq(posts.id, id)).returning({ id: posts.id });

  if (!deleted) {
    return apiError('文章不存在', 404);
  }
  revalidatePath('/');
  if (existing[0]) revalidatePath(`/posts/${existing[0].slug ?? existing[0].id}`);
  return NextResponse.json({ ok: true });
}
