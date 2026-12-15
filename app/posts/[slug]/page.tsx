import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { getPublishedPostBySlugOrId, listPublishedPosts } from '@/lib/posts/server';
import { legacyPostRedirectPath } from '@/lib/posts/shared/slug';
import { renderMdx } from '@/lib/mdx/server';
import { formatDate } from '@/lib/shared';
import { CodeCopy } from '@/components/posts/code-copy';
import { ViewCounter } from '@/components/posts/view-counter';
import { ArticleToc } from '@/components/posts/article-toc';
import { ArticleFloatButtons } from '@/components/posts/article-float-buttons';
import { ArticleProgress } from '@/components/posts/article-progress';
import { ScrollToTop } from '@/components/layout/scroll-to-top';
import { CommentsLazy } from '@/components/posts/comments-lazy';
import { getGiscusSettings } from '@/lib/settings/server';
import { getSiteUrlAsync, buildPostDescription } from '@/lib/seo/shared';
import { getPostTags } from '@/lib/posts/server';
import { JsonLd } from '@/components/seo/json-ld';
import { CalendarDays, Clock } from 'lucide-react';

export const dynamicParams = true;

// 同一请求内 generateMetadata 与页面组件共用一次 DB 查询（React cache 请求级去重）
const getPost = cache(getPublishedPostBySlugOrId);

// ISR（增量静态再生）：每 60 秒重新生成一次页面
// 新发布的文章或更新的文章最多 60 秒后生效
// 阅读量统计是客户端组件（ViewCounter），不影响 ISR
export const revalidate = 60;

export async function generateStaticParams() {
  const posts = await listPublishedPosts();
  return posts.map((p) => ({ slug: p.slug ?? p.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: '文章不存在' };

  const siteUrl = await getSiteUrlAsync();
  const url = `${siteUrl}/posts/${post.slug || post.id}`;

  // summary 缺失或过短时用正文摘要兜底（Bing 会标记过短/缺失的描述）
  const description = buildPostDescription(post.summary, post.content);

  // 有封面时用封面图；无封面时**不写 images 键**，让文件式 app/opengraph-image.tsx
  // 的默认大图自动注入。注意：写成 `images: undefined` 也会占位，反而阻止默认图注入
  // （Next.js 以 hasOwnProperty('images') 判定），所以必须整键省略。
  const coverImages = post.coverUrl
    ? [{ url: post.coverUrl, width: 1200, height: 630, alt: post.title }]
    : undefined;

  return {
    title: post.title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      type: 'article',
      locale: 'zh_CN',
      url,
      title: post.title,
      description,
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt?.toISOString(),
      authors: ['林圣轩'],
      ...(coverImages ? { images: coverImages } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description,
      ...(coverImages ? { images: coverImages.map((img) => img.url) } : {}),
    },
  };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  // 存量文章补 slug 后，旧 UUID 链接 308 永久重定向到语义化 slug URL（保留已收录链接权重）
  const legacyRedirect = legacyPostRedirectPath(slug, post);
  if (legacyRedirect) permanentRedirect(legacyRedirect);

  // 阅读时长估算：中文约 500 字/分钟（markdown 原文含语法，取整保护最小 1 分钟）
  const readingMinutes = Math.max(1, Math.round(post.content.length / 500));

  // 获取 giscus 评论配置（环境变量优先级最高，DB 次之）
  const giscusConfig = await getGiscusSettings();

  const { content, toc } = await renderMdx(post.content);

  // 结构化数据（SEO 富摘要 + GEO 供 AI 答案引擎引用）所需
  const siteUrl = await getSiteUrlAsync();
  const url = `${siteUrl}/posts/${post.slug || post.id}`;
  const description = buildPostDescription(post.summary, post.content);
  const tagNames = await getPostTags(post.id);
  const coverImage = post.coverUrl
    ? post.coverUrl.startsWith('http')
      ? post.coverUrl
      : `${siteUrl}${post.coverUrl}`
    : undefined;

  return (
    <main className="container mx-auto px-4 py-4 md:px-4 md:py-8 pb-24 md:pb-8">
      {/* 滚动到顶部：解决页面加载时滚动位置不在顶部的问题 */}
      <ScrollToTop />

      <div className="w-full">
        <div className="mx-auto grid w-full grid-cols-1 max-w-4xl">
          <div className="min-w-0">
            <article className="mx-auto w-full max-w-4xl animate-page-enter">
              {/* 文章实体结构化数据（BlogPosting）+ 面包屑 */}
              <JsonLd
                data={{
                  '@context': 'https://schema.org',
                  '@type': 'BlogPosting',
                  headline: post.title,
                  description,
                  url,
                  mainEntityOfPage: url,
                  datePublished: post.publishedAt?.toISOString(),
                  dateModified: (post.updatedAt || post.publishedAt)?.toISOString(),
                  author: { '@type': 'Person', name: '林圣轩', url: siteUrl },
                  ...(coverImage ? { image: [coverImage] } : {}),
                  ...(tagNames.length > 0 ? { keywords: tagNames.join(', ') } : {}),
                  inLanguage: 'zh-CN',
                }}
              />
              <JsonLd
                data={{
                  '@context': 'https://schema.org',
                  '@type': 'BreadcrumbList',
                  itemListElement: [
                    { '@type': 'ListItem', position: 1, name: '首页', item: `${siteUrl}/` },
                    { '@type': 'ListItem', position: 2, name: post.title, item: url },
                  ],
                }}
              />

              {/* 阅读进度条 */}
              <ArticleProgress />

              {/* 封面图：priority + fetchPriority=high 抢占 LCP，由 next/image 做
                  格式转换/尺寸裁剪/预加载。封面地址多为站内 /m/{key}（转发到当前存储档案），
                  也支持手填外链——两种来源都由优化器处理，避免原图直出拖慢首屏 */}
              {post.coverUrl ? (
                <div className="mb-4 md:mb-8">
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-muted">
                    <Image
                      src={post.coverUrl}
                      alt={post.title}
                      fill
                      priority
                      fetchPriority="high"
                      sizes="(max-width: 896px) 100vw, 896px"
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
                  </div>
                </div>
              ) : null}

              {/* 标题 + 元信息 */}
              <div className="mb-4 md:mb-8">
                <h1 className="text-2xl md:text-3xl font-bold mb-4 leading-tight text-foreground">
                  {post.title}
                </h1>
                <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-6">
                  <time
                    dateTime={post.publishedAt?.toISOString()}
                    className="flex items-center space-x-1.5"
                  >
                    <CalendarDays className="h-4 w-4" />
                    <span>{formatDate(post.publishedAt ?? post.createdAt)}</span>
                  </time>
                  <span className="flex items-center space-x-1.5">
                    <Clock className="h-4 w-4" />
                    <span>{readingMinutes} 分钟阅读</span>
                  </span>
                  <ViewCounter initial={post.viewCount} slugOrId={post.slug ?? post.id} />
                </div>
              </div>

              {/* 正文内容 */}
              <div className="mdx-content">{content}</div>
              <CodeCopy />

              {/* giscus 评论（延迟加载，不影响首屏渲染；后台评论开关关闭时不渲染） */}
              {giscusConfig.enabled && <CommentsLazy config={giscusConfig} />}
            </article>
          </div>
        </div>
      </div>

      {/* 目录（PC端右侧固定，移动端弹出） */}
      <ArticleToc items={toc} />

      {/* 悬浮按钮（回顶部 + 关闭） */}
      <ArticleFloatButtons />
    </main>
  );
}
