import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { auth, adminDenied } from '@/lib/auth/server';
import { isAdminUser } from '@/lib/shared';
import { db } from '@/db';
import { userEvents } from '@/db/schema';
import { GUIDE_TRIGGER_EVENT } from '@/lib/guides/shared';
import { apiError } from '@/lib/admin/server';

/**
 * 用户行为事件上报 API（user_events 表）
 *
 * POST /api/admin/guides/track - 记录一次埋点事件（click_count 条件的数据源）
 * 请求体：{ event: "event_click", target: "reveal-view" }
 * target 与 data-guide 锚点值 / event_click 条件 value 使用同一标识。
 */

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return adminDenied();
  }

  let body: { event?: unknown; target?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiError('请求格式错误', 400);
  }

  const event = body.event;
  const target = body.target;
  if (typeof event !== 'string' || !event.trim()) {
    return apiError('event 必填', 400);
  }
  if (typeof target !== 'string' || !target.trim()) {
    return apiError('target 必填', 400);
  }

  // 仅接受已知事件类型，防止行为表被任意写入
  if (event !== GUIDE_TRIGGER_EVENT) {
    return apiError('不支持的事件类型', 400);
  }

  await db.insert(userEvents).values({
    userId: session.user.id,
    event,
    target: target.trim(),
  });

  return NextResponse.json({ ok: true });
}
