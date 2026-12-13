import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/server';
import { headers } from 'next/headers';
import { isAdminUser } from '@/lib/shared';
import { apiError, apiErrorFrom } from '@/lib/admin/server';
import { getMediaTags, setMediaTags } from '@/lib/media/server';

/**
 * 媒体标签 API
 * GET /api/admin/media/[id]/tags - 获取媒体的标签
 * PUT /api/admin/media/[id]/tags - 更新媒体的标签（全量替换，自动创建不存在的标签）
 */

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return apiError('未授权', 401);
  }

  const { id } = await params;

  try {
    const tags = await getMediaTags(id);
    return NextResponse.json({ tags });
  } catch (error) {
    return apiErrorFrom(error, '获取失败', '获取媒体标签失败：');
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return apiError('未授权', 401);
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const { tags } = body;

    if (!Array.isArray(tags)) {
      return apiError('tags 必须是数组', 400);
    }

    const updatedTags = await setMediaTags(id, tags);
    return NextResponse.json({ tags: updatedTags });
  } catch (error) {
    return apiErrorFrom(error, '更新失败', '更新媒体标签失败：');
  }
}
