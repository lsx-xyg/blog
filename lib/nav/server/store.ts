/**
 * 导航数据访问层（nav_items 表）
 */
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { navItems, type NewNavItemRow } from '@/db/schema';
import {
  DEFAULT_NAV_ITEMS,
  selectVisibleNavItems,
  toNavItemView,
  type NavItemCreateInput,
  type NavItemUpdateInput,
  type NavItemView,
} from '../shared';

/** 全部导航项（含隐藏，后台管理用），按 sortOrder 升序 */
export async function listNavItems(): Promise<NavItemView[]> {
  const rows = await db
    .select()
    .from(navItems)
    .orderBy(asc(navItems.sortOrder), asc(navItems.createdAt));
  return rows.map(toNavItemView);
}

/**
 * 前台可见导航：过滤 visible + 按 sortOrder 排序。
 * 表为空（迁移未播种）或读库失败（如预览环境尚未迁移 nav_items）时回落
 * DEFAULT_NAV_ITEMS，避免整站布局因导航读取失败而崩溃。
 */
export async function getVisibleNavItems(): Promise<NavItemView[]> {
  try {
    const all = await listNavItems();
    if (all.length === 0) return DEFAULT_NAV_ITEMS;
    return selectVisibleNavItems(all);
  } catch (error) {
    console.error('[nav] 读取导航失败，回落默认导航：', error);
    return DEFAULT_NAV_ITEMS;
  }
}

export async function createNavItem(input: NavItemCreateInput): Promise<NavItemView> {
  const [row] = await db
    .insert(navItems)
    .values({
      href: input.href,
      label: input.label,
      icon: input.icon ?? null,
      visible: input.visible ?? true,
      external: input.external ?? false,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();
  return toNavItemView(row);
}

export async function updateNavItem(
  id: string,
  input: NavItemUpdateInput,
): Promise<NavItemView | null> {
  const patch: Partial<NewNavItemRow> = { updatedAt: new Date() };
  if (input.href !== undefined) patch.href = input.href;
  if (input.label !== undefined) patch.label = input.label;
  if (input.icon !== undefined) patch.icon = input.icon ?? null;
  if (input.visible !== undefined) patch.visible = input.visible;
  if (input.external !== undefined) patch.external = input.external;
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

  const [row] = await db.update(navItems).set(patch).where(eq(navItems.id, id)).returning();
  return row ? toNavItemView(row) : null;
}

export async function deleteNavItem(id: string): Promise<void> {
  await db.delete(navItems).where(eq(navItems.id, id));
}

/** 按给定 id 顺序重排 sortOrder（索引即新顺序） */
export async function reorderNavItems(ids: string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await db
      .update(navItems)
      .set({ sortOrder: index, updatedAt: new Date() })
      .where(eq(navItems.id, id));
  }
}
