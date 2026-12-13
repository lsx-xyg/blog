# ADR-0021: CI 增加 next build 校验，拦截只有构建期才暴露的错误

- Status: **Accepted**
- Date: 2026-12-13

## Context

连续两次 Vercel 部署失败，本地验证却全绿：

1. **Preview 缺环境变量**：`DATABASE_URL` 只配了 Production 作用域，PR 分支走 Preview 部署，
   `next build` 的 `Collecting page data` 阶段抛「缺少环境变量 DATABASE_URL」。
2. **路由签名不兼容**（issue #36 / PR #37）：`defineRoute` 的 `RouteHandler` 第二参数写成
   `context?: { params?: ... }`，被推断出 `| undefined`，不满足 Next15 的
   `RouteContext = { params: Promise<SegmentParams> }`，报
   `Route "app/api/admin/friend-links/route.ts" has an invalid "GET" export`。

共同根因：**合并前没有任何环节跑 `next build`**。本地 pre-push 与 CI（sonarcloud / gitleaks）
只跑 `tsc --noEmit`、`vitest`、`eslint`；而 Next15 的逐路由类型校验文件
（`.next/types/app/**/route.ts`）**只在 `next build` 时生成**，`tsc --noEmit` 与 `next typegen`
都抓不到这类错误。

约束：

- `next build` 的 `Collecting page data` / 静态生成阶段会**真实查询数据库**（如首页 `listPublishedPosts`），
  没有可连接的库就跑不完 —— 不能用 dummy URL 糊过去（实测：连不上库时 build 仍会失败）。
- `build` 脚本内含 `db:migrate:deploy`（ADR-0016），而 `decideMigrate()` 对非 Vercel 生产环境
  默认**跳过**迁移；跳过则表不存在，收集页面数据同样失败。
- 项目现有 CI 各自职责单一（sonarcloud 只跑测试覆盖率，gitleaks 只扫密钥），不应把 build 塞进去。
- 不想为 CI 额外维护一套指向生产/预览 Neon 库的 secrets（预览库与生产共用会污染生产 schema）。

## Decision

新增 `.github/workflows/build.yml`，在 `pull_request`（opened / synchronize / reopened）与
`push` 到 `main` 时执行一次完整构建，**数据库采用方案 B：GitHub Actions `services` 临时起
`postgres:16-alpine`**。

关键配置：

| 项                                      | 取值                                        | 原因                                                       |
| --------------------------------------- | ------------------------------------------- | ---------------------------------------------------------- |
| 触发                                    | PR 三类事件 + push main                     | 覆盖「提交即校验」与「主干回归」                           |
| 并发                                    | `cancel-in-progress: true`                  | 同一分支连推时取消旧构建，省 runner                        |
| 数据库                                  | `services.postgres` + `pg_isready` 健康检查 | 每个 job 独立空库，不碰生产/预览数据                       |
| `MIGRATE_ON_DEPLOY`                     | `1`                                         | 非 Vercel 环境默认跳过迁移，必须强制开启让 schema 就位     |
| `DATABASE_URL(_UNPOOLED)`               | 指向 service 容器                           | 迁移与运行共用同一实例，空库即可                           |
| `BETTER_AUTH_SECRET` / `ENCRYPTION_KEY` | 固定占位值                                  | 仅需通过模块初始化；`ENCRYPTION_KEY` 必须是 32 字节 Base64 |
| 安装                                    | `npm ci`（**不加** `--ignore-scripts`）     | sharp / unrs-resolver 需要生命周期脚本装原生二进制         |
| 构建                                    | `npm run build`                             | 即 `db:migrate:deploy && next build`，与线上完全一致       |

## Consequences

- **只有构建期才暴露的错误（路由签名、页面数据、构建期查库、环境变量缺失）在合并前被拦住**，
  不再依赖 Vercel Preview 当"第一道测试"。
- 无需新增任何 GitHub secrets；CI 与生产/预览数据库完全隔离，未合并分支的 schema 变更不会落库。
- 每次 PR 多约 1~2 分钟 runner 时间（cold `npm ci` + build）。
- build 用空库：能验证「schema 可迁移 + 页面在空数据下可渲染」，但**不验证**真实数据相关的渲染问题；
  这类问题仍要靠 Preview 环境。
- 占位密钥意味着加密/鉴权逻辑只验证「能初始化」，不验证「能正确解密密文」——这是刻意取舍，
  避免把真实密钥放进 CI。
- 顺带固化了 `npm ci` 不能带 `--ignore-scripts` 这条坑（原本只写在 sonarcloud.yml 的注释里）。

## Alternatives considered

- **A. 用 Neon 分支库 + secrets 注入**：更贴近生产（真实 Neon、含池化行为），但要维护
  `DATABASE_URL` / `DATABASE_URL_UNPOOLED` / 鉴权密钥等多组 secrets，且分支库生命周期管理额外成本；
  本 workflow 的目的是「拦住构建期错误」，空 postgres 已足够。若将来需要验证 Neon 特有问题
  （如 PgBouncer + `prepare: false` 行为），再叠加方案 A。
- **只做到「类型检查阶段通过」**：可以节省后续静态生成时间，但会漏掉「构建期查库失败」
  「静态生成期报错」这类同样只在线上暴露的问题，价值打折，否决。
- **把 build 塞进本地 pre-push**：本地无数据库，必然误报；且拖慢每日提交体验，否决。
- **合并进 sonarcloud.yml**：职责混在一起，Sonar 扫描失败与构建失败难以区分，且会改变现有
  workflow 的触发语义，否决。
- **在 CI 里用 `next typegen` + `tsc` 代替 `next build`**：实测抓不到逐路由签名错误
  （`typegen` 产出的是另一套集中式校验），否决。

## Verification

- 完整构建（本地 postgres + 上述 env）：迁移应用 16 个 → 编译 → 类型校验 → 收集页面数据 →
  静态生成 33 页，`exit 0`。
- 负向用例：把 `RouteHandler` 的第二参数临时改回 `context?: { params?: ... }`，同一命令
  `exit 1` 并报出与 Vercel 一致的
  `Type error: Route "app/api/admin/friend-links/route.ts" has an invalid "GET" export`，
  确认校验真实生效（恢复后工作区干净）。
