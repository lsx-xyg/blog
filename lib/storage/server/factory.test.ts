/**
 * 存储驱动装配链路的单元测试
 *
 * 覆盖「通道 → 绑定档案 → 驱动实例」的装配逻辑，而不是各驱动的网络行为
 * （驱动本身有 private-url / s3-presign 等独立测试）。
 *
 * 重点锁住注册表改造后的两个分支：档案命中与旧版配置回退。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageChannel } from '@/lib/storage/shared/channels';
import { StorageDriverType } from '@/lib/types/storage';

const settingsMock = vi.hoisted(() => ({
  getStorageSettings: vi.fn(),
  getPrivateStorageSettings: vi.fn(),
}));

const profilesMock = vi.hoisted(() => ({
  ensureStorageProfilesSeeded: vi.fn(async () => {}),
  getChannelBindings: vi.fn(),
  listProfilesFull: vi.fn(),
}));

vi.mock('@/lib/settings/server', () => settingsMock);
vi.mock('./profiles', () => profilesMock);

import {
  createDriverInstance,
  getPrivateStorageDriver,
  getPrivateStorageDriverByType,
  getPublicStorageDriver,
  getStorageDriver,
  getStorageDriverForPlatform,
  resetStorageDriver,
} from './factory';

const NO_BINDINGS = { upload: '', gallery: '', backup: '', video: '' };

const legacySettings = (driver: StorageDriverType) => ({
  driver,
  github: {
    owner: 'o',
    repo: 'r',
    branch: 'main',
    cdnBase: '',
    urlStyle: 'path' as const,
    directory: '',
    token: 't',
  },
  s3: {
    endpoint: 'https://s3.example.com',
    bucket: 'b',
    region: 'auto',
    directory: '',
    publicBase: '',
    accessKey: 'ak',
    secretKey: 'sk',
  },
  local: { uploadDir: 'public/uploads', directory: '' },
  webdav: { url: 'https://dav.example.com', username: 'u', password: 'p', directory: '' },
});

beforeEach(() => {
  resetStorageDriver();
  profilesMock.ensureStorageProfilesSeeded.mockClear();
  profilesMock.getChannelBindings.mockReset();
  profilesMock.listProfilesFull.mockReset();
  settingsMock.getStorageSettings.mockReset();
  settingsMock.getPrivateStorageSettings.mockReset();
  profilesMock.getChannelBindings.mockResolvedValue(NO_BINDINGS);
  profilesMock.listProfilesFull.mockResolvedValue([]);
});

describe('createDriverInstance', () => {
  it('按注册表构造对应驱动，平台名与枚举一致', () => {
    for (const type of Object.values(StorageDriverType)) {
      const driver = createDriverInstance(type, {});
      expect(driver.name.toUpperCase()).toBe(type);
    }
  });
});

describe('getStorageDriver（通道解析）', () => {
  it('绑定的档案存在时，按档案配置构造驱动', async () => {
    profilesMock.getChannelBindings.mockResolvedValue({ ...NO_BINDINGS, upload: 'r2' });
    profilesMock.listProfilesFull.mockResolvedValue([
      { name: 'r2', driver: StorageDriverType.S3, config: { bucket: 'photos' } },
    ]);

    const driver = await getStorageDriver(StorageChannel.UPLOAD);
    expect(driver.name).toBe('s3');
    // 命中档案后不应再读旧版配置
    expect(settingsMock.getStorageSettings).not.toHaveBeenCalled();
  });

  it('同一档案重复取用命中缓存（配置变更需 resetStorageDriver 才生效）', async () => {
    profilesMock.getChannelBindings.mockResolvedValue({ ...NO_BINDINGS, upload: 'r2' });
    profilesMock.listProfilesFull.mockResolvedValue([
      { name: 'r2', driver: StorageDriverType.S3, config: {} },
    ]);

    const first = await getStorageDriver(StorageChannel.UPLOAD);
    const second = await getStorageDriver(StorageChannel.UPLOAD);
    expect(second).toBe(first);
    // 第二次直接命中缓存，不再查档案列表
    expect(profilesMock.listProfilesFull).toHaveBeenCalledTimes(1);

    resetStorageDriver();
    const third = await getStorageDriver(StorageChannel.UPLOAD);
    expect(third).not.toBe(first);
  });

  it('绑定指向不存在的档案时，回退旧版公开配置', async () => {
    profilesMock.getChannelBindings.mockResolvedValue({ ...NO_BINDINGS, upload: 'ghost' });
    profilesMock.listProfilesFull.mockResolvedValue([]);
    settingsMock.getStorageSettings.mockResolvedValue(legacySettings(StorageDriverType.GITHUB));

    const driver = await getStorageDriver(StorageChannel.UPLOAD);
    expect(driver.name).toBe('github');
  });

  it('备份通道未绑定时，回退旧版私有配置', async () => {
    settingsMock.getPrivateStorageSettings.mockResolvedValue(
      legacySettings(StorageDriverType.WEBDAV),
    );

    const driver = await getStorageDriver(StorageChannel.BACKUP);
    expect(driver.name).toBe('webdav');
    // 私有回退不应误读公开配置
    expect(settingsMock.getStorageSettings).not.toHaveBeenCalled();
  });
});

describe('兼容入口', () => {
  it('getPublicStorageDriver 等价于 upload 通道', async () => {
    profilesMock.getChannelBindings.mockResolvedValue({ ...NO_BINDINGS, upload: 'r2' });
    profilesMock.listProfilesFull.mockResolvedValue([
      { name: 'r2', driver: StorageDriverType.S3, config: {} },
    ]);

    const driver = await getPublicStorageDriver();
    expect(driver.name).toBe('s3');
  });

  it('getPrivateStorageDriver 等价于 backup 通道', async () => {
    settingsMock.getPrivateStorageSettings.mockResolvedValue(
      legacySettings(StorageDriverType.LOCAL),
    );

    const driver = await getPrivateStorageDriver();
    expect(driver.name).toBe('local');
  });
});

describe('getStorageDriverForPlatform（历史文件按平台反查）', () => {
  it('档案池里有该平台时，优先选绑定到指定通道的那个', async () => {
    profilesMock.getChannelBindings.mockResolvedValue({ ...NO_BINDINGS, upload: 'r2-a' });
    profilesMock.listProfilesFull.mockResolvedValue([
      { name: 'r2-b', driver: StorageDriverType.S3, config: {} },
      { name: 'r2-a', driver: StorageDriverType.S3, config: {} },
    ]);

    const driver = await getStorageDriverForPlatform(StorageDriverType.S3, 'public');
    expect(driver?.name).toBe('s3');
    // 选中绑定档案后不应回退旧配置
    expect(settingsMock.getStorageSettings).not.toHaveBeenCalled();
  });

  it('档案池无该平台但旧配置同驱动时，回退旧配置', async () => {
    settingsMock.getStorageSettings.mockResolvedValue(legacySettings(StorageDriverType.GITHUB));

    const driver = await getStorageDriverForPlatform(StorageDriverType.GITHUB);
    expect(driver?.name).toBe('github');
  });

  it('档案池与旧配置都不匹配时返回 null', async () => {
    settingsMock.getStorageSettings.mockResolvedValue(legacySettings(StorageDriverType.LOCAL));
    settingsMock.getPrivateStorageSettings.mockResolvedValue(
      legacySettings(StorageDriverType.LOCAL),
    );

    expect(await getStorageDriverForPlatform(StorageDriverType.S3)).toBeNull();
    expect(await getPrivateStorageDriverByType(StorageDriverType.WEBDAV)).toBeNull();
  });
});
