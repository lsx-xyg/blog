/**
 * 驱动声明注册表的契约测试
 *
 * 锁定三件事：
 * 1. 每个 StorageDriverType 都有一份声明（漏了会在此处和 tsc 双重报错）
 * 2. 由声明派生出的敏感字段 / 必填字段与改造前手写的两份常量**逐项一致**
 *    （这是本次重构「不改变运行时行为」的核心证据）
 * 3. 字段声明自身自洽：key 不重复、select 必带 options
 */
import { describe, expect, it } from 'vitest';
import { STORAGE_DRIVER_VALUES, StorageDriverType } from '@/lib/types/storage';
import {
  STORAGE_DRIVER_META,
  STORAGE_DRIVER_METAS,
  driverRequiredFields,
  driverSecretFields,
} from './drivers';

/** 改造前 profiles.ts 里的手写常量，作为回归基线 */
const EXPECTED_SECRETS: Record<StorageDriverType, string[]> = {
  LOCAL: [],
  GITHUB: ['token'],
  S3: ['accessKey', 'secretKey'],
  WEBDAV: ['password'],
};

const EXPECTED_REQUIRED: Record<StorageDriverType, string[]> = {
  LOCAL: [],
  GITHUB: ['owner', 'repo', 'token'],
  S3: ['endpoint', 'bucket', 'accessKey', 'secretKey'],
  WEBDAV: ['url', 'username', 'password'],
};

describe('STORAGE_DRIVER_META', () => {
  it('覆盖全部驱动枚举', () => {
    expect(Object.keys(STORAGE_DRIVER_META).sort()).toEqual([...STORAGE_DRIVER_VALUES].sort());
  });

  it('每个驱动都有非空的展示名与说明', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      const meta = STORAGE_DRIVER_META[type];
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
    }
  });

  it('字段 key 在同一驱动内不重复', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      const keys = STORAGE_DRIVER_META[type].fields.map((f) => f.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('select 字段必须带非空 options', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      for (const field of STORAGE_DRIVER_META[type].fields) {
        if (field.type === 'select') {
          expect(field.select?.length ?? 0).toBeGreaterThan(0);
        }
      }
    }
  });

  it('password 字段必须是 secret', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      for (const field of STORAGE_DRIVER_META[type].fields) {
        if (field.type === 'password') expect(field.secret).toBe(true);
      }
    }
  });

  it('批量视图与声明一致（后台下拉用）', () => {
    expect(STORAGE_DRIVER_METAS).toHaveLength(STORAGE_DRIVER_VALUES.length);
    for (const item of STORAGE_DRIVER_METAS) {
      expect(item.label).toBe(STORAGE_DRIVER_META[item.type].label);
    }
  });
});

describe('派生字段与改造前常量一致', () => {
  it('敏感字段', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      expect(driverSecretFields(type)).toEqual(EXPECTED_SECRETS[type]);
    }
  });

  it('必填字段', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      expect(driverRequiredFields(type)).toEqual(EXPECTED_REQUIRED[type]);
    }
  });
});
