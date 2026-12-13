/**
 * 存储驱动注册表（服务端绑定层）
 *
 * `STORAGE_DRIVER_META`（shared/drivers.ts）只描述「驱动长什么样」，
 * 这里补上「怎么造一个实例」。
 *
 * `satisfies Record<StorageDriverType, StorageDriverDefinition>` 保证：
 * 枚举新增成员而这里没绑定 create 时，`tsc` 直接报错。
 * 工厂（factory.ts）与档案层（profiles.ts）不再按类型 switch。
 */
import type { StorageDriverInterface } from '@/lib/types/storage';
import { StorageDriverType } from '@/lib/types/storage';
import { STORAGE_DRIVER_META, type StorageDriverMeta } from '@/lib/storage/shared/drivers';
import { GithubStorageDriver } from './github';
import { LocalStorageDriver } from './local';
import { S3StorageDriver } from './s3';
import { WebdavStorageDriver } from './webdav';

/** 完整驱动定义 = 声明 + 构造器 */
export type StorageDriverDefinition = StorageDriverMeta & {
  create(config: Record<string, unknown>): StorageDriverInterface;
};

export const DRIVER_REGISTRY = {
  [StorageDriverType.LOCAL]: {
    ...STORAGE_DRIVER_META.LOCAL,
    create: (config) => new LocalStorageDriver(config as never),
  },
  [StorageDriverType.GITHUB]: {
    ...STORAGE_DRIVER_META.GITHUB,
    create: (config) => new GithubStorageDriver(config as never),
  },
  [StorageDriverType.S3]: {
    ...STORAGE_DRIVER_META.S3,
    create: (config) => new S3StorageDriver(config as never),
  },
  [StorageDriverType.WEBDAV]: {
    ...STORAGE_DRIVER_META.WEBDAV,
    create: (config) => new WebdavStorageDriver(config as never),
  },
} satisfies Record<StorageDriverType, StorageDriverDefinition>;

/** 取某驱动的定义；运行时脏值（DB/接口传入的未知驱动）给出明确报错而非 TypeError */
export function getDriverDefinition(driver: StorageDriverType): StorageDriverDefinition {
  const definition = (DRIVER_REGISTRY as Record<string, StorageDriverDefinition | undefined>)[
    driver
  ];
  if (!definition) throw new Error(`不支持的存储驱动：${driver}`);
  return definition;
}
