/**
 * 存储驱动的配置校验
 *
 * 这些分支原来抛裸 Error，被路由层统一吞成 500；改 AppError 后应返回 400
 * 并保留「未配置 bucket / 未配置 url」这类可操作提示。
 * 文案只讲缺哪一项，不包含 endpoint、凭证等内部值。
 */
import { describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCode } from '@/lib/api/server/app-error';

vi.mock('@/lib/env/server', () => ({ getEnv: () => undefined }));

import { S3StorageDriver } from './s3';
import { WebdavStorageDriver } from './webdav';

/** 未配 bucket 的 S3 档案（其余字段给最小值，避免构造期报错） */
const s3NoBucket = {
  endpoint: 'https://example.r2.cloudflarestorage.com',
  bucket: '',
  region: 'auto',
  publicBase: '',
  directory: '',
  accessKey: 'k',
  secretKey: 's',
} as never;

describe('S3 档案缺 bucket', () => {
  it('upload 抛 400 并提示补全档案', async () => {
    const driver = new S3StorageDriver(s3NoBucket);
    const error = await driver.upload(Buffer.from('x'), 'a.txt', 'text/plain').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect((error as AppError).code).toBe(ErrorCode.BAD_REQUEST);
    expect((error as AppError).message).toContain('bucket');
  });

  it('getPresignedUploadUrl 同样抛 400', async () => {
    const driver = new S3StorageDriver(s3NoBucket);
    const error = await driver.getPresignedUploadUrl({ contentType: 'video/mp4' }).catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
  });

  it('getPresignedDownloadUrl 同样抛 400', async () => {
    const driver = new S3StorageDriver(s3NoBucket);
    const error = await driver.getPresignedDownloadUrl('k/x.mp4').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
  });
});

describe('WebDAV 档案配置不全', () => {
  it('缺服务地址时 upload 抛 400 并指出 url', async () => {
    const driver = new WebdavStorageDriver({
      url: '',
      username: 'u',
      password: 'p',
      directory: '',
    } as never);
    const error = await driver.upload(Buffer.from('x'), 'a.txt', 'text/plain').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect((error as AppError).message).toContain('url');
  });

  it('缺凭证时抛 400 而不是发起匿名请求', async () => {
    const driver = new WebdavStorageDriver({
      url: 'https://dav.example.com/dav/',
      username: '',
      password: '',
      directory: '',
    } as never);
    const error = await driver.upload(Buffer.from('x'), 'a.txt', 'text/plain').catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect((error as AppError).message).toContain('用户名');
  });
});
