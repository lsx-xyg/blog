import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NAV_ITEMS,
  isValidNavHref,
  navItemCreateSchema,
  navItemUpdateSchema,
  navReorderSchema,
  selectVisibleNavItems,
  toNavIconKey,
  toNavItemView,
} from './nav';

describe('nav shared · 纯逻辑', () => {
  it('toNavIconKey 只接受白名单 key，未知/空值归一为 null', () => {
    expect(toNavIconKey('home')).toBe('home');
    expect(toNavIconKey('not-an-icon')).toBeNull();
    expect(toNavIconKey(null)).toBeNull();
    expect(toNavIconKey('')).toBeNull();
  });

  it('isValidNavHref 仅允许站内绝对路径与 http(s) 外链', () => {
    expect(isValidNavHref('/posts')).toBe(true);
    expect(isValidNavHref('/')).toBe(true);
    expect(isValidNavHref('https://example.com/a')).toBe(true);
    expect(isValidNavHref('HTTP://example.com')).toBe(true);

    expect(isValidNavHref('//evil.com')).toBe(false);
    expect(isValidNavHref('javascript:alert(1)')).toBe(false);
    expect(isValidNavHref('data:text/html,hi')).toBe(false);
    expect(isValidNavHref('posts')).toBe(false);
  });

  it('navItemCreateSchema 校验并裁剪入参', () => {
    const parsed = navItemCreateSchema.parse({
      href: '  /about ',
      label: '  关于 ',
      icon: 'user',
      visible: false,
    });
    expect(parsed).toEqual({ href: '/about', label: '关于', icon: 'user', visible: false });
  });

  it('navItemCreateSchema 拒绝空名称 / 非法链接 / 未知图标', () => {
    expect(() => navItemCreateSchema.parse({ href: '/a', label: '  ' })).toThrow();
    expect(() => navItemCreateSchema.parse({ href: 'javascript:alert(1)', label: 'x' })).toThrow();
    expect(() => navItemCreateSchema.parse({ href: '/a', label: 'x', icon: 'nope' })).toThrow();
  });

  it('navItemUpdateSchema 支持部分更新（空对象合法）', () => {
    expect(navItemUpdateSchema.parse({})).toEqual({});
    expect(navItemUpdateSchema.parse({ visible: false })).toEqual({ visible: false });
    expect(() => navItemUpdateSchema.parse({ href: 'ftp://x' })).toThrow();
  });

  it('navReorderSchema 要求非空 id 数组', () => {
    expect(navReorderSchema.parse({ ids: ['a', 'b'] })).toEqual({ ids: ['a', 'b'] });
    expect(() => navReorderSchema.parse({ ids: [] })).toThrow();
    expect(() => navReorderSchema.parse({})).toThrow();
  });

  it('toNavItemView 归一 icon 并保留字段', () => {
    const view = toNavItemView({
      id: 'n1',
      href: '/x',
      label: 'X',
      icon: 'unknown-icon',
      visible: true,
      external: false,
      sortOrder: 2,
    });
    expect(view).toEqual({
      id: 'n1',
      href: '/x',
      label: 'X',
      icon: null,
      visible: true,
      external: false,
      sortOrder: 2,
    });
  });

  it('selectVisibleNavItems 过滤隐藏项并按 sortOrder 升序', () => {
    const items = [
      { ...DEFAULT_NAV_ITEMS[0], id: 'b', sortOrder: 2, visible: true },
      { ...DEFAULT_NAV_ITEMS[0], id: 'hidden', sortOrder: 0, visible: false },
      { ...DEFAULT_NAV_ITEMS[0], id: 'a', sortOrder: 1, visible: true },
    ];
    expect(selectVisibleNavItems(items).map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('默认导航是 5 个可见的站内项', () => {
    expect(DEFAULT_NAV_ITEMS).toHaveLength(5);
    expect(DEFAULT_NAV_ITEMS.every((i) => i.visible && !i.external)).toBe(true);
    const sorted = [...DEFAULT_NAV_ITEMS].sort((a, b) => a.sortOrder - b.sortOrder);
    expect(DEFAULT_NAV_ITEMS.map((i) => i.sortOrder)).toEqual(sorted.map((i) => i.sortOrder));
  });
});
