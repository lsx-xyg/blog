'use client';

/**
 * 后台导航管理（nav_items 表）
 * - 新建/编辑/删除/搜索：CrudManager 脚手架
 * - 上移/下移排序：curd rowActions + POST /api/admin/nav-items/reorder
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { CrudManager, type CrudColumn, type CrudField } from '@/components/crud/crud-manager';
import { useCrudResource } from '@/components/crud/use-crud-resource';
import { useToast } from '@/components/ui/toast';
import { NAV_ICON_KEYS, NAV_ICON_LABELS } from '@/lib/nav/shared';

type NavRow = {
  id: string;
  href: string;
  label: string;
  icon: string | null;
  visible: boolean;
  external: boolean;
  sortOrder: number;
};

const FIELDS: CrudField[] = [
  { name: 'label', label: '名称', required: true, placeholder: '如：相册' },
  { name: 'href', label: '链接', required: true, placeholder: '/gallery 或 https://…' },
  {
    name: 'icon',
    label: '图标（移动端底栏显示）',
    type: 'select',
    options: [
      { value: '', label: '无' },
      ...NAV_ICON_KEYS.map((key) => ({ value: key, label: NAV_ICON_LABELS[key] })),
    ],
  },
  { name: 'visible', label: '显示在导航中', type: 'switch' },
  { name: 'external', label: '外链（新窗口打开）', type: 'switch' },
];

const COLUMNS: CrudColumn<NavRow>[] = [
  {
    header: '名称',
    cell: (item) => <span className="font-medium">{item.label}</span>,
  },
  {
    header: '链接',
    cell: (item) => (
      <span className="font-mono text-xs text-muted-foreground">
        {item.href}
        {item.external ? ' ↗' : ''}
      </span>
    ),
  },
  {
    header: '图标',
    cell: (item) => <span className="text-muted-foreground">{item.icon ?? '—'}</span>,
  },
  {
    header: '状态',
    cell: (item) => (
      <span className={item.visible ? 'text-green-600' : 'text-muted-foreground'}>
        {item.visible ? '显示' : '隐藏'}
      </span>
    ),
  },
];

export function ManageNavigation() {
  const resource = useCrudResource<NavRow>('/api/admin/nav-items');
  const { showToast } = useToast();
  const [reordering, setReordering] = useState(false);

  const move = async (id: string, delta: number) => {
    const ids = resource.items.map((item) => item.id);
    const index = ids.indexOf(id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ids.length || reordering) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];

    setReordering(true);
    try {
      const res = await fetch('/api/admin/nav-items/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error('reorder failed');
      await resource.reload();
    } catch {
      showToast('排序保存失败，请重试', 'error');
    } finally {
      setReordering(false);
    }
  };

  return (
    <CrudManager<NavRow>
      title="导航管理"
      description={`共 ${resource.items.length} 项 · 前台导航与移动端底栏共用这份数据`}
      resource={resource}
      columns={COLUMNS}
      fields={FIELDS}
      newLabel="新建导航"
      emptyTitle="还没有导航项"
      searchText={(item) => `${item.label} ${item.href}`}
      mobileCard={(item) => (
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">{item.label}</span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                item.visible ? 'bg-green-500/10 text-green-600' : 'bg-muted text-muted-foreground'
              }`}
            >
              {item.visible ? '显示' : '隐藏'}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
            {item.href}
            {item.external ? ' ↗' : ''}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">图标：{item.icon ?? '—'}</p>
        </div>
      )}
      rowActions={(item) => {
        const index = resource.items.findIndex((i) => i.id === item.id);
        return (
          <>
            <button
              type="button"
              onClick={() => void move(item.id, -1)}
              disabled={index <= 0 || reordering}
              title="上移"
              aria-label={`上移 ${item.label}`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent disabled:opacity-30 md:h-7 md:w-7"
            >
              <ArrowUp className="h-4 w-4 md:h-3.5 md:w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void move(item.id, 1)}
              disabled={index < 0 || index >= resource.items.length - 1 || reordering}
              title="下移"
              aria-label={`下移 ${item.label}`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent disabled:opacity-30 md:h-7 md:w-7"
            >
              <ArrowDown className="h-4 w-4 md:h-3.5 md:w-3.5" />
            </button>
          </>
        );
      }}
    />
  );
}
