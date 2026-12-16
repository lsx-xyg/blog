import { describe, expect, it } from 'vitest';
import {
  buildRecordSchema,
  fieldDefSchema,
  FIELD_TYPES,
  MAX_FIELDS,
  resourceDefSchema,
  resourceUpdateSchema,
  type FieldDef,
} from '.';

const baseField: FieldDef = {
  key: 'title',
  label: '标题',
  type: 'text',
  required: true,
  inList: true,
};

describe('resourceDefSchema', () => {
  it('接受合法资源定义', () => {
    const parsed = resourceDefSchema.parse({
      name: '书签',
      key: 'bookmarks',
      description: '收藏的网站',
      fields: [baseField],
    });
    expect(parsed.fields[0].required).toBe(true);
    expect(parsed.fields[0].inList).toBe(true); // default
  });

  it('拒绝非法资源 key（大写/中文/连字符开头）', () => {
    for (const key of ['Bookmarks', '书签', '-abc', 'a b']) {
      const r = resourceDefSchema.safeParse({ name: 'x', key, fields: [baseField] });
      expect(r.success).toBe(false);
    }
  });

  it('拒绝字段 key 含非法字符', () => {
    const r = resourceDefSchema.safeParse({
      name: 'x',
      key: 'abc',
      fields: [{ ...baseField, key: '中文-key' }],
    });
    expect(r.success).toBe(false);
  });

  it('拒绝重复字段 key', () => {
    const r = resourceDefSchema.safeParse({
      name: 'x',
      key: 'abc',
      fields: [baseField, { ...baseField, label: '重复' }],
    });
    expect(r.success).toBe(false);
  });

  it('select 字段必须配置 options', () => {
    const r = resourceDefSchema.safeParse({
      name: 'x',
      key: 'abc',
      fields: [{ ...baseField, type: 'select' }],
    });
    expect(r.success).toBe(false);
    const ok = resourceDefSchema.safeParse({
      name: 'x',
      key: 'abc',
      fields: [{ ...baseField, type: 'select', options: ['a', 'b'] }],
    });
    expect(ok.success).toBe(true);
  });

  it('字段数不能超过上限', () => {
    const fields = Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({
      ...baseField,
      key: `f${i}`,
    }));
    const r = resourceDefSchema.safeParse({ name: 'x', key: 'abc', fields });
    expect(r.success).toBe(false);
  });

  it('update schema 不允许改 key', () => {
    const keys = Object.keys(resourceUpdateSchema.shape);
    expect(keys).not.toContain('key');
    expect(keys).toContain('name');
  });
});

describe('buildRecordSchema', () => {
  const fields: FieldDef[] = [
    baseField,
    { key: 'rating', label: '评分', type: 'number', required: false, inList: true },
    { key: 'done', label: '完成', type: 'boolean', required: false, inList: false },
    { key: 'day', label: '日期', type: 'date', required: false, inList: true },
    {
      key: 'level',
      label: '级别',
      type: 'select',
      required: true,
      inList: true,
      options: ['a', 'b'],
    },
    { key: 'note', label: '备注', type: 'textarea', required: false, inList: false },
  ];

  it('必填文本缺失/为空时报错', () => {
    const s = buildRecordSchema(fields);
    expect(s.safeParse({}).success).toBe(false);
    expect(s.safeParse({ title: '', level: 'a' }).success).toBe(false);
    expect(s.safeParse({ title: 'x', level: 'a' }).success).toBe(true);
  });

  it('数字字段接受字符串数字（coerce）', () => {
    const s = buildRecordSchema(fields);
    const r = s.parse({ title: 'x', level: 'a', rating: '5' });
    expect(r.rating).toBe(5);
  });

  it('布尔缺省回落 false', () => {
    const s = buildRecordSchema(fields);
    const r = s.parse({ title: 'x', level: 'a' });
    expect(r.done).toBe(false);
  });

  it('日期校验 YYYY-MM-DD', () => {
    const s = buildRecordSchema(fields);
    expect(s.safeParse({ title: 'x', level: 'a', day: '2026-01-02' }).success).toBe(true);
    expect(s.safeParse({ title: 'x', level: 'a', day: '2026/01/02' }).success).toBe(false);
  });

  it('select 校验选项白名单', () => {
    const s = buildRecordSchema(fields);
    expect(s.safeParse({ title: 'x', level: 'c' }).success).toBe(false);
    expect(s.safeParse({ title: 'x', level: 'b' }).success).toBe(true);
  });

  it('剥离未知键（防越权写任意 JSON）', () => {
    const s = buildRecordSchema(fields);
    const r = s.parse({ title: 'x', level: 'a', hacked: 'pwn' });
    expect('hacked' in r).toBe(false);
  });

  it('覆盖全部字段类型（白名单完整性）', () => {
    expect(FIELD_TYPES).toEqual(['text', 'textarea', 'number', 'boolean', 'date', 'select']);
    for (const type of FIELD_TYPES) {
      expect(fieldDefSchema.shape.type.safeParse(type).success).toBe(true);
    }
    expect(fieldDefSchema.shape.type.safeParse('json').success).toBe(false);
  });
});
