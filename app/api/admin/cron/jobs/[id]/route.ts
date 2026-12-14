/**
 * GET /api/admin/cron/jobs/[id] - 获取单个定时任务详情
 * PATCH /api/admin/cron/jobs/[id] - 更新定时任务
 * DELETE /api/admin/cron/jobs/[id] - 删除定时任务
 */
import { NextResponse } from 'next/server';
import { requireAdmin, adminDenied } from '@/lib/auth/server';
import { getCronJob, updateCronJob, deleteCronJob } from '@/lib/cron/server';
import type { CronJobConfig } from '@/lib/types/cron';
import { apiError, apiErrorFrom } from '@/lib/admin/server';

export const dynamic = 'force-dynamic';

/** 获取单个定时任务详情 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin(req))) return adminDenied();

  try {
    const { id } = await params;
    const jobId = Number.parseInt(id, 10);
    if (Number.isNaN(jobId)) {
      return apiError('无效的任务 ID', 400);
    }

    const job = await getCronJob(jobId);
    return NextResponse.json({ job });
  } catch (error) {
    return apiErrorFrom(error, '获取定时任务详情失败', '获取定时任务详情失败：');
  }
}

/** 更新定时任务 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin(req))) return adminDenied();

  try {
    const { id } = await params;
    const jobId = Number.parseInt(id, 10);
    if (Number.isNaN(jobId)) {
      return apiError('无效的任务 ID', 400);
    }

    const body = (await req.json()) as { job: Partial<CronJobConfig> };
    await updateCronJob(jobId, body.job);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiErrorFrom(error, '更新定时任务失败', '更新定时任务失败：');
  }
}

/** 删除定时任务 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin(req))) return adminDenied();

  try {
    const { id } = await params;
    const jobId = Number.parseInt(id, 10);
    if (Number.isNaN(jobId)) {
      return apiError('无效的任务 ID', 400);
    }

    await deleteCronJob(jobId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiErrorFrom(error, '删除定时任务失败', '删除定时任务失败：');
  }
}
