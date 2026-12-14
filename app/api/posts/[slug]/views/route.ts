import { NextResponse } from 'next/server';
import { getPublishedPostBySlugOrId, incrementViewCount } from '@/lib/posts/server';
import { VIEW_DEDUP_COOKIE, VIEW_DEDUP_MAX_AGE, hasViewed, markViewed } from '@/lib/posts/shared';
import { apiError } from '@/lib/admin/server';

export const dynamic = 'force-dynamic';

/** 浏览量 +1（公开接口，客户端上报；原子自增 + Cookie 去重） */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPublishedPostBySlugOrId(slug);
  if (!post) {
    return apiError('文章不存在', 404);
  }

  // 去重：同一浏览器 24h 内对同一文章只计一次
  const viewedCookie = req.headers.get('cookie');
  const cookieValue = parseCookie(viewedCookie, VIEW_DEDUP_COOKIE);
  const alreadyViewed = hasViewed(cookieValue, slug);

  if (alreadyViewed) {
    return NextResponse.json({ viewCount: post.viewCount, counted: false });
  }

  const [updated] = await incrementViewCount(post.id);
  const response = NextResponse.json({
    viewCount: updated?.viewCount ?? post.viewCount + 1,
    counted: true,
  });
  response.cookies.set(VIEW_DEDUP_COOKIE, markViewed(cookieValue, slug), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: VIEW_DEDUP_MAX_AGE,
  });
  return response;
}

/** 从 Cookie 请求头中取出指定名称的值（未 URL 解码，交给 parseViewedSlugs 处理） */
function parseCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}
