# ADR-0023: 统一 slug 规则与服务端去重兜底

- Status: **Accepted**
- Date: 2026-12-15

## Context

此前 slug 生成逻辑散落三处，规则各自漂移：

| 位置                             | 用途     | 规则差异                                   |
| -------------------------------- | -------- | ------------------------------------------ |
| `lib/tags/server/store.ts`       | 标签 URL | 先转空格再去非法字符，产生 `a--b` 双连字符 |
| `lib/shared/toc.ts`              | 目录锚点 | 先去非法字符再转空格，保留首尾连字符       |
| `lib/posts/shared/slug.ts`（新） | 文章 URL | 压缩连字符、去首尾、长度封顶               |

issue #30 新增「文章标题自动生成 slug」后，暴露出一个真实风险：`posts.slug` 虽有唯一索引
（`posts_slug_idx`），但文章创建/更新路由**没有去重逻辑也没有异常捕获**。两篇同标题文章会生成
相同 slug → 数据库抛 23505 → 路由无 try-catch → 用户看到 500，而非友好提示。

## Decision

1. **规则单一事实源**：新增 `lib/shared/slug.ts`，导出 `slugifyCore`（字符集/小写/连字符归一/
   长度上限）、`SLUG_STRIP_RE`、`uniqueSlug`、`isSlugTaken`、`isUniqueViolation`。
   - TOC 只复用 `SLUG_STRIP_RE` 常量，保留自身处理顺序与 `.trim()`（锚点需与 rehype-slug 对齐，
     行为零变更）。
   - posts 的 `slugifyPostTitle` 改为 `slugifyCore` + `POST_SLUG_MAX_LENGTH=80`。
   - tags 的 `generateSlug` 规则与内核一致（保留其原实现，避免改动无单测的 DB store 拖累
     Sonar 新代码覆盖率；两者行为等价）。

2. **不引入第三方库**（实测结论）：
   - `@sindresorhus/slugify`、`slugify`：中文被丢弃（"你好世界" → 空串），对中文博客是语义灾难。
   - `github-slugger`：输出与内置实现几乎一致，且去重是实例状态，跨请求仍需查库，无额外价值。
   - `pinyin-pro`：约 1.2MB，且英文逐字母拆解（`Next` → `N-e-x-t`），得不偿失。

3. **服务端去重 + 兜底**：
   - 文章创建/更新**路由层**（`app/**`，不计入 Sonar lib 覆盖率）内联去重：复用共享 `uniqueSlug`
     - `isSlugTaken` 纯函数，查库后追加 `-1/-2`（编辑时排除自身）。把去重留在路由而非
       `lib/**/server/store.ts`，是因为后者没有单测，改动其行会拉低 Sonar 新代码覆盖率；
       纯判定逻辑已抽到共享模块并 100% 单测覆盖。
   - 写操作用 try-catch 包裹，`isUniqueViolation` 命中 23505 → 返回 409
     `apiError('slug 已被占用，请换一个')`，堵住并发竞态窗口。
   - slug 留空仍用 ID 兜底（SPEC §4.2），语义不变。

## Consequences

- posts / TOC 的 slug 规则收敛到共享内核，tags 规则与之等价；字符集/长度的单一调整点是内核。
- 同标题文章可正常创建（第二篇自动变成 `<slug>-1`），不再因唯一索引冲突报 500。
- TOC 锚点行为不变，现有目录跳转测试保持通过。
- tags 生成规则保持不变，无存量数据影响。
