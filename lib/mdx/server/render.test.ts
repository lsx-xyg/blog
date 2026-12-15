import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderMdx } from './render';

/**
 * renderMdx 冒烟测试
 * - 守护 MDX 自定义组件接线（img → ZoomableImage，见 components/mdx/mdx-components.tsx）
 * - 守护 TOC 提取与渲染缓存不破坏输出
 */
describe('renderMdx', () => {
  it('渲染标题并提取 TOC（remark-flexible-toc 跳过 h1，从 h2 起收集）', async () => {
    const { content, toc } = await renderMdx('# 页首\n\n## 标题二\n\n正文段落');
    expect(toc).toHaveLength(1);
    expect(toc[0].value).toBe('标题二');
    expect(toc[0].href).toBe('#标题二');
    const html = renderToStaticMarkup(content);
    expect(html).toContain('<h1');
    expect(html).toContain('正文段落');
  }, 30_000);

  it('markdown 图片渲染为可点击放大的容器（mdx-img + cursor-zoom-in）', async () => {
    const { content } = await renderMdx('![界面截图](/m/2026/10/demo.png)');
    const html = renderToStaticMarkup(content);
    expect(html).toContain('mdx-img');
    expect(html).toContain('cursor-zoom-in');
    expect(html).toContain('alt="界面截图"');
    // 图片地址进入 next/image 优化链路（srcset 里 URL 被 percent-encode）
    expect(html).toContain(encodeURIComponent('/m/2026/10/demo.png'));
  }, 30_000);

  it('链接内图片保持外层 <a>（[![alt](img)](link) 套法，点击不拦截）', async () => {
    const { content } = await renderMdx('[![截图](/m/a.png)](https://example.com)');
    const html = renderToStaticMarkup(content);
    expect(html).toContain('<a');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('mdx-img');
  }, 30_000);

  it('段落中的独占图片不被 <p> 包裹（避免 <p><div> 非法嵌套导致水合 #418，issue #71）', async () => {
    const { content } = await renderMdx('正文一行\n\n![截图](/m/unwrap.png)\n\n结尾一行');
    const html = renderToStaticMarkup(content);
    // mdx-img 容器（div）不在任何 <p> 内
    expect(html).not.toContain('<p><div class="relative overflow-hidden mdx-img');
    expect(html).toContain('mdx-img');
    expect(html).toContain('正文一行');
    expect(html).toContain('结尾一行');
  }, 30_000);

  it('无 alt 图片仍渲染且 alt 兜底为空串', async () => {
    const { content } = await renderMdx('![](/m/no-alt.png)');
    const html = renderToStaticMarkup(content);
    expect(html).toContain('alt=""');
  }, 30_000);

  it('相同内容命中缓存（LRU 返回一致输出）', async () => {
    const source = '## 缓存测试\n\n内容';
    const first = await renderMdx(source);
    const second = await renderMdx(source);
    expect(renderToStaticMarkup(first.content)).toBe(renderToStaticMarkup(second.content));
    expect(second.toc).toEqual(first.toc);
  }, 30_000);

  it('MDX 编译出错时返回兜底内容且 toc 为空', async () => {
    // 标签不闭合 → MDX 编译期报错（运行期未定义组件是渲染期才抛，属 next-mdx-remote-client 既有行为）
    const { content, toc } = await renderMdx('<div><span></div>');
    expect(toc).toEqual([]);
    expect(renderToStaticMarkup(content)).toContain('内容加载失败');
  }, 30_000);
});
