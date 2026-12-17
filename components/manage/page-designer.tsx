'use client';

/**
 * 可视化页面设计器 · 三栏编辑器（Phase 1，issue #85）
 *
 * 左：组件面板（可拖入画布）；中：12 列栅格画布（拖入/排序/嵌套容器/选中）；
 * 右：属性面板（组件属性 + 数据源绑定 + 栅格跨度）。
 * 保存走 /api/admin/custom-pages/{key}，PageConfig 同时供运行时渲染与代码导出（Phase 2）。
 */
import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BarChart3,
  ClipboardPen,
  Code2,
  Copy,
  Download,
  Filter,
  Heading1,
  LayoutGrid,
  Loader2,
  Save,
  Table2,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import type { FieldDef } from '@/lib/custom-crud/shared';
import {
  COMPONENT_TYPE_LABELS,
  COMPONENT_TYPES,
  pageUpdateSchema,
} from '@/lib/page-designer/shared';
import { generatePageCode } from '@/lib/page-designer/shared/codegen';
import type { ComponentType, PageConfig, PageNode } from '@/lib/page-designer/shared';
import type { ResourceMeta } from '@/components/page-renderer/page-renderer';

/* ---------- 树操作（不可变） ---------- */

function findList(
  nodes: PageNode[],
  id: string,
  parentId: string | null = null,
): { list: PageNode[]; index: number; parentId: string | null } | null {
  const index = nodes.findIndex((n) => n.id === id);
  if (index >= 0) return { list: nodes, index, parentId };
  for (const n of nodes) {
    if (n.type === 'container') {
      const hit = findList(n.children, id, n.id);
      if (hit) return hit;
    }
  }
  return null;
}

function removeById(nodes: PageNode[], id: string): PageNode[] {
  return nodes
    .filter((n) => n.id !== id)
    .map((n) => (n.type === 'container' ? { ...n, children: removeById(n.children, id) } : n));
}

function insertIntoContainer(nodes: PageNode[], containerId: string, node: PageNode): PageNode[] {
  return nodes.map((n) => {
    if (n.type !== 'container') return n;
    if (n.id === containerId) return { ...n, children: [...n.children, node] };
    return { ...n, children: insertIntoContainer(n.children, containerId, node) };
  });
}

function insertBefore(
  nodes: PageNode[],
  targetId: string,
  node: PageNode,
  parentId: string | null,
): PageNode[] {
  if (parentId === null) {
    const index = nodes.findIndex((n) => n.id === targetId);
    if (index < 0) return nodes;
    return [...nodes.slice(0, index), node, ...nodes.slice(index)];
  }
  return nodes.map((n) => {
    if (n.type !== 'container' || n.id !== parentId) return n;
    const index = n.children.findIndex((c) => c.id === targetId);
    if (index < 0) return n;
    return {
      ...n,
      children: [...n.children.slice(0, index), node, ...n.children.slice(index)],
    };
  });
}

function insertAfter(
  nodes: PageNode[],
  targetId: string,
  node: PageNode,
  parentId: string | null,
): PageNode[] {
  if (parentId === null) {
    const index = nodes.findIndex((n) => n.id === targetId);
    if (index < 0) return nodes;
    return [...nodes.slice(0, index + 1), node, ...nodes.slice(index + 1)];
  }
  return nodes.map((n) => {
    if (n.type !== 'container' || n.id !== parentId) return n;
    const index = n.children.findIndex((c) => c.id === targetId);
    if (index < 0) return n;
    return {
      ...n,
      children: [...n.children.slice(0, index + 1), node, ...n.children.slice(index + 1)],
    };
  });
}

function containsId(nodes: PageNode[], id: string): boolean {
  if (nodes.some((n) => n.id === id)) return true;
  return nodes.some((n) => n.type === 'container' && containsId(n.children, id));
}

/* ---------- 组件默认值 ---------- */

let idSeq = 0;
function nextId(): string {
  idSeq += 1;
  return `n${Date.now().toString(36)}${idSeq}`;
}

const PALETTE_ICONS: Record<ComponentType, ReactNode> = {
  container: <LayoutGrid className="h-4 w-4" />,
  heading: <Heading1 className="h-4 w-4" />,
  text: <AlignLeft className="h-4 w-4" />,
  'stat-card': <BarChart3 className="h-4 w-4" />,
  'data-table': <Table2 className="h-4 w-4" />,
  'filter-bar': <Filter className="h-4 w-4" />,
  form: <ClipboardPen className="h-4 w-4" />,
};

function makeNode(type: ComponentType): PageNode {
  const id = nextId();
  switch (type) {
    case 'container':
      return { id, type: 'container', span: 12, props: { title: '' }, children: [] };
    case 'heading':
      return { id, type: 'heading', span: 12, props: { text: '标题', level: 'h2' } };
    case 'text':
      return { id, type: 'text', span: 12, props: { content: '正文内容' } };
    case 'stat-card':
      return {
        id,
        type: 'stat-card',
        span: 4,
        props: { title: '统计', agg: 'count' },
        dataSource: { resourceKey: '' },
      };
    case 'data-table':
      return {
        id,
        type: 'data-table',
        span: 12,
        props: { fields: [], searchable: true },
        dataSource: { resourceKey: '' },
      };
    case 'filter-bar':
      return {
        id,
        type: 'filter-bar',
        span: 12,
        props: { fields: [] },
        dataSource: { resourceKey: '' },
      };
    case 'form':
      return {
        id,
        type: 'form',
        span: 12,
        props: { fields: [], submitText: '提交' },
        dataSource: { resourceKey: '' },
      };
  }
}

/* ---------- 调色板项 ---------- */

function PaletteItem({ type }: { type: ComponentType }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${type}`,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      className={`flex w-full cursor-grab touch-none items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs hover:border-primary/40 active:cursor-grabbing ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <span className="text-primary">{PALETTE_ICONS[type]}</span>
      {COMPONENT_TYPE_LABELS[type]}
    </button>
  );
}

/* ---------- 画布节点 ---------- */

function CanvasNode({
  node,
  resources,
  selectedId,
  onSelect,
  onDelete,
  onMove,
  dropHint,
}: {
  node: PageNode;
  resources: ResourceMeta[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  dropHint?: { id: string; before: boolean } | null;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
  });

  const summary = useMemo(() => {
    switch (node.type) {
      case 'container':
        return `${node.children.length} 个子组件`;
      case 'heading':
        return String((node.props as { text?: string }).text ?? '');
      case 'text':
        return String((node.props as { content?: string }).content ?? '').slice(0, 30);
      case 'stat-card':
        return `${(node.props as { title?: string }).title ?? ''} · ${node.dataSource.resourceKey || '未绑定资源'}`;
      case 'data-table':
      case 'filter-bar':
      case 'form':
        return `${node.dataSource.resourceKey || '未绑定资源'} · ${(node.props as { fields?: string[] }).fields?.length ?? 0} 个字段`;
    }
  }, [node]);

  const selected = selectedId === node.id;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative ${isDragging ? 'opacity-40' : ''}`}
    >
      {dropHint?.id === node.id && (
        <div
          className={`pointer-events-none absolute inset-x-0 z-10 h-1 rounded-full bg-primary ${
            dropHint.before ? '-top-1' : '-bottom-1'
          }`}
        />
      )}
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node.id);
        }}
        {...attributes}
        {...listeners}
        className={`cursor-grab touch-none rounded-xl border bg-card p-3 active:cursor-grabbing ${
          selected
            ? 'border-primary ring-2 ring-primary/30'
            : 'border-border hover:border-primary/40'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-primary">{PALETTE_ICONS[node.type]}</span>
            <span className="shrink-0 text-xs font-semibold">
              {COMPONENT_TYPE_LABELS[node.type]}
            </span>
            <span className="truncate text-xs text-muted-foreground">{summary}</span>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="上移"
              onClick={(e) => {
                e.stopPropagation();
                onMove(node.id, -1);
              }}
              className="rounded p-1 text-muted-foreground hover:bg-accent"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="下移"
              onClick={(e) => {
                e.stopPropagation();
                onMove(node.id, 1);
              }}
              className="rounded p-1 text-muted-foreground hover:bg-accent"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="删除组件"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(node.id);
              }}
              className="rounded p-1 text-destructive hover:bg-destructive/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {node.type === 'container' && (
          <ContainerChildren
            node={node}
            resources={resources}
            selectedId={selectedId}
            onSelect={onSelect}
            onDelete={onDelete}
            onMove={onMove}
          />
        )}
      </div>
    </div>
  );
}

/** 容器子区：可放置（拖入容器）+ 子节点排序 */
function ContainerChildren({
  node,
  resources,
  selectedId,
  onSelect,
  onDelete,
  onMove,
  dropHint,
}: {
  dropHint?: { id: string; before: boolean } | null;
  node: PageNode & { type: 'container' };
  resources: ResourceMeta[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `zone:${node.id}` });
  return (
    <div
      ref={setNodeRef}
      className={`mt-2 rounded-lg border border-dashed p-2 ${
        isOver ? 'border-primary bg-primary/5' : 'border-border/60'
      }`}
    >
      {node.children.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted-foreground">拖组件到这里（嵌套）</p>
      ) : (
        <SortableContext
          items={node.children.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-2">
            {node.children.map((child) => (
              <CanvasNode
                key={child.id}
                node={child}
                resources={resources}
                selectedId={selectedId}
                onSelect={onSelect}
                onDelete={onDelete}
                onMove={onMove}
                dropHint={dropHint}
              />
            ))}
          </div>
        </SortableContext>
      )}
    </div>
  );
}

/* ---------- 属性面板 ---------- */

function FieldCheckboxes({
  all,
  value,
  onChange,
  label,
}: {
  all: FieldDef[];
  value: string[];
  onChange: (next: string[]) => void;
  label: string;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</p>
      {all.length === 0 ? (
        <p className="text-xs text-muted-foreground/70">该资源还没有字段</p>
      ) : (
        <div className="grid gap-1.5">
          {all.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="h-3.5 w-3.5"
                checked={value.includes(f.key)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...value, f.key] : value.filter((k) => k !== f.key))
                }
              />
              {f.label}
              <span className="font-mono text-muted-foreground">({f.key})</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function PropsPanel({
  node,
  resources,
  onPatch,
  onSpan,
}: {
  node: PageNode;
  resources: ResourceMeta[];
  onPatch: (props: Record<string, unknown>, dataSource?: { resourceKey: string }) => void;
  onSpan: (span: number) => void;
}) {
  const input = 'h-8 w-full rounded-md border border-input bg-background px-2 text-sm';
  const fieldLabel = 'mb-1 block text-xs font-medium text-muted-foreground';
  const bound = 'dataSource' in node ? node.dataSource : undefined;
  const boundResource = resources.find((r) => r.key === bound?.resourceKey);
  const props = node.props as Record<string, unknown>;

  return (
    <div className="space-y-3">
      <div>
        <label className={fieldLabel} htmlFor="span-select">
          栅格跨度（共 12 列）
        </label>
        <select
          id="span-select"
          value={node.span}
          onChange={(e) => onSpan(Number(e.target.value))}
          className={input}
        >
          {[3, 4, 6, 8, 9, 12].map((s) => (
            <option key={s} value={s}>
              {s} / 12
            </option>
          ))}
        </select>
      </div>

      {node.type === 'container' && (
        <div>
          <label className={fieldLabel} htmlFor="p-title">
            容器标题（可选）
          </label>
          <input
            id="p-title"
            className={input}
            value={String(props.title ?? '')}
            onChange={(e) => onPatch({ ...props, title: e.target.value })}
          />
        </div>
      )}

      {node.type === 'heading' && (
        <>
          <div>
            <label className={fieldLabel} htmlFor="p-text">
              标题文字
            </label>
            <input
              id="p-text"
              className={input}
              value={String(props.text ?? '')}
              onChange={(e) => onPatch({ ...props, text: e.target.value })}
            />
          </div>
          <div>
            <label className={fieldLabel} htmlFor="p-level">
              级别
            </label>
            <select
              id="p-level"
              className={input}
              value={String(props.level ?? 'h2')}
              onChange={(e) => onPatch({ ...props, level: e.target.value })}
            >
              <option value="h2">h2</option>
              <option value="h3">h3</option>
              <option value="h4">h4</option>
            </select>
          </div>
        </>
      )}

      {node.type === 'text' && (
        <div>
          <label className={fieldLabel} htmlFor="p-content">
            正文内容
          </label>
          <textarea
            id="p-content"
            rows={4}
            className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            value={String(props.content ?? '')}
            onChange={(e) => onPatch({ ...props, content: e.target.value })}
          />
        </div>
      )}

      {bound && (
        <>
          <div>
            <label className={fieldLabel} htmlFor="p-resource">
              绑定资源
            </label>
            <select
              id="p-resource"
              className={input}
              value={bound.resourceKey}
              onChange={(e) => onPatch(props, { resourceKey: e.target.value })}
            >
              <option value="">（未绑定）</option>
              {resources.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}（{r.key}）
                </option>
              ))}
            </select>
          </div>

          {boundResource && node.type === 'stat-card' && (
            <>
              <div>
                <label className={fieldLabel} htmlFor="p-agg">
                  聚合方式
                </label>
                <select
                  id="p-agg"
                  className={input}
                  value={String(props.agg ?? 'count')}
                  onChange={(e) => onPatch({ ...props, agg: e.target.value })}
                >
                  <option value="count">记录总数</option>
                  <option value="sum">数字字段求和</option>
                </select>
              </div>
              {props.agg === 'sum' && (
                <div>
                  <label className={fieldLabel} htmlFor="p-agg-field">
                    求和字段
                  </label>
                  <select
                    id="p-agg-field"
                    className={input}
                    value={String(props.aggField ?? '')}
                    onChange={(e) => onPatch({ ...props, aggField: e.target.value })}
                  >
                    <option value="">（选择数字字段）</option>
                    {boundResource.fields
                      .filter((f) => f.type === 'number')
                      .map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </>
          )}

          {boundResource && (node.type === 'data-table' || node.type === 'form') && (
            <FieldCheckboxes
              label={node.type === 'data-table' ? '展示字段' : '可编辑字段'}
              all={boundResource.fields}
              value={(props.fields as string[]) ?? []}
              onChange={(next) => onPatch({ ...props, fields: next })}
            />
          )}

          {boundResource && node.type === 'filter-bar' && (
            <FieldCheckboxes
              label="筛选字段"
              all={boundResource.fields}
              value={(props.fields as string[]) ?? []}
              onChange={(next) => onPatch({ ...props, fields: next.slice(0, 10) })}
            />
          )}

          {boundResource && node.type === 'data-table' && (
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="h-3.5 w-3.5"
                checked={props.searchable !== false}
                onChange={(e) => onPatch({ ...props, searchable: e.target.checked })}
              />
              显示计数
            </label>
          )}

          {boundResource && node.type === 'form' && (
            <div>
              <label className={fieldLabel} htmlFor="p-submit">
                提交按钮文案
              </label>
              <input
                id="p-submit"
                className={input}
                value={String(props.submitText ?? '提交')}
                onChange={(e) => onPatch({ ...props, submitText: e.target.value })}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 根画布 droppable：必须在 DndContext 子组件内调用 useDroppable（同组件渲染 Provider 读不到自身上下文） */
function RootDropZone({ children, empty }: { children: ReactNode; empty: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'zone:root' });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-[420px] rounded-xl border-2 border-dashed p-3 transition ${
        isOver ? 'border-primary bg-primary/5' : 'border-border'
      }`}
    >
      {children || empty}
    </div>
  );
}

/** 代码导出弹窗：预览 / 复制 / 下载 .tsx */
function CodeDialog({
  code,
  fileName,
  onClose,
}: {
  code: string;
  fileName: string;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      showToast('已复制到剪贴板', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('复制失败，请手动选择代码复制', 'error');
    }
  };

  const download = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-border bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">生成的 TSX 代码（自包含组件）</p>
            <p className="truncate text-xs text-muted-foreground">
              复制到 Next.js App Router 项目任意位置即可使用；记录 API 路径见文件头注释
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex items-center gap-1 rounded-md border border-input px-2.5 py-1.5 text-xs hover:bg-accent"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? '已复制' : '复制'}
            </button>
            <button
              type="button"
              onClick={download}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs text-primary-foreground hover:bg-primary/90"
            >
              <Download className="h-3.5 w-3.5" />
              下载
            </button>
            <button
              type="button"
              aria-label="关闭代码预览"
              onClick={onClose}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <pre className="flex-1 overflow-auto bg-muted/30 p-4 font-mono text-xs leading-relaxed">
          {code}
        </pre>
      </div>
    </div>
  );
}

/* ---------- 编辑器主体 ---------- */

export function PageDesignerEditor({
  pageKey,
  initialName,
  initialDescription,
  initialConfig,
  resources,
  adminPath,
}: {
  pageKey: string;
  initialName: string;
  initialDescription?: string;
  initialConfig: PageConfig;
  resources: ResourceMeta[];
  adminPath: string;
}) {
  const { showToast } = useToast();
  const [config, setConfig] = useState<PageConfig>(initialConfig);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragType, setDragType] = useState<ComponentType | null>(null);
  const [dropHint, setDropHint] = useState<{ id: string; before: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);

  /** 拖拽移动时计算插入点：被拖节点中心落在目标上半 → 插入其前，否则插入其后 */
  const handleDragMove = (event: DragMoveEvent) => {
    const { active, over } = event;
    if (!over || String(active.id) === String(over.id)) {
      setDropHint(null);
      return;
    }
    const overId = String(over.id);
    if (overId.startsWith('zone:')) {
      setDropHint(null);
      return;
    }
    const translated = active.rect.current.translated;
    const centerY = translated ? translated.top + translated.height / 2 : 0;
    const before = centerY < over.rect.top + over.rect.height / 2;
    setDropHint({ id: overId, before });
  };

  // 触摸屏用长按激活（distance 约束会被浏览器滚动打断导致移动端拖不动）
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const selectedNode = useMemo(() => {
    if (!selectedId) return null;
    const hit = findList(config.nodes, selectedId);
    return hit ? hit.list[hit.index] : null;
  }, [config, selectedId]);

  const mutate = (fn: (nodes: PageNode[]) => PageNode[]) =>
    setConfig((c) => ({ ...c, nodes: fn(c.nodes) }));

  const deleteNode = (id: string) => {
    mutate((nodes) => removeById(nodes, id));
    setSelectedId((cur) => (cur === id ? null : cur));
  };

  const moveNode = (id: string, dir: -1 | 1) => {
    mutate((nodes) => {
      const hit = findList(nodes, id);
      if (!hit) return nodes;
      const target = hit.index + dir;
      if (target < 0 || target >= hit.list.length) return nodes;
      // 顶层直接 arrayMove；容器列表由父节点替换
      if (hit.parentId === null) return arrayMove(nodes, hit.index, target);
      return nodes.map((n) =>
        n.type === 'container' && n.id === hit.parentId
          ? { ...n, children: arrayMove(n.children, hit.index, target) }
          : n,
      );
    });
  };

  const patchNode = (
    id: string,
    props: Record<string, unknown>,
    dataSource?: { resourceKey: string },
  ) => {
    const apply = (n: PageNode): PageNode => {
      if (n.id === id) {
        const next = { ...n, props } as PageNode;
        if (dataSource && 'dataSource' in next) {
          return { ...next, dataSource } as PageNode;
        }
        return next;
      }
      return n.type === 'container' ? { ...n, children: n.children.map(apply) } : n;
    };
    mutate((nodes) => nodes.map(apply));
  };

  const spanNode = (id: string, span: number) => {
    const apply = (n: PageNode): PageNode =>
      n.id === id
        ? ({ ...n, span } as PageNode)
        : n.type === 'container'
          ? { ...n, children: n.children.map(apply) }
          : n;
    mutate((nodes) => nodes.map(apply));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDragType(null);
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    // 拖入新组件
    if (activeId.startsWith('palette:')) {
      const type = activeId.slice('palette:'.length) as ComponentType;
      if (!COMPONENT_TYPES.includes(type)) return;
      const node = makeNode(type);
      mutate((nodes) => {
        if (overId === 'zone:root') return [...nodes, node];
        if (overId.startsWith('zone:')) {
          return insertIntoContainer(nodes, overId.slice('zone:'.length), node);
        }
        const hit = findList(nodes, overId);
        if (!hit) return [...nodes, node];
        const before = dropHint?.id === overId ? dropHint.before : false;
        return before
          ? insertBefore(nodes, overId, node, hit.parentId)
          : insertAfter(nodes, overId, node, hit.parentId);
      });
      setSelectedId(node.id);
      return;
    }

    // 移动已有组件
    if (overId.startsWith('zone:')) {
      const targetContainer = overId.slice('zone:'.length);
      const tree: PageNode[] = JSON.parse(JSON.stringify(config.nodes)) as PageNode[];
      if (targetContainer !== 'root') {
        // 防止把容器拖进自己/自己的后代：目标容器子树含被拖节点则跳过
        const targetHit = findList(tree, targetContainer);
        const targetNode = targetHit ? targetHit.list[targetHit.index] : null;
        if (!targetNode || targetNode.type !== 'container') return;
        if (targetNode.id === activeId || containsId(targetNode.children, activeId)) return;
        const moved = findList(tree, activeId);
        if (!moved) return;
        const [node] = moved.list.splice(moved.index, 1);
        const cleaned = removeById(tree, activeId);
        setConfig({ nodes: insertIntoContainer(cleaned, targetContainer, node as PageNode) });
        return;
      }
      if (findList(tree, activeId)?.parentId === null) return; // 已在顶层
      const moved = findList(tree, activeId);
      if (!moved) return;
      const [node] = moved.list.splice(moved.index, 1);
      setConfig({ nodes: [...removeById(tree, activeId), node as PageNode] });
      return;
    }

    // 节点间排序
    mutate((nodes) => {
      const activeHit = findList(nodes, activeId);
      const overHit = findList(nodes, overId);
      if (!activeHit || !overHit) return nodes;
      if (activeHit.parentId === overHit.parentId) {
        const before = dropHint?.id === overId ? dropHint.before : true;
        // 先摘除 active 再计算落点：over 在 active 之后时其索引前移 1
        const overNew = overHit.index - (activeHit.index < overHit.index ? 1 : 0);
        const to = before ? overNew : overNew + 1;
        if (activeHit.parentId === null) return arrayMove(nodes, activeHit.index, to);
        return nodes.map((n) =>
          n.type === 'container' && n.id === activeHit.parentId
            ? { ...n, children: arrayMove(n.children, activeHit.index, to) }
            : n,
        );
      }
      // 跨层级：移到目标节点之后
      const [node] = activeHit.list.splice(activeHit.index, 1);
      return insertAfter([...nodes], overId, node as PageNode, overHit.parentId);
    });
  };

  const save = async () => {
    const parsed = pageUpdateSchema.safeParse({
      name: initialName,
      description: initialDescription,
      config,
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message ?? '配置校验失败', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/custom-pages/${pageKey}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        showToast(body?.message ?? '保存失败', 'error');
        return;
      }
      showToast('页面已保存', 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={(e) => {
        const id = String(e.active.id);
        if (id.startsWith('palette:')) setDragType(id.slice('palette:'.length) as ComponentType);
      }}
      onDragMove={handleDragMove}
      onDragCancel={() => {
        setDropHint(null);
        setDragType(null);
      }}
      onDragEnd={(e) => {
        setDropHint(null);
        handleDragEnd(e);
      }}
    >
      <div className="grid gap-4 lg:grid-cols-[180px_1fr_300px]">
        {/* 左：组件面板 */}
        <aside className="order-2 space-y-2 lg:order-1">
          <p className="text-xs font-semibold text-muted-foreground">组件（拖入画布）</p>
          {COMPONENT_TYPES.map((t) => (
            <PaletteItem key={t} type={t} />
          ))}
        </aside>

        {/* 中：画布 */}
        <main className="order-1 min-w-0 lg:order-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold">{initialName}</h2>
              <p className="truncate font-mono text-xs text-muted-foreground">
                {pageKey}
                {initialDescription ? ` · ${initialDescription}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCodeOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-xs hover:bg-accent"
              >
                <Code2 className="h-3.5 w-3.5" />
                查看代码
              </button>
              <Link
                href={`/${adminPath}/designer/${pageKey}/preview`}
                className="rounded-md border border-input px-3 py-1.5 text-xs hover:bg-accent"
              >
                预览
              </Link>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                保存
              </button>
            </div>
          </div>

          <RootDropZone
            empty={
              <p className="py-16 text-center text-sm text-muted-foreground">
                从左侧拖组件到这里开始搭建页面
              </p>
            }
          >
            {config.nodes.length > 0 && (
              <SortableContext
                items={config.nodes.map((n) => n.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="grid grid-cols-12 gap-3">
                  {config.nodes.map((node) => (
                    <div
                      key={node.id}
                      className={`col-span-12 ${
                        {
                          3: 'md:col-span-3',
                          4: 'md:col-span-4',
                          6: 'md:col-span-6',
                          8: 'md:col-span-8',
                          9: 'md:col-span-9',
                        }[node.span] ?? 'md:col-span-12'
                      }`}
                    >
                      <CanvasNode
                        node={node}
                        resources={resources}
                        selectedId={selectedId}
                        onSelect={setSelectedId}
                        onDelete={deleteNode}
                        onMove={moveNode}
                        dropHint={dropHint}
                      />
                    </div>
                  ))}
                </div>
              </SortableContext>
            )}
          </RootDropZone>
        </main>

        {/* 右：属性面板 */}
        <aside className="order-3 rounded-xl border border-border bg-card p-4 lg:sticky lg:top-4 lg:self-start">
          <p className="mb-3 text-xs font-semibold text-muted-foreground">属性</p>
          {selectedNode ? (
            <PropsPanel
              node={selectedNode}
              resources={resources}
              onPatch={(props, dataSource) => patchNode(selectedNode.id, props, dataSource)}
              onSpan={(span) => spanNode(selectedNode.id, span)}
            />
          ) : (
            <p className="text-xs text-muted-foreground">点击画布中的组件进行配置</p>
          )}
        </aside>
      </div>

      {codeOpen && (
        <CodeDialog
          code={generatePageCode({ key: pageKey, name: initialName, config }, resources)}
          fileName={`${pageKey}.tsx`}
          onClose={() => setCodeOpen(false)}
        />
      )}

      <DragOverlay>
        {dragType ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs shadow-md">
            <span className="text-primary">{PALETTE_ICONS[dragType]}</span>
            {COMPONENT_TYPE_LABELS[dragType]}
          </span>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
