'use client';

/**
 * 导航图标（白名单静态映射）
 *
 * nav_items.icon 只存 key（lib/nav/shared 的 NAV_ICON_KEYS），这里把 key 映射到
 * lucide 组件；不做动态 import，保证图标被打包器静态收集、未知 key 不会崩。
 */
import {
  Home,
  Video,
  Image as ImageIcon,
  User,
  Link2,
  BookOpen,
  MessageSquare,
  Music,
  Code2,
  Star,
  Compass,
  FileText,
  type LucideIcon,
} from 'lucide-react';
import type { NavIconKey } from '@/lib/nav/shared';

const ICON_MAP: Record<NavIconKey, LucideIcon> = {
  home: Home,
  video: Video,
  image: ImageIcon,
  user: User,
  link: Link2,
  book: BookOpen,
  message: MessageSquare,
  music: Music,
  code: Code2,
  star: Star,
  compass: Compass,
  file: FileText,
};

export function NavIcon({
  icon,
  className,
  strokeWidth,
}: {
  icon: NavIconKey;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = ICON_MAP[icon];
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
