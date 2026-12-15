'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { LazyImage } from '@/components/media/lazy-image';

/**
 * 正文可点击放大图片（MDX img 的自定义渲染组件）
 *
 * - 复用 LazyImage 的懒加载/占位/淡入能力，并开启其点击语义（role=button + 键盘激活）
 * - 点击后弹出全屏 lightbox：原始分辨率原图、点击任意处或 Esc 关闭、锁定 body 滚动
 * - 图片处于链接内（`[![alt](img)](url)` 套法）时不拦截点击，保持链接跳转
 */

interface ZoomableImageProps {
  src: string;
  alt: string;
  /** 外层容器类名（含间距/圆角/光标等） */
  className?: string;
  /** 响应式 sizes */
  sizes?: string;
}

/** 链接内图片不拦截点击：点击目标命中 <a> 祖先时放行链接跳转 */
function shouldOpenLightbox(event?: MouseEvent<HTMLDivElement>): boolean {
  if (!event) return true; // 键盘激活（keyActivate 不带事件）
  const target = event.target as HTMLElement | null;
  return !target?.closest('a');
}

export function ZoomableImage({ src, alt, className, sizes }: ZoomableImageProps) {
  const [open, setOpen] = useState(false);

  // lightbox 打开期间：Esc 关闭 + 锁定 body 滚动
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const handleClick = (event?: MouseEvent<HTMLDivElement>) => {
    if (shouldOpenLightbox(event)) setOpen(true);
  };

  return (
    <>
      <LazyImage src={src} alt={alt} className={className} sizes={sizes} onClick={handleClick} />
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt ? `放大查看：${alt}` : '图片放大查看'}
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/90 p-4"
          onClick={() => setOpen(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- lightbox 需要原始分辨率原图（不走 next/image 优化尺寸） */}
          <img
            src={src}
            alt={alt}
            className="max-h-[92vh] max-w-full cursor-zoom-out select-none rounded-lg object-contain shadow-2xl"
            draggable={false}
          />
        </div>
      )}
    </>
  );
}
