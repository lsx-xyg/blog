import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { validateImageContent } from './utils';

async function makeImage(format: 'png' | 'jpeg' | 'webp' | 'gif'): Promise<Buffer> {
  const pipeline = sharp({
    create: { width: 2, height: 2, channels: 3, background: { r: 255, g: 0, b: 0 } },
  });
  switch (format) {
    case 'png':
      return pipeline.png().toBuffer();
    case 'jpeg':
      return pipeline.jpeg().toBuffer();
    case 'webp':
      return pipeline.webp().toBuffer();
    case 'gif':
      return pipeline.gif().toBuffer();
  }
}

describe('validateImageContent', () => {
  it('真实格式与声明一致时通过', async () => {
    const png = await makeImage('png');
    expect(await validateImageContent(png, 'image/png')).toEqual({ valid: true });
  });

  it('image/jpg 声明与真实 jpeg 视为一致', async () => {
    const jpeg = await makeImage('jpeg');
    expect(await validateImageContent(jpeg, 'image/jpg')).toEqual({ valid: true });
  });

  it('声明类型与真实格式不符时拒绝', async () => {
    const png = await makeImage('png');
    const result = await validateImageContent(png, 'image/jpeg');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('不一致');
  });

  it('非图片内容（伪造 Content-Type）时拒绝', async () => {
    const fake = Buffer.from('<html><script>alert(1)</script></html>');
    const result = await validateImageContent(fake, 'image/png');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('不是有效的图片');
  });

  it('损坏的图片数据拒绝', async () => {
    const broken = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const result = await validateImageContent(broken, 'image/png');
    expect(result.valid).toBe(false);
  });
});
