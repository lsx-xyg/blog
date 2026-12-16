'use client';

/**
 * 低代码记录管理（动态渲染，issue #83）
 *
 * 资源字段元数据 → CrudManager 的 columns / fields 全动态生成：
 * - 列表列取 inList 字段，按类型渲染（布尔 → 是/否 徽标，其余截断展示）
 * - 表单字段按类型映射（text/textarea/number/switch/select；date 用文本框 + 格式占位）
 * - CRUD 走 /api/admin/custom-resources/{key}/records（服务端按同一份元数据动态校验）
 */
import { useMemo } from 'react';
import { CrudManager, type CrudColumn, type CrudField } from '@/components/crud/crud-manager';
import { useCrudResource } from '@/components/crud/use-crud-resource';
import type { FieldDef } from '@/lib/custom-crud/shared';

export type CustomResourceForRecords = {
  key: string;
  name: string;
  fields: FieldDef[];
};

/** 记录行：data 展平到顶层，供 CrudManager 的 columns/fields 直接取值 */
type RecordRow = { id: string } & Record<string, unknown>;

const cellClass = 'text-sm';

function toColumn(field: FieldDef): CrudColumn<RecordRow> {
  return {
    header: field.label,
    cell: (row) => {
      const v = row[field.key];
      if (field.type === 'boolean') {
        return (
          <span className={v ? 'text-green-600' : 'text-muted-foreground'}>{v ? '是' : '否'}</span>
        );
      }
      if (v === undefined || v === null || v === '') {
        return <span className="text-muted-foreground">—</span>;
      }
      if (field.type === 'date' || field.type === 'number') {
        return <span className={`${cellClass} font-mono`}>{String(v)}</span>;
      }
      return (
        <span className={`${cellClass} block max-w-[240px] truncate`} title={String(v)}>
          {String(v)}
        </span>
      );
    },
  };
}

function toFormField(field: FieldDef): CrudField {
  const base: CrudField = {
    name: field.key,
    label: field.label + (field.required ? '' : '（可选）'),
    required: field.required,
    placeholder:
      field.placeholder ??
      (field.type === 'date'
        ? 'YYYY-MM-DD'
        : field.type === 'select'
          ? undefined
          : `填写${field.label}`),
  };
  switch (field.type) {
    case 'textarea':
      return { ...base, type: 'textarea' };
    case 'number':
      return { ...base, type: 'number' };
    case 'boolean':
      return { ...base, type: 'switch', label: field.label };
    case 'select':
      return {
        ...base,
        type: 'select',
        options: (field.options ?? []).map((o) => ({ value: o, label: o })),
      };
    default:
      return { ...base, type: 'text' };
  }
}

export function ManageCustomRecords({ resource }: { resource: CustomResourceForRecords }) {
  const base = useCrudResource<{
    id: string;
    data: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
  }>(`/api/admin/custom-resources/${resource.key}/records`);

  // data 展平成顶层键，CrudManager 的 initialForm 按 fields 取值
  const wrapped = useMemo(
    () => ({
      ...base,
      items: base.items.map<RecordRow>((r) => ({ id: r.id, ...r.data })),
    }),
    [base],
  );

  const columns = resource.fields.filter((f) => f.inList).map(toColumn);
  const fields = resource.fields.map(toFormField);

  return (
    <CrudManager<RecordRow>
      title={`${resource.name} · 记录管理`}
      description={`低代码资源 ${resource.key} · 共 ${wrapped.items.length} 条`}
      resource={wrapped}
      columns={columns}
      fields={fields}
      newLabel="新建记录"
      emptyTitle="还没有记录"
      searchText={(row) => resource.fields.map((f) => String(row[f.key] ?? '')).join(' ')}
    />
  );
}
