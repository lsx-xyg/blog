# ADR-0022: 存储驱动改为声明式注册表

- Status: **Accepted**（补充 [ADR-0015](./0015-storage-profile-pool-channel-binding.md)）
- Date: 2026-12-13
- 注：编号 0021 已被「CI next build 校验」占用（PR #41），本 ADR 顺延为 0022

## Context

ADR-0015 把存储配置抽象成「档案池 + 通道绑定」之后，**配置的复用**问题解决了，
但**驱动本身的扩展**仍然是散的。新增一个驱动（例如独立的阿里云 OSS 驱动、B2、Cloudflare Images）
需要手工同步 **9 处**代码：

| #   | 位置                                             | 改动内容                               |
| --- | ------------------------------------------------ | -------------------------------------- |
| 1   | `lib/types/storage.ts`                           | `StorageDriverType` 加成员             |
| 2   | `db/schema.ts` + 迁移                            | `pgEnum('storage_driver')` 加值        |
| 3   | `lib/types/settings.ts`                          | `StorageSettings` 加配置子对象         |
| 4   | `lib/settings/shared/registry.ts`                | 加 `storage.<driver>.*` 旧版回退项     |
| 5   | `lib/storage/server/drivers/<name>.ts`           | 驱动实现                               |
| 6   | `lib/storage/server/drivers/index.ts`            | barrel 导出                            |
| 7   | `lib/storage/server/factory.ts`                  | `createDriverInstance` 的 switch       |
| 8   | `lib/storage/server/factory.ts`                  | `pickConfig` 的 switch                 |
| 9   | `lib/storage/server/profiles.ts`                 | `SECRET_FIELDS` + `REQUIRED_FIELDS`    |
| 10  | `components/shared/storage-profiles-manager.tsx` | `DRIVER_FIELDS` 表单字段（前端硬编码） |

真正的问题不在「数量」，而在**同一份事实被复制了三份**：

- 后端加密层说 `S3` 的敏感字段是 `['accessKey','secretKey']`
- 后端校验层说 `S3` 的必填字段是 `['endpoint','bucket','accessKey','secretKey']`
- 前端表单说 `S3` 有 7 个输入框，其中两个掩码

三者没有任何编译期约束。加字段时漏改一处，表现为「前端能填、后端不加密」或
「后端必填、前端没有输入框」，都要等运行时才炸。

另外 `STORAGE_DRIVER_META` 当时声明为 `Record<string, ...>`，新增枚举成员时**不会报错**。

## Decision

把「驱动 = 一份声明式定义」落成单一事实源，分三层：

### 1. 声明层：`lib/storage/shared/drivers.ts`

只放纯数据（无 IO、无 SDK），前后端共用：

```ts
export type DriverFieldSpec = {
  key: string;
  label: string;
  type?: 'text' | 'password' | 'select';
  secret?: boolean; // 落库 AES-256-GCM，GET 只回 configured 布尔
  required?: boolean; // 保存 / 连通性测试前校验
  select?: Array<{ value: string; label: string }>;
  placeholder?: string;
  hint?: string;
};

export type StorageDriverMeta = {
  label: string;
  visibility: StorageVisibility[];
  description: string;
  supportsPresignedUpload: boolean;
  legacySettingsKey: Exclude<keyof StorageSettings, 'driver'> | null;
  fields: DriverFieldSpec[];
};

export const STORAGE_DRIVER_META: Record<StorageDriverType, StorageDriverMeta> = { ... };
```

**`Record<StorageDriverType, ...>` 是这次改造的核心约束**：枚举加成员而声明没补，
`tsc` 直接报「缺少属性」。这把「别忘了改哪里」从人的记忆变成了编译器的工作。

### 2. 绑定层：`lib/storage/server/drivers/registry.ts`

声明 + 构造器：

```ts
export const DRIVER_REGISTRY = {
  [StorageDriverType.S3]: {
    ...STORAGE_DRIVER_META.S3,
    create: (c) => new S3StorageDriver(c as never),
  },
  // ...
} satisfies Record<StorageDriverType, StorageDriverDefinition>;

export function getDriverDefinition(driver: StorageDriverType): StorageDriverDefinition {
  const def = (DRIVER_REGISTRY as Record<string, StorageDriverDefinition | undefined>)[driver];
  if (!def) throw new Error(`不支持的存储驱动：${driver}`); // 运行时脏值给明确报错
  return def;
}
```

### 3. 派生层：调用方不再按类型分支

| 原来                                          | 现在                                                     |
| --------------------------------------------- | -------------------------------------------------------- |
| `profiles.ts` 手写 `SECRET_FIELDS`            | `driverSecretFields(type)`（扫描 `fields[].secret`）     |
| `profiles.ts` 手写 `REQUIRED_FIELDS`          | `driverRequiredFields(type)`（扫描 `fields[].required`） |
| `factory.ts` 的 `createDriverInstance` switch | `getDriverDefinition(type).create(config)`               |
| `factory.ts` 的 `pickConfig` switch           | `settings[def.legacySettingsKey]`                        |
| `profiles.ts` 的 `pickDriverConfig` switch    | 同上                                                     |
| 前端 `DRIVER_FIELDS` 硬编码                   | `STORAGE_DRIVER_META[driver].fields`                     |

`channels.ts` 保留 `STORAGE_DRIVER_META` 的再导出，既有引用无需改动。

## 明确不做

- **`pgEnum` 不改 `text`**：会丢失 DB 层取值约束，收益不足以抵消迁移风险。
  新增驱动仍需一条 `ALTER TYPE storage_driver ADD VALUE`，这是唯一必须手写的 DB 改动。
- **不做运行时动态加载 / 第三方插件市场**：当前只有一个部署方，收益不成立。
  注册表已经留好扩展位（`create` 是函数，未来可换成动态 import）。
- **不给 `StorageDriverInterface` 加 `type` 字段**：会波及 4 个驱动与全部调用点。
  实例仍以 `name: 's3' | 'github' | ...` 自报平台，新增测试锁住了
  `name.toUpperCase() === type`。

## Consequences

**收益**

- 新增驱动的改动从 9 处手改收敛到 1 个实现文件 + 1 条声明 + 1 条 export + 1 条迁移；
- 加密字段、必填校验、后台表单三处**不可能再分叉**；
- 漏改驱动声明会在 `tsc` 阶段失败，而不是上线后被动发现；
- 前端表单支持新驱动字段无需改组件。

**代价**

- `StorageDriverMeta` 多了 `fields` 声明，初次阅读比原来的 `{label, description}` 略长；
- `drivers.ts` 被前后端共享，改动它等于同时影响两端 —— 但它本就是纯数据，风险可控。

**新增驱动 checklist（更新后）**

1. `lib/types/storage.ts` 的 `StorageDriverType` 加成员
2. `lib/storage/shared/drivers.ts` 的 `STORAGE_DRIVER_META` 加声明（`tsc` 会提醒）
3. `lib/storage/server/drivers/<name>.ts` 写实现类
4. `lib/storage/server/drivers/registry.ts` 绑定 `create`（`satisfies` 会提醒）
5. `lib/storage/server/drivers/index.ts` 加一行 export
6. 生成 `ALTER TYPE` 迁移

## 验证

- 新增 `lib/storage/shared/drivers.test.ts`：断言派生出的敏感/必填字段与改造前手写常量**逐项一致**
- 新增 `lib/storage/server/drivers/registry.test.ts`：断言每个枚举都能 create 出实例，
  且声明的 `supportsPresignedUpload` 与实例真实能力一致
- `npm run typecheck` / `npm run lint` / `npm test` 全绿
