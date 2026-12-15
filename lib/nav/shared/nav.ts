/**
 * 导航/菜单领域 · 共享纯逻辑（无 DB / 无 React 依赖，可单测）
 *
 * 数据存储在 `nav_items` 表（issue #79：菜单独立表），前台 header / 移动端底栏
 * 通过 `lib/nav/server` 的 `getVisibleNavItems()` 读取同一份数据。
 */
import { z } from 'zod';

/** 图标白名单（前端静态映射表见 components/layout/nav-icon.tsx，不做动态 import） */
export const NAV_ICON_KEYS = [
  'home',
  'video',
  'image',
  'user',
  'link',
  'book',
  'message',
  'music',
  'code',
  'star',
  'compass',
  'file',
] as const;

export type NavIconKey = (typeof NAV_ICON_KEYS)[number];

/** 后台下拉展示用的中文名 */
export const NAV_ICON_LABELS: Record<NavIconKey, string> = {
  home: '首页',
  video: '视频',
  image: '相册',
  user: '用户',
  link: '友链',
  book: '书本',
  message: '留言',
  music: '音乐',
  code: '代码',
  star: '星标',
  compass: '指南针',
  file: '文档',
};

/** 视图模型（DB 行 → 前端/导航消费的稳定结构） */
export interface NavItemView {
  id: string;
  href: string;
  label: string;
  icon: NavIconKey | null;
  visible: boolean;
  external: boolean;
  sortOrder: number;
}

/**
 * 兜底默认导航（仅当 nav_items 表为空时使用，如迁移未播种）
 * 与迁移 0016 的种子保持一致，避免升级窗口期站点导航整体消失。
 */
export const DEFAULT_NAV_ITEMS: NavItemView[] = [
  {
    id: 'default-home',
    href: '/',
    label: '首页',
    icon: 'home',
    visible: true,
    external: false,
    sortOrder: 0,
  },
  {
    id: 'default-videos',
    href: '/videos',
    label: '视频',
    icon: 'video',
    visible: true,
    external: false,
    sortOrder: 1,
  },
  {
    id: 'default-gallery',
    href: '/gallery',
    label: '相册',
    icon: 'image',
    visible: true,
    external: false,
    sortOrder: 2,
  },
  {
    id: 'default-about',
    href: '/about',
    label: '关于',
    icon: 'user',
    visible: true,
    external: false,
    sortOrder: 3,
  },
  {
    id: 'default-links',
    href: '/links',
    label: '友链',
    icon: 'link',
    visible: true,
    external: false,
    sortOrder: 4,
  },
];

/** 把 DB 里的 icon 字符串归一为白名单 key（未知值 → null） */
export function toNavIconKey(value: string | null | undefined): NavIconKey | null {
  if (!value) return null;
  return (NAV_ICON_KEYS as readonly string[]).includes(value) ? (value as NavIconKey) : null;
}

/**
 * 合法链接：站内绝对路径（/ 开头，禁止 // 协议相对 URL）或 http(s) 外链。
 * 拦截 javascript: / data: 等危险协议（导航 href 直接渲染为 <a href>）。
 */
export function isValidNavHref(href: string): boolean {
  if (href.startsWith('/')) return !href.startsWith('//');
  return /^https?:\/\//i.test(href);
}

const hrefSchema = z
  .string()
  .trim()
  .min(1, '链接不能为空')
  .max(500, '链接过长')
  .refine(isValidNavHref, '链接需以 / 或 http(s):// 开头');

/** 新建导航项入参（zod 契约，defineRoute 自动校验） */
export const navItemCreateSchema = z.object({
  href: hrefSchema,
  label: z.string().trim().min(1, '名称不能为空').max(50, '名称过长'),
  icon: z.enum(NAV_ICON_KEYS).nullish(),
  visible: z.boolean().optional(),
  external: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

/** 更新导航项入参（全部可选，部分更新） */
export const navItemUpdateSchema = navItemCreateSchema.partial();

/** 批量排序入参：按给定顺序重排 sort_order */
export const navReorderSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
});

export type NavItemCreateInput = z.infer<typeof navItemCreateSchema>;
export type NavItemUpdateInput = z.infer<typeof navItemUpdateSchema>;
export type NavReorderInput = z.infer<typeof navReorderSchema>;

/** DB 行（只声明本模块用到的列）→ 视图模型 */
export function toNavItemView(row: {
  id: string;
  href: string;
  label: string;
  icon: string | null;
  visible: boolean;
  external: boolean;
  sortOrder: number;
}): NavItemView {
  return {
    id: row.id,
    href: row.href,
    label: row.label,
    icon: toNavIconKey(row.icon),
    visible: row.visible,
    external: row.external,
    sortOrder: row.sortOrder,
  };
}

/** 前台导航：仅可见项，按 sortOrder 升序（同序保持输入顺序） */
export function selectVisibleNavItems(items: NavItemView[]): NavItemView[] {
  return items.filter((item) => item.visible).sort((a, b) => a.sortOrder - b.sortOrder);
}
