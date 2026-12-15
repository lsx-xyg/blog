import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  selectRows: [] as unknown[][],
  insertedValues: [] as Record<string, unknown>[],
  updatedSets: [] as Record<string, unknown>[],
  deleted: 0,
  returnedRow: null as unknown,
  selectShouldFail: false,
}));

vi.mock('@/db', () => {
  const chain = () => {
    const result = dbState.selectRows.shift() ?? [];
    const self: Record<string, unknown> = {
      from: () => self,
      orderBy: () =>
        dbState.selectShouldFail
          ? Promise.reject(new Error('relation "nav_items" does not exist'))
          : Promise.resolve(result),
    };
    return self;
  };
  return {
    db: {
      select: () => chain(),
      insert: () => ({
        values: (v: Record<string, unknown>) => {
          dbState.insertedValues.push(v);
          return { returning: async () => [dbState.returnedRow] };
        },
      }),
      update: () => ({
        set: (s: Record<string, unknown>) => {
          dbState.updatedSets.push(s);
          return {
            where: () => ({
              returning: async () => (dbState.returnedRow ? [dbState.returnedRow] : []),
            }),
          };
        },
      }),
      delete: () => ({
        where: async () => {
          dbState.deleted += 1;
        },
      }),
    },
  };
});

vi.mock('@/db/schema', () => ({
  navItems: { id: 'id', sortOrder: 'sort_order', createdAt: 'created_at' },
}));
vi.mock('drizzle-orm', () => ({ eq: () => 'eq', asc: () => 'asc' }));

import { DEFAULT_NAV_ITEMS } from '../shared';
import {
  createNavItem,
  deleteNavItem,
  getVisibleNavItems,
  listNavItems,
  reorderNavItems,
  updateNavItem,
} from './store';

const ROW = {
  id: 'n1',
  href: '/about',
  label: '关于',
  icon: 'user',
  visible: true,
  external: false,
  sortOrder: 1,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

beforeEach(() => {
  dbState.selectRows = [];
  dbState.insertedValues = [];
  dbState.updatedSets = [];
  dbState.deleted = 0;
  dbState.returnedRow = ROW;
  dbState.selectShouldFail = false;
});

describe('nav store', () => {
  it('listNavItems 把 DB 行映射为视图模型', async () => {
    dbState.selectRows = [[{ ...ROW, icon: 'nope' }]];
    const items = await listNavItems();
    expect(items).toEqual([
      {
        id: 'n1',
        href: '/about',
        label: '关于',
        icon: null,
        visible: true,
        external: false,
        sortOrder: 1,
      },
    ]);
  });

  it('getVisibleNavItems 只返回可见项且按 sortOrder 排序', async () => {
    dbState.selectRows = [
      [
        { ...ROW, id: 'b', sortOrder: 2, visible: true },
        { ...ROW, id: 'hidden', sortOrder: 0, visible: false },
        { ...ROW, id: 'a', sortOrder: 1, visible: true },
      ],
    ];
    const items = await getVisibleNavItems();
    expect(items.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('getVisibleNavItems 在表为空时回落默认 5 项（迁移未播种场景）', async () => {
    dbState.selectRows = [[]];
    const items = await getVisibleNavItems();
    expect(items).toEqual(DEFAULT_NAV_ITEMS);
  });

  it('getVisibleNavItems 读库失败（如表尚未迁移）时回落默认导航而不抛错', async () => {
    dbState.selectShouldFail = true;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const items = await getVisibleNavItems();
    expect(items).toEqual(DEFAULT_NAV_ITEMS);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('createNavItem 使用默认值（visible=true / external=false / icon=null）', async () => {
    dbState.returnedRow = { ...ROW, icon: null, sortOrder: 0 };
    const view = await createNavItem({ href: '/about', label: '关于' });
    expect(dbState.insertedValues[0]).toEqual({
      href: '/about',
      label: '关于',
      icon: null,
      visible: true,
      external: false,
      sortOrder: 0,
    });
    expect(view.href).toBe('/about');
    expect(view.icon).toBeNull();
  });

  it('updateNavItem 只写入传入字段（含 icon 置空）', async () => {
    await updateNavItem('n1', { label: '新名称', icon: null });
    const patch = dbState.updatedSets[0];
    expect(patch).toMatchObject({ label: '新名称', icon: null });
    expect(patch).not.toHaveProperty('href');
    expect(patch.updatedAt).toBeInstanceOf(Date);
  });

  it('updateNavItem 找不到记录时返回 null', async () => {
    dbState.returnedRow = null;
    expect(await updateNavItem('missing', { label: 'x' })).toBeNull();
  });

  it('deleteNavItem 执行 delete', async () => {
    await deleteNavItem('n1');
    expect(dbState.deleted).toBe(1);
  });

  it('reorderNavItems 按数组下标重写 sortOrder', async () => {
    await reorderNavItems(['b', 'a']);
    expect(dbState.updatedSets).toHaveLength(2);
    expect(dbState.updatedSets[0]).toMatchObject({ sortOrder: 0 });
    expect(dbState.updatedSets[1]).toMatchObject({ sortOrder: 1 });
  });
});
