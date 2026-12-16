'use client';

/**
 * 低代码资源管理（可视化设计器，issue #83）
 *
 * - 资源列表：卡片展示字段摘要，入口进记录管理 /{adminSlug}/apps/{key}
 * - 新建/编辑弹窗：字段设计器（label/key/类型/必填/入列表/选项/排序），保存即生效
 * - 「在线建表」零 DDL：定义存 custom_resources.fields（JSONB），记录存 custom_records
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Blocks, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { AdminListPage } from '@/components/admin/list-page';
import { AdminModal } from '@/components/admin/modal';
import { CreateButton, RefreshButton } from '@/components/admin/action-buttons';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { useCrudResource } from '@/components/crud/use-crud-resource';
import { useToast } from '@/components/ui/toast';
import {
  FIELD_TYPES,
  FIELD_TYPE_LABELS,
  MAX_FIELDS,
  type FieldDef,
  type FieldType,
} from '@/lib/custom-crud/shared';

type ResourceRow = {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  fields: FieldDef[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all';

const labelClass = 'mb-1.5 block text-sm font-medium';

function blankField(): FieldDef & { optionsText?: string } {
  return { key: '', label: '', type: 'text', required: false, inList: true };
}

/** 字段设计器弹窗（新建 / 编辑共用；父级用 key 控制每次打开都是全新状态） */
function ResourceDesigner({
  initial,
  onClose,
  onSaved,
}: {
  initial: ResourceRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [key, setKey] = useState(initial?.key ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [fields, setFields] = useState<Array<FieldDef & { optionsText?: string }>>(() =>
    (initial?.fields ?? []).map((f) => ({ ...f, optionsText: f.options?.join(', ') })),
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const patchField = (index: number, patch: Partial<FieldDef & { optionsText?: string }>) => {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };
  const moveField = (index: number, delta: number) => {
    setFields((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const save = async () => {
    setError('');
    if (!name.trim()) return setError('请填写资源名称');
    if (!initial && !/^[a-z][a-z0-9-]*$/.test(key)) {
      return setError('资源 key 只能是小写字母开头的字母/数字/连字符（如 bookmarks）');
    }
    if (fields.length === 0) return setError('至少添加一个字段');
    const keys = fields.map((f) => f.key);
    if (keys.some((k) => !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k))) {
      return setError('字段 key 只能是字母开头的字母/数字/下划线');
    }
    if (new Set(keys).size !== keys.length) return setError('字段 key 不能重复');
    if (fields.some((f) => !f.label.trim())) return setError('每个字段都需要填写标签');
    const normalized = fields.map((f) => ({
      key: f.key.trim(),
      label: f.label.trim(),
      type: f.type,
      required: f.required,
      inList: f.inList,
      placeholder: f.placeholder?.trim() || undefined,
      options:
        f.type === 'select'
          ? (f.optionsText ?? '')
              .split(/[,，]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
    }));
    if (normalized.some((f) => f.type === 'select' && (!f.options || f.options.length === 0))) {
      return setError('单选字段至少配置一个选项（逗号分隔）');
    }

    setSaving(true);
    try {
      const url = initial
        ? `/api/admin/custom-resources/${initial.key}`
        : '/api/admin/custom-resources';
      const res = await fetch(url, {
        method: initial ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          initial
            ? {
                name: name.trim(),
                description: description.trim() || undefined,
                fields: normalized,
              }
            : {
                name: name.trim(),
                key,
                description: description.trim() || undefined,
                fields: normalized,
              },
        ),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? '保存失败');
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open
      title={initial ? `编辑资源：${initial.name}` : '新建资源'}
      maxWidth="3xl"
      onClose={onClose}
      closeDisabled={saving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-input px-4 py-2 text-sm"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="res-name">
              资源名称
            </label>
            <input
              id="res-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：书签收藏"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="res-key">
              资源 key{initial && '（创建后不可改）'}
            </label>
            <input
              id="res-key"
              value={initial ? initial.key : key}
              onChange={(e) => setKey(e.target.value)}
              disabled={Boolean(initial)}
              placeholder="如：bookmarks"
              className={`${inputClass} font-mono ${initial ? 'opacity-60' : ''}`}
            />
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="res-desc">
            描述（可选）
          </label>
          <input
            id="res-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>

        {/* 字段设计器 */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">
              字段（{fields.length}/{MAX_FIELDS}）
            </p>
            <button
              type="button"
              onClick={() => setFields((prev) => [...prev, blankField()])}
              disabled={fields.length >= MAX_FIELDS}
              className="inline-flex items-center gap-1 rounded-lg border border-input px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              添加字段
            </button>
          </div>

          {fields.length === 0 && (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
              还没有字段，点「添加字段」开始设计
            </p>
          )}

          {fields.map((f, i) => (
            <div key={i} className="rounded-xl border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  value={f.label}
                  onChange={(e) => patchField(i, { label: e.target.value })}
                  placeholder="字段标签（如：标题）"
                  className={inputClass}
                  aria-label={`字段 ${i + 1} 标签`}
                />
                <input
                  value={f.key}
                  onChange={(e) => patchField(i, { key: e.target.value })}
                  placeholder="字段 key（如：title）"
                  className={`${inputClass} font-mono`}
                  aria-label={`字段 ${i + 1} key`}
                />
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => moveField(i, -1)}
                    disabled={i === 0}
                    aria-label={`上移字段 ${i + 1}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveField(i, 1)}
                    disabled={i === fields.length - 1}
                    aria-label={`下移字段 ${i + 1}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFields((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={`删除字段 ${i + 1}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <select
                    value={f.type}
                    onChange={(e) => patchField(i, { type: e.target.value as FieldType })}
                    className="rounded-lg border border-input bg-background px-2 py-1.5 text-xs outline-none focus:border-primary"
                    aria-label={`字段 ${i + 1} 类型`}
                  >
                    {FIELD_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {FIELD_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => patchField(i, { required: e.target.checked })}
                    className="h-3.5 w-3.5"
                  />
                  必填
                </label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={f.inList}
                    onChange={(e) => patchField(i, { inList: e.target.checked })}
                    className="h-3.5 w-3.5"
                  />
                  显示在列表
                </label>
              </div>

              {f.type === 'select' && (
                <input
                  value={f.optionsText ?? ''}
                  onChange={(e) => patchField(i, { optionsText: e.target.value })}
                  placeholder="选项（逗号分隔，如：高, 中, 低）"
                  className={`${inputClass} mt-2`}
                  aria-label={`字段 ${i + 1} 选项`}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </AdminModal>
  );
}

export function ManageCustomResources({ adminPath }: { adminPath: string }) {
  const resource = useCrudResource<ResourceRow>('/api/admin/custom-resources');
  const { showToast } = useToast();
  const [designerOpen, setDesignerOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceRow | null>(null);
  const [deleting, setDeleting] = useState<ResourceRow | null>(null);

  const confirmDelete = async () => {
    const target = deleting;
    setDeleting(null);
    if (!target) return;
    try {
      const res = await fetch(`/api/admin/custom-resources/${target.key}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      showToast(`已删除「${target.name}」及其全部记录`, 'success');
      await resource.reload();
    } catch {
      showToast('删除失败，请重试', 'error');
    }
  };

  const totalFields = useMemo(
    () => resource.items.reduce((sum, r) => sum + r.fields.length, 0),
    [resource.items],
  );

  return (
    <>
      <AdminListPage
        title="自定义资源"
        description={`共 ${resource.items.length} 个资源 · ${totalFields} 个字段 · 在线建表即用，无需发版`}
        actions={
          <>
            <CreateButton
              onClick={() => {
                setEditing(null);
                setDesignerOpen(true);
              }}
              label="新建资源"
            />
            <RefreshButton onClick={() => void resource.reload()} loading={resource.loading} />
          </>
        }
        error={resource.error}
        loading={resource.loading}
        empty={
          resource.items.length === 0
            ? {
                icon: <Blocks className="h-12 w-12" />,
                title: '还没有自定义资源',
                description: '点右上角「新建资源」，在界面里设计字段即可生成管理页',
              }
            : null
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {resource.items.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-border bg-card p-4 transition hover:border-primary/30"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{r.name}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{r.key}</p>
                </div>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {r.fields.length} 个字段
                </span>
              </div>
              {r.description && (
                <p className="mt-1.5 truncate text-xs text-muted-foreground">{r.description}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {r.fields.slice(0, 6).map((f) => (
                  <span
                    key={f.key}
                    className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
                  >
                    {f.label}
                  </span>
                ))}
                {r.fields.length > 6 && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    +{r.fields.length - 6}
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-center justify-end gap-1 border-t border-border/50 pt-2">
                <Link
                  href={`/${adminPath}/apps/${r.key}`}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-primary hover:bg-primary/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  记录管理
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(r);
                    setDesignerOpen(true);
                  }}
                  aria-label={`编辑资源 ${r.name}`}
                  className="rounded-md px-2.5 py-1.5 text-xs text-primary hover:bg-primary/10"
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(r)}
                  aria-label={`删除资源 ${r.name}`}
                  className="rounded-md px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      </AdminListPage>

      {designerOpen && (
        <ResourceDesigner
          key={editing?.id ?? 'new'}
          initial={editing}
          onClose={() => setDesignerOpen(false)}
          onSaved={() => {
            showToast(editing ? '资源已更新' : '资源已创建', 'success');
            void resource.reload();
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={`删除「${deleting?.name ?? ''}」`}
        description="将同时删除该资源的全部记录，且不可恢复。确认继续？"
        loading={false}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
