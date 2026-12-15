/**
 * 简易 AOP（面向切面编程）示例 —— TypeScript 版，对照 Spring Boot AOP 理解
 *
 * ── 为什么 Spring 需要 AOP ───────────────────────────────────────────────
 * 日志、耗时统计、权限校验、审计、重试这类「横切关注点」散落在每个业务方法里。
 * Spring 用 AOP 把它们从业务代码抽出来：业务类只写业务，切面在容器创建 bean 时
 * 被「织入」（代理对象包住目标对象），调用方无感知。
 *
 * ── Spring 概念 ↔ 本文件实现对照表 ───────────────────────────────────────
 * | Spring Boot                      | 本示例（TypeScript）                        |
 * | -------------------------------- | ------------------------------------------- |
 * | 目标对象 target（IoC 管理的 bean）| 传给 applyAspect 的普通对象                  |
 * | JDK 动态代理 / CGLIB 代理         | `new Proxy(target, { get })`                |
 * | 切点表达式 @Pointcut / execution  | `match(methodName)` 判断函数                 |
 * | 连接点 JoinPoint                  | `JoinPoint`：method / args / proceed()      |
 * | @Around 环绕通知                  | `Aspect.around(jp)`（核心原语）              |
 * | @Before / @After / @AfterReturning / @AfterThrowing | 下面四个语法糖工厂  |
 * | BeanPostProcessor 自动织入        | `applyAspect` / `applyAspects` 手动包裹      |
 * | 多个切面的 @Order                 | `applyAspects(target, [外, 内])` 数组顺序     |
 *
 * 与 Spring 的差异：TS 没有运行期 IoC 容器和字节码增强，所以「织入」是显式的
 * 函数调用（applyAspect 返回代理）。好处是零魔法、类型可控、单测简单——
 * 其实本项目的 `defineRoute({ audit })` 就是同一个思想：环绕 handler 的切面。
 *
 * 用法示例：
 * ```ts
 * const svc = applyAspect(calc, beforeAspect('log', matchPrefix('add'), (jp) => console.log(jp.method)));
 * svc.add(1, 2); // 打印 add，再返回 3
 * ```
 */

/** 连接点：一次被拦截的方法调用（对应 Spring 的 JoinPoint） */
export interface JoinPoint {
  /** 方法名 */
  readonly method: string;
  /** 调用实参 */
  readonly args: unknown[];
  /** 目标对象（相当于被增强的 bean） */
  readonly target: object;
  /** 执行原方法：调用 0 次=短路，1 次=正常，多次=重试 */
  proceed: () => unknown;
}

/** 切面：切点（匹配规则）+ 通知（拦截后做什么） */
export interface Aspect {
  /** 切面名（日志/debug 用） */
  name: string;
  /** 切点：命中哪些方法名（对应 @Pointcut 表达式） */
  match: (method: string) => boolean;
  /** 环绕通知（对应 @Around）——AOP 的唯一核心原语，其余通知都是它包一层 */
  around: (jp: JoinPoint) => unknown;
}

export type MethodMatcher = (method: string) => boolean;

/** 匹配所有方法 */
export const matchAll: MethodMatcher = () => true;

/** 匹配指定方法名（如 matchMethods('create', 'update')） */
export function matchMethods(...names: string[]): MethodMatcher {
  return (method) => names.includes(method);
}

/** 匹配方法名前缀（如 matchPrefix('find') 命中 findById / findAll） */
export function matchPrefix(prefix: string): MethodMatcher {
  return (method) => method.startsWith(prefix);
}

/** 自定义环绕通知：最能体现 AOP 能力的写法（对应 @Around） */
export function aroundAspect(
  name: string,
  match: MethodMatcher,
  around: (jp: JoinPoint) => unknown,
): Aspect {
  return { name, match, around };
}

/** 前置通知：先执行 before，再执行原方法（对应 @Before） */
export function beforeAspect(
  name: string,
  match: MethodMatcher,
  before: (jp: JoinPoint) => void,
): Aspect {
  return {
    name,
    match,
    around: (jp) => {
      before(jp);
      return jp.proceed();
    },
  };
}

/** 后置通知：无论成功/异常都会执行（对应 @After，语义等价 finally） */
export function afterAspect(
  name: string,
  match: MethodMatcher,
  after: (jp: JoinPoint) => void,
): Aspect {
  return {
    name,
    match,
    around: (jp) => {
      try {
        return jp.proceed();
      } finally {
        after(jp);
      }
    },
  };
}

/** 返回通知：原方法正常返回后执行，可读取返回值（对应 @AfterReturning） */
export function afterReturningAspect(
  name: string,
  match: MethodMatcher,
  afterReturning: (jp: JoinPoint, result: unknown) => void,
): Aspect {
  return {
    name,
    match,
    around: (jp) => {
      const result = jp.proceed();
      afterReturning(jp, result);
      return result;
    },
  };
}

/** 异常通知：原方法抛异常时执行，处理后原样抛出（对应 @AfterThrowing） */
export function afterThrowingAspect(
  name: string,
  match: MethodMatcher,
  afterThrowing: (jp: JoinPoint, error: unknown) => void,
): Aspect {
  return {
    name,
    match,
    around: (jp) => {
      try {
        return jp.proceed();
      } catch (error) {
        afterThrowing(jp, error);
        throw error;
      }
    },
  };
}

/**
 * 织入单个切面：返回目标对象的 Proxy。
 * - 只拦截 `match(method)` 命中的方法；未命中的属性/方法原样透传
 * - 命中时把「方法名 + 实参 + proceed」打包成 JoinPoint 交给 around
 */
export function applyAspect<T extends object>(target: T, aspect: Aspect): T {
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver);
      if (typeof prop !== 'string' || typeof value !== 'function' || !aspect.match(prop)) {
        return value;
      }
      return (...args: unknown[]): unknown =>
        aspect.around({
          method: prop,
          args,
          target: obj,
          proceed: () => (value as (...a: unknown[]) => unknown).apply(obj, args),
        });
    },
  });
}

/**
 * 织入多个切面：数组顺序 = 从外到内（对应 Spring @Order，小者在外层）。
 * `applyAspects(target, [A, B])` 调用链：A.before → B.before → 目标方法 → B.after → A.after
 */
export function applyAspects<T extends object>(target: T, aspects: Aspect[]): T {
  return aspects.reduceRight((wrapped, aspect) => applyAspect(wrapped, aspect), target);
}
