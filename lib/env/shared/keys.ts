/**
 * 环境变量名常量
 * 统一在这里定义，避免各处写死字符串
 */
export const ENV_KEYS = {
  DATABASE_URL: 'DATABASE_URL',
  DATABASE_URL_UNPOOLED: 'DATABASE_URL_UNPOOLED',
  ADMIN_PATH: 'ADMIN_PATH',
  // 部署阶段迁移开关（ADR-0016）：默认只在 Vercel 生产构建自动迁移
  MIGRATE_ON_DEPLOY: 'MIGRATE_ON_DEPLOY',
  SKIP_DB_MIGRATE: 'SKIP_DB_MIGRATE',
  // 上传病毒扫描（clamd INSTREAM 协议，默认关闭；启用后扫描失败拒绝上传）
  VIRUS_SCAN_ENABLED: 'VIRUS_SCAN_ENABLED',
  CLAMAV_HOST: 'CLAMAV_HOST',
  CLAMAV_PORT: 'CLAMAV_PORT',
} as const;

// 推导出所有 key 的联合类型
export type EnvKey = (typeof ENV_KEYS)[keyof typeof ENV_KEYS];
