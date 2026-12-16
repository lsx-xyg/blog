/** 自定义页面 · 运行时预览（/designer/{key}/preview；停用 / 不存在 / 未授权一律 404 伪装） */
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth/server';
import { getAdminPathAsync } from '@/lib/admin/server';
import { isAdminUser } from '@/lib/shared';
import { getPageByKey } from '@/lib/page-designer/server';
import { listResources } from '@/lib/custom-crud/server';
import { collectResourceKeys } from '@/lib/page-designer/shared';
import { PageRenderer } from '@/components/page-renderer/page-renderer';
import { AdminBreadcrumb } from '@/components/admin/admin-breadcrumb';

export const dynamic = 'force-dynamic';

export default async function CustomPagePreview({
  params,
}: {
  params: Promise<{ adminSlug: string; key: string }>;
}) {
  const { adminSlug, key } = await params;
  const adminPath = await getAdminPathAsync();
  if (adminSlug !== adminPath) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) notFound();

  // 停用页面 404 伪装（不暴露存在性）
  const page = await getPageByKey(key);
  if (!page || !page.enabled) notFound();

  // 只取页面引用到的资源元数据
  const usedKeys = new Set(collectResourceKeys(page.config));
  const resources = usedKeys.size
    ? (await listResources())
        .filter((r) => usedKeys.has(r.key))
        .map((r) => ({ key: r.key, name: r.name, fields: r.fields }))
    : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8 animate-page-enter">
      <AdminBreadcrumb current={page.name} adminPath={adminPath} />
      <PageRenderer config={page.config} resources={resources} />
    </div>
  );
}
