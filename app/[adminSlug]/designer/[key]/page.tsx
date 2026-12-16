/** 后台页面设计器 · 编辑器（页面不存在 / 未匹配 / 未授权一律 404 伪装） */
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth/server';
import { getAdminPathAsync } from '@/lib/admin/server';
import { isAdminUser } from '@/lib/shared';
import { getPageByKey } from '@/lib/page-designer/server';
import { listResources } from '@/lib/custom-crud/server';
import { PageDesignerEditor } from '@/components/manage/page-designer';
import { AdminBreadcrumb } from '@/components/admin/admin-breadcrumb';

export const dynamic = 'force-dynamic';

export default async function AdminDesignerEditorPage({
  params,
}: {
  params: Promise<{ adminSlug: string; key: string }>;
}) {
  const { adminSlug, key } = await params;
  const adminPath = await getAdminPathAsync();
  if (adminSlug !== adminPath) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) notFound();

  const page = await getPageByKey(key);
  if (!page) notFound();

  // 数据源绑定候选：全部自定义资源的字段元数据
  const resources = (await listResources()).map((r) => ({
    key: r.key,
    name: r.name,
    fields: r.fields,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8 animate-page-enter">
      <AdminBreadcrumb current={`设计：${page.name}`} adminPath={adminPath} />
      <PageDesignerEditor
        pageKey={page.key}
        initialName={page.name}
        initialDescription={page.description}
        initialConfig={page.config}
        resources={resources}
        adminPath={adminPath}
      />
    </div>
  );
}
