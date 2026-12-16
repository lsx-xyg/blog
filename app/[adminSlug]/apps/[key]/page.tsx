/** 后台自定义资源 · 记录管理（动态渲染）：资源不存在 / 未匹配 / 未授权一律 404 伪装 */
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth/server';
import { getAdminPathAsync } from '@/lib/admin/server';
import { isAdminUser } from '@/lib/shared';
import { getResourceByKey } from '@/lib/custom-crud/server';
import { ManageCustomRecords } from '@/components/manage/manage-custom-records';
import { AdminBreadcrumb } from '@/components/admin/admin-breadcrumb';

export const dynamic = 'force-dynamic';

export default async function AdminAppRecordsPage({
  params,
}: {
  params: Promise<{ adminSlug: string; key: string }>;
}) {
  const { adminSlug, key } = await params;
  const adminPath = await getAdminPathAsync();
  if (adminSlug !== adminPath) notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) notFound();

  // 资源不存在 → 404 伪装（不暴露资源 key 的存在性）
  const resource = await getResourceByKey(key);
  if (!resource) notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8 animate-page-enter">
      <AdminBreadcrumb current={resource.name} adminPath={adminPath} />
      <ManageCustomRecords
        resource={{ key: resource.key, name: resource.name, fields: resource.fields }}
      />
    </div>
  );
}
