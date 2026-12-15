import { describe, it, expect } from 'vitest';
import { missReportSchema, aggregateMissRows, type MissGroupRow } from './miss-aggregate';

describe('missReportSchema', () => {
  const valid = { guideKey: 'setup', stepId: 'step_1', selector: '#btn' };

  it('合法入参原样通过', () => {
    expect(missReportSchema.parse(valid)).toEqual({
      guideKey: 'setup',
      stepId: 'step_1',
      selector: '#btn',
      source: 'unknown',
      page: '',
    });
  });

  it('trim 空白并保留 source/page', () => {
    const parsed = missReportSchema.parse({
      guideKey: '  setup  ',
      stepId: ' step_1 ',
      selector: ' #btn ',
      source: ' class ',
      page: '/dashboard',
    });
    expect(parsed).toMatchObject({
      guideKey: 'setup',
      stepId: 'step_1',
      selector: '#btn',
      source: 'class',
      page: '/dashboard',
    });
  });

  it('source 空串兜底为 unknown', () => {
    expect(missReportSchema.parse({ ...valid, source: '   ' }).source).toBe('unknown');
  });

  it('缺失必填项时校验失败', () => {
    expect(missReportSchema.safeParse({ ...valid, guideKey: '' }).success).toBe(false);
    expect(missReportSchema.safeParse({ stepId: 'step_1', selector: '#btn' }).success).toBe(false);
    expect(missReportSchema.safeParse({ ...valid, stepId: undefined }).success).toBe(false);
  });
});

function row(overrides: Partial<MissGroupRow> = {}): MissGroupRow {
  return {
    guideKey: 'setup',
    stepId: 'step_1',
    selector: '#btn',
    selectorSource: 'id',
    count: 1,
    lastMissAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('aggregateMissRows', () => {
  it('空输入返回空数组', () => {
    expect(aggregateMissRows([])).toEqual([]);
  });

  it('同 guideKey+stepId 的不同选择器行合并为一行，次数求和', () => {
    const result = aggregateMissRows([
      row({ selector: '#btn', selectorSource: 'id', count: 3 }),
      row({ selector: '.btn-primary', selectorSource: 'class', count: 2 }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      guideKey: 'setup',
      stepId: 'step_1',
      count: 5,
    });
  });

  it('取最近一次失效的选择器/来源/时间作为代表', () => {
    const result = aggregateMissRows([
      row({
        selector: '#old',
        selectorSource: 'id',
        count: 9,
        lastMissAt: new Date('2026-01-01T00:00:00Z'),
      }),
      row({
        selector: '.new-path',
        selectorSource: 'path',
        count: 1,
        lastMissAt: new Date('2026-02-01T00:00:00Z'),
      }),
    ]);
    expect(result[0]).toMatchObject({
      selector: '.new-path',
      selectorSource: 'path',
      lastMissAt: '2026-02-01T00:00:00.000Z',
      count: 10,
    });
  });

  it('不同步骤不合并，且按最后失效时间降序排列', () => {
    const result = aggregateMissRows([
      row({ stepId: 'old_step', lastMissAt: new Date('2026-01-01T00:00:00Z') }),
      row({ stepId: 'new_step', lastMissAt: new Date('2026-03-01T00:00:00Z') }),
      row({ guideKey: 'other', stepId: 'mid_step', lastMissAt: new Date('2026-02-01T00:00:00Z') }),
    ]);
    expect(result).toHaveLength(3);
    expect(result.map((r) => r.stepId)).toEqual(['new_step', 'mid_step', 'old_step']);
  });
});
