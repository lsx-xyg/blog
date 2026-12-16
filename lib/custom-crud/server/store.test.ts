import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * store 单测：mock db 链（与 lib/audit/server/audit.test.ts 同思路）
 * 链式形态按本 store 的调用面实现：
 *   select().from().orderBy() | select().from().where()
 *   insert().values().returning() | update().set().where().returning()
 *   delete().where().returning()
 */
const dbState = vi.hoisted(() => ({
  selectRows: [] as unknown[],
  inserted: [] as Array<Record<string, unknown>>,
  updatedSets: [] as Array<Record<string, unknown>>,
  deletedWith: [] as unknown,
  returningRows: [] as unknown[],
}));

vi.mock('@/db', () => ({
  db: {
    select: () => ({
      from: () => ({
        // where 返回「可直接 await 的数组 + 可继续 orderBy 的链」（兼容两种调用面）
        where: () => ({
          orderBy: () => Promise.resolve(dbState.selectRows),
          then: (res: (v: unknown[]) => unknown, rej: (e: unknown) => unknown) =>
            Promise.resolve(dbState.selectRows).then(res, rej),
        }),
        orderBy: () => Promise.resolve(dbState.selectRows),
      }),
    }),
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        dbState.inserted.push(v);
        return { returning: async () => dbState.returningRows };
      },
    }),
    update: () => ({
      set: (s: Record<string, unknown>) => {
        dbState.updatedSets.push(s);
        return {
          where: () => ({ returning: async () => dbState.returningRows }),
        };
      },
    }),
    delete: () => ({
      where: () => {
        dbState.deletedWith = dbState.returningRows;
        return { returning: async () => dbState.returningRows };
      },
    }),
  },
}));

vi.mock('@/db/schema', () => ({
  customResources: {
    id: 'id',
    key: 'key',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    $inferSelect: {} as never,
  },
  customRecords: { id: 'id', resourceId: 'resource_id', createdAt: 'created_at' },
}));
vi.mock('drizzle-orm', () => ({
  and: (...args: unknown[]) => args,
  desc: () => 'desc',
  eq: (a: unknown, b: unknown) => [a, b],
}));

import { AppError } from '@/lib/api/server/app-error';
import {
  createRecord,
  createResource,
  deleteRecord,
  deleteResource,
  getResourceByKey,
  listRecords,
  listResources,
  updateRecord,
  updateResource,
} from './store';

const row = {
  id: 'r1',
  key: 'bookmarks',
  name: '书签',
  description: null,
  fields: [{ key: 'title', label: '标题', type: 'text', required: true, inList: true }],
  enabled: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

beforeEach(() => {
  dbState.selectRows = [];
  dbState.inserted = [];
  dbState.updatedSets = [];
  dbState.returningRows = [];
  dbState.deletedWith = null;
});

describe('资源定义', () => {
  it('listResources 返回视图（fields 透传 + ISO 时间）', async () => {
    dbState.selectRows = [row];
    const items = await listResources();
    expect(items[0].key).toBe('bookmarks');
    expect(items[0].fields[0].key).toBe('title');
    expect(items[0].createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('getResourceByKey 命中/未命中', async () => {
    dbState.selectRows = [row];
    expect((await getResourceByKey('bookmarks'))?.id).toBe('r1');
    dbState.selectRows = [];
    expect(await getResourceByKey('nope')).toBeNull();
  });

  it('createResource：key 重复抛 conflict，不再插入', async () => {
    dbState.selectRows = [row];
    await expect(
      createResource({
        name: '书签',
        key: 'bookmarks',
        fields: [{ key: 'title', label: '标题', type: 'text', required: true, inList: true }],
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(dbState.inserted).toHaveLength(0);
  });

  it('createResource：新 key 插入定义', async () => {
    dbState.selectRows = [];
    dbState.returningRows = [row];
    await createResource({
      name: '书签',
      key: 'bookmarks',
      description: 'x',
      fields: [{ key: 'title', label: '标题', type: 'text', required: true, inList: true }],
    });
    expect(dbState.inserted[0]).toMatchObject({ key: 'bookmarks', description: 'x' });
  });

  it('updateResource 未命中抛 404', async () => {
    dbState.returningRows = [];
    await expect(updateResource('nope', { name: 'n', fields: [] })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('updateResource 命中回写 name/fields/updatedAt', async () => {
    dbState.returningRows = [row];
    const item = await updateResource('bookmarks', {
      name: '新书签',
      fields: [{ key: 'title', label: '标题', type: 'text', required: true, inList: true }],
    });
    expect(dbState.updatedSets[0]).toMatchObject({ name: '新书签' });
    expect(item.name).toBe('书签'); // returning mock 返回旧行，仅断言写入面
  });

  it('deleteResource 未命中抛 404', async () => {
    dbState.returningRows = [];
    await expect(deleteResource('nope')).rejects.toBeInstanceOf(AppError);
  });
});

describe('记录', () => {
  it('listRecords 按 resourceId 查询', async () => {
    dbState.selectRows = [
      {
        id: 'c1',
        resourceId: 'r1',
        data: { title: 'hi' },
        createdAt: new Date('2026-01-02T00:00:00Z'),
        updatedAt: new Date('2026-01-02T00:00:00Z'),
      },
    ];
    const items = await listRecords('r1');
    expect(items[0].data).toEqual({ title: 'hi' });
    expect(items[0].createdAt).toBe('2026-01-02T00:00:00.000Z');
  });

  it('createRecord 写入 resourceId + data', async () => {
    dbState.returningRows = [
      {
        id: 'c1',
        resourceId: 'r1',
        data: { title: 'hi' },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
    await createRecord('r1', { title: 'hi' });
    expect(dbState.inserted[0]).toMatchObject({ resourceId: 'r1', data: { title: 'hi' } });
  });

  it('updateRecord 未命中抛 404', async () => {
    dbState.returningRows = [];
    await expect(updateRecord('r1', 'c1', { title: 'x' })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('deleteRecord 未命中抛 404', async () => {
    dbState.returningRows = [];
    await expect(deleteRecord('r1', 'c1')).rejects.toBeInstanceOf(AppError);
  });
});
