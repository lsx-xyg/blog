'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { LazyImage } from '@/components/media/lazy-image';

/**
 * 正文可点击放大图片（MDX img 的自定义渲染组件）
 *
 * - 复用 LazyImage 的懒加载/占位/淡入能力，并开启其点击语义（role=button + 键盘激活）
 * - 点击后弹出全屏 lightbox：点击遮罩或 Esc 关闭、锁定 body 滚动
 * - 图片级缩放手势：双击切换 2.5x、捏合缩放、滚轮缩放、放大后拖拽平移，
 *   overlay 设 touch-action:none 阻止手势被浏览器拿去缩放整个视口
 * - referrerPolicy=no-referrer：外链 CDN（如语雀）常按 Referer 防盗链，
 *   正文经 /_next/image 服务端代理可显示，但 lightbox 浏览器直连原图会被 403，
 *   不带 Referer 反而能拿到原图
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

interface Point {
  x: number;
  y: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_RADIUS = 40;
const WHEEL_STEP = 1.15;
/** 判定拖拽（非点击）的位移阈值 */
const DRAG_THRESHOLD = 8;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const clampScale = (s: number) => clamp(s, MIN_SCALE, MAX_SCALE);

/** 关闭灯箱后短窗口内忽略触发容器的 click：遮罩关闭的 click 穿透防护（跨实例共享） */
export const backdropCloseGuard = { at: 0 };
const CLICK_THROUGH_GUARD_MS = 200;

/** 链接内图片不拦截点击：点击目标命中 <a> 祖先时放行链接跳转 */
function shouldOpenLightbox(event?: ReactMouseEvent<HTMLDivElement>): boolean {
  if (!event) return true; // 键盘激活（keyActivate 不带事件）
  const target = event.target as HTMLElement | null;
  return !target?.closest('a');
}

export function ZoomableImage({ src, alt, className, sizes }: ZoomableImageProps) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(MIN_SCALE);
  const [translate, setTranslate] = useState<Point>({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const scaleRef = useRef(MIN_SCALE);
  const translateRef = useRef<Point>({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  /** 双指捏合手势基准：起始指距、起始 scale/translate、起始图片盒模型（含当时 transform） */
  const pinch = useRef<{
    dist: number;
    mid: Point;
    scale: number;
    translate: Point;
    rect: DOMRect;
  } | null>(null);
  /** 单指拖拽（scale>1 时平移）基准 */
  const pan = useRef<{ start: Point; translate: Point; rect: DOMRect; scale: number } | null>(null);
  const lastTap = useRef<{ time: number; point: Point } | null>(null);
  /** pointerdown 时按在遮罩上（点图片/点遮罩的判定必须在 down 时取，capture 会重定向 up/click 的 target） */
  const downOnBackdrop = useRef(false);
  const downPoint = useRef<Point>({ x: 0, y: 0 });
  /** 本次按压期间出现过第二根手指（捏合），up 时不得判定点按关闭 */
  const multiTouch = useRef(false);

  /** 统一更新 scale/translate：state 用于渲染，ref 供事件回调读最新值 */
  const apply = useCallback((s: number, t: Point) => {
    scaleRef.current = s;
    translateRef.current = t;
    setScale(s);
    setTranslate(t);
  }, []);

  /** 把平移量限制在合理范围内：图片放大后允许把各边拖进视口，不允许拖丢 */
  const clampTranslate = useCallback(
    (t: Point, s: number, rect: DOMRect, rectScale: number): Point => {
      if (s <= MIN_SCALE) return { x: 0, y: 0 };
      const w = rect.width / rectScale;
      const h = rect.height / rectScale;
      return {
        x: clamp(t.x, -(w * (s - 1)) / 2, (w * (s - 1)) / 2),
        y: clamp(t.y, -(h * (s - 1)) / 2, (h * (s - 1)) / 2),
      };
    },
    [],
  );

  /**
   * 关闭发生在 pointerup，随后的 click 事件派发时灯箱已从 DOM 移除，
   * 浏览器会把这次 click 判给遮罩底下的页面元素（如正文图片），
   * 造成「点遮罩关闭后穿透点击到底层」甚至立刻重新弹出灯箱。
   * 用 document 捕获阶段的一次性拦截器吃掉紧随的 click。
   */
  const suppressTrailingClick = useCallback(() => {
    backdropCloseGuard.at = Date.now();
    const swallow = (e: MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
    };
    // 用户下一次按下（新交互开始）立即解除吞 click——保证「关闭后马上点图重开」不被误吞
    const disarm = () => document.removeEventListener('click', swallow, true);
    document.addEventListener('click', swallow, { capture: true, once: true });
    document.addEventListener('pointerdown', disarm, { capture: true, once: true });
    // 兜底清理：若始终没有后续 click / pointerdown（如 Esc 关闭），避免拦截器长期滞留
    window.setTimeout(disarm, 250);
  }, []);

  /** 关闭并复位缩放状态 */
  const close = useCallback(() => {
    setOpen(false);
    apply(MIN_SCALE, { x: 0, y: 0 });
    pointers.current.clear();
    pinch.current = null;
    pan.current = null;
    lastTap.current = null;
  }, [apply]);

  /** 以 point 为锚点双击切换放大（transform-origin 保持中心，靠 translate 补偿锚点） */
  const toggleZoom = useCallback(
    (point: Point) => {
      const img = imgRef.current;
      if (!img) return;
      const rect = img.getBoundingClientRect();
      const s0 = scaleRef.current;
      if (s0 <= MIN_SCALE) {
        const s = DOUBLE_TAP_SCALE;
        const u = {
          x: (point.x - (rect.left + rect.width / 2)) / s0,
          y: (point.y - (rect.top + rect.height / 2)) / s0,
        };
        apply(
          s,
          clampTranslate({ x: u.x * (MIN_SCALE - s), y: u.y * (MIN_SCALE - s) }, s, rect, s0),
        );
      } else {
        apply(MIN_SCALE, { x: 0, y: 0 });
      }
    },
    [apply, clampTranslate],
  );

  // lightbox 打开期间：Esc 关闭 + 锁定 body 滚动 + 非被动滚轮缩放（以光标为锚点）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const img = imgRef.current;
      if (!img) return;
      const s0 = scaleRef.current;
      const t0 = translateRef.current;
      const s1 = clampScale(s0 * (e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP));
      if (s1 === s0) return;
      const rect = img.getBoundingClientRect();
      const u = {
        x: (e.clientX - (rect.left + rect.width / 2) - t0.x) / s0,
        y: (e.clientY - (rect.top + rect.height / 2) - t0.y) / s0,
      };
      apply(
        s1,
        clampTranslate({ x: t0.x + u.x * (s0 - s1), y: t0.y + u.y * (s0 - s1) }, s1, rect, s0),
      );
    };
    const overlay = overlayRef.current;
    overlay?.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      document.removeEventListener('keydown', onKey);
      overlay?.removeEventListener('wheel', onWheel);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, close, apply, clampTranslate]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const point = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, point);
    e.currentTarget.setPointerCapture(e.pointerId);
    // down 时 target 还未被 pointer capture 重定向，用它区分点遮罩 / 点图片
    downOnBackdrop.current = e.target === overlayRef.current;
    downPoint.current = point;

    // 双击图片：切换放大（点在遮罩上不算，防止连点遮罩误放大）
    const now = Date.now();
    const last = lastTap.current;
    if (
      !downOnBackdrop.current &&
      last &&
      now - last.time < DOUBLE_TAP_MS &&
      Math.hypot(point.x - last.point.x, point.y - last.point.y) < DOUBLE_TAP_RADIUS
    ) {
      lastTap.current = null;
      toggleZoom(point);
      return;
    }
    lastTap.current = { time: now, point };

    if (pointers.current.size >= 2) multiTouch.current = true;

    if (pointers.current.size === 2 && imgRef.current) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        scale: scaleRef.current,
        translate: translateRef.current,
        rect: imgRef.current.getBoundingClientRect(),
      };
      pan.current = null;
      setGesturing(true);
    } else if (pointers.current.size === 1 && scaleRef.current > MIN_SCALE && imgRef.current) {
      pan.current = {
        start: point,
        translate: translateRef.current,
        rect: imgRef.current.getBoundingClientRect(),
        scale: scaleRef.current,
      };
      setGesturing(true);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const point = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, point);

    if (pinch.current && pointers.current.size >= 2 && imgRef.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const { dist: d0, mid, scale: s0, translate: t0, rect } = pinch.current;
      if (d0 <= 0) return;
      const s1 = clampScale(s0 * (dist / d0));
      // 以捏合起点为锚：换算锚点的布局坐标，缩放后补偿 translate 使锚点不动
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const u = { x: (mid.x - cx - t0.x) / s0, y: (mid.y - cy - t0.y) / s0 };
      apply(
        s1,
        clampTranslate({ x: t0.x + u.x * (s0 - s1), y: t0.y + u.y * (s0 - s1) }, s1, rect, s0),
      );
    } else if (pan.current) {
      const { start, translate: t0, rect, scale: s0 } = pan.current;
      if (Math.hypot(point.x - start.x, point.y - start.y) > DRAG_THRESHOLD) {
        apply(
          scaleRef.current,
          clampTranslate(
            { x: t0.x + point.x - start.x, y: t0.y + point.y - start.y },
            s0,
            rect,
            s0,
          ),
        );
      }
    }
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const isUp = e.type === 'pointerup';
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      pan.current = null;
      setGesturing(false);
      // 点按遮罩关闭：down 按在遮罩上、单指、无拖拽位移、未缩放、未捏合。
      // 不用 click 事件——setPointerCapture 会把 click 重定向到 overlay，
      // 导致点图片后被误判成点遮罩而直接关闭
      const moved =
        Math.hypot(e.clientX - downPoint.current.x, e.clientY - downPoint.current.y) >
        DRAG_THRESHOLD;
      if (
        isUp &&
        downOnBackdrop.current &&
        !multiTouch.current &&
        !moved &&
        scaleRef.current <= MIN_SCALE
      ) {
        suppressTrailingClick();
        close();
      }
      downOnBackdrop.current = false;
      multiTouch.current = false;
    }
  };

  const handleClick = (event?: ReactMouseEvent<HTMLDivElement>) => {
    if (!shouldOpenLightbox(event)) return;
    // 遮罩关闭后的穿透 click（落回本组件触发容器）在短窗口内忽略，避免立即重新弹出
    if (event && Date.now() - backdropCloseGuard.at < CLICK_THROUGH_GUARD_MS) return;
    setOpen(true);
  };

  return (
    <>
      <LazyImage src={src} alt={alt} className={className} sizes={sizes} onClick={handleClick} />
      {open && (
        <div
          ref={overlayRef}
          role="dialog"
          aria-modal="true"
          aria-label={alt ? `放大查看：${alt}` : '图片放大查看'}
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/90 p-4"
          style={{ touchAction: 'none' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- lightbox 需要原始分辨率原图（不走 next/image 优化尺寸） */}
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className={
              'max-h-[94vh] max-w-full select-none rounded-lg object-contain shadow-2xl ' +
              (scale > MIN_SCALE ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-out')
            }
            draggable={false}
            style={{
              transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${scale})`,
              transition: gesturing ? 'none' : 'transform 0.25s ease-out',
            }}
          />
        </div>
      )}
    </>
  );
}
