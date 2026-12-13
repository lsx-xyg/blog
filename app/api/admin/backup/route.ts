/**
 * 备份管理 API（T13）
 *
 * GET  - 获取备份列表
 * POST - 创建新备份（手动触发）
 */

import { NextResponse } from 'next/server';
import { requireAdmin, apiErrorFrom } from '@/lib/admin/server';
import { createBackup, listBackups } from '@/lib/backup/server';
import { BackupTrigger } from '@/lib/types/backup';

export const dynamic = 'force-dynamic';

/** 获取备份列表 */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const backups = await listBackups(50);
    return NextResponse.json({ backups });
  } catch (error) {
    return apiErrorFrom(error, '获取备份列表失败', '获取备份列表失败：');
  }
}

/** 创建新备份（手动触发） */
export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { record, downloadUrl } = await createBackup(BackupTrigger.MANUAL);
    return NextResponse.json({ backup: record, downloadUrl });
  } catch (error) {
    return apiErrorFrom(error, '创建备份失败', '创建备份失败：');
  }
}
