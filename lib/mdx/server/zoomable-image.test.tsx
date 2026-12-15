// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ZoomableImage } from '@/components/media/zoomable-image';

/**
 * ZoomableImage 交互测试（jsdom）
 * - 点击图片打开全屏 lightbox，Esc / 再次点击关闭
 * - 打开期间锁定 body 滚动，关闭后恢复
 * - 图片处于链接内（[![img]](url) 套法）时点击不拦截，保持链接跳转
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

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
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

  it('点击 lightbox 遮罩也可关闭', () => {
    mount(<ZoomableImage src="/m/a.png" alt="截图" />);
    act(() => click(host.querySelector('[role="button"]')!));

    const dialog = document.querySelector('[role="dialog"]')!;
    act(() => click(dialog));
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

    act(() => click(host.querySelector('[role="button"]')!));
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
});
