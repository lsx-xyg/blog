/**
 * 驱动注册表（声明 + 构造器绑定）的契约测试
 *
 * 锁住「枚举 → 定义 → 实例」这条链路：新增驱动时只要漏了任何一环，
 * 这里会失败，而不是等到后台点「测试连通性」才暴露。
 */
import { describe, expect, it } from 'vitest';
import { STORAGE_DRIVER_VALUES, StorageDriverType } from '@/lib/types/storage';
import { DRIVER_REGISTRY, getDriverDefinition } from './registry';

describe('DRIVER_REGISTRY', () => {
  it('覆盖全部驱动枚举', () => {
    expect(Object.keys(DRIVER_REGISTRY).sort()).toEqual([...STORAGE_DRIVER_VALUES].sort());
  });

  it('每个驱动的 create 返回实例，且声明与实际能力一致', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      const definition = getDriverDefinition(type);
      const driver = definition.create({});

      // 实例自报的平台名应与枚举一致（历史代码用 name.toUpperCase() 反推平台）
      expect(driver.name.toUpperCase()).toBe(type);
      // 声明的直传能力必须与实例真实能力一致，避免前端提示与实际分叉
      expect(driver.supportsPresignedUpload).toBe(definition.supportsPresignedUpload);
    }
  });

  it('legacySettingsKey 只指向驱动子配置（不含 driver 本身）', () => {
    for (const type of STORAGE_DRIVER_VALUES) {
      const key = getDriverDefinition(type).legacySettingsKey;
      expect(key).not.toBe('driver');
      expect(key).toBe(type.toLowerCase());
    }
  });

  it('未知驱动取值直接抛错，而不是静默回退到本地', () => {
    expect(() => getDriverDefinition('FTP' as StorageDriverType)).toThrow();
  });
});
