/**
 * 文章标题 → 语义化 slug（#30）
 *
 * 规则与标签 generateSlug 保持一致：小写、空白转连字符、保留中文/字母/数字/下划线、
 * 去除其余非法字符。额外处理：压缩连续连字符、去首尾连字符，避免生成 `-abc-` 这类
 * 不美观的 slug。
 *
 * 纯函数、零依赖，前后端与 vitest 均可直接引入。
 */
export function slugifyPostTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w\u4e00-\u9fa5-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}
