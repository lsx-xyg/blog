import { describe, expect, it } from 'vitest';
import {
  collectResourceKeys,
  emptyPageConfig,
  pageCreateSchema,
  pageUpdateSchema,
  pageConfigSchema,
  type PageConfig,
} from './page-config';

const tableNode = {
  id: 'n1',
  type: 'data-table',
  span: 8,
  props: { fields: ['title'], searchable: true },
  dataSource: { resourceKey: 'bookmarks' },
} as const;

describe('page-config 契约', () => {
  it('接受合法的最小页面（空节点）', () => {
    const r = pageConfigSchema.safeParse({ nodes: [] });
    expect(r.success).toBe(true);
  });

  it('接受合法的组件树（含容器嵌套）', () => {
    const r = pageConfigSchema.safeParse({
      nodes: [
        {
          id: 'c1',
          type: 'container',
          span: 12,
          props: { title: '概览' },
          children: [tableNode],
        },
        {
          id: 's1',
          type: 'stat-card',
          span: 4,
          props: { title: '总数', agg: 'count' },
          dataSource: { resourceKey: 'bookmarks' },
        },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('拒绝未知组件类型', () => {
    const r = pageConfigSchema.safeParse({
      nodes: [{ id: 'x', type: 'chart', span: 12, props: {} }],
    });
    expect(r.success).toBe(false);
  });

  it('span 超出 3..12 被拒绝', () => {
    const r = pageConfigSchema.safeParse({
      nodes: [{ ...tableNode, span: 13 }],
    });
    expect(r.success).toBe(false);
  });

  it('数据绑定组件缺 dataSource 被拒绝', () => {
    const { dataSource: _omit, ...bad } = tableNode;
    const r = pageConfigSchema.safeParse({ nodes: [bad] });
    expect(r.success).toBe(false);
  });

  it('data-table 缺 fields 被拒绝', () => {
    const r = pageConfigSchema.safeParse({
      nodes: [{ ...tableNode, props: { searchable: true } }],
    });
    expect(r.success).toBe(false);
  });

  it('agg=sum 缺 aggField 仍通过（渲染层兜底），agg 非法值被拒绝', () => {
    const ok = pageConfigSchema.safeParse({
      nodes: [
        {
          id: 's',
          type: 'stat-card',
          span: 4,
          props: { title: 't', agg: 'sum' },
          dataSource: { resourceKey: 'bookmarks' },
        },
      ],
    });
    expect(ok.success).toBe(true);
    const bad = pageConfigSchema.safeParse({
      nodes: [
        {
          id: 's',
          type: 'stat-card',
          span: 4,
          props: { title: 't', agg: 'avg' },
          dataSource: { resourceKey: 'bookmarks' },
        },
      ],
    });
    expect(bad.success).toBe(false);
  });

  it('页面 key 校验：非法格式 / 保留字段被拒', () => {
    expect(
      pageCreateSchema.safeParse({ name: 'p', key: 'Bad_Key', config: { nodes: [] } }).success,
    ).toBe(false);
    expect(pageCreateSchema.safeParse({ name: 'p', key: 'a', config: { nodes: [] } }).success).toBe(
      false,
    );
    expect(
      pageCreateSchema.safeParse({ name: 'p', key: 'my-page', config: { nodes: [] } }).success,
    ).toBe(true);
  });

  it('页面 name / config 缺失被拒绝', () => {
    expect(pageCreateSchema.safeParse({ key: 'my-page', config: { nodes: [] } }).success).toBe(
      false,
    );
    expect(pageCreateSchema.safeParse({ name: 'p', key: 'my-page' }).success).toBe(false);
  });

  it('更新契约不含 key（key 不可改）', () => {
    const r = pageUpdateSchema.safeParse({ name: 'p', config: { nodes: [] } });
    expect(r.success).toBe(true);
    expect('key' in pageUpdateSchema.shape).toBe(false);
  });

  it('config 中多余顶层键被 strip', () => {
    const r = pageConfigSchema.parse({ nodes: [], hacked: 1 }) as Record<string, unknown>;
    expect('hacked' in r).toBe(false);
  });

  it('emptyPageConfig 返回空节点配置', () => {
    expect(emptyPageConfig()).toEqual({ nodes: [] });
  });

  it('collectResourceKeys 收集全部数据源（含容器内）且去重', () => {
    const config = pageConfigSchema.parse({
      nodes: [
        tableNode,
        {
          id: 'c1',
          type: 'container',
          span: 12,
          props: {},
          children: [
            {
              id: 'f1',
              type: 'form',
              span: 12,
              props: { fields: ['title'], submitText: '提交' },
              dataSource: { resourceKey: 'bookmarks' },
            },
            {
              id: 'f2',
              type: 'stat-card',
              span: 12,
              props: { title: 't', agg: 'count' },
              dataSource: { resourceKey: 'links' },
            },
          ],
        },
      ],
    }) as PageConfig;
    expect(collectResourceKeys(config)).toEqual(['bookmarks', 'links']);
  });

  it('heading/text 组件不需要 dataSource', () => {
    const r = pageConfigSchema.safeParse({
      nodes: [
        { id: 'h', type: 'heading', span: 12, props: { text: '标题', level: 'h2' } },
        { id: 't', type: 'text', span: 12, props: { content: '正文' } },
      ],
    });
    expect(r.success).toBe(true);
  });
});
