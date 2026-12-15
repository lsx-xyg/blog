import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  rows: [] as unknown[],
  inserted: [] as Array<Record<string, unknown>>,
  limit: null as number | null,
  insertShouldFail: false,
}));

vi.mock('@/db', () => ({
  db: {
    insert: () => ({
      values: async (v: Record<string, unknown>) => {
        if (dbState.insertShouldFail) throw new Error('db down');
        dbState.inserted.push(v);
      },
    }),
    select: () => ({
      from: () => ({
        orderBy: () => ({
          limit: async (n: number) => {
            dbState.limit = n;
            return dbState.rows;
          },
        }),
      }),
    }),
  },
}));
vi.mock('@/db/schema', () => ({ adminAuditLogs: { createdAt: 'created_at' } }));
vi.mock('drizzle-orm', () => ({ desc: () => 'desc' }));

import {
  AUDIT_LOG_DEFAULT_LIMIT,
  AUDIT_LOG_MAX_LIMIT,
  listAdminAuditLogs,
  recordAdminAudit,
} from './audit';

beforeEach(() => {
  dbState.rows = [];
  dbState.inserted = [];
  dbState.limit = null;
  dbState.insertShouldFail = false;
});

describe('admin audit', () => {
  it('recordAdminAudit 写入动作/方法/路径/状态，actorId 缺省为 null', async () => {
    await recordAdminAudit({ action: 'nav.create', method: 'POST', path: '/api/x', status: 200 });
    expect(dbState.inserted[0]).toEqual({
      actorId: null,
      action: 'nav.create',
      method: 'POST',
      path: '/api/x',
      status: 200,
    });
  });

  it('recordAdminAudit 带操作者时写入 actorId', async () => {
    await recordAdminAudit({
      actorId: 'u1',
      action: 'nav.delete',
      method: 'DELETE',
      path: '/api/x/1',
      status: 404,
    });
    expect(dbState.inserted[0]?.actorId).toBe('u1');
    expect(dbState.inserted[0]?.status).toBe(404);
  });

  it('审计写入失败只吞掉错误，不影响主流程', async () => {
    dbState.insertShouldFail = true;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      recordAdminAudit({ action: 'a', method: 'GET', path: '/p', status: 200 }),
    ).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('listAdminAuditLogs 默认 limit 为 100 并返回查询结果', async () => {
    dbState.rows = [{ id: 'log1' }];
    const logs = await listAdminAuditLogs();
    expect(logs).toEqual([{ id: 'log1' }]);
    expect(dbState.limit).toBe(AUDIT_LOG_DEFAULT_LIMIT);
  });

  it('listAdminAuditLogs 对 limit 做上下界钳制', async () => {
    await listAdminAuditLogs({ limit: 0 });
    expect(dbState.limit).toBe(1);
    await listAdminAuditLogs({ limit: 99999 });
    expect(dbState.limit).toBe(AUDIT_LOG_MAX_LIMIT);
    await listAdminAuditLogs({ limit: 20 });
    expect(dbState.limit).toBe(20);
  });
});
