import { ZoomableImage } from '@/components/media/zoomable-image';

/**
 * MDX 自定义组件映射（SPEC §2）
 *
 * img：正文图片交给 ZoomableImage（LazyImage 懒加载 + 点击放大 lightbox）。
 * - 宽高未知的外链/上传图片用 natural 模式按图片自身比例整宽显示
 *   （旧写法不传尺寸会走 fill 模式，外层容器没有高度 → 图片塌陷不可见）
 * - 容器类名带 `mdx-img` 标记：globals.css 用它清零内层 img 的 margin/圆角
 *   （间距与圆角由容器接管；否则 margin 被容器 overflow-hidden 困住，露出 bg-muted 灰条）
 * - cursor-zoom-in 提示可点击放大
 */
export const mdxComponents = {
  img: ({ src, alt }: React.ImgHTMLAttributes<HTMLImageElement>) => {
    // MDX 的 src 可能是 string 或 Blob，只处理 string 类型
    if (!src || typeof src !== 'string') return null;
    return (
      <ZoomableImage
        src={src}
        alt={alt || ''}
        sizes="(max-width: 768px) 100vw, 768px"
        className="mdx-img my-6 cursor-zoom-in rounded-lg"
      />
    );
  },
};
