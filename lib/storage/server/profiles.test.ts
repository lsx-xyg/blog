/**
 * 档案校验逻辑的单元测试
 *
 * 只测不依赖数据库的纯函数：必填字段校验与档案名校验。
 * 这些校验的字段来源，改造后由驱动注册表派生（原先是文件内手写常量），
 * 测试同时充当「派生结果没跑偏」的回归锁。
 *
 * DB / 加密 / 设置读写全部 mock：本文件不建立任何连接。
 */
import { describe, expect, it, vi } from 'vitest';
import { StorageDriverType } from '@/lib/types/storage';

vi.mock('@/db', () => ({ db: {} }));
vi.mock('@/db/schema', () => ({ storageProfiles: {} }));
vi.mock('@/lib/crypto/server', () => ({
  encryptIfAvailable: (v: string) => v,
  decryptIfAvailable: (v: string) => v,
}));
vi.mock('@/lib/settings/server', () => ({
  getStorageSettings: vi.fn(),
  getPrivateStorageSettings: vi.fn(),
}));
vi.mock('@/lib/settings/server/store', () => ({ setSetting: vi.fn() }));

import { profileMissingFields, profileNameValid } from './profiles';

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

  it('空串视为缺失（表单未填与填了空格不是一回事，此处只按空值处理）', () => {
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
