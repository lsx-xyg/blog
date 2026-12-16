import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * store 单测：mock db 链（与 lib/custom-crud/server/store.test.ts 同思路）
 * 链式形态按本 store 的调用面实现：
 *   select().from().orderBy() | select().from().where()
 *   insert().values().returning() | update().set().where().returning()
 *   delete().where().returning()
 */
const dbState = vi.hoisted(() => ({
  selectRows: [] as unknown[],
  inserted: [] as Array<Record<string, unknown>>,
  updatedSets: [] as Array<Record<string, unknown>>,
  returningRows: [] as unknown[],
}));

vi.mock('@/db', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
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
      where: () => ({ returning: async () => dbState.returningRows }),
    }),
  },
}));

vi.mock('@/db/schema', () => ({
  customPages: {
    id: 'id',
    key: 'key',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    $inferSelect: {} as never,
  },
}));
vi.mock('drizzle-orm', () => ({
  desc: () => 'desc',
  eq: (a: unknown, b: unknown) => [a, b],
}));

import { AppError } from '@/lib/api/server/app-error';
import { createPage, deletePage, getPageByKey, listPages, updatePage } from './store';

const rowOf = (overrides: Partial<Record<string, unknown>> = {}) => ({
  id: 'page-1',
  key: 'my-page',
  name: '我的页面',
  description: null,
  config: { nodes: [] },
  enabled: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
  ...overrides,
});

beforeEach(() => {
  dbState.selectRows = [];
  dbState.inserted = [];
  dbState.updatedSets = [];
  dbState.returningRows = [];
});

describe('page store', () => {
  it('listPages 返回视图（Date → ISO，description null → undefined）', async () => {
    dbState.selectRows = [rowOf()];
    const pages = await listPages();
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({
      id: 'page-1',
      key: 'my-page',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(pages[0].description).toBeUndefined();
  });

  it('getPageByKey 命中与未命中', async () => {
    dbState.selectRows = [rowOf()];
    expect((await getPageByKey('my-page'))?.id).toBe('page-1');
    dbState.selectRows = [];
    expect(await getPageByKey('my-page')).toBeNull();
  });

  it('createPage 重复 key 抛 409', async () => {
    dbState.selectRows = [rowOf()];
    await expect(
      createPage({ key: 'my-page', name: 'x', config: { nodes: [] } }),
    ).rejects.toMatchObject({ ...AppError.conflict('x'), status: 409 });
    expect(dbState.inserted).toHaveLength(0);
  });

  it('createPage 成功写入并返回视图', async () => {
    dbState.selectRows = [];
    dbState.returningRows = [rowOf()];
    const page = await createPage({ key: 'my-page', name: '我的页面', config: { nodes: [] } });
    expect(dbState.inserted[0]).toMatchObject({ key: 'my-page', name: '我的页面' });
    expect(dbState.inserted[0].description).toBeNull();
    expect(page.key).toBe('my-page');
  });

  it('updatePage 未命中抛 404；enabled 未传时不写该列', async () => {
    dbState.returningRows = [];
    await expect(
      updatePage('my-page', { name: 'n', config: { nodes: [] } }),
    ).rejects.toBeInstanceOf(AppError);

    dbState.returningRows = [rowOf()];
    await updatePage('my-page', { name: 'n2', config: { nodes: [] } });
    expect(dbState.updatedSets[0]).not.toHaveProperty('enabled');
  });

  it('updatePage 传 enabled 时写入启停', async () => {
    dbState.returningRows = [rowOf()];
    await updatePage('my-page', { name: 'n', config: { nodes: [] }, enabled: false });
    expect(dbState.updatedSets[0]).toMatchObject({ enabled: false });
  });

  it('deletePage 未命中抛 404', async () => {
    dbState.returningRows = [];
    await expect(deletePage('nope')).rejects.toMatchObject({ status: 404 });
    dbState.returningRows = [{ id: 'page-1' }];
    await expect(deletePage('my-page')).resolves.toBeUndefined();
  });
});
