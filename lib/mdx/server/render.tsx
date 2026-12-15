/**
 * MDX 渲染（SPEC §2：next-mdx-remote-client + Shiki）
 * - 代码高亮：github-dark（深色代码块在三主题下对比度稳定）
 * - rehype-slug 为标题生成锚点 id
 * - TOC：remark-flexible-toc 自动提取目录，通过 vfileDataIntoScope 注入 scope
 * - 图片懒加载 + 点击放大：img 交给 ZoomableImage（映射表见 components/mdx/mdx-components.tsx）
 * - remarkUnwrapImages：把段落里独占一行的图片从 <p> 中解包出来。
 *   ZoomableImage 渲染的是 div，<p><div> 是非法嵌套，浏览器解析器会改写 DOM
 *   → React 水合 #418 报错并整树回退，图片交互（点击放大）在部分环境不稳定
 * - Shiki 优化：使用 lazy 选项按需加载语言和主题
 */
import { evaluate, type EvaluateOptions } from 'next-mdx-remote-client/rsc';
import remarkFlexibleToc, { type TocItem } from 'remark-flexible-toc';
import rehypeShiki from '@shikijs/rehype';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import remarkUnwrapImages from 'remark-unwrap-images';
import { mdxComponents } from '@/components/mdx/mdx-components';

type Scope = {
  toc?: TocItem[];
};

/**
 * 进程内渲染缓存：key 为文章原文
 *
 * evaluate 是运行时全量编译（MDX AST + Shiki 高亮），长文可能耗时数百毫秒到秒级；
 * ISR 过期/冷启动后的首次访问都要重付这笔代价。缓存命中直接复用已渲染的
 * React 元素与 TOC，重复内容零开销。上限 50 篇（按插入顺序淘汰，博客场景足够）。
 */
const MDX_CACHE_LIMIT = 50;
const mdxCache = new Map<string, { content: React.ReactElement; toc: TocItem[] }>();

export async function renderMdx(source: string) {
  const cached = mdxCache.get(source);
  if (cached) {
    // 重新插入以实现简易 LRU（Map 保持插入序，delete+set 移到末尾）
    mdxCache.delete(source);
    mdxCache.set(source, cached);
    return cached;
  }

  const options: EvaluateOptions<Scope> = {
    mdxOptions: {
      remarkPlugins: [remarkGfm, remarkFlexibleToc, remarkUnwrapImages],
      rehypePlugins: [[rehypeShiki, { theme: 'github-dark', lazy: true }], rehypeSlug],
    },
    vfileDataIntoScope: 'toc',
  };

  const { content, scope, error } = await evaluate<Record<string, unknown>, Scope>({
    source,
    options,
    components: mdxComponents,
  });

  if (error) {
    return { content: <div>内容加载失败</div>, toc: [] };
  }

  const result = { content, toc: scope.toc ?? [] };
  mdxCache.set(source, result);
  if (mdxCache.size > MDX_CACHE_LIMIT) {
    // 淘汰最早的条目
    const oldest = mdxCache.keys().next().value;
    if (oldest !== undefined) mdxCache.delete(oldest);
  }
  return result;
}
