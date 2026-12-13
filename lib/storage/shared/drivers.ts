/**
 * 存储驱动注册表（声明式）—— 扩展点文件
 *
 * 一个驱动需要向外界交代的全部事实都写在这里：展示名、可见性、配置字段
 * （字段名 / 是否敏感 / 是否必填 / 表单控件）。服务端的加密、必填校验与后台表单
 * 都从这份声明派生，不再各自维护一份字段列表。
 *
 * ★ 类型标注为 `Record<StorageDriverType, StorageDriverMeta>`：
 *   往 StorageDriverType 加成员却忘了在这里补定义时，`tsc` 直接报错（缺键）。
 *   （`db/schema.ts` 的 pgEnum 仍需一条 `ALTER TYPE ... ADD VALUE` 迁移，
 *   这是新增驱动唯一必须手写的 DB 改动。）
 *
 * ★ 加新驱动的步骤：
 *   1. `lib/types/storage.ts` 的 StorageDriverType 加成员
 *   2. 本文件 STORAGE_DRIVER_META 加一条声明
 *   3. `lib/storage/server/drivers/<name>.ts` 加实现类
 *   4. `lib/storage/server/drivers/registry.ts` 绑定 create
 *   5. 生成枚举值迁移
 */
import { StorageDriverType } from '@/lib/types/storage';
import type { StorageSettings } from '@/lib/types/settings';

/** 可见性：public = 承载公开访问资源（必须能给出公网 URL），private = 仅服务端存取 */
export type StorageVisibility = 'public' | 'private';

/** 单个配置字段的声明（驱动 / 校验 / 表单共用） */
export type DriverFieldSpec = {
  key: string;
  label: string;
  /** 表单控件类型；缺省为 text。password = 掩码输入（隐式 secret） */
  type?: 'text' | 'password' | 'select';
  placeholder?: string;
  hint?: string;
  /** select 的选项（type='select' 时必填） */
  select?: Array<{ value: string; label: string }>;
  /** 敏感字段：落库前 AES-256-GCM 加密，GET 时只回 configured 布尔 */
  secret?: boolean;
  /** 保存档案 / 连通性测试前必填 */
  required?: boolean;
};

/** 驱动元数据 */
export type StorageDriverMeta = {
  /** 后台显示名 */
  label: string;
  /** 可见性（决定可绑定到哪些通道） */
  visibility: StorageVisibility[];
  /** 说明文案 */
  description: string;
  /** 是否支持预签名直传（大文件绕过 serverless 请求体限制） */
  supportsPresignedUpload: boolean;
  /** 旧版回退配置在 StorageSettings 中的键（无旧版配置为 null） */
  legacySettingsKey: Exclude<keyof StorageSettings, 'driver'> | null;
  /** 配置字段声明（顺序即后台表单顺序） */
  fields: DriverFieldSpec[];
};

export const STORAGE_DRIVER_META: Record<StorageDriverType, StorageDriverMeta> = {
  [StorageDriverType.LOCAL]: {
    label: '本地磁盘',
    visibility: ['public', 'private'],
    description: '存到服务器本地目录（Vercel 上无持久化文件系统，仅开发/自托管可用）',
    supportsPresignedUpload: false,
    legacySettingsKey: 'local',
    fields: [
      { key: 'uploadDir', label: '上传根目录', placeholder: 'public/uploads' },
      { key: 'directory', label: '根目录内子目录（可选）', placeholder: 'assets' },
    ],
  },
  [StorageDriverType.GITHUB]: {
    label: 'GitHub 仓库',
    visibility: ['public', 'private'],
    description: 'GitHub 公开/私有仓库 + CDN/反代加速',
    supportsPresignedUpload: false,
    legacySettingsKey: 'github',
    fields: [
      { key: 'owner', label: 'Owner', placeholder: '用户名/组织', required: true },
      { key: 'repo', label: 'Repository', placeholder: '仓库名', required: true },
      { key: 'branch', label: 'Branch', placeholder: 'main' },
      {
        key: 'cdnBase',
        label: 'CDN 前缀（cdnBase）',
        placeholder: 'https://raw.githubusercontent.com',
      },
      {
        key: 'urlStyle',
        label: 'URL 拼接方式',
        type: 'select',
        select: [
          { value: 'path', label: '普通路径（/{branch}/xxx）' },
          { value: 'at', label: 'jsDelivr 风格（@{branch}/xxx）' },
        ],
      },
      { key: 'directory', label: '仓库内子目录（可选）', placeholder: 'assets' },
      {
        key: 'token',
        label: 'Token',
        type: 'password',
        secret: true,
        required: true,
        hint: '留空保持当前值；清空后保存可移除',
      },
    ],
  },
  [StorageDriverType.S3]: {
    label: 'S3 兼容对象存储',
    visibility: ['public', 'private'],
    description: 'Cloudflare R2 / 阿里云 OSS / MinIO 等（填对应 endpoint 即可）',
    supportsPresignedUpload: true,
    legacySettingsKey: 's3',
    fields: [
      {
        key: 'endpoint',
        label: 'Endpoint',
        placeholder: 'https://<account_id>.r2.cloudflarestorage.com',
        required: true,
      },
      { key: 'bucket', label: 'Bucket', placeholder: 'bucket 名称', required: true },
      { key: 'region', label: 'Region', placeholder: 'auto' },
      {
        key: 'publicBase',
        label: '公开访问域名（publicBase）',
        placeholder: 'https://img.example.com',
        hint: 'R2 绑定自定义域名或 r2.dev 域名；备份等私有档案可不填',
      },
      { key: 'directory', label: 'Bucket 内子目录（可选）', placeholder: 'assets' },
      { key: 'accessKey', label: 'Access Key ID', secret: true, required: true },
      {
        key: 'secretKey',
        label: 'Secret Access Key',
        type: 'password',
        secret: true,
        required: true,
      },
    ],
  },
  [StorageDriverType.WEBDAV]: {
    label: 'WebDAV',
    visibility: ['private'],
    description: '坚果云 / NAS / Alist 等（无公网直链，仅限私有用途如备份）',
    supportsPresignedUpload: false,
    legacySettingsKey: 'webdav',
    fields: [
      {
        key: 'url',
        label: '服务地址',
        placeholder: 'https://dav.jianguoyun.com/dav/',
        required: true,
      },
      { key: 'username', label: '用户名', required: true },
      { key: 'password', label: '密码', type: 'password', secret: true, required: true },
      { key: 'directory', label: '服务内子目录（可选）', placeholder: 'backups' },
    ],
  },
};

/** 后台下拉用：按声明顺序列出全部驱动 */
export const STORAGE_DRIVER_METAS: Array<{ type: StorageDriverType } & StorageDriverMeta> =
  Object.entries(STORAGE_DRIVER_META).map(([type, meta]) => ({
    type: type as StorageDriverType,
    ...meta,
  }));

/** 某驱动的敏感字段（写入加密 / 读出解密 / GET 裁剪为 configured） */
export function driverSecretFields(driver: StorageDriverType): string[] {
  return STORAGE_DRIVER_META[driver].fields.filter((f) => f.secret).map((f) => f.key);
}

/** 某驱动的必填字段（保存档案 / 连通性测试前校验） */
export function driverRequiredFields(driver: StorageDriverType): string[] {
  return STORAGE_DRIVER_META[driver].fields.filter((f) => f.required).map((f) => f.key);
}
