import { NextResponse } from 'next/server';
import { z } from 'zod';
import { defineRoute } from '@/lib/api/server';
import { listFriendLinks, createFriendLink } from '@/lib/friend-links/server';

/**
 * 友链 API
 * GET /api/admin/friend-links - 获取所有友链
 * POST /api/admin/friend-links - 创建友链
 *
 * 使用 defineRoute 声明式封装：鉴权 / 入参校验 / 错误处理由框架统一收口。
 */

export const GET = defineRoute({
  auth: 'admin',
  handler: async () => {
    const links = await listFriendLinks();
    return { links };
  },
});

export const POST = defineRoute({
  auth: 'admin',
  body: z.object({
    name: z.string().trim().min(1, '名称不能为空'),
    url: z.string().trim().min(1, '链接不能为空'),
    avatarUrl: z.string().nullish(),
    description: z.string().optional(),
    tags: z.array(z.string()).optional(),
    sortOrder: z.number().optional(),
  }),
  handler: async ({ body }) => {
    const link = await createFriendLink({
      name: body.name,
      url: body.url,
      avatarUrl: body.avatarUrl ?? null,
      description: body.description ?? '',
      tags: body.tags ?? [],
      sortOrder: body.sortOrder ?? 0,
    });
    // 返回 Response 时框架原样透传，保留 201 语义
    return NextResponse.json({ link }, { status: 201 });
  },
});
