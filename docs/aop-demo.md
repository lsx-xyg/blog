# AOP 示例：从 Spring Boot 到 TypeScript

> 写给熟悉 Spring AOP、想看懂「没有容器和字节码时 AOP 怎么实现」的同学。
> 实现代码在 [`lib/aop/aop.ts`](../lib/aop/aop.ts)，单测在 [`lib/aop/aop.test.ts`](../lib/aop/aop.test.ts)。

## 1. Spring 里 AOP 是怎么工作的

```java
@Aspect
@Component
public class LogAspect {
  @Around("@annotation(com.example.Log)")
  public Object around(ProceedingJoinPoint jp) throws Throwable {
    long start = System.currentTimeMillis();
    try {
      return jp.proceed();          // 执行原方法
    } finally {
      log.info("{} 耗时 {}ms", jp.getSignature(), System.currentTimeMillis() - start);
    }
  }
}
```

背后三件事撑起了这套语法糖：

1. **IoC 容器**：扫描 `@Aspect`，把切面与业务 bean 都放进容器
2. **代理（JDK Proxy / CGLIB）**：容器创建 bean 时用 `BeanPostProcessor` 把它包成代理对象
3. **切点匹配**：调用代理方法时，先判断方法是否命中 `@Pointcut` / `execution(...)`

调用方注入拿到的其实是代理；`@Around` 里的 `jp.proceed()` 才会调到真实方法。

## 2. TypeScript 版怎么对应

项目里没有运行期 IoC 容器，也没有字节码增强，所以「织入」改为**显式函数调用**：

```ts
const svc = applyAspect(new Calc(), timingAspect); // 手动包一层，返回 Proxy
svc.add(1, 2);
```

| Spring Boot                                                 | `lib/aop/aop.ts`                                  |
| ----------------------------------------------------------- | ------------------------------------------------- |
| 目标对象（IoC bean）                                        | 任意普通对象                                      |
| JDK 动态代理 / CGLIB                                        | `new Proxy(target, { get })`                      |
| `@Pointcut` / execution 表达式                              | `match(methodName)` 判断函数（`matchMethods` 等） |
| `ProceedingJoinPoint`                                       | `JoinPoint`：`method` / `args` / `proceed()`      |
| `@Around`                                                   | `Aspect.around(jp)`（唯一核心原语）               |
| `@Before` / `@After` / `@AfterReturning` / `@AfterThrowing` | 同名工厂函数（都是 around 的语法糖）              |
| `@Order`（小者在外层）                                      | `applyAspects(target, [外层, 内层])`              |
| `BeanPostProcessor` 自动织入                                | `applyAspect()` 手动包裹                          |

## 3. 最小可运行例子

```ts
import { applyAspect, aroundAspect, matchPrefix } from '@/lib/aop';

const userService = {
  findById(id: string) {
    return { id, name: 'demo' };
  },
};

const timed = applyAspect(
  userService,
  aroundAspect('timing', matchPrefix('find'), (jp) => {
    const start = Date.now();
    const result = jp.proceed(); // 调原方法
    console.log(`${jp.method}(${jp.args}) 耗时 ${Date.now() - start}ms`);
    return result;
  }),
);

timed.findById('1'); // 打印耗时后返回 { id: '1', name: 'demo' }
```

几个和 Spring 一致的要点：

- **只拦截命中切点的方法**：`label()` 这类不匹配的方法拿到的还是原函数，没有额外包装
- **`proceed()` 的调用次数由你决定**：
  - 调 0 次 = **短路**（缓存命中直接返回、权限不足直接抛错）
  - 调 1 次 = 正常环绕
  - 调多次 = 重试（对应 Spring 重试通知的写法）
- **`@After` 是 `finally` 语义**，异常也执行；`@AfterReturning` 只能拿返回值；`@AfterThrowing` 拿到异常后**原样再抛出**
- **多切面顺序**：`applyAspects(target, [A, B])` → `A.before → B.before → 目标 → B.after → A.after`（同 `@Order` 小者在最外层）

## 4. 和项目里已有 AOP 思想的关系

`defineRoute({ audit: 'nav.create', handler })` 本质上也是一个环绕通知：

```
请求 → 鉴权(前置) → zod 校验(前置) → handler(joinPoint.proceed) → 写审计(后置) → 响应
```

只是它针对的是「HTTP 路由」这一特定连接点，直接把切面写死在框架里；而 `lib/aop` 展示的是**通用机制**：任意对象方法、任意切点、可叠加多个切面。

## 5. 为什么不在项目里大规模用「反射/装饰器 AOP」

- TypeScript 的装饰器在 Next.js 打包链里支持不稳定，且需要开启实验特性
- Proxy 拦截会丢失方法上的属性（如 `fn.name` / `length`）与部分类型提示
- 隐式行为增加排障成本：读代码时看不到日志/校验/审计从哪来

所以项目里的实践是：**框架级切面显式写（defineRoute / audit），通用 AOP 作为理解工具与按需的显式包装**（如需要时用 `applyAspect` 包一层耗时统计）。
