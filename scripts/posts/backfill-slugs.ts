/**
 * 回填存量文章的语义化 slug（issue #30）
 *
 * 背景：SEO 审计发现存量文章 URL 全是 UUID（/posts/27491172-...），无关键词语义。
 * 本脚本扫描 slug 为空的历史文章，按标题生成语义化 slug 并写库；分配算法与
 * 后台新建/编辑一致（lib/posts/shared/slug.ts 的 planSlugBackfill）。
 *
 * slug 补齐后，旧的 UUID 链接由文章页自动 308 永久重定向到新 slug 链接
 * （app/posts/[slug]/page.tsx 的 legacyPostRedirectPath），已收录链接不丢权重。
 *
 * 用法：
 *   npm run posts:backfill-slugs              # 实际写入
 *   npm run posts:backfill-slugs -- --dry-run # 只预览，不写库
 */
import '@/lib/env/server/load';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { posts } from '@/db/schema';
import { planSlugBackfill } from '@/lib/posts/shared/slug';
import { isUniqueViolation } from '@/lib/shared/slug';

const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  console.log(`=== 回填文章语义化 slug ===${DRY_RUN ? '（dry-run 预览）' : ''}\n`);

  const all = await db.select({ id: posts.id, title: posts.title, slug: posts.slug }).from(posts);

  const candidates = all.filter((row) => !row.slug || row.slug.trim() === '');
  const takenSlugs = all.filter((row) => row.slug).map((row) => row.slug as string);

  console.log(`文章总数：${all.length}，待回填：${candidates.length}\n`);
  if (candidates.length === 0) {
    console.log('=== 无需处理 ===');
    return;
  }

  const plan = await planSlugBackfill(
    candidates.map((row) => ({ id: row.id, title: row.title })),
    takenSlugs,
  );
  const titleById = new Map(candidates.map((row) => [row.id, row.title]));

  let updated = 0;
  const failed: Array<{ id: string; reason: string }> = [];

  for (const item of plan) {
    const title = titleById.get(item.id) ?? '';
    if (DRY_RUN) {
      console.log(`[dry-run] ${item.id} | ${title} → ${item.slug}`);
      continue;
    }
    try {
      await db
        .update(posts)
        .set({ slug: item.slug, updatedAt: new Date() })
        .where(eq(posts.id, item.id));
      updated += 1;
      console.log(`✓ ${item.id} | ${title} → ${item.slug}`);
    } catch (error) {
      // 并发写入撞唯一约束（23505）：记录后继续处理其余文章，可重跑补漏
      const reason = isUniqueViolation(error) ? 'slug 唯一冲突（可能被并发占用）' : String(error);
      failed.push({ id: item.id, reason });
      console.error(`✗ ${item.id} | ${title}: ${reason}`);
    }
  }

  console.log(
    `\n=== 完成：更新 ${updated} 篇${failed.length ? `，失败 ${failed.length} 篇` : ''} ===`,
  );
  if (failed.length > 0) {
    console.log('失败明细（可重新执行本脚本补漏）：');
    for (const f of failed) console.log(`  - ${f.id}: ${f.reason}`);
    process.exitCode = 1;
  }
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error) => {
    console.error('脚本执行失败:', error);
    process.exit(1);
  });
