/**
 * 可视化页面设计器 · Phase 2 代码生成（issue #90）
 *
 * 消费与运行时渲染同一份 PageConfig，生成「自包含 client 组件」TSX：
 * - 不依赖项目内 @/ 别名，复制/下载后放进任意 Next.js 项目即可编译
 * - 数据获取 hook、筛选状态、表单提交逻辑一并生成
 * - 记录 API 路径默认与本项目一致（生成文件头部注释说明可替换）
 *
 * 实现约束：所有用户输入文本用 JSON.stringify 注入（引号/反引号/换行安全）；
 * 生成结果用 esbuild transform 验证可编译（见 codegen.test.ts）。
 */
import type { FieldDef } from '@/lib/custom-crud/shared';
import type { PageConfig, PageNode } from './page-config';

export type CodegenResource = { key: string; name: string; fields: FieldDef[] };

type FieldMeta = { key: string; label: string; type: string };

/** 12 列栅格 span → className（与渲染器一致；移动端占满） */
function spanClass(span: number): string {
  const known = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const md = known.includes(span) ? `md:col-span-${span}` : 'md:col-span-12';
  return `col-span-12 ${md}`;
}

function pascal(s: string): string {
  return (
    s
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join('') || 'GeneratedPage'
  );
}

function ind(indent: number): string {
  return '  '.repeat(indent);
}

/** 收集页面引用的资源（key → FieldMeta[]，只保留被引用资源的字段） */
function collectResources(
  config: PageConfig,
  resources: CodegenResource[],
): Map<string, FieldMeta[]> {
  const used = new Set<string>();
  const walk = (nodes: PageNode[]): void => {
    for (const n of nodes) {
      if (n.type === 'container') walk(n.children);
      else if ('dataSource' in n) used.add(n.dataSource.resourceKey);
    }
  };
  walk(config.nodes);
  const map = new Map<string, FieldMeta[]>();
  for (const key of used) {
    const res = resources.find((r) => r.key === key);
    map.set(key, res ? res.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })) : []);
  }
  return map;
}

/* ---------- 生成文件头部 ---------- */

function genHelpers(indent: number): string {
  const i = ind(indent);
  return `${i}type FieldMeta = { key: string; label: string; type: string };
${i}type RecordRow = { id: string; data: Record<string, unknown> };

${i}/** 拉取资源记录（路径与本项目低代码 API 一致，迁移部署时可替换） */
${i}function useResourceRecords(resourceKey: string, refreshKey: number) {
${i}  const [records, setRecords] = useState<RecordRow[]>([]);
${i}  const [loading, setLoading] = useState(true);
${i}  useEffect(() => {
${i}    let alive = true;
${i}    setLoading(true);
${i}    fetch(\`/api/admin/custom-resources/\${resourceKey}/records\`)
${i}      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
${i}      .then((json: { items?: Array<{ id: string; data: Record<string, unknown> }> }) => {
${i}        if (alive) setRecords((json.items ?? []).map((r) => ({ id: r.id, data: r.data ?? {} })));
${i}      })
${i}      .catch(() => alive && setRecords([]))
${i}      .finally(() => alive && setLoading(false));
${i}    return () => {
${i}      alive = false;
${i}    };
${i}  }, [resourceKey, refreshKey]);
${i}  return { records, loading };
${i}}

${i}/** 按 { 字段: 关键词 } 过滤记录（全部为「包含」匹配，空值跳过） */
${i}function filterRecords(rows: RecordRow[], filter?: Record<string, string>) {
${i}  if (!filter) return rows;
${i}  const active = Object.entries(filter).filter(([, v]) => v !== '');
${i}  if (active.length === 0) return rows;
${i}  return rows.filter((r) =>
${i}    active.every(([key, v]) => String(r.data[key] ?? '').toLowerCase().includes(v.toLowerCase())),
${i}  );
${i}}`;
}

function genBlocks(indent: number): string {
  const i = ind(indent);
  return `${i}function StatCardBlock({ title, aggLabel, value }: { title: string; aggLabel: string; value: number }) {
${i}  return (
${i}    <div className="rounded-xl border border-border bg-card p-4">
${i}      <p className="text-xs text-muted-foreground">{title}</p>
${i}      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
${i}      <p className="mt-0.5 text-xs text-muted-foreground">{aggLabel}</p>
${i}    </div>
${i}  );
${i}}

${i}function DataTableBlock({
${i}  title,
${i}  fields,
${i}  records,
${i}  loading,
${i}  className,
${i}}: {
${i}  title?: string;
${i}  fields: FieldMeta[];
${i}  records: RecordRow[];
${i}  loading?: boolean;
${i}  className?: string;
${i} }) {
${i}  return (
${i}    <div className={\`rounded-xl border border-border bg-card \${className ?? ''}\`}>
${i}      {title && <p className="border-b border-border/60 px-4 py-3 text-sm font-semibold">{title}</p>}
${i}      <div className="overflow-x-auto">
${i}        {loading ? (
${i}          <p className="px-4 py-6 text-sm text-muted-foreground">加载中…</p>
${i}        ) : records.length === 0 ? (
${i}          <p className="px-4 py-6 text-sm text-muted-foreground">暂无数据</p>
${i}        ) : (
${i}          <table className="w-full min-w-[420px]">
${i}            <thead>
${i}              <tr className="border-b border-border bg-muted/40">
${i}                {fields.map((f) => (
${i}                  <th key={f.key} className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">
${i}                    {f.label}
${i}                  </th>
${i}                ))}
${i}              </tr>
${i}            </thead>
${i}            <tbody>
${i}              {records.map((row) => (
${i}                <tr key={row.id} className="border-b border-border/50 last:border-0">
${i}                  {fields.map((f) => {
${i}                    const v = row.data[f.key];
${i}                    return (
${i}                      <td key={f.key} className="max-w-[220px] truncate px-4 py-2.5 text-sm">
${i}                        {f.type === 'boolean' ? (v ? '是' : '否') : v === undefined || v === null || v === '' ? '—' : String(v)}
${i}                      </td>
${i}                    );
${i}                  })}
${i}                </tr>
${i}              ))}
${i}            </tbody>
${i}          </table>
${i}        )}
${i}      </div>
${i}      <p className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">共 {records.length} 条</p>
${i}    </div>
${i}  );
${i}}

${i}function FilterBarBlock({
${i}  fields,
${i}  value,
${i}  onChange,
${i}  className,
${i}}: {
${i}  fields: FieldMeta[];
${i}  value: Record<string, string>;
${i}  onChange: (next: Record<string, string>) => void;
${i}  className?: string;
${i} }) {
${i}  return (
${i}    <div className={\`rounded-xl border border-border bg-card p-3 \${className ?? ''}\`}>
${i}      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
${i}        {fields.map((f) => (
${i}          <label key={f.key} className="flex items-center gap-2 text-xs text-muted-foreground">
${i}            <span className="shrink-0">{f.label}</span>
${i}            <input
${i}              type="text"
${i}              value={value[f.key] ?? ''}
${i}              onChange={(e) => onChange({ ...value, [f.key]: e.target.value })}
${i}              placeholder={\`筛选\${f.label}\`}
${i}              className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
${i}            />
${i}          </label>
${i}        ))}
${i}      </div>
${i}    </div>
${i}  );
${i}}

${i}function RecordFormBlock({
${i}  resourceKey,
${i}  fields,
${i}  submitText,
${i}  onSaved,
${i}  className,
${i}}: {
${i}  resourceKey: string;
${i}  fields: FieldMeta[];
${i}  submitText: string;
${i}  onSaved: () => void;
${i}  className?: string;
${i} }) {
${i}  const [values, setValues] = useState<Record<string, unknown>>({});
${i}  const [submitting, setSubmitting] = useState(false);
${i}  const submit = async () => {
${i}    setSubmitting(true);
${i}    try {
${i}      const res = await fetch(\`/api/admin/custom-resources/\${resourceKey}/records\`, {
${i}        method: 'POST',
${i}        headers: { 'Content-Type': 'application/json' },
${i}        body: JSON.stringify(values),
${i}      });
${i}      if (res.ok) {
${i}        setValues({});
${i}        onSaved();
${i}      } else {
${i}        const body = (await res.json().catch(() => null)) as { message?: string } | null;
${i}        alert(body?.message ?? '提交失败');
${i}      }
${i}    } finally {
${i}      setSubmitting(false);
${i}    }
${i}  };
${i}  return (
${i}    <form
${i}      className={\`rounded-xl border border-border bg-card p-4 \${className ?? ''}\`}
${i}      onSubmit={(e) => {
${i}        e.preventDefault();
${i}        void submit();
${i}      }}
${i}    >
${i}      <div className="grid gap-3 sm:grid-cols-2">
${i}        {fields.map((f) => (
${i}          <label key={f.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
${i}            <span>{f.label}</span>
${i}            {f.type === 'textarea' ? (
${i}              <textarea
${i}                rows={3}
${i}                value={String(values[f.key] ?? '')}
${i}                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
${i}                className="rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
${i}              />
${i}            ) : f.type === 'boolean' ? (
${i}              <input
${i}                type="checkbox"
${i}                checked={Boolean(values[f.key])}
${i}                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
${i}                className="h-4 w-4"
${i}              />
${i}            ) : f.type === 'select' ? (
${i}              <select
${i}                value={String(values[f.key] ?? '')}
${i}                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
${i}                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
${i}              />
${i}            ) : (
${i}              <input
${i}                type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
${i}                value={String(values[f.key] ?? '')}
${i}                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
${i}                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
${i}              />
${i}            )}
${i}          </label>
${i}        ))}
${i}      </div>
${i}      <div className="mt-3 flex justify-end">
${i}        <button type="submit" disabled={submitting} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50">
${i}          {submitText}
${i}        </button>
${i}      </div>
${i}    </form>
${i}  );
${i}}`;
}

/* ---------- 节点 → JSX ---------- */

function fieldsLiteral(metas: FieldMeta[], keys: string[], indent: number): string {
  const picked = keys
    .map((k) => metas.find((m) => m.key === k))
    .filter((m): m is FieldMeta => Boolean(m));
  const i = ind(indent);
  const rows = picked
    .map(
      (m) =>
        `${i}  { key: ${JSON.stringify(m.key)}, label: ${JSON.stringify(m.label)}, type: ${JSON.stringify(m.type)} }`,
    )
    .join(',\n');
  return `[\n${rows}\n${i}]`;
}

function genNode(node: PageNode, ctx: { indent: number; res: Map<string, FieldMeta[]> }): string[] {
  const i = ind(ctx.indent);
  const cls = spanClass(node.span);
  const lines: string[] = [];

  if (node.type === 'container') {
    lines.push(`${i}<div className=${JSON.stringify(cls)}>`);
    if (node.props.title)
      lines.push(
        `${i}  <p className="mb-2 text-sm font-semibold">{${JSON.stringify(node.props.title)}}</p>`,
      );
    lines.push(`${i}  <div className="grid grid-cols-12 gap-4">`);
    for (const child of node.children)
      lines.push(...genNode(child, { ...ctx, indent: ctx.indent + 2 }));
    lines.push(`${i}  </div>`);
    lines.push(`${i}</div>`);
    return lines;
  }

  if (node.type === 'heading') {
    const level = node.props.level ?? 'h2';
    const size = level === 'h2' ? 'text-xl' : level === 'h3' ? 'text-lg' : 'text-base';
    lines.push(
      `${i}<${level} className={\`${cls} font-bold ${size}\`}>{${JSON.stringify(node.props.text)}}</${level}>`,
    );
    return lines;
  }

  if (node.type === 'text') {
    lines.push(
      `${i}<p className={\`${cls} whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground\`}>{${JSON.stringify(node.props.content)}}</p>`,
    );
    return lines;
  }

  const resKey = node.dataSource.resourceKey;
  const metas = ctx.res.get(resKey) ?? [];
  const dataVar = `${resKey.replace(/-/g, '_')}Data`;

  if (node.type === 'stat-card') {
    const agg =
      node.props.agg === 'sum' && node.props.aggField
        ? `${dataVar}.records.reduce((s, r) => s + (Number(r.data[${JSON.stringify(node.props.aggField)}]) || 0), 0)`
        : `${dataVar}.records.length`;
    const aggLabel =
      node.props.agg === 'sum' && node.props.aggField
        ? `${metas.find((m) => m.key === node.props.aggField)?.label ?? node.props.aggField} 合计`
        : '记录总数';
    lines.push(
      `${i}<StatCardBlock className=${JSON.stringify(cls)} title=${JSON.stringify(node.props.title ?? '统计')} aggLabel=${JSON.stringify(aggLabel)} value={${agg}} />`,
    );
    return lines;
  }

  if (node.type === 'data-table') {
    lines.push(`${i}<DataTableBlock`);
    lines.push(`${i}  className=${JSON.stringify(cls)}`);
    if (node.props.title) lines.push(`${i}  title={${JSON.stringify(node.props.title)}}`);
    lines.push(`${i}  fields={${fieldsLiteral(metas, node.props.fields ?? [], ctx.indent + 1)}}`);
    lines.push(
      `${i}  records={filterRecords(${dataVar}.records, filters[${JSON.stringify(resKey)}])}`,
    );
    lines.push(`${i}  loading={${dataVar}.loading}`);
    lines.push(`${i} />`);
    return lines;
  }

  if (node.type === 'filter-bar') {
    lines.push(`${i}<FilterBarBlock`);
    lines.push(`${i}  className=${JSON.stringify(cls)}`);
    lines.push(`${i}  fields={${fieldsLiteral(metas, node.props.fields ?? [], ctx.indent + 1)}}`);
    lines.push(`${i}  value={filters[${JSON.stringify(resKey)}] ?? {}}`);
    lines.push(
      `${i}  onChange={(next) => setFilters((f) => ({ ...f, [${JSON.stringify(resKey)}]: next }))}`,
    );
    lines.push(`${i} />`);
    return lines;
  }

  // form
  lines.push(`${i}<RecordFormBlock`);
  lines.push(`${i}  className=${JSON.stringify(cls)}`);
  lines.push(`${i}  resourceKey=${JSON.stringify(resKey)}`);
  lines.push(`${i}  fields={${fieldsLiteral(metas, node.props.fields ?? [], ctx.indent + 1)}}`);
  lines.push(`${i}  submitText=${JSON.stringify(node.props.submitText ?? '提交')}`);
  lines.push(`${i}  onSaved={() => setRefreshKey((k) => k + 1)}`);
  lines.push(`${i} />`);
  return lines;
}

/* ---------- 入口 ---------- */

export function generatePageCode(
  page: { key: string; name: string; config: PageConfig },
  resources: CodegenResource[],
): string {
  const res = collectResources(page.config, resources);
  const componentName = pascal(page.key);

  // 资源字段常量
  const resLines: string[] = [];
  for (const [key, metas] of res) {
    const rows = metas
      .map(
        (m) =>
          `    { key: ${JSON.stringify(m.key)}, label: ${JSON.stringify(m.label)}, type: ${JSON.stringify(m.type)} },`,
      )
      .join('\n');
    resLines.push(
      `  ${JSON.stringify(key)}: [\n${rows || '    //（资源字段缺失，请检查元数据）'}\n  ],`,
    );
  }

  // 数据 hook 调用
  const hookLines = [...res.keys()].map(
    (key) =>
      `  const ${key.replace(/-/g, '_')}Data = useResourceRecords(${JSON.stringify(key)}, refreshKey);`,
  );

  // 节点 JSX
  const nodeLines = page.config.nodes.flatMap((n) => genNode(n, { indent: 3, res }));

  const head = `'use client';

/**
 * ${page.name}（${page.key}）· 由页面设计器代码生成导出
 *
 * 自包含组件：复制本文件到 Next.js App Router 项目任意位置即可使用，
 * 按需在 app/ 下建 route 或加菜单入口。记录读写走
 * /api/admin/custom-resources/{key}/records（部署侧需提供同构 API）。
 */
import { useEffect, useState } from 'react';
`;

  return `${head}
/* ---------- 资源字段元数据（由设计器绑定生成） ---------- */
const RESOURCE_FIELDS: Record<string, FieldMeta[]> = {
${resLines.join('\n')}
};

/* ---------- 通用块与数据获取 ---------- */
${genHelpers(0)}

${genBlocks(0)}

/* ---------- 页面组件 ---------- */
export default function ${componentName}Page() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [filters, setFilters] = useState<Record<string, Record<string, string>>>({});
${hookLines.join('\n')}

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">
${nodeLines.join('\n')}
    </div>
  );
}
`;
}
