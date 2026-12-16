'use client';

/**
 * 页面设计器 · 页面列表（新建 / 进入设计 / 启停 / 预览 / 删除）
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, LayoutTemplate, Loader2, Trash2 } from 'lucide-react';
import { AdminListPage } from '@/components/admin/list-page';
import { CreateButton, RefreshButton } from '@/components/admin/action-buttons';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { useCrudResource } from '@/components/crud/use-crud-resource';
import { useToast } from '@/components/ui/toast';
import type { PageConfig } from '@/lib/page-designer/shared';

export type CustomPageRow = {
  id: string;
  key: string;
  name: string;
  description?: string;
  config: PageConfig;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

/** 新建页面弹窗：先定名称与 key，建完进入设计器 */
function NewPageDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (key: string) => void;
}) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const submit = async () => {
    setError('');
    if (!name.trim() || !key.trim()) {
      setError('请填写页面名称与 key');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/custom-pages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          key: key.trim(),
          description: description.trim() || undefined,
          config: { nodes: [] },
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setError(body?.message ?? '创建失败');
        return;
      }
      showToast('页面已创建，开始设计吧', 'success');
      onCreated(key.trim());
    } finally {
      setSaving(false);
    }
  };

  const input = 'h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm';
  const label = 'mb-1 block text-xs font-medium text-muted-foreground';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-border bg-card p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-4 text-base font-semibold">新建页面</h3>
        {error && (
          <p className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="space-y-3">
          <div>
            <label className={label} htmlFor="np-name">
              页面名称
            </label>
            <input
              id="np-name"
              className={input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：书签看板"
            />
          </div>
          <div>
            <label className={label} htmlFor="np-key">
              页面 key（创建后不可改）
            </label>
            <input
              id="np-key"
              className={`${input} font-mono`}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="如：bookmark-board"
            />
          </div>
          <div>
            <label className={label} htmlFor="np-desc">
              描述（可选）
            </label>
            <input
              id="np-desc"
              className={input}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            创建并设计
          </button>
        </div>
      </div>
    </div>
  );
}

export function ManageCustomPages({ adminPath }: { adminPath: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const resource = useCrudResource<CustomPageRow>('/api/admin/custom-pages');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<CustomPageRow | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const toggleEnabled = async (page: CustomPageRow) => {
    setToggling(page.key);
    try {
      const res = await fetch(`/api/admin/custom-pages/${page.key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: page.name,
          description: page.description,
          config: page.config,
          enabled: !page.enabled,
        }),
      });
      if (!res.ok) throw new Error();
      showToast(page.enabled ? `已停用「${page.name}」` : `已启用「${page.name}」`, 'success');
      await resource.reload();
    } catch {
      showToast('操作失败，请重试', 'error');
    } finally {
      setToggling(null);
    }
  };

  const confirmDelete = async () => {
    const target = deleting;
    setDeleting(null);
    if (!target) return;
    try {
      const res = await fetch(`/api/admin/custom-pages/${target.key}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      showToast(`已删除「${target.name}」`, 'success');
      await resource.reload();
    } catch {
      showToast('删除失败，请重试', 'error');
    }
  };

  return (
    <>
      <AdminListPage
        title="页面设计"
        description={`共 ${resource.items.length} 个页面 · 可视化拖拽搭建，绑定自定义资源即得数据页面`}
        actions={
          <>
            <CreateButton onClick={() => setCreating(true)} label="新建页面" />
            <RefreshButton onClick={() => void resource.reload()} loading={resource.loading} />
          </>
        }
        error={resource.error}
        loading={resource.loading}
        empty={
          resource.items.length === 0
            ? {
                icon: <LayoutTemplate className="h-12 w-12" />,
                title: '还没有自定义页面',
                description: '点右上角「新建页面」，拖拽组件即可搭建数据看板',
              }
            : null
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {resource.items.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-border bg-card p-4 transition hover:border-primary/30"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{p.key}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                    p.enabled
                      ? 'bg-green-500/10 text-green-600 dark:text-green-400'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {p.enabled ? '已启用' : '已停用'}
                </span>
              </div>
              {p.description && (
                <p className="mt-1.5 truncate text-xs text-muted-foreground">{p.description}</p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                {p.config.nodes.length} 个顶层组件 · 更新于{' '}
                {new Date(p.updatedAt).toLocaleDateString()}
              </p>
              <div className="mt-3 flex items-center justify-end gap-1 border-t border-border/50 pt-2">
                <Link
                  href={`/${adminPath}/designer/${p.key}`}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-primary hover:bg-primary/10"
                >
                  <LayoutTemplate className="h-3.5 w-3.5" />
                  设计
                </Link>
                <Link
                  href={`/${adminPath}/designer/${p.key}/preview`}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-primary hover:bg-primary/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  预览
                </Link>
                <button
                  type="button"
                  onClick={() => void toggleEnabled(p)}
                  disabled={toggling === p.key}
                  aria-label={p.enabled ? `停用 ${p.name}` : `启用 ${p.name}`}
                  className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent disabled:opacity-50"
                >
                  {toggling === p.key ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : p.enabled ? (
                    '停用'
                  ) : (
                    '启用'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(p)}
                  aria-label={`删除页面 ${p.name}`}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      </AdminListPage>

      <NewPageDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(key) => {
          setCreating(false);
          router.push(`/${adminPath}/designer/${key}`);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={`删除页面「${deleting?.name ?? ''}」？`}
        description="删除后配置不可恢复（数据记录不受影响）。"
        onClose={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
