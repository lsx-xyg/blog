/**
 * 定时备份触发接口（T13）
 *
 * GET - 由 cron-job.org 或 node-cron 定时调用，触发自动备份
 *
 * 鉴权方式：
 * - 请求头 x-cron-secret 或 query 参数 secret
 * - 未配置 CRON_SECRET 时拒绝所有请求
 * - 支持动态配置的 CRON_SECRET（环境变量 > DB 加密配置）
 */

import { NextResponse } from 'next/server';
import { createBackup } from '@/lib/backup/server';
import { verifyCronRequest } from '@/lib/cron/server';
import { BackupTrigger } from '@/lib/types/backup';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // 统一鉴权：header 或 query，恒定时间比较
    const auth = await verifyCronRequest(request);
    if (!auth.ok) {
      console.warn(`[cron/backup] ${auth.error}`);
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    // 执行自动备份
    console.log('[cron/backup] 开始执行自动备份...');
    const { record } = await createBackup(BackupTrigger.AUTO);
    console.log(`[cron/backup] 自动备份完成: ${record.id}`);

    return NextResponse.json({
      success: true,
      backupId: record.id,
      fileKey: record.fileKey,
      size: record.size,
    });
  } catch (e) {
    console.error('[cron/backup] 自动备份失败:', e);
    return NextResponse.json({ error: '自动备份失败' }, { status: 500 });
  }
}
