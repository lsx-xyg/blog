/**
 * 后台 API 公共壳：鉴权 + 统一错误响应。
 *
 * 目标：让每个 route.ts 只写「业务」，样板（鉴权、错误包装）收敛在这一处。
 * `apiError` / `apiErrorFrom` 已上提到 `lib/api/server/api-error`（公开路由也要用），
 * 这里 re-export 保持既有导入路径不变。
 */
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth/server';
import { isAdminUser } from '@/lib/shared';
import { AppError } from '@/lib/api/server';

export { apiError, apiErrorFrom } from '@/lib/api/server/api-error';

/**
 * 管理员鉴权守卫（与 `lib/auth/server` 的 `requireAdmin(req)` 同语义）。
 *
 * 未登录 / 非管理员一律 **404 伪装**（SPEC §6，防后台接口探测），响应形态与
 * `defineRoute` 的 `auth: 'admin'` 完全一致：`{ error: 'Not Found', code: 'NOT_FOUND' }`。
 * 此前这里返回 401，等于主动告诉扫描者「这里有个后台 API，只是你没登录」。
 *
 * @returns 通过时返回 null；未通过时返回可直接 return 的 404 响应
 */
export async function requireAdmin(): Promise<NextResponse | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return AppError.notFound().toResponse();
  }
  return null;
}
