/**
 * 存储档案池服务层测试
 *
 * 覆盖三件事：
 * 1. 必填校验与档案名校验（纯函数）
 * 2. 敏感字段「落库加密 / 读出解密 / 视图裁剪为 configured」
 * 3. **双重加密回归**：更新档案时未传明文，旧密文必须先解密再合并，
 *    否则 encryptConfig 会把旧密文再加密一次，凭证永久损坏。
 *    这个 bug 历史上出现过，用测试钉住。
 *
 * DB / 加密 / 设置读写全部 mock：本文件不建立任何连接。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageDriverType } from '@/lib/types/storage';

const dbState = vi.hoisted(() => ({
  /** 每次 select 依次返回的结果（队列） */
  rows: [] as unknown[][],
  inserted: [] as Array<Record<string, unknown>>,
  deleted: 0,
}));

vi.mock('@/db', () => {
  const chain = () => {
    const result = dbState.rows.shift() ?? [];
    const self: Record<string, unknown> = {
      from: () => self,
      where: () => self,
      orderBy: () => Promise.resolve(result),
      limit: () => Promise.resolve(result),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve(result).then(res, rej),
    };
    return self;
  };

  return {
    db: {
      select: () => chain(),
      insert: () => ({
        values: (v: Record<string, unknown>) => ({
          onConflictDoUpdate: async () => {
            dbState.inserted.push(v);
          },
        }),
      }),
      delete: () => ({
        where: async () => {
          dbState.deleted += 1;
        },
      }),
    },
  };
});

vi.mock('@/db/schema', () => ({
  storageProfiles: { name: 'name', createdAt: 'created_at' },
}));
vi.mock('drizzle-orm', () => ({
  eq: () => 'eq',
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
}));
vi.mock('@/lib/crypto/server', () => ({
  encryptIfAvailable: (v: string) => `enc:${v}`,
  decryptIfAvailable: (v: string) => (v.startsWith('enc:') ? v.slice(4) : v),
}));

const settingsMock = vi.hoisted(() => ({
  getStorageSettings: vi.fn(),
  getPrivateStorageSettings: vi.fn(),
}));
const storeMock = vi.hoisted(() => ({ setSetting: vi.fn() }));

vi.mock('@/lib/settings/server', () => settingsMock);
vi.mock('@/lib/settings/server/store', () => storeMock);
// getChannelBindings 内部动态 import 该模块；返回空串表示「DB 未绑定」
vi.mock('@/lib/settings/server/get-config', () => ({ getConfig: async () => '' }));

import {
  deleteProfile,
  ensureStorageProfilesSeeded,
  getChannelBindings,
  listProfileViews,
  listProfilesFull,
  profileMissingFields,
  profileNameValid,
  upsertProfile,
} from './profiles';

const storageSettings = (driver: StorageDriverType) => ({
  driver,
  github: {
    owner: 'o',
    repo: 'r',
    branch: 'main',
    cdnBase: '',
    urlStyle: 'path' as const,
    directory: '',
    token: 'gh-token',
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
  webdav: { url: 'https://dav.example.com', username: 'u', password: 'pw', directory: '' },
});

beforeEach(() => {
  dbState.rows.length = 0;
  dbState.inserted.length = 0;
  dbState.deleted = 0;
  settingsMock.getStorageSettings.mockReset();
  settingsMock.getPrivateStorageSettings.mockReset();
  storeMock.setSetting.mockReset();
});

describe('profileMissingFields', () => {
  it('S3 缺 secretKey 时只报缺失项', () => {
    expect(
      profileMissingFields(StorageDriverType.S3, {
        endpoint: 'https://s3.example.com',
        bucket: 'b',
        accessKey: 'ak',
      }),
    ).toEqual(['secretKey']);
  });

  it('S3 齐备时返回空数组', () => {
    expect(
      profileMissingFields(StorageDriverType.S3, {
        endpoint: 'https://s3.example.com',
        bucket: 'b',
        accessKey: 'ak',
        secretKey: 'sk',
      }),
    ).toEqual([]);
  });

  it('GitHub 的 token 属于必填', () => {
    expect(profileMissingFields(StorageDriverType.GITHUB, { owner: 'o', repo: 'r' })).toEqual([
      'token',
    ]);
  });

  it('空串视为缺失', () => {
    expect(
      profileMissingFields(StorageDriverType.WEBDAV, { url: '', username: 'u', password: 'p' }),
    ).toEqual(['url']);
  });

  it('本地驱动无必填项', () => {
    expect(profileMissingFields(StorageDriverType.LOCAL, {})).toEqual([]);
  });
});

describe('profileNameValid', () => {
  it('接受小写字母数字与中划线', () => {
    expect(profileNameValid('r2')).toBe(true);
    expect(profileNameValid('github-backup')).toBe(true);
  });

  it('拒绝大写、下划线、空格与空串', () => {
    expect(profileNameValid('R2')).toBe(false);
    expect(profileNameValid('my_bucket')).toBe(false);
    expect(profileNameValid('my bucket')).toBe(false);
    expect(profileNameValid('')).toBe(false);
  });

  it('拒绝超过 40 字符的名字', () => {
    expect(profileNameValid('a'.repeat(40))).toBe(true);
    expect(profileNameValid('a'.repeat(41))).toBe(false);
  });
});

/**
 * 播种测试必须放在最前：ensureStorageProfilesSeeded 有模块级 seeded 标志，
 * 一旦被其他用例触发过就不会再走播种分支。
 */
describe('ensureStorageProfilesSeeded', () => {
  it('档案池为空时，把旧公开/私有配置播种成档案并绑定四条通道', async () => {
    // count 查询 → 0（空池），随后两次「查同名档案」→ 都不存在
    dbState.rows.push([{ count: 0 }], [], []);
    settingsMock.getStorageSettings.mockResolvedValue(storageSettings(StorageDriverType.S3));
    settingsMock.getPrivateStorageSettings.mockResolvedValue(storageSettings(StorageDriverType.S3));

    await ensureStorageProfilesSeeded();

    // 公开与私有配置内容相同 → 只播种一个档案，备份复用
    expect(dbState.inserted).toHaveLength(1);
    expect(dbState.inserted[0].name).toBe('s3');
    // 旧配置里的敏感字段落库前加密
    expect((dbState.inserted[0].config as Record<string, unknown>).secretKey).toBe('enc:sk');

    expect(storeMock.setSetting).toHaveBeenCalledWith('storage.binding.upload', 's3');
    expect(storeMock.setSetting).toHaveBeenCalledWith('storage.binding.backup', 's3');
  });
});

describe('listProfilesFull / listProfileViews', () => {
  it('读出时解密敏感字段', async () => {
    dbState.rows.push([
      { name: 'r2', driver: 'S3', config: { bucket: 'b', secretKey: 'enc:sk' }, createdAt: 1 },
    ]);

    const [profile] = await listProfilesFull();
    expect(profile.config).toMatchObject({ bucket: 'b', secretKey: 'sk' });
  });

  it('后台视图把敏感字段裁剪为 configured 布尔，其余转字符串', async () => {
    dbState.rows.push([
      {
        name: 'r2',
        driver: 'S3',
        config: { bucket: 'b', secretKey: 'enc:sk', accessKey: 'enc:' },
        createdAt: 1,
      },
    ]);

    const [view] = await listProfileViews();
    expect(view.config.secretKey).toBe(true);
    expect(view.config.accessKey).toBe(false); // 空串 = 未配置
    expect(view.config.bucket).toBe('b');
  });
});

describe('upsertProfile', () => {
  it('拒绝非法档案名', async () => {
    await expect(
      upsertProfile({ name: 'Bad_Name', driver: StorageDriverType.S3, config: {} }),
    ).rejects.toThrow(/档案名只允许/);
  });

  it('拒绝未知驱动', async () => {
    await expect(upsertProfile({ name: 'r2', driver: 'FTP' as never, config: {} })).rejects.toThrow(
      /不支持的驱动类型/,
    );
  });

  it('新档案的明文敏感字段加密后落库', async () => {
    dbState.rows.push([]); // 不存在同名档案

    await upsertProfile({
      name: 'r2',
      driver: StorageDriverType.S3,
      config: { bucket: 'b', secretKey: 'sk' },
    });

    expect((dbState.inserted[0].config as Record<string, unknown>).secretKey).toBe('enc:sk');
  });

  it('回归：未传明文时保留旧密文，且只加密一次（不允许双重加密）', async () => {
    // 已存在档案，DB 里是密文
    dbState.rows.push([
      { name: 'r2', driver: 'S3', config: { bucket: 'b', secretKey: 'enc:sk' }, createdAt: 1 },
    ]);

    await upsertProfile({
      name: 'r2',
      driver: StorageDriverType.S3,
      // secretKey 传布尔（前端「已配置」形态）→ 应保留旧值
      config: { bucket: 'b2', secretKey: true as unknown as string },
    });

    const saved = dbState.inserted[0].config as Record<string, unknown>;
    expect(saved.secretKey).toBe('enc:sk'); // 不是 enc:enc:sk
    expect(saved.bucket).toBe('b2');
  });

  it('显式传空串会移除该敏感字段', async () => {
    dbState.rows.push([
      { name: 'r2', driver: 'S3', config: { secretKey: 'enc:sk' }, createdAt: 1 },
    ]);

    await upsertProfile({
      name: 'r2',
      driver: StorageDriverType.S3,
      config: { secretKey: '' },
    });

    expect((dbState.inserted[0].config as Record<string, unknown>).secretKey).toBe('');
  });
});

describe('deleteProfile', () => {
  it('被通道绑定时拒绝删除，并提示占用它的通道', async () => {
    storeMock.setSetting.mockResolvedValue(undefined);
    settingsMock.getStorageSettings.mockResolvedValue(storageSettings(StorageDriverType.S3));
    settingsMock.getPrivateStorageSettings.mockResolvedValue(storageSettings(StorageDriverType.S3));

    // getChannelBindings 走 getConfig → 动态 import 的 get-config，这里直接给 env 覆盖
    process.env.STORAGE_BINDING_UPLOAD = 'r2';
    try {
      await expect(deleteProfile('r2')).rejects.toThrow(/仍被通道绑定/);
      expect(dbState.deleted).toBe(0);
    } finally {
      delete process.env.STORAGE_BINDING_UPLOAD;
    }
  });
});

describe('getChannelBindings', () => {
  it('env 覆盖优先于 DB 配置', async () => {
    process.env.STORAGE_BINDING_GALLERY = 'r2';
    try {
      const bindings = await getChannelBindings();
      expect(bindings.gallery).toBe('r2');
    } finally {
      delete process.env.STORAGE_BINDING_GALLERY;
    }
  });
});
