'use client';

/**
 * useCrudResource —— 声明式 CRUD 数据钩子（客户端）
 *
 * 约定后端接口（可用 createCollectionRoutes / createItemRoutes 生成）：
 *   GET    {endpoint}        → { items: T[] }
 *   POST   {endpoint}        → 任意 JSON
 *   PUT    {endpoint}/{id}   → 任意 JSON
 *   DELETE {endpoint}/{id}   → 任意 JSON
 *
 * 统一处理 loading / error / 刷新；零额外依赖（不引 react-query）。
 */
import { useCallback, useEffect, useState } from 'react';

export interface CrudResource<T> {
  items: T[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  create: (data: unknown) => Promise<void>;
  update: (id: string, data: unknown) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

async function requestJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `请求失败（${res.status}）`;
    throw new Error(message);
  }
  return data;
}

export function useCrudResource<T>(endpoint: string): CrudResource<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await requestJson(endpoint);
      setItems(Array.isArray(data.items) ? (data.items as T[]) : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const mutate = useCallback(
    async (url: string, method: string, body?: unknown) => {
      try {
        await requestJson(url, {
          method,
          headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        await reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : '操作失败');
        throw e;
      }
    },
    [reload],
  );

  const create = useCallback((data: unknown) => mutate(endpoint, 'POST', data), [endpoint, mutate]);
  const update = useCallback(
    (id: string, data: unknown) => mutate(`${endpoint}/${encodeURIComponent(id)}`, 'PUT', data),
    [endpoint, mutate],
  );
  const remove = useCallback(
    (id: string) => mutate(`${endpoint}/${encodeURIComponent(id)}`, 'DELETE'),
    [endpoint, mutate],
  );

  return { items, loading, error, reload, create, update, remove };
}
