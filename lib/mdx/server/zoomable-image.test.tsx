// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ZoomableImage, backdropCloseGuard } from '@/components/media/zoomable-image';

/**
 * ZoomableImage 交互测试（happy-dom）
 * - 点击图片打开全屏 lightbox，Esc / 点击遮罩关闭
 * - 打开期间锁定 body 滚动，关闭后恢复
 * - 图片处于链接内（[![img]](url) 套法）时点击不拦截，保持链接跳转
 * - 灯箱原图 referrerPolicy=no-referrer（绕过外链 CDN 防盗链）
 * - overlay touch-action:none + 双击切换放大（图片级缩放，不让浏览器缩放整页）
 */

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function click(target: Element) {
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function pressEscape() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
}

describe('ZoomableImage', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  /** 打开灯箱：先按一下解除可能残留的「吞 click」拦截器，再点击触发容器 */
  function openLightbox() {
    host.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    act(() => click(host.querySelector('[role="button"]')!));
  }

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    backdropCloseGuard.at = 0;
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host.remove();
    document.body.style.overflow = '';
  });

  function mount(ui: React.ReactNode) {
    act(() => {
      root = createRoot(host);
      root.render(ui);
    });
  }

  it('点击图片打开 lightbox，Esc 关闭并恢复 body 滚动', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);

    const trigger = host.querySelector('[role="button"]');
    expect(trigger).not.toBeNull();

    act(() => click(trigger!));
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.querySelector('img')?.getAttribute('src')).toBe('/m/a.png');
    // 打开期间锁定 body 滚动
    expect(document.body.style.overflow).toBe('hidden');

    act(() => pressEscape());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // 关闭后恢复
    expect(document.body.style.overflow).toBe('');
  });

  /** 在元素上派发 pointer 按压序列（down + up 同一位置） */
  function tap(target: Element, x: number, y: number) {
    act(() => {
      target.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }),
      );
      target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
    });
  }

  it('点遮罩关闭后的 click 不穿透到底层页面（不会误触正文元素/重新弹出）', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    openLightbox();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    tap(dialog, 20, 20); // 遮罩按住即关闭
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // 随后紧跟着的 click（浏览器会派发给遮罩底下此刻的元素）应被吞掉
    openLightbox();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('按在遮罩上且无位移的 pointerup 关闭 lightbox（capture 重定向 click 不可靠，issue #71）', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    openLightbox();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    // down/up 的 target 都是遮罩本身 → 关闭
    tap(dialog, 20, 20);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('图片处于链接内时点击不拦截（保持链接跳转）', () => {
    const link = document.createElement('a');
    link.href = 'https://example.com';
    host.appendChild(link);
    act(() => {
      root = createRoot(link);
      root.render(<ZoomableImage src="/m/a.png" alt="截图" />);
    });

    openLightbox();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('键盘 Enter 也可打开 lightbox（无障碍）', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    const trigger = host.querySelector('[role="button"]');
    act(() => {
      trigger!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('灯箱原图带 referrerPolicy=no-referrer，绕过外链 CDN 防盗链（issue #71）', () => {
    mount(<ZoomableImage src="https://cdn.example.com/img.png" alt="外链图" />);
    openLightbox();

    const img = document.querySelector('[role="dialog"] img')!;
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('overlay 设 touch-action:none，阻止浏览器把手势当整页缩放（issue #71）', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    openLightbox();

    const overlay = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(overlay.style.touchAction).toBe('none');
  });

  it('双击图片切换放大（图片级 transform 缩放，非浏览器视口缩放）', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    openLightbox();
    const overlay = document.querySelector('[role="dialog"]') as HTMLElement;
    const img = overlay.querySelector('img') as HTMLImageElement;

    // 双击落点在图片上（target=img）
    tap(img, 100, 100);
    tap(img, 101, 101);
    expect(img.style.transform).toContain('scale(2.5)');

    // 再双击 → 复位为 1
    tap(img, 100, 100);
    tap(img, 101, 101);
    expect(img.style.transform).toContain('scale(1)');
  });

  it('连按遮罩两次：第一次关闭，第二次落在已卸载的遮罩上无效果', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    openLightbox();
    const overlay = document.querySelector('[role="dialog"]') as HTMLElement;

    // 第一次按遮罩即关闭（缩放不应发生，灯箱直接卸载）
    tap(overlay, 20, 20);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // 第二次按在已脱离文档的遮罩元素上，不应报错或产生副作用
    expect(() => tap(overlay, 20, 20)).not.toThrow();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('按住遮罩拖拽（位移超阈值）后松手不关闭 lightbox', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    openLightbox();
    const overlay = document.querySelector('[role="dialog"]') as HTMLElement;

    // 按在遮罩上并拖出位移，up 时位移超阈值 → 不关闭
    act(() => {
      overlay.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }),
      );
      overlay.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 80, clientY: 80 }),
      );
      overlay.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 80, clientY: 80 }),
      );
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
