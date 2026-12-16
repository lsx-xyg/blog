'use client';

/**
 * CrudManager —— 声明式管理页组件（客户端）
 *
 * 传 columns + fields 即可获得「列表 + 搜索 + 弹窗表单 + 删除确认」的完整管理页；
 * 不传 fields 时为只读列表（如操作审计页）。
 * 逃生口：column.cell / field 配置不够用时直接用 render 函数拼 JSX，不被抽象锁死。
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { AdminListPage } from '@/components/admin/list-page';
import { AdminModal } from '@/components/admin/modal';
import { CreateButton, RefreshButton } from '@/components/admin/action-buttons';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { CrudResource } from './use-crud-resource';

export interface CrudColumn<T> {
  header: string;
  className?: string;
  cell: (item: T) => ReactNode;
}

export interface CrudField {
  name: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'switch' | 'select';
  options?: { value: string; label: string }[];
  placeholder?: string;
  required?: boolean;
}

export interface CrudManagerProps<T extends { id: string }> {
  title: string;
  description?: string;
  resource: CrudResource<T>;
  columns: CrudColumn<T>[];
  /** 不传 = 只读模式（无新建/编辑/删除） */
  fields?: CrudField[];
  /** 行内自定义操作（如排序上移/下移），渲染在编辑/删除按钮之前 */
  rowActions?: (item: T) => ReactNode;
  /** 移动端（< md）卡片主体，不传则按 columns 逐行展示「列名 + 值」 */
  mobileCard?: (item: T) => ReactNode;
  searchText?: (item: T) => string;
  emptyTitle?: string;
  newLabel?: string;
}

type FormState = Record<string, string | boolean>;

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all';

function initialForm(fields: CrudField[], item?: Record<string, unknown>): FormState {
  const form: FormState = {};
  for (const f of fields) {
    const raw = item?.[f.name];
    if (f.type === 'switch') form[f.name] = Boolean(raw);
    else form[f.name] = raw === undefined || raw === null ? '' : String(raw);
  }
  return form;
}

function buildPayload(fields: CrudField[], form: FormState): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const f of fields) {
    const v = form[f.name];
    if (f.type === 'switch') payload[f.name] = Boolean(v);
    else if (f.type === 'number') payload[f.name] = Number(v) || 0;
    else payload[f.name] = typeof v === 'string' ? v.trim() : v;
  }
  return payload;
}

export function CrudManager<T extends { id: string }>({
  title,
  description,
  resource,
  columns,
  fields,
  rowActions,
  mobileCard,
  searchText,
  emptyTitle = '暂无数据',
  newLabel = '新建',
}: CrudManagerProps<T>) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const [form, setForm] = useState<FormState>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<T | null>(null);

  const editable = Boolean(fields && fields.length > 0);
  const hasOps = editable || Boolean(rowActions);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !searchText) return resource.items;
    return resource.items.filter((item) => searchText(item).toLowerCase().includes(q));
  }, [resource.items, search, searchText]);

  const openCreate = () => {
    setForm(initialForm(fields ?? []));
    setFormError('');
    setEditing('new');
  };

  const openEdit = (item: T) => {
    setForm(initialForm(fields ?? [], item as unknown as Record<string, unknown>));
    setFormError('');
    setEditing(item);
  };

  const save = async () => {
    if (!fields) return;
    setFormError('');
    for (const f of fields) {
      if (f.required && !String(form[f.name] ?? '').trim()) {
        setFormError(`请填写「${f.label}」`);
        return;
      }
    }
    setSaving(true);
    try {
      const payload = buildPayload(fields, form);
      if (editing === 'new') await resource.create(payload);
      else if (editing) await resource.update(editing.id, payload);
      setEditing(null);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    try {
      await resource.remove(target.id);
    } catch {
      // 错误已写入 resource.error，由头部错误条展示
    }
  };

  // 行内操作按钮：桌面文字按钮 / 移动端图标按钮（触控热区 ≥36px）
  const renderOps = (item: T, mobile: boolean) => (
    <>
      {rowActions?.(item)}
      {editable &&
        (mobile ? (
          <>
            <button
              type="button"
              onClick={() => openEdit(item)}
              aria-label="编辑"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-primary hover:bg-primary/10"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDeleting(item)}
              aria-label="删除"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => openEdit(item)}
              className="rounded-md px-2 py-1 text-xs text-primary hover:bg-primary/10"
            >
              编辑
            </button>
            <button
              type="button"
              onClick={() => setDeleting(item)}
              className="rounded-md px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
            >
              删除
            </button>
          </>
        ))}
    </>
  );

  return (
    <>
      <AdminListPage
        title={title}
        description={description ?? `共 ${resource.items.length} 条`}
        actions={
          <>
            {editable && <CreateButton onClick={openCreate} label={newLabel} />}
            <RefreshButton onClick={() => void resource.reload()} loading={resource.loading} />
          </>
        }
        error={resource.error}
        search={
          searchText ? { value: search, onChange: setSearch, placeholder: '搜索…' } : undefined
        }
        loading={resource.loading}
        empty={filtered.length === 0 ? { title: search ? '没有找到匹配项' : emptyTitle } : null}
      >
        {/* 桌面端：表格（md 及以上） */}
        <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {columns.map((col) => (
                  <th
                    key={col.header}
                    className={`px-4 py-3 text-left text-sm font-medium ${col.className ?? ''}`}
                  >
                    {col.header}
                  </th>
                ))}
                {hasOps && <th className="px-4 py-3 text-right text-sm font-medium">操作</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                >
                  {columns.map((col) => (
                    <td key={col.header} className={`px-4 py-3 text-sm ${col.className ?? ''}`}>
                      {col.cell(item)}
                    </td>
                  ))}
                  {hasOps && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">{renderOps(item, false)}</div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 移动端：卡片列表（< md）。卡片主体可由 mobileCard 定制，操作区统一渲染 */}
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card md:hidden">
          {filtered.map((item) => (
            <div key={item.id} className="p-4">
              {mobileCard ? (
                mobileCard(item)
              ) : (
                <dl className="space-y-1.5">
                  {columns.map((col) => (
                    <div key={col.header} className="flex items-start justify-between gap-3">
                      <dt className="shrink-0 text-xs text-muted-foreground">{col.header}</dt>
                      <dd className="min-w-0 break-words text-right text-sm">{col.cell(item)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {hasOps && (
                <div className="mt-3 flex items-center justify-end gap-1 border-t border-border/50 pt-2">
                  {renderOps(item, true)}
                </div>
              )}
            </div>
          ))}
        </div>
      </AdminListPage>

      {editable && (
        <AdminModal
          open={editing !== null}
          title={editing === 'new' ? newLabel : '编辑'}
          onClose={() => setEditing(null)}
          closeDisabled={saving}
          footer={
            <>
              <button
                type="button"
                onClick={() => setEditing(null)}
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
            {formError && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            {(fields ?? []).map((f) => (
              <div key={f.name}>
                <label className="mb-1.5 block text-sm font-medium" htmlFor={`crud-${f.name}`}>
                  {f.label}
                </label>
                {f.type === 'switch' ? (
                  <input
                    id={`crud-${f.name}`}
                    type="checkbox"
                    checked={Boolean(form[f.name])}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.checked })}
                    className="h-4 w-4"
                  />
                ) : f.type === 'textarea' ? (
                  <textarea
                    id={`crud-${f.name}`}
                    rows={3}
                    value={String(form[f.name] ?? '')}
                    placeholder={f.placeholder}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    className={inputClass}
                  />
                ) : f.type === 'select' ? (
                  <select
                    id={`crud-${f.name}`}
                    value={String(form[f.name] ?? '')}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    className={inputClass}
                  >
                    {(f.options ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`crud-${f.name}`}
                    type={f.type === 'number' ? 'number' : 'text'}
                    value={String(form[f.name] ?? '')}
                    placeholder={f.placeholder}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    className={inputClass}
                  />
                )}
              </div>
            ))}
          </div>
        </AdminModal>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="确认删除"
        description="删除后不可恢复，确认继续？"
        loading={false}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
