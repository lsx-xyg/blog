import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getSiteSettings } from '@/lib/settings/server';
import { buildOgTexts } from '@/lib/seo/shared/og-image';

/** 1200×630 标准社交分享大图 */
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
/** 需要读取站点设置，构建期不确定内容，运行时动态生成 */
export const dynamic = 'force-dynamic';

/** Satori 字体：子集化 Noto Sans CJK SC（GB2312），覆盖常用中文，许可见 assets/fonts/OFL.txt */
const FONT_PATH = path.join(process.cwd(), 'assets', 'fonts', 'noto-sans-sc-subset.ttf');

export default async function OpengraphImage() {
  const site = await getSiteSettings();
  const { title, descriptionLines } = buildOgTexts(site.name, site.description);
  const fontData = await readFile(FONT_PATH);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '0 96px',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0c4a6e 100%)',
        color: '#f8fafc',
        fontFamily: 'NotoSC',
      }}
    >
      <div
        style={{
          display: 'flex',
          fontSize: 30,
          letterSpacing: 6,
          color: '#38bdf8',
          marginBottom: 36,
        }}
      >
        LIN SHENGXUAN · BLOG
      </div>
      <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.25 }}>
        {title}
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          fontSize: 32,
          lineHeight: 1.5,
          color: '#cbd5e1',
          marginTop: 32,
        }}
      >
        {descriptionLines.map((line, i) => (
          <div key={i} style={{ display: 'flex' }}>
            {line}
          </div>
        ))}
      </div>
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          bottom: 56,
          left: 96,
          right: 96,
          height: 2,
          background: 'linear-gradient(90deg, #38bdf8 0%, rgba(56,189,248,0) 100%)',
        }}
      />
    </div>,
    {
      ...size,
      fonts: [{ name: 'NotoSC', data: fontData, style: 'normal', weight: 400 }],
    },
  );
}
