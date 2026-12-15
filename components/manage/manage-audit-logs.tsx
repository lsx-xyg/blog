'use client';

/**
 * 后台操作审计（只读）
 *
 * CRUD 脚手架只读模式试点：useCrudResource + CrudManager（不传 fields = 无增删改）。
 */
import { CrudManager } from '@/components/crud/crud-manager';
import { useCrudResource } from '@/components/crud/use-crud-resource';

type AuditRow = {
  id: string;
  actorId: string | null;
  action: string;
  method: string;
  path: string;
  status: number;
  createdAt: string;
};

export function ManageAuditLogs() {
  const resource = useCrudResource<AuditRow>('/api/admin/audit-logs?limit=200');

  return (
    <CrudManager<AuditRow>
      title="操作审计"
      description={`最近 ${resource.items.length} 条管理操作记录（成功与失败均记录）`}
      resource={resource}
      emptyTitle="还没有审计记录"
      searchText={(row) => `${row.action} ${row.method} ${row.path} ${row.actorId ?? ''}`}
      columns={[
        {
          header: '时间',
          cell: (row) => (
            <span className="whitespace-nowrap text-muted-foreground">
              {new Date(row.createdAt).toLocaleString('zh-CN', { hour12: false })}
            </span>
          ),
        },
        {
          header: '动作',
          cell: (row) => <code className="text-xs">{row.action}</code>,
        },
        {
          header: '请求',
          cell: (row) => (
            <span className="font-mono text-xs text-muted-foreground">
              {row.method} {row.path}
            </span>
          ),
        },
        {
          header: '结果',
          cell: (row) => (
            <span className={row.status < 400 ? 'text-green-600' : 'text-destructive'}>
              {row.status}
            </span>
          ),
        },
        {
          header: '操作者',
          cell: (row) => (
            <span className="text-xs text-muted-foreground">{row.actorId ?? '—'}</span>
          ),
        },
      ]}
    />
  );
}
