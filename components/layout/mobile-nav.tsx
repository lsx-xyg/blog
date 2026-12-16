'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavIcon } from '@/components/layout/nav-icon';
import type { NavItemView } from '@/lib/nav/shared';

/**
 * 移动端底部固定导航栏（参考站 czhlove.cn 一比一还原）：
 * - fixed bottom，flex 布局，每项 flex-1
 * - 当前项 indigo-600 色 + 图标放大上移动画
 * - min-h-[44px] touch-manipulation（移动端可点击区域）
 * - 仅移动端显示（md:hidden）
 * - 导航项来自 nav_items 表（可在后台配置；无图标时回落 link 图标）
 */
export function MobileNav({ navItems }: { navItems: NavItemView[] }) {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 md:hidden">
      <div className="flex items-center justify-around">
        {navItems.map((item) => {
          const isActive = !item.external && pathname === item.href;
          const className = `flex-1 flex flex-col items-center justify-center py-2 text-xs transition-all duration-300 min-h-[44px] touch-manipulation ${
            isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-muted-foreground'
          }`;
          const inner = (
            <>
              <div
                className={`transition-transform duration-300 ${
                  isActive ? 'scale-110 -translate-y-0.5' : ''
                }`}
                aria-hidden="true"
              >
                <NavIcon
                  icon={item.icon ?? 'link'}
                  className="h-6 w-6"
                  strokeWidth={isActive ? 2.2 : 1.8}
                />
              </div>
              <span className="mt-0.5">{item.label}</span>
            </>
          );

          if (item.external) {
            return (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={item.label}
                className={className}
              >
                {inner}
              </a>
            );
          }
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={className}
            >
              {inner}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
