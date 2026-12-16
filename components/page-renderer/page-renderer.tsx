'use client';

/**
 * PageRenderer · PageConfig 运行时渲染器（Phase 1，issue #85）
 *
 * 与设计器/代码生成（Phase 2）共用同一份 PageConfig：
 * - 12 列栅格布局（移动端一律占满 12 列，md 起按 span 排布）
 * - 数据绑定组件按 dataSource.resourceKey 拉取记录并计算
 * - 筛选栏与同资源的数据表格联动（页内共享筛选状态）
 * - 表单提交走记录 API，成功后刷新相关表格/统计
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import type { FieldDef } from '@/lib/custom-crud/shared';
import type { DataBoundNode, PageConfig, PageNode } from '@/lib/page-designer/shared';

export type ResourceMeta = { key: string; name: string; fields: FieldDef[] };

type RecordRow = { id: string; data: Record<string, unknown>; createdAt: string };

/** 渲染上下文：刷新计数（表单提交后刷新统计/表格）+ 页内筛选状态 */
const RendererContext = createContext<{
  refreshKey: number;
  bump: () => void;
  filters: Record<string, Record<string, string>>;
  setFilter: (resourceKey: string, next: Record<string, string>) => void;
}>({ refreshKey: 0, bump: () => {}, filters: {}, setFilter: () => {} });

/* ---------- 数据获取（每个绑定节点独立调用，hook 规则安全） ---------- */

function useResourceRecords(resourceKey: string, refreshKey: number) {
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    fetch(`/api/admin/custom-resources/${resourceKey}/records`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(
        (json: {
          items?: Array<{ id: string; data: Record<string, unknown>; createdAt: string }>;
        }) => {
          if (!alive) return;
          setRecords(
            (json.items ?? []).map((r) => ({
              id: r.id,
              data: r.data ?? {},
              createdAt: r.createdAt,
            })),
          );
        },
      )
      .catch(() => alive && setError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [resourceKey, refreshKey]);

  return { records, loading, error };
}

/* ---------- span → Tailwind 类静态映射（动态拼接无法被 JIT 识别） ---------- */

const SPAN_CLASSES: Record<number, string> = {
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  5: 'md:col-span-5',
  6: 'md:col-span-6',
  7: 'md:col-span-7',
  8: 'md:col-span-8',
  9: 'md:col-span-9',
  10: 'md:col-span-10',
  11: 'md:col-span-11',
  12: 'md:col-span-12',
};

/* ---------- 小部件 ---------- */

function StatCard({
  node,
  resource,
  records,
}: {
  node: PageNode;
  resource: ResourceMeta | null;
  records: RecordRow[];
}) {
  const props = node.props as { title?: string; agg?: 'count' | 'sum'; aggField?: string };
  const value = useMemo(() => {
    if (props.agg === 'sum' && props.aggField) {
      return records.reduce((sum, r) => sum + (Number(r.data[props.aggField as string]) || 0), 0);
    }
    return records.length;
  }, [props.agg, props.aggField, records]);

  const aggLabel =
    props.agg === 'sum'
      ? `${resource?.fields.find((f) => f.key === props.aggField)?.label ?? props.aggField} 合计`
      : '记录总数';

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{props.title ?? '统计'}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{aggLabel}</p>
    </div>
  );
}

function DataTable({
  node,
  resource,
  records,
  loading,
  filter,
}: {
  node: PageNode;
  resource: ResourceMeta | null;
  records: RecordRow[];
  loading: boolean;
  filter?: Record<string, string>;
}) {
  const props = node.props as { title?: string; fields?: string[]; searchable?: boolean };
  const fields = (props.fields ?? [])
    .map((key) => resource?.fields.find((f) => f.key === key))
    .filter((f): f is FieldDef => Boolean(f));

  const filtered = useMemo(() => {
    if (!filter) return records;
    const active = Object.entries(filter).filter(([, v]) => v !== '');
    if (active.length === 0) return records;
    return records.filter((r) =>
      active.every(([key, v]) =>
        String(r.data[key] ?? '')
          .toLowerCase()
          .includes(v.toLowerCase()),
      ),
    );
  }, [records, filter]);

  return (
    <div className="rounded-xl border border-border bg-card">
      {props.title && (
        <p className="border-b border-border/60 px-4 py-3 text-sm font-semibold">{props.title}</p>
      )}
      <div className="overflow-x-auto">
        {loading ? (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> 加载中…
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">暂无数据</p>
        ) : (
          <table className="w-full min-w-[420px]">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                {fields.map((f) => (
                  <th
                    key={f.key}
                    className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id} className="border-b border-border/50 last:border-0">
                  {fields.map((f) => {
                    const v = row.data[f.key];
                    return (
                      <td
                        key={f.key}
                        className="max-w-[220px] truncate px-4 py-2.5 text-sm"
                        title={v === undefined || v === null ? '' : String(v)}
                      >
                        {f.type === 'boolean'
                          ? v
                            ? '是'
                            : '否'
                          : v === undefined || v === null || v === ''
                            ? '—'
                            : String(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">
        共 {filtered.length} 条
        {filter && Object.values(filter).some((v) => v !== '') ? '（已筛选）' : ''}
      </p>
    </div>
  );
}

function FilterBar({
  node,
  resource,
  resourceKey,
}: {
  node: PageNode;
  resource: ResourceMeta | null;
  resourceKey: string;
}) {
  const { filters, setFilter } = useContext(RendererContext);
  const value = filters[resourceKey] ?? {};
  const props = node.props as { fields?: string[] };
  const fields = (props.fields ?? [])
    .map((key) => resource?.fields.find((f) => f.key === key))
    .filter((f): f is FieldDef => Boolean(f));

  if (fields.length === 0) return null;
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="shrink-0">{f.label}</span>
            <input
              type={f.type === 'number' ? 'number' : 'text'}
              value={value[f.key] ?? ''}
              onChange={(e) => setFilter(resourceKey, { ...value, [f.key]: e.target.value })}
              placeholder={`筛选${f.label}`}
              className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function RecordForm({ node, resource }: { node: PageNode; resource: ResourceMeta }) {
  const props = node.props as { title?: string; fields?: string[]; submitText?: string };
  const { showToast } = useToast();
  const { bump } = useContext(RendererContext);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);

  const fields = (props.fields ?? [])
    .map((key) => resource.fields.find((f) => f.key === key))
    .filter((f): f is FieldDef => Boolean(f));
  if (fields.length === 0) return null;

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/custom-resources/${resource.key}/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        showToast(body?.message ?? '提交失败，请检查填写', 'error');
        return;
      }
      showToast('已提交', 'success');
      setValues({});
      bump();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      className="rounded-xl border border-border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {props.title && <p className="mb-3 text-sm font-semibold">{props.title}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>
              {f.label}
              {f.required && <span className="ml-0.5 text-destructive">*</span>}
            </span>
            {f.type === 'textarea' ? (
              <textarea
                rows={3}
                value={String(values[f.key] ?? '')}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                className="rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
              />
            ) : f.type === 'boolean' ? (
              <span className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(values[f.key])}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
                  className="h-4 w-4"
                />
                {values[f.key] ? '是' : '否'}
              </span>
            ) : f.type === 'select' ? (
              <select
                value={String(values[f.key] ?? '')}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">请选择</option>
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                value={String(values[f.key] ?? '')}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              />
            )}
          </label>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {props.submitText ?? '提交'}
        </button>
      </div>
    </form>
  );
}

/* ---------- 数据绑定节点（hook 安全的顶层组件） ---------- */

function BoundNode({ node, resources }: { node: DataBoundNode; resources: ResourceMeta[] }) {
  const resourceKey = node.dataSource.resourceKey;
  const { refreshKey, filters } = useContext(RendererContext);
  const { records, loading, error } = useResourceRecords(resourceKey, refreshKey);
  const resource = useMemo(
    () => resources.find((r) => r.key === resourceKey) ?? null,
    [resources, resourceKey],
  );

  const spanClass = SPAN_CLASSES[node.span] ?? 'md:col-span-12';
  let content: ReactNode;
  if (error) {
    content = (
      <p className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-6 text-sm text-destructive">
        数据加载失败（资源 {resourceKey} 不存在或不可用）
      </p>
    );
  } else if (node.type === 'stat-card') {
    content = <StatCard node={node} resource={resource} records={records} />;
  } else if (node.type === 'data-table') {
    content = (
      <DataTable
        node={node}
        resource={resource}
        records={records}
        loading={loading}
        filter={filters[resourceKey]}
      />
    );
  } else if (node.type === 'filter-bar') {
    content = <FilterBar node={node} resource={resource} resourceKey={resourceKey} />;
  } else {
    content =
      resource !== null ? (
        <RecordForm node={node} resource={resource} />
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
          资源 {resourceKey} 不存在
        </p>
      );
  }
  return <div className={`col-span-12 ${spanClass}`}>{content}</div>;
}

/* ---------- 渲染入口 ---------- */

export function PageRenderer({
  config,
  resources,
}: {
  config: PageConfig;
  /** 页面引用的全部资源元数据（key → 字段定义） */
  resources: ResourceMeta[];
}) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [filters, setFilters] = useState<Record<string, Record<string, string>>>({});

  const ctx = useMemo(
    () => ({
      refreshKey,
      bump: () => setRefreshKey((k) => k + 1),
      filters,
      setFilter: (resourceKey: string, next: Record<string, string>) =>
        setFilters((f) => ({ ...f, [resourceKey]: next })),
    }),
    [refreshKey, filters],
  );

  const renderNodes = (nodes: PageNode[]): ReactNode =>
    nodes.map((node) => {
      const spanClass = SPAN_CLASSES[node.span] ?? 'md:col-span-12';

      if (node.type === 'container') {
        return (
          <div key={node.id} className={`col-span-12 ${spanClass}`}>
            {node.props.title && <p className="mb-2 text-sm font-semibold">{node.props.title}</p>}
            {node.children.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">
                空容器
              </p>
            ) : (
              <div className="grid grid-cols-12 gap-4">{renderNodes(node.children)}</div>
            )}
          </div>
        );
      }

      if (node.type === 'heading') {
        const props = node.props as { text?: string; level?: 'h2' | 'h3' | 'h4' };
        const Tag = (props.level ?? 'h2') as 'h2' | 'h3' | 'h4';
        const size = Tag === 'h2' ? 'text-xl' : Tag === 'h3' ? 'text-lg' : 'text-base';
        return (
          <Tag key={node.id} className={`col-span-12 ${spanClass} font-bold ${size}`}>
            {props.text}
          </Tag>
        );
      }

      if (node.type === 'text') {
        const props = node.props as { content?: string };
        return (
          <p
            key={node.id}
            className={`col-span-12 ${spanClass} whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground`}
          >
            {props.content}
          </p>
        );
      }

      return <BoundNode key={node.id} node={node} resources={resources} />;
    });

  return (
    <RendererContext.Provider value={ctx}>
      <div className="grid grid-cols-12 gap-4">
        {config.nodes.length === 0 ? (
          <p className="col-span-12 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            页面还没有内容
          </p>
        ) : (
          renderNodes(config.nodes)
        )}
      </div>
    </RendererContext.Provider>
  );
}
