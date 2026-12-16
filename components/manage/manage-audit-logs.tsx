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
      mobileCard={(row) => (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <code className="truncate text-xs font-semibold">{row.action}</code>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                row.status < 400
                  ? 'bg-green-500/10 text-green-600'
                  : 'bg-destructive/10 text-destructive'
              }`}
            >
              {row.status}
            </span>
          </div>
          <p className="break-all font-mono text-xs text-muted-foreground">
            {row.method} {row.path}
          </p>
          <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="whitespace-nowrap">
              {new Date(row.createdAt).toLocaleString('zh-CN', { hour12: false })}
            </span>
            <span className="min-w-0 truncate opacity-70">{row.actorId ?? '—'}</span>
          </p>
        </div>
      )}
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
