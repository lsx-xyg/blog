/**
 * 低代码自定义资源 · 共享纯逻辑（无 DB / 无 React 依赖，可单测）
 *
 * 「在线建表」零 DDL 实现（issue #83）：
 * - 资源定义（字段元数据）存 custom_resources.fields（JSONB）
 * - 记录数据存 custom_records.data（JSONB，键 = 字段 key）
 * - buildRecordSchema(fields) 在运行时由元数据动态生成 zod 校验，
 *   API 层与 UI 表单共用同一份字段契约
 */
import { z } from 'zod';

/** 字段类型白名单（UI 设计器下拉与此处保持一致） */
export const FIELD_TYPES = ['text', 'textarea', 'number', 'boolean', 'date', 'select'] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

/** 字段类型中文名（设计器下拉用） */
export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: '单行文本',
  textarea: '多行文本',
  number: '数字',
  boolean: '开关（是/否）',
  date: '日期',
  select: '单选下拉',
};

/** 单字段定义 */
export const fieldDefSchema = z.object({
  /** 字段键（记录 data 中的键），camelCase / snake，不允许中文与符号 */
  key: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, '字段 key 只能是字母开头的字母/数字/下划线'),
  label: z.string().min(1).max(50),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  /** 是否显示在列表（CrudManager 列） */
  inList: z.boolean().default(true),
  /** select 类型的可选项 */
  options: z.array(z.string().min(1).max(50)).max(50).optional(),
  placeholder: z.string().max(100).optional(),
});

export type FieldDef = z.infer<typeof fieldDefSchema>;

/** 单资源字段数上限（防误操作造出无界表单） */
export const MAX_FIELDS = 30;

/** 资源定义（创建/更新共用；key 创建后不可改，避免已生成的 API 路径失效） */
/** 资源定义对象基底（创建含 key；更新在 omit 后复用同一套 refine） */
const resourceDefObject = z.object({
  name: z.string().min(1).max(50),
  key: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z][a-z0-9-]*$/, '资源 key 只能是小写字母开头的字母/数字/连字符'),
  description: z.string().max(200).optional(),
  fields: z.array(fieldDefSchema).min(1, '至少需要一个字段').max(MAX_FIELDS),
});

/** 跨字段校验：字段 key 唯一 + select 必须有选项 */
function refineResourceDef(val: Pick<ResourceDef, 'fields'>, ctx: z.RefinementCtx): void {
  const keys = val.fields.map((f) => f.key);
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dup) {
    ctx.addIssue({ code: 'custom', message: `字段 key 重复：${dup}`, path: ['fields'] });
  }
  for (const f of val.fields) {
    if (f.type === 'select' && (!f.options || f.options.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        message: `字段「${f.label}」为单选类型，至少配置一个选项`,
        path: ['fields'],
      });
    }
  }
}

export const resourceDefSchema = resourceDefObject.superRefine(refineResourceDef);

export type ResourceDef = z.infer<typeof resourceDefSchema>;

/** 更新：key 不可改（path 由 key 组成，改了会让已生成入口失效） */
export const resourceUpdateSchema = resourceDefObject
  .omit({ key: true })
  .superRefine(refineResourceDef);

/**
 * 由字段元数据动态生成记录 zod schema（创建/更新共用）
 * - 未知键一律剥离（zod object 默认 strip），防止越权写任意 JSON
 * - required → 非空校验；非 required → 允许缺省（undefined 不写入）
 */
export function buildRecordSchema(fields: FieldDef[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    let base: z.ZodTypeAny;
    switch (f.type) {
      case 'number':
        base = z.coerce.number();
        break;
      case 'boolean':
        // 布尔缺席按 false 处理（UI 总会提交，但旧记录缺键时不误报）
        base = z.boolean().optional().default(false);
        break;
      case 'textarea':
        base = f.required ? z.string().min(1).max(10000) : z.string().max(10000);
        break;
      case 'date':
        // 存 'YYYY-MM-DD' 字符串，前后端与 JSONB 都好处理
        base = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD');
        break;
      case 'select':
        base = z.string().refine((v) => (f.options ?? []).includes(v), '选项不在可选列表内');
        break;
      default:
        base = f.required ? z.string().min(1).max(2000) : z.string().max(2000);
    }
    shape[f.key] = f.type === 'boolean' ? base : f.required ? base : base.optional();
  }
  return z.object(shape).strip();
}

export type RecordData = Record<string, unknown>;

/** 记录视图（DB 行 → 前端消费的稳定结构） */
export interface CustomRecordView {
  id: string;
  data: RecordData;
  createdAt: string;
  updatedAt: string;
}
