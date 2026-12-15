import { describe, it, expect } from 'vitest';
import { slugifyPostTitle, planSlugBackfill, legacyPostRedirectPath } from './slug';

describe('slugifyPostTitle', () => {
  it('中文标题保留汉字', () => {
    expect(slugifyPostTitle('我的 SEO 学习笔记')).toBe('我的-seo-学习笔记');
  });

  it('英文大写转小写，空格转连字符', () => {
    expect(slugifyPostTitle('Hello World Blog')).toBe('hello-world-blog');
  });

  it('去除标点等特殊字符', () => {
    expect(slugifyPostTitle('Next.js 15: 全栈开发（上）！')).toBe('nextjs-15-全栈开发上');
  });

  it('压缩连续空白与连字符，去首尾连字符', () => {
    expect(slugifyPostTitle('  A   B---C  ')).toBe('a-b-c');
  });

  it('全非法字符返回空串', () => {
    expect(slugifyPostTitle('！！！？。')).toBe('');
  });

  it('空串返回空串', () => {
    expect(slugifyPostTitle('')).toBe('');
  });
});

describe('planSlugBackfill', () => {
  it('按标题生成 slug，并排重已有 slug 与本批新分配的 slug', async () => {
    const plan = await planSlugBackfill(
      [
        { id: 'id-1', title: 'My First Post' },
        { id: 'id-2', title: 'My First Post' },
        { id: 'id-3', title: 'Existing Title' },
      ],
      ['existing-title', 'existing-title-1'],
    );
    expect(plan).toEqual([
      { id: 'id-1', slug: 'my-first-post' },
      { id: 'id-2', slug: 'my-first-post-1' },
      { id: 'id-3', slug: 'existing-title-2' },
    ]);
  });

  it('标题全为非法字符时兜底 post-{id 前 8 位}', async () => {
    const plan = await planSlugBackfill(
      [{ id: '12345678-aaaa-bbbb-cccc-ddddeeeeffff', title: '！！！？。' }],
      [],
    );
    expect(plan).toEqual([{ id: '12345678-aaaa-bbbb-cccc-ddddeeeeffff', slug: 'post-12345678' }]);
  });

  it('待回填列表为空时返回空计划', async () => {
    expect(await planSlugBackfill([], ['a'])).toEqual([]);
  });
});

describe('legacyPostRedirectPath', () => {
  const post = { id: '27491172-9731-47bc-9c65-c2f26a3025db', slug: 'my-post' };

  it('访问旧 UUID 链接且文章已有 slug → 重定向到 slug 路径', () => {
    expect(legacyPostRedirectPath(post.id, post)).toBe('/posts/my-post');
  });

  it('已经在 slug 链接上 → 不重定向', () => {
    expect(legacyPostRedirectPath('my-post', post)).toBeNull();
  });

  it('文章没有 slug → 不重定向', () => {
    expect(legacyPostRedirectPath(post.id, { ...post, slug: null })).toBeNull();
  });

  it('请求的既不是 id 也不是 slug（无匹配文章）→ 不重定向', () => {
    expect(legacyPostRedirectPath('other', post)).toBeNull();
  });

  it('中文 slug 会做 URL 编码', () => {
    expect(legacyPostRedirectPath(post.id, { ...post, slug: '我的文章' })).toBe(
      `/posts/${encodeURIComponent('我的文章')}`,
    );
  });
});
