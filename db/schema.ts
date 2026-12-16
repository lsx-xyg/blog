/**
 * 数据库 schema（SPEC §4）
 * - 15 张业务表 + Better Auth 4 张核心表（user/session/account/verification）
 *   业务表：posts / tags / post_tags / media / media_tags / settings / storage_profiles /
 *           friend_links / backup_records / backup_audit_logs / secret_reveal_logs /
 *           guiders / user_guide_progress / user_events / guide_step_events
 * - 枚举值全大写（post_status / media_type / storage_driver / backup_trigger / backup_audit_action / guide_status / guide_progress_status / video_status / video_visibility / video_source）
 * - 标签 name 原样存储（大小写敏感），slug 唯一冲突加后缀
 */
import { BackupTrigger, BackupAuditAction } from '@/lib/types/backup';
import { GuideProgressStatus, GuideStatus } from '@/lib/types/guides';
import type { GuideStep, GuideTargetCondition } from '@/lib/types/guides';
import { MediaType } from '@/lib/types/media';
import { PostStatus } from '@/lib/types/posts';
import { StorageDriverType } from '@/lib/types/storage';
import { VideoStatus, VideoVisibility, VideoSource } from '@/lib/types/video';
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  integer,
  bigint,
  timestamp,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/* ---------- 枚举（全大写） ---------- */

export const postStatus = pgEnum('post_status', PostStatus);

export const backupTrigger = pgEnum('backup_trigger', BackupTrigger);

export const mediaType = pgEnum('media_type', MediaType);

export const storageDriverType = pgEnum('storage_driver', StorageDriverType);

export const backupAuditAction = pgEnum('backup_audit_action', BackupAuditAction);

export const guideStatus = pgEnum('guide_status', GuideStatus);

export const guideProgressStatus = pgEnum('guide_progress_status', GuideProgressStatus);

export const videoStatus = pgEnum('video_status', VideoStatus);

export const videoVisibility = pgEnum('video_visibility', VideoVisibility);

export const videoSource = pgEnum('video_source', VideoSource);

/* ---------- Better Auth 核心表（列名 camelCase，与适配器对齐；user 表扩展 isAdmin） ---------- */

export const users = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  isAdmin: boolean('isAdmin').notNull().default(false), // SPEC §4.1 扩展
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
});

export const accounts = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestamp('accessTokenExpiresAt', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

export const verifications = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- posts 文章表（SPEC §4.2） ---------- */

export const posts = pgTable(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug'), // URL 别名，留空用 ID 兜底（null 可多条）
    title: text('title').notNull(),
    summary: text('summary'),
    content: text('content').notNull(), // Markdown 原文
    coverUrl: text('cover_url'),
    status: postStatus('status').notNull().default(PostStatus.DRAFT),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    featured: boolean('featured').notNull().default(false),
    viewCount: integer('view_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('posts_slug_idx').on(t.slug),
    index('posts_status_idx').on(t.status),
    index('posts_scheduled_at_idx').on(t.scheduledAt),
    index('posts_featured_idx').on(t.featured),
  ],
);

/* ---------- tags 全局标签表（SPEC §4.3，文章+相册共用） ---------- */

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull().unique(), // 原样存储，大小写敏感
    slug: text('slug').notNull().unique(), // 由 name 生成，冲突加后缀
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('tags_name_idx').on(t.name), uniqueIndex('tags_slug_idx').on(t.slug)],
);

/* ---------- post_tags 关联表（SPEC §4.4） ---------- */

export const postTags = pgTable(
  'post_tags',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] }), index('post_tags_tag_id_idx').on(t.tagId)],
);

/* ---------- media 媒体库表（统一管理文章图片 + 相册图片） ---------- */

export const media = pgTable(
  'media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: mediaType('type').notNull(), // ARTICLE | GALLERY（枚举，禁止硬编码）
    url: text('url').notNull(), // 对外地址：站内路由 /m/{storageKey}（由 app/m/[...key] 代理到真实 CDN）
    storageDriver: storageDriverType('storage_driver').notNull().default(StorageDriverType.LOCAL), // LOCAL | GITHUB | S3 | WEBDAV（入库时的平台，删除/回源按其反查档案）
    storageKey: text('storage_key'), // 存储键（用于删除，如 2026/09/uuid.jpg）
    title: text('title'), // 可空
    description: text('description'), // 可空
    mimeType: text('mime_type'), // MIME 类型，如 image/jpeg
    size: integer('size'), // 文件大小（字节）
    width: integer('width'), // 图片宽度（可空）
    height: integer('height'), // 图片高度（可空）
    featured: boolean('featured').notNull().default(false), // 相册图片是否精选（ARTICLE 类型无意义）
    uploadedBy: text('uploaded_by'), // 上传者 user_id（Better Auth 用 text 类型 id，可空）
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('media_type_idx').on(t.type),
    index('media_storage_driver_idx').on(t.storageDriver),
    index('media_created_at_idx').on(t.createdAt),
    index('media_featured_idx').on(t.featured),
  ],
);

/* ---------- media_tags 关联表（媒体-标签，替代原 gallery_item_tags） ---------- */

export const mediaTags = pgTable(
  'media_tags',
  {
    mediaId: uuid('media_id')
      .notNull()
      .references(() => media.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.mediaId, t.tagId] }),
    index('media_tags_tag_id_idx').on(t.tagId),
  ],
);

/* ---------- albums 视频相册表（扩展点 1：相册/合集，仅数据模型，无 UI） ---------- */

export const albums = pgTable(
  'albums',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description'),
    coverMediaId: uuid('cover_media_id').references(() => media.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('albums_slug_idx').on(t.slug)],
);

/* ---------- videos 视频相册表（个人生活视频相册） ----------
 *
 * 定位：非短视频平台，管理员上传的原创视频（mp4/webm），前台瀑布流 + 播放页。
 * 存储：公开直链（url 存 S3 publicBase / LOCAL /uploads/ 直链，不走 /m 图片代理——
 *       serverless 函数流式代理大视频有超时风险）；storageKey + storageDriver 保留，
 *       便于后续按档案重新生成 URL。
 * 封面：posterMediaId 引用 media 表（封面是图片，走现有图片上传链路；
 *       删除视频不级联删封面，交给「未使用图片清理」统一处理）。
 * 扩展点预留：albumId（相册）、tags（标签）、visibility（可见性）、viewCount（播放统计）、
 *            source（来源）、thumbnails（多缩略图）、takenAt（拍摄时间）、location（地点）。
 */
export const videos = pgTable(
  'videos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title'),
    description: text('description'),
    storageKey: text('storage_key'),
    storageDriver: storageDriverType('storage_driver').notNull().default(StorageDriverType.LOCAL),
    url: text('url'), // 公开直链（无 publicBase 的私有 bucket 为空串，播放时用预签名 URL）
    posterMediaId: uuid('poster_media_id').references(() => media.id, { onDelete: 'set null' }),
    mimeType: text('mime_type'),
    size: integer('size'), // 字节
    durationSeconds: integer('duration_seconds'),
    width: integer('width'),
    height: integer('height'),
    status: videoStatus('status').notNull().default(VideoStatus.DRAFT),
    sortOrder: integer('sort_order').notNull().default(0),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    takenAt: timestamp('taken_at', { withTimezone: true }),
    location: text('location'),
    tags: text('tags').array(),
    visibility: videoVisibility('visibility').notNull().default(VideoVisibility.PUBLIC),
    viewCount: integer('view_count').notNull().default(0),
    albumId: uuid('album_id').references(() => albums.id, { onDelete: 'set null' }),
    source: videoSource('source').notNull().default(VideoSource.UPLOAD),
    thumbnails: jsonb('thumbnails').$type<string[]>(),
    uploadedBy: text('uploaded_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('videos_status_idx').on(t.status),
    index('videos_published_at_idx').on(t.publishedAt),
    index('videos_visibility_idx').on(t.visibility),
    index('videos_album_id_idx').on(t.albumId),
    index('videos_created_at_idx').on(t.createdAt),
  ],
);

/* ---------- settings 键值配置表（SPEC §4.7） ---------- */

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
});

/* ---------- storage_profiles 存储档案池表 ----------
 *
 * 一行 = 一份完整命名的存储配置（档案），name 用平台名（github / r2 / webdav / local…）。
 * 用途（文章图/相册/备份）通过 settings 里的 storage.binding.* 绑定到档案名。
 * config 为 JSONB：各驱动自己的字段，敏感字段（token/secretKey/password）AES-256-GCM 加密存储。
 */
export const storageProfiles = pgTable('storage_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(), // 平台名 slug，如 github / r2 / webdav / local
  driver: storageDriverType('driver').notNull(), // LOCAL | GITHUB | S3 | WEBDAV
  config: jsonb('config').notNull().$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- friend_links 友链表（SPEC §4.8） ---------- */

export const friendLinks = pgTable(
  'friend_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    avatarUrl: text('avatar_url'),
    description: text('description').notNull().default(''),
    tags: text('tags').array().notNull().default([]), // 标签直接存数组
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('friend_links_sort_idx').on(t.sortOrder)],
);

/* ---------- backup_records 备份记录表（SPEC §4.9） ---------- */

export const backupRecords = pgTable('backup_records', {
  id: uuid('id').primaryKey().defaultRandom(),
  fileKey: text('file_key').notNull(),
  size: bigint('size', { mode: 'number' }).notNull(),
  triggeredBy: backupTrigger('triggered_by').notNull().default('MANUAL'),
  // 备份创建时使用的存储驱动（LOCAL | GITHUB | S3 | WEBDAV）
  // 用于切换驱动后仍能正确下载/删除旧备份
  // null 表示未知，回退到备份通道（storage.binding.backup）绑定的档案
  storageDriver: storageDriverType('storage_driver'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- backup_audit_logs 备份审计日志表 ---------- */

export const backupAuditLogs = pgTable(
  'backup_audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // 关联的备份记录 ID（备份被删除后仍保留日志，所以允许为 null）
    backupId: uuid('backup_id'),
    // 备份文件的 key（冗余存储，方便查询已删除的备份）
    fileKey: text('file_key').notNull(),
    // 操作类型（CREATE/DOWNLOAD/DELETE/RESTORE）
    action: backupAuditAction('action').notNull(),
    // 操作人 ID（未登录操作为 null）
    userId: text('user_id'),
    // 操作人 IP 地址
    ipAddress: text('ip_address'),
    // 操作人 User-Agent
    userAgent: text('user_agent'),
    // 操作时间
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    backupIdx: index('backup_audit_backup_idx').on(table.backupId),
    actionIdx: index('backup_audit_action_idx').on(table.action),
    createdAtIdx: index('backup_audit_created_at_idx').on(table.createdAt),
  }),
);

/* ---------- secret_reveal_logs 敏感配置查看审计表 ---------- */

export const secretRevealLogs = pgTable(
  'secret_reveal_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // 操作人邮箱（敏感查看必须登录，非空）
    userEmail: text('user_email').notNull(),
    // 查看的字段名（白名单 key，如 storage.github.token）
    fieldKey: text('field_key').notNull(),
    // 操作人 IP 地址
    ipAddress: text('ip_address'),
    // 操作人 User-Agent
    userAgent: text('user_agent'),
    // 查看时间
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userEmailIdx: index('secret_reveal_user_email_idx').on(table.userEmail),
    fieldKeyIdx: index('secret_reveal_field_key_idx').on(table.fieldKey),
    createdAtIdx: index('secret_reveal_created_at_idx').on(table.createdAt),
  }),
);

/* ---------- guiders 引导配置表（Onboarding Guide） ---------- */

export const guiders = pgTable(
  'guiders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 唯一标识，带版本号（如 reveal_password_setup_v1），改版换 key 老用户重新触发 */
    guideKey: text('guide_key').notNull().unique(),
    title: text('title').notNull(),
    /** 适用路由（如 /settings），前端按页面过滤 */
    page: text('page').notNull(),
    /** 步骤数组 [{id,target,title,content,placement}] */
    steps: jsonb('steps').notNull().$type<GuideStep[]>(),
    /** draft / published / archived */
    status: guideStatus('status').notNull().default(GuideStatus.DRAFT),
    /** 触发条件 {event,page}，行为 + 页面组合 */
    targetCondition: jsonb('target_condition').$type<GuideTargetCondition | null>(),
    /** 同页面多引导排序（小者优先） */
    priority: integer('priority').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('guiders_status_idx').on(t.status), index('guiders_page_idx').on(t.page)],
);

/* ---------- user_guide_progress 用户引导进度表 ---------- */

export const userGuideProgress = pgTable(
  'user_guide_progress',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    guideKey: text('guide_key').notNull(),
    /** not_started / in_progress / completed / skipped */
    status: guideProgressStatus('status').notNull().default(GuideProgressStatus.NOT_STARTED),
    /** in_progress 时记录当前步骤，下次从该步骤续接 */
    currentStep: integer('current_step').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('user_guide_progress_user_guide_key_unique').on(t.userId, t.guideKey),
    index('user_guide_progress_status_idx').on(t.status),
  ],
);

/* ---------- user_events 用户行为事件表（引导 click_count 条件统计） ---------- */

export const userEvents = pgTable(
  'user_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 事件类型（当前固定 event_click） */
    event: text('event').notNull(),
    /** 锚点值（data-guide，如 reveal-view），与 event_click 条件 value 同一标识 */
    target: text('target').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('user_events_user_target_idx').on(t.userId, t.event, t.target)],
);

/* ---------- guide_step_events 引导步骤失效事件表（#29 选择器失效监控） ---------- */

export const guideStepEvents = pgTable(
  'guide_step_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    guideKey: text('guide_key').notNull(),
    stepId: text('step_id').notNull(),
    /** 运行时实际定位失败的候选选择器（data-guide 优先，其次动态 selector） */
    selector: text('selector').notNull(),
    /** 选择器来源：id / semantic / class / path / data-guide */
    selectorSource: text('selector_source').notNull().default('unknown'),
    /** 失效时的后台相对路径（如 /cron） */
    page: text('page').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('guide_step_events_guide_step_idx').on(t.guideKey, t.stepId),
    index('guide_step_events_created_idx').on(t.createdAt),
  ],
);

/* ---------- nav_items 导航/菜单表（前台导航配置化，issue #79） ---------- */

export const navItems = pgTable(
  'nav_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 站内路径（/posts）或 https 外链 */
    href: text('href').notNull(),
    label: text('label').notNull(),
    /** 图标 key（lib/nav/shared 白名单），可为空 */
    icon: text('icon'),
    sortOrder: integer('sort_order').notNull().default(0),
    visible: boolean('visible').notNull().default(true),
    /** 外链：新窗口打开 + rel=noopener */
    external: boolean('external').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('nav_items_sort_idx').on(t.sortOrder)],
);

/* ---------- admin_audit_logs 管理操作审计表（defineRoute audit 选项写入） ---------- */

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 操作人 ID（未登录/解析失败为 null） */
    actorId: text('actor_id'),
    /** 动作名（如 nav.create / nav.update / nav.delete） */
    action: text('action').notNull(),
    method: text('method').notNull(),
    path: text('path').notNull(),
    /** 响应状态码（成功 2xx / 失败 4xx·5xx） */
    status: integer('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('admin_audit_logs_action_idx').on(t.action),
    index('admin_audit_logs_created_idx').on(t.createdAt),
  ],
);

/* ---------- custom_resources / custom_records 低代码自定义资源（issue #83） ----------
 * 「在线建表」零 DDL 实现：资源定义（字段元数据 JSONB）+ 共享记录表（data JSONB）。
 * 界面上定义字段即可用，不触碰生产库表结构，删除资源级联删记录。 */

export const customResources = pgTable('custom_resources', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** 资源标识（URL 与 API 路径用），[a-z][a-z0-9-]* 唯一 */
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  /** 字段定义数组 JSONB（lib/custom-crud/shared FieldDef[]） */
  fields: jsonb('fields').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const customRecords = pgTable(
  'custom_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => customResources.id, { onDelete: 'cascade' }),
    /** 记录数据（按资源字段定义动态生成，键 = 字段 key） */
    data: jsonb('data').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('custom_records_resource_idx').on(t.resourceId, t.createdAt)],
);

export const customPages = pgTable('custom_pages', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** 页面标识（预览路由 /{adminSlug}/pages/{key} 用），[a-z][a-z0-9-]* 唯一 */
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  /** PageConfig JSONB（lib/page-designer/shared 契约：栅格组件树） */
  config: jsonb('config').notNull(),
  /** 启停：停用后预览路由 404 伪装 */
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- 类型导出（M2+ 使用） ---------- */
export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type Media = typeof media.$inferSelect;
export type NewMedia = typeof media.$inferInsert;
export type Album = typeof albums.$inferSelect;
export type NewAlbum = typeof albums.$inferInsert;
export type Video = typeof videos.$inferSelect;
export type NewVideo = typeof videos.$inferInsert;
export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;
export type StorageProfile = typeof storageProfiles.$inferSelect;
export type NewStorageProfile = typeof storageProfiles.$inferInsert;
export type FriendLink = typeof friendLinks.$inferSelect;
export type NewFriendLink = typeof friendLinks.$inferInsert;
export type BackupRecord = typeof backupRecords.$inferSelect;
export type NewBackupRecord = typeof backupRecords.$inferInsert;
export type BackupAuditLog = typeof backupAuditLogs.$inferSelect;
export type NewBackupAuditLog = typeof backupAuditLogs.$inferInsert;
export type SecretRevealLog = typeof secretRevealLogs.$inferSelect;
export type NewSecretRevealLog = typeof secretRevealLogs.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Guider = typeof guiders.$inferSelect;
export type NewGuider = typeof guiders.$inferInsert;
export type UserGuideProgress = typeof userGuideProgress.$inferSelect;
export type UserEvent = typeof userEvents.$inferSelect;
export type NewUserEvent = typeof userEvents.$inferInsert;
export type GuideStepEvent = typeof guideStepEvents.$inferSelect;
export type NewGuideStepEvent = typeof guideStepEvents.$inferInsert;
export type NavItemRow = typeof navItems.$inferSelect;
export type NewNavItemRow = typeof navItems.$inferInsert;
export type AdminAuditLog = typeof adminAuditLogs.$inferSelect;
export type NewAdminAuditLog = typeof adminAuditLogs.$inferInsert;
export type CustomResource = typeof customResources.$inferSelect;
export type NewCustomResource = typeof customResources.$inferInsert;
export type CustomRecord = typeof customRecords.$inferSelect;
export type NewCustomRecord = typeof customRecords.$inferInsert;
export type CustomPage = typeof customPages.$inferSelect;
export type NewCustomPage = typeof customPages.$inferInsert;
