/**
 * GitHub 驱动的配置校验
 *
 * 这 3 处原本抛裸 Error，路由层只能吞成 500；改 AppError 后应返回 400，
 * 让管理员看到「Token 未设置」而不是笼统的「上传失败」。
 * 文案对运维有直接价值，且不含任何敏感内容。
 */
import { describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCode } from '@/lib/api/server/app-error';

vi.mock('@/lib/env/server', () => ({ getEnv: () => undefined }));

import { GithubStorageDriver } from './github';

/** 无 token 的配置（其余字段给最小值，避免构造期报错） */
const noToken = {
  owner: 'o',
  repo: 'r',
  branch: 'main',
  cdnBase: 'https://raw.githubusercontent.com',
  urlStyle: 'path',
  directory: '',
  token: '',
} as never;

describe('GitHub 驱动凭证缺失', () => {
  it('upload 抛 400 而不是裸 Error', async () => {
    const driver = new GithubStorageDriver(noToken);
    const error = await driver.upload(Buffer.from('x'), 'a.txt', 'text/plain').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect((error as AppError).code).toBe(ErrorCode.BAD_REQUEST);
    expect((error as AppError).message).toContain('GITHUB_STORAGE_TOKEN');
  });

  it('download 抛 400，且提示指向 Token 未设置', async () => {
    const driver = new GithubStorageDriver(noToken);
    const error = await driver.download('a/b.txt').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect((error as AppError).message).toContain('Token');
  });

  it('delete 同样按 400 处理（同为 token 缺失分支）', async () => {
    const driver = new GithubStorageDriver(noToken);
    const error = await driver.delete('a/b.txt').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
  });
});
