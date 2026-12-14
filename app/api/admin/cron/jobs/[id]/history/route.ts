/**
 * GET /api/admin/cron/jobs/[id]/history - 获取任务执行历史
 */
import { NextResponse } from 'next/server';
import { requireAdmin, adminDenied } from '@/lib/auth/server';
import { getJobHistory } from '@/lib/cron/server';
import { apiError, apiErrorFrom } from '@/lib/admin/server';

export const dynamic = 'force-dynamic';

/** 获取任务执行历史 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin(req))) return adminDenied();

  try {
    const { id } = await params;
    const jobId = Number.parseInt(id, 10);
    if (Number.isNaN(jobId)) {
      return apiError('无效的任务 ID', 400);
    }

    const history = await getJobHistory(jobId);
    return NextResponse.json({ history });
  } catch (error) {
    return apiErrorFrom(error, '获取任务执行历史失败', '获取任务执行历史失败：');
  }
}
