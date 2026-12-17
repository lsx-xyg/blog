import { describe, expect, it } from 'vitest';
import { transformSync } from 'esbuild';
import { generatePageCode } from './codegen';
import type { PageConfig } from './page-config';
import type { CodegenResource } from './codegen';

const resources: CodegenResource[] = [
  {
    key: 'bookmarks',
    name: '书签收藏',
    fields: [
      { key: 'title', label: '标题', type: 'text', required: true, inList: true },
      { key: 'url', label: '链接', type: 'text', required: true, inList: true },
      {
        key: 'level',
        label: '级别',
        type: 'select',
        required: false,
        inList: true,
        options: ['常用', '备用'],
      },
      { key: 'pinned', label: '置顶', type: 'boolean', required: false, inList: true },
      { key: 'weight', label: '权重', type: 'number', required: false, inList: true },
    ],
  },
];

const config: PageConfig = {
  nodes: [
    { id: 'h1', type: 'heading', span: 12, props: { text: '书签', level: 'h2' } },
    {
      id: 't1',
      type: 'text',
      span: 12,
      props: { content: '多行文本\n带"引号"与 `反引号` 与 ${模板}' },
    },
    {
      id: 's1',
      type: 'stat-card',
      span: 4,
      props: { title: '总数', agg: 'count' },
      dataSource: { resourceKey: 'bookmarks' },
    },
    {
      id: 's2',
      type: 'stat-card',
      span: 4,
      props: { title: '权重合计', agg: 'sum', aggField: 'weight' },
      dataSource: { resourceKey: 'bookmarks' },
    },
    {
      id: 'f1',
      type: 'filter-bar',
      span: 12,
      props: { fields: ['level', 'title'] },
      dataSource: { resourceKey: 'bookmarks' },
    },
    {
      id: 'd1',
      type: 'data-table',
      span: 8,
      props: { title: '书签列表', fields: ['title', 'level', 'pinned'], searchable: true },
      dataSource: { resourceKey: 'bookmarks' },
    },
    {
      id: 'c1',
      type: 'container',
      span: 12,
      props: { title: '录入区' },
      children: [
        {
          id: 'fm1',
          type: 'form',
          span: 12,
          props: { title: '新建书签', fields: ['title', 'url', 'level'], submitText: '保存' },
          dataSource: { resourceKey: 'bookmarks' },
        },
      ],
    },
  ],
};

const page = { key: 'bookmark-board', name: '书签看板', config };

function compile(code: string): string {
  const r = transformSync(code, { loader: 'tsx', jsx: 'automatic' });
  return r.code;
}

describe('codegen · generatePageCode', () => {
  it('生成物可被 esbuild 编译（tsx 语法合法）', () => {
    const code = generatePageCode(page, resources);
    expect(() => compile(code)).not.toThrow();
    expect(compile(code)).toContain('export default function BookmarkBoardPage');
  });

  it('包含全部 7 类组件的映射块', () => {
    const code = generatePageCode(page, resources);
    for (const marker of [
      '<h2',
      'whitespace-pre-wrap',
      '<StatCardBlock',
      '<DataTableBlock',
      '<FilterBarBlock',
      '<RecordFormBlock',
      'grid grid-cols-12 gap-4',
    ]) {
      expect(code).toContain(marker);
    }
  });

  it('统计卡 sum 生成 reduce 求和表达式，count 生成 records.length', () => {
    const code = generatePageCode(page, resources);
    expect(code).toContain('records.reduce((s, r) => s + (Number(r.data["weight"]) || 0), 0)');
    expect(code).toContain('bookmarksData.records.length');
  });

  it('数据表格按勾选字段生成元数据，筛选与资源联动', () => {
    const code = generatePageCode(page, resources);
    expect(code).toContain('key: "level"');
    expect(code).toContain('filterRecords(bookmarksData.records, filters["bookmarks"])');
  });

  it('文本内容经 JSON.stringify 转义（引号/反引号/换行/模板注入安全）', () => {
    const code = generatePageCode(page, resources);
    // 原文特殊字符应出现在字符串字面量里（JSON 转义后），不能破坏外层模板
    expect(code).toContain('带\\"引号\\"');
    expect(() => compile(code)).not.toThrow();
  });

  it('容器嵌套：子组件缩进渲染在容器 grid 内', () => {
    const code = generatePageCode(page, resources);
    const cIdx = code.indexOf('录入区');
    const fIdx = code.indexOf('<RecordFormBlock');
    expect(cIdx).toBeGreaterThan(-1);
    expect(fIdx).toBeGreaterThan(cIdx);
  });

  it('span 生成移动端占满 + 桌面跨列类', () => {
    const code = generatePageCode(page, resources);
    expect(code).toContain('"col-span-12 md:col-span-4"');
    expect(code).toContain('"col-span-12 md:col-span-8"');
  });

  it('未绑定任何资源时 hook 行为空且仍可编译', () => {
    const emptyPage = { key: 'blank', name: '空白页', config: { nodes: [] } as PageConfig };
    const code = generatePageCode(emptyPage, resources);
    expect(code).not.toContain('= useResourceRecords(');
    expect(() => compile(code)).not.toThrow();
  });

  it('未知资源引用生成空元数据并注释提示', () => {
    const p2 = {
      key: 'bad-ref',
      name: '坏引用',
      config: {
        nodes: [
          {
            id: 'd',
            type: 'data-table',
            span: 12,
            props: { fields: ['x'], searchable: true },
            dataSource: { resourceKey: 'nope' },
          },
        ],
      } as PageConfig,
    };
    const code = generatePageCode(p2, resources);
    expect(code).toContain('资源字段缺失');
    expect(() => compile(code)).not.toThrow();
  });
});
