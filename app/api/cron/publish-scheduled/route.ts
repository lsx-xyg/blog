/**
 * T12 定时发布：扫描并发布到期的定时文章
 *
 * GET /api/cron/publish-scheduled
 *
 * 鉴权：CRON_SECRET 环境变量（请求头 x-cron-secret 或 query 参数 secret）
 * - 未配置 CRON_SECRET 时，接口返回 403（防止未授权访问）
 * - 配置后，请求必须携带正确的 secret 才能调用
 *
 * 两套实现：
 * - VERCEL 模式：cron-job.org 定时调用此接口
 * - SERVER 模式：node-cron 内置定时任务调用此接口
 *
 * 幂等设计：
 * - 只扫描 status = SCHEDULED 且 scheduledAt <= now 的文章
 * - 已发布的文章不会重复发布
 * - 双重检查（WHERE status = SCHEDULED）防止并发重复发布
 */
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { publishScheduledPosts } from '@/lib/posts/server';
import { verifyCronRequest } from '@/lib/cron/server';
import { notifyPostsChanged } from '@/lib/seo/server';
import { AppError } from '@/lib/api/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  // 鉴权：统一走共用模块（header 或 query，恒定时间比较）
  const auth = await verifyCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: `未授权：${auth.error}` }, { status: auth.status });
  }

  try {
    // 扫描并发布到期的定时文章
    const published = await publishScheduledPosts();

    // 失效缓存（首页 + 所有发布的文章页）
    if (published.length > 0) {
      revalidatePath('/');
      for (const post of published) {
        revalidatePath(`/posts/${post.slug ?? post.id}`);
      }
      // IndexNow 旁路推送：定时到期的文章发布即通知（失败不影响发布结果）
      after(() => notifyPostsChanged(published));
    }

    return NextResponse.json({
      success: true,
      publishedCount: published.length,
      published: published.map((p) => ({ id: p.id, slug: p.slug })),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // 原始异常仅记入服务端日志，不回传客户端（防信息泄漏）
    console.error('定时发布扫描失败：', error);
    return AppError.internal('定时发布扫描失败', error).toResponse();
  }
}
