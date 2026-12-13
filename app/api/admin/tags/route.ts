import { z } from 'zod';
import { defineRoute, routeError } from '@/lib/api/server';
import { createTag, getTagByName, listAllTags, listTagsWithCount } from '@/lib/tags/server';

/**
 * 标签 API
 * GET /api/admin/tags - 获取所有标签列表
 *   - ?withCount=true: 返回带关联数量的标签列表（用于标签管理页）
 *   - 默认: 返回简单标签列表（用于下拉提示）
 * POST /api/admin/tags - 创建标签 { name }
 *
 * 使用 defineRoute 声明式封装：鉴权 / 入参校验 / 错误处理由框架统一收口。
 */

export const GET = defineRoute({
  auth: 'admin',
  // 不用 z.coerce.boolean()（它会把字符串 "false" 误判为 true），用 enum 精确转换
  query: z.object({
    withCount: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  }),
  handler: async ({ query }) => {
    const tags = query.withCount ? await listTagsWithCount() : await listAllTags();
    return { tags };
  },
});

/** 创建标签 */
export const POST = defineRoute({
  auth: 'admin',
  body: z.object({
    name: z.string().trim().min(1, '标签名称不能为空'),
  }),
  handler: async ({ body }) => {
    const existing = await getTagByName(body.name);
    if (existing) {
      return routeError('同名标签已存在', 409);
    }
    const tag = await createTag(body.name);
    return { tag };
  },
});
