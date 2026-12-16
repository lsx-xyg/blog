/**
 * 可视化页面设计器 · PageConfig 共享契约（纯逻辑，无 DB / 无 React 依赖）
 *
 * 运行时渲染（Phase 1）与代码生成导出（Phase 2）共用同一份 PageConfig，
 * 避免两套配置漂移。布局模型是 12 列栅格组件树，不做绝对定位自由画布。
 */
import { z } from 'zod';

/** 组件类型白名单（Phase 1 首批；图表/多表关联等 Phase 3 扩展） */
export const COMPONENT_TYPES = [
  'container',
  'heading',
  'text',
  'stat-card',
  'data-table',
  'filter-bar',
  'form',
] as const;

export type ComponentType = (typeof COMPONENT_TYPES)[number];

/** 组件类型中文名（设计器左侧面板用） */
export const COMPONENT_TYPE_LABELS: Record<ComponentType, string> = {
  container: '布局容器',
  heading: '标题',
  text: '文本',
  'stat-card': '统计卡片',
  'data-table': '数据表格',
  'filter-bar': '筛选栏',
  form: '表单',
};

/** 需要绑定数据源的组件类型 */
export const DATA_BOUND_TYPES = ['stat-card', 'data-table', 'filter-bar', 'form'] as const;

/** 数据源绑定：自定义资源 key + 可选聚合配置 */
export const dataSourceSchema = z.object({
  /** 绑定的自定义资源 key（custom_resources.key） */
  resourceKey: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z][a-z0-9-]*$/, '资源 key 格式不正确'),
});

export type DataSource = z.infer<typeof dataSourceSchema>;

/** 节点公共属性 */
const nodeBase = {
  /** 节点 id（设计器内唯一，nanoid 风格短串） */
  id: z.string().min(1).max(40),
  /** 占 12 列栅格中的列数（移动端始终占满 12 列） */
  span: z.number().int().min(3).max(12).default(12),
};

/* ---------- 各组件 props ---------- */

const containerProps = z
  .object({
    title: z.string().max(50).optional(),
  })
  .strip();

const headingProps = z
  .object({
    text: z.string().min(1).max(100),
    level: z.enum(['h2', 'h3', 'h4']).default('h2'),
  })
  .strip();

const textProps = z
  .object({
    content: z.string().min(1).max(2000),
  })
  .strip();

const statCardProps = z
  .object({
    title: z.string().min(1).max(50),
    /** 聚合方式：count 计数 / sum 按数字字段求和 */
    agg: z.enum(['count', 'sum']).default('count'),
    /** agg=sum 时的数字字段 key */
    aggField: z.string().max(40).optional(),
  })
  .strip();

const dataTableProps = z
  .object({
    title: z.string().max(50).optional(),
    /** 展示的字段 key 列表（勾选资源字段） */
    fields: z.array(z.string().min(1).max(40)).min(1).max(30),
    /** 是否内置搜索框 */
    searchable: z.boolean().default(true),
  })
  .strip();

const filterBarProps = z
  .object({
    /** 参与筛选的字段 key（text/number/select/date 类型才可筛） */
    fields: z.array(z.string().min(1).max(40)).min(1).max(10),
  })
  .strip();

const formProps = z
  .object({
    title: z.string().max(50).optional(),
    /** 可编辑的字段 key 列表 */
    fields: z.array(z.string().min(1).max(40)).min(1).max(30),
    /** 提交按钮文案 */
    submitText: z.string().min(1).max(20).default('提交'),
  })
  .strip();

/** 组件树节点（container 可嵌套，其余为叶子） */
export const pageNodeSchema: z.ZodType<PageNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({
      ...nodeBase,
      type: z.literal('container'),
      props: containerProps,
      children: z.array(pageNodeSchema).max(24).default([]),
    }),
    z.object({
      ...nodeBase,
      type: z.literal('heading'),
      props: headingProps,
    }),
    z.object({
      ...nodeBase,
      type: z.literal('text'),
      props: textProps,
    }),
    z.object({
      ...nodeBase,
      type: z.literal('stat-card'),
      props: statCardProps,
      dataSource: dataSourceSchema,
    }),
    z.object({
      ...nodeBase,
      type: z.literal('data-table'),
      props: dataTableProps,
      dataSource: dataSourceSchema,
    }),
    z.object({
      ...nodeBase,
      type: z.literal('filter-bar'),
      props: filterBarProps,
      dataSource: dataSourceSchema,
    }),
    z.object({
      ...nodeBase,
      type: z.literal('form'),
      props: formProps,
      dataSource: dataSourceSchema,
    }),
  ]),
);

/** 组件树节点（container 可嵌套，其余为叶子；与上方 zod schema 一一对应） */
export type ContainerNode = {
  id: string;
  type: 'container';
  span: number;
  props: { title?: string };
  children: PageNode[];
};

export type HeadingNode = {
  id: string;
  type: 'heading';
  span: number;
  props: { text: string; level: 'h2' | 'h3' | 'h4' };
};

export type TextNode = {
  id: string;
  type: 'text';
  span: number;
  props: { content: string };
};

type DataBoundBase = {
  id: string;
  span: number;
  dataSource: DataSource;
};

export type StatCardNode = DataBoundBase & {
  type: 'stat-card';
  props: { title: string; agg: 'count' | 'sum'; aggField?: string };
};

export type DataTableNode = DataBoundBase & {
  type: 'data-table';
  props: { title?: string; fields: string[]; searchable: boolean };
};

export type FilterBarNode = DataBoundBase & {
  type: 'filter-bar';
  props: { fields: string[] };
};

export type FormNode = DataBoundBase & {
  type: 'form';
  props: { title?: string; fields: string[]; submitText: string };
};

export type PageNode =
  ContainerNode | HeadingNode | TextNode | StatCardNode | DataTableNode | FilterBarNode | FormNode;

export type DataBoundNode = StatCardNode | DataTableNode | FilterBarNode | FormNode;

/** 跨节点约束：数据绑定组件的 aggField/fields 必须在绑定校验后由渲染层兜底（资源字段运行时才知道） */
export const pageConfigSchema = z
  .object({
    /** 顶层节点按 12 列栅格从左到右排布 */
    nodes: z.array(pageNodeSchema).max(48),
  })
  .strip();

export type PageConfig = z.infer<typeof pageConfigSchema>;

/** 空页面（新建时初始 config） */
export function emptyPageConfig(): PageConfig {
  return { nodes: [] };
}

/** 收集页面引用的全部资源 key（渲染前按需取资源元数据） */
export function collectResourceKeys(config: PageConfig): string[] {
  const keys = new Set<string>();
  const walk = (nodes: PageNode[]): void => {
    for (const node of nodes) {
      if (node.type === 'container') walk(node.children);
      else if ('dataSource' in node && node.dataSource) keys.add(node.dataSource.resourceKey);
    }
  };
  walk(config.nodes);
  return [...keys];
}

/** 页面元信息（创建含 key；key 创建后不可改，避免预览路由失效） */
const pageMetaObject = z.object({
  name: z.string().min(1).max(50),
  key: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z][a-z0-9-]*$/, '页面 key 只能是小写字母开头的字母/数字/连字符'),
  description: z.string().max(200).optional(),
  config: pageConfigSchema,
});

export const pageCreateSchema = pageMetaObject;

/** 更新：key 不可改（/{adminSlug}/pages/{key} 由 key 组成） */
export const pageUpdateSchema = pageMetaObject.omit({ key: true });
