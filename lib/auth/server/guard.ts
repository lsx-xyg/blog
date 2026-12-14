/** 后台 API 鉴权：未登录 / 非管理员一律 404 伪装（防探测，SPEC §6） */
import { AppError } from '@/lib/api/server/app-error';
import { auth } from '@/lib/auth/server';
import { isAdminUser } from '@/lib/shared';

export async function requireAdmin(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  return isAdminUser(session?.user) ? session : null;
}

/**
 * 鉴权失败响应：404 伪装。
 *
 * 与 defineRoute 的 `auth: 'admin'` 共用同一形态（`AppError.notFound()`），
 * 这样三种写法（defineRoute / lib/auth/server / lib/admin/server）的未授权
 * 响应完全一致：`{ error: 'Not Found', code: 'NOT_FOUND' }` + 404。
 * 带 code 是为了让前端能稳定区分「资源不存在」与「鉴权失败被伪装」。
 */
export function adminDenied(): Response {
  return AppError.notFound().toResponse();
}
