# 可复用性 / 平台化方案（借鉴若依与低代码平台）

> 状态：提案（未实施） · 关联 issue：#77
> 影响范围（实施时）：`lib/api`、`lib/settings`、`lib/navigation`（新增）、`components/layout`、`app/layout.tsx`、`app/sitemap.ts`、`components/crud`（新增）

## 1. 背景与结论

本项目是**单作者个人博客**（Next.js App Router + Neon + Drizzle + Vercel），不是通用后台管理系统。目标不是做成低代码平台，而是把重复的“后台管理动作”抽象成**可复用层**，降低后续新功能（友链、相册、公告、书单……）的开发成本。

可衡量的目标：

| 目标               | 现状                        | 目标值                         |
| ------------------ | --------------------------- | ------------------------------ |
| 改导航 / 菜单      | 改两处硬编码 + 发版         | 后台配置，0 次改代码、0 次发版 |
| 新增简单业务域后台 | 照抄一个 manage 页 ≈ 400 行 | < 150 行、< 1 天               |
| 管理员写操作可追溯 | 仅备份 / 密钥揭示有审计     | 全部写操作有审计记录           |

**结论**：项目已有 7 项平台化底子（见 §2.1），不需要引入若依式框架；真正的缺口只有 4 块（§3），其中 3 块值得做（导航配置化 → 操作审计 → CRUD 脚手架），权限点暂缓（§3.4），另有 3 类“低代码陷阱”明确不做（§4）。

## 2. 现状盘点

### 2.1 已有能力（不用重造）

| 若依 / 低代码常见能力         | 本项目实现                                                                     | 位置                                                     |
| ----------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 统一 Controller / 响应 / 异常 | `defineRoute` + zod + `AppError`（含 404 伪装防探测）                          | `lib/api/server/define-route.ts`                         |
| 字典 / 参数配置               | `settings` 注册表 + 分层（env > DB > default），后台配置页已有                 | `lib/settings/`、`components/manage/manage-settings.tsx` |
| 存储管理                      | `storage_profiles` 档案池 + 驱动注册表 + 通道绑定 + 加密备份（强于若依）       | `lib/storage/`、`components/manage/manage-storage.tsx`   |
| 定时任务                      | cron 双实现（cron-job.org / node-cron）+ 后台管理                              | `lib/cron/`、`components/manage/manage-cron-jobs.tsx`    |
| 引导系统                      | `guiders` + `guideStepEvents` + onborda 元素拾取                               | `lib/guides/`、`components/guides/`                      |
| 通用后台 UI 骨架              | `AdminListPage`、`AdminPageHeader`、`AdminSearchInput`、`AdminStatus`、`modal` | `components/admin/`                                      |
| 审计类数据（局部）            | `backup_audit_logs`、`secret_reveal_logs`、`user_events`                       | `db/schema.ts`                                           |

### 2.2 重复与缺口（证据）

- **导航硬编码两份**：`components/layout/site-header.tsx`（`NAV_ITEMS`，无图标）与 `components/layout/mobile-nav.tsx`（`NAV_ITEMS`，带 icon）各写一份；`app/sitemap.ts` 里还有一处照抄导航路径的注释（`// 导航 NAV_ITEMS 同此`）。
- **管理页重复**：`components/manage/*.tsx` 共 10 个文件约 5500 行，每页都在重复「拉取 → 搜索/筛选 → loading/空态/错误 → 删除确认 → 弹窗表单 → 刷新」。
- **写操作无审计**：只有 `backupAuditLogs` / `secretRevealLogs` 两个局部表，其余管理员写操作（文章、标签、友链、设置……）无迹可查。
- **权限只有布尔值**：`isAdminUser(user)`（`lib/shared/utils.ts`）读 `user.isAdmin`，无角色 / 权限点概念。

## 3. 方案

### 3.1 导航 / 菜单配置化（P0，建议先做）

**问题**：改导航要同时改两处组件 + 重新部署，移动端与桌面端还容易不一致。

**设计**

- 数据形态：**新增 settings 配置项 `navigation.items`**（JSON 数组串，注册进 `lib/settings/shared/registry.ts`），不建新表——导航条目 ≤10 条、低频编辑，复用现有 settings 的注册表/后台表单/校验链路即可。
  - 条目结构定义在 `lib/navigation/shared/types.ts`（zod schema 同步导出）：
    ```ts
    interface NavItem {
      id: string; // 稳定 id（排序 / 埋点用）
      href: string; // 站内路径（/posts）或 https 外链
      label: string; // 显示文案
      icon?: NavIconKey; // 图标白名单 key
      visible: boolean; // 是否显示
      external?: boolean; // 外链：新窗口 + rel=noopener
    }
    ```
  - **默认值 = 当前 5 项**（首页 / 视频 / 相册 / 关于 / 友链），未配置时回落默认：**零迁移、现有部署行为不变**。
  - 图标白名单 `lib/navigation/shared/icons.ts` 静态映射（`home→Home, video→Video, image→Image, user→User, link→Link2`），导出 `NavIconKey` 联合类型；**不做动态 import**，避免打包不可控。
- 读取链：
  - `lib/navigation/shared`：类型 + zod schema + `DEFAULT_NAV_ITEMS` + `parseNavItems(raw)`（非法 JSON / 空数组 / 未知图标 → 回落默认，保证不白屏）
  - `lib/navigation/server`：`getNavItems()` = `getConfig('navigation.items')` → `parseNavItems`
  - `app/layout.tsx`（server component）读取后以 props 传给 `SiteHeader` / `MobileNav`，删除两处本地 `NAV_ITEMS`
  - `app/sitemap.ts` 静态页部分复用 `getNavItems()`
- 后台编辑：设置页新增「导航管理」分组——上移 / 下移排序、显隐开关、增删条目；保存走现有 settings PATCH API（registry 注册后 `applySettingsPatch` 自动支持）。
- 注意：`getConfig` 当前无缓存层（每次读 DB），layout 每次请求本就会读 settings，不引入新的缓存一致性问题。
- 验收：
  - 后台改导航 → 前台刷新即时生效，无需部署
  - 桌面端 / 移动端 / 外链（新窗口）表现一致
  - 非法配置回落默认不白屏
  - 单测：`parseNavItems`、`getNavItems`、导航渲染用例

### 3.2 声明式 CRUD 脚手架（P1）

**问题**：10 个 manage 模块大量重复「列表 + 弹窗表单 + 增删改查」样板代码。

**设计（只抽重复度最高的两块，保留逃生口）**

- 服务端 `lib/crud/server/define-crud-route.ts`：
  ```ts
  createCrudRoutes({
    table, // Drizzle pgTable
    schemas: { create, update },
    auth: 'admin',
    searchFields,
    orderBy,
    mapInput, // 可选：入参转换
  }); // 返回 { GET, POST, PUT, DELETE }，内部用 defineRoute
  ```
  限定：**只覆盖单表标准 CRUD**；有事务 / 跨表副作用 / 上传链路的（发布文章、媒体上传、视频）不适用，不强行套。
- 客户端 `components/crud/`：
  - `useCrudResource<T>(endpoint)`：`list / create / update / remove / loading / error / refresh`（项目未引入 react-query，用原生 hook + `useTransition` 实现，零新增依赖）
  - `CrudManager<T>`：props `{ columns, fields, resource, empty }`；`columns` 支持 `render` 逃生口、`fields` 支持 `render` 逃生口，特殊表单不被抽象锁死
  - `fields` 内置类型：`text / textarea / select / switch / number`
- 迁移策略：**新模块直接用脚手架；旧模块只在下一次改需求时顺手迁**，不做一次性大改。
- 验收：以简单模块（友链或导航管理）试点，对比迁移前后行数；zod 类型推导贯通。

### 3.3 通用管理操作审计（P2，可与 3.2 互为首个试点）

**设计**

- 新表 `admin_audit_logs`：`id, actor_id, action, method, path, status, ip, created_at`（drizzle 迁移）
- `defineRoute` 新增可选 `audit?: string | ((ctx) => AuditMeta)`：handler 执行后写一条记录（成功/失败都记；写审计失败不影响主流程，catch 后静默）
- 写库时机用 Next 15 `after()`（或 `await ...catch`，按运行环境验证）
- 只记 action / 路径 / 结果 / 操作者 / IP，**不落请求体全文**（避免泄漏敏感信息）
- 后台只读查询页：按 action / 时间筛选，可直接作为 3.2 脚手架的试点模块

### 3.4 轻量权限点（暂缓）

- 现状：`isAdmin` 布尔足够（单管理员）。
- 未来多作者时才需要：`users.role` + 权限点；`defineRoute.auth` 扩展 `'permission:posts.write'`。
- 现在只做：在 `defineRoute` 类型/文档里预留扩展说明，**不写实现**。

## 4. 明确不做

| 做法                                             | 理由                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| 可视化建模 / 拖拽页面 / 低代码 DSL               | 与 Next.js 静态类型、构建期校验、SEO 优势冲突，个人博客维护成本 > 收益 |
| 若依式 DB 动态路由                               | App Router 静态路由 + 配置化导航已覆盖需求，动态路由会丢构建期校验     |
| 完整 RBAC（角色 / 按钮权限 / 数据权限 / 多租户） | 单管理员场景纯负担                                                     |

## 5. 路线图（建议顺序）

| 阶段 | 内容                                      | 依赖 | 预估   |
| ---- | ----------------------------------------- | ---- | ------ |
| 1    | §3.1 导航配置化                           | 无   | 1-2 天 |
| 2    | §3.3 操作审计（`defineRoute` 加 `audit`） | 无   | 1-2 天 |
| 3    | §3.2 CRUD 脚手架 + 用「审计日志页」试点   | §3.3 | 2-3 天 |

每阶段单独分支 / PR，验收后再进下一阶段；涉及新表或架构定论时补 ADR（`docs/adr/`）。
