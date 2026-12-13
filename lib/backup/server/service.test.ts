/**
 * 备份编排层错误语义测试
 *
 * 只钉一件事：服务层抛的是带语义的 AppError，而不是裸 Error。
 * 路由层靠 apiErrorFrom 读 status 决定响应码——若这里退回裸 Error，
 * 「下载已删除的备份」会重新变成 500 而不是 404，前端无法区分。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCode } from '@/lib/api/server/app-error';

/** 让 db.select() 返回空结果，模拟「记录不存在」 */
const dbMock = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  return { limit, select };
});

vi.mock('@/db', () => ({ db: { select: dbMock.select, delete: vi.fn(), insert: vi.fn() } }));
vi.mock('@/lib/storage/server', () => ({
  getPrivateStorageDriver: vi.fn(),
  getPrivateStorageDriverByType: vi.fn(),
}));
vi.mock('@/lib/settings/server', () => ({ getBackupSettings: vi.fn() }));

import { deleteBackup, downloadBackup, importBackup } from './service';
import { BACKUP_VERSION } from './codec';

beforeEach(() => {
  dbMock.limit.mockReset();
  dbMock.limit.mockResolvedValue([]);
});

describe('备份记录不存在', () => {
  it('downloadBackup 抛 404，而不是裸 Error', async () => {
    const error = await downloadBackup('missing-id').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(404);
    expect((error as AppError).code).toBe(ErrorCode.NOT_FOUND);
  });

  it('deleteBackup 抛 404，而不是裸 Error', async () => {
    const error = await deleteBackup('missing-id').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(404);
  });

  it('错误文案不拼接传入的 id（错误信息不承载变量）', async () => {
    const error = await downloadBackup('../../../etc/passwd').catch((e: unknown) => e);

    expect((error as AppError).message).toBe('备份记录不存在');
    expect((error as AppError).message).not.toContain('passwd');
  });
});

describe('备份版本不匹配', () => {
  it('抛 400（用户换一份文件即可修复），并带上双方版本号', async () => {
    const error = await importBackup({ version: '0.9', tables: {} } as never).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect((error as AppError).message).toContain('0.9');
    expect((error as AppError).message).toContain(BACKUP_VERSION);
  });
});
