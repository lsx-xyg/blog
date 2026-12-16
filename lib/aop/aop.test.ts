import { describe, expect, it, vi } from 'vitest';
import {
  afterAspect,
  afterReturningAspect,
  afterThrowingAspect,
  applyAspect,
  applyAspects,
  aroundAspect,
  beforeAspect,
  matchAll,
  matchMethods,
  matchPrefix,
} from './aop';

function makeCalc() {
  return {
    add(a: number, b: number) {
      return a + b;
    },
    fail() {
      throw new Error('boom');
    },
    label() {
      return 'calc';
    },
  };
}

describe('AOP 示例', () => {
  it('未命中切点的方法原样透传（不做拦截）', () => {
    const spy = vi.fn();
    const svc = applyAspect(makeCalc(), beforeAspect('log', matchPrefix('add'), spy));
    expect(svc.label()).toBe('calc');
    expect(spy).not.toHaveBeenCalled();
  });

  it('@Before：先执行通知再执行目标方法，JoinPoint 带方法名与实参', () => {
    const seen: Array<{ method: string; args: unknown[] }> = [];
    const svc = applyAspect(
      makeCalc(),
      beforeAspect('log', matchMethods('add'), (jp) => {
        seen.push({ method: jp.method, args: jp.args });
      }),
    );
    expect(svc.add(2, 3)).toBe(5);
    expect(seen).toEqual([{ method: 'add', args: [2, 3] }]);
  });

  it('@Around：不调用 proceed 可短路原方法（结果可被替换）', () => {
    const proceed = vi.fn();
    const svc = applyAspect(
      makeCalc(),
      aroundAspect('cache', matchAll, (jp) => {
        // 模拟缓存命中：不执行原方法直接返回缓存值
        if (jp.method === 'add') return 999;
        proceed();
        return jp.proceed();
      }),
    );
    expect(svc.add(1, 1)).toBe(999);
    expect(svc.label()).toBe('calc');
    expect(proceed).toHaveBeenCalledOnce();
  });

  it('@After：无论成功还是抛异常都会执行（finally 语义）', () => {
    const after = vi.fn();
    const svc = applyAspect(makeCalc(), afterAspect('finally', matchAll, after));

    expect(svc.add(1, 2)).toBe(3);
    expect(after).toHaveBeenCalledTimes(1);

    expect(() => svc.fail()).toThrow('boom');
    expect(after).toHaveBeenCalledTimes(2);
  });

  it('@AfterReturning：可读取返回值', () => {
    const results: unknown[] = [];
    const svc = applyAspect(
      makeCalc(),
      afterReturningAspect('trace', matchMethods('add'), (_jp, result) => {
        results.push(result);
      }),
    );
    svc.add(4, 5);
    expect(results).toEqual([9]);
  });

  it('@AfterThrowing：捕获异常通知后原样抛出', () => {
    const errors: unknown[] = [];
    const svc = applyAspect(
      makeCalc(),
      afterThrowingAspect('alarm', matchMethods('fail'), (_jp, error) => {
        errors.push((error as Error).message);
      }),
    );
    expect(() => svc.fail()).toThrow('boom');
    expect(errors).toEqual(['boom']);
  });

  it('多切面顺序：数组靠前的是外层（进入外层→进入内层→离开内层→离开外层）', () => {
    const order: string[] = [];
    const tracer = (name: string) =>
      aroundAspect(name, matchAll, (jp) => {
        order.push(`enter-${name}`);
        const result = jp.proceed();
        order.push(`exit-${name}`);
        return result;
      });
    const svc = applyAspects(makeCalc(), [tracer('outer'), tracer('inner')]);
    svc.add(1, 2);
    expect(order).toEqual(['enter-outer', 'enter-inner', 'exit-inner', 'exit-outer']);
  });

  it('支持异步方法（通知随 Promise 链生效）', async () => {
    const log: string[] = [];
    const svc = applyAspect(
      {
        async find() {
          await Promise.resolve();
          return 42;
        },
      },
      beforeAspect('log', matchMethods('find'), () => log.push('before')),
    );
    await expect(svc.find()).resolves.toBe(42);
    expect(log).toEqual(['before']);
  });
});
