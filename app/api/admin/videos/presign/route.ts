import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/server';
import { headers } from 'next/headers';
import { isAdminUser } from '@/lib/shared';
import { getStorageDriver } from '@/lib/storage/server';
import { StorageChannel } from '@/lib/storage/shared/channels';
import { getConfig } from '@/lib/settings/server';
import { DEFAULT_MAX_VIDEO_SIZE } from '@/lib/types/video';
import {
  validateVideoUpload,
  presignCodeForDriver,
  presignExpiresForSize,
} from '@/lib/videos/server/validate';
import { apiError, apiErrorFrom } from '@/lib/admin/server';
import { ErrorCode } from '@/lib/api/server/app-error';

export const dynamic = 'force-dynamic';

/**
 * 视频预签名上传
 * POST /api/admin/videos/presign
 * body: { contentType: string; size?: number }
 *
 * 返回（200 + code 业务分支）：
 * - 正常：{ presignedUrl, key, url, driver }
 * - LOCAL：{ code: 'PRESIGN_UNSUPPORTED', driver: 'LOCAL' } → 前端走 multipart 降级
 * - GITHUB/WEBDAV：{ code: 'VIDEO_DRIVER_UNSUPPORTED', driver } → 前端拒绝并提示
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isAdminUser(session.user)) {
    return apiError('未授权', 401);
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      contentType?: string;
      size?: number;
    } | null;
    const contentType = body?.contentType;
    const size = typeof body?.size === 'number' ? body.size : undefined;

    const maxSizeMb = await getConfig('video.maxSizeMb');
    const maxSizeBytes = (maxSizeMb ?? DEFAULT_MAX_VIDEO_SIZE / 1024 / 1024) * 1024 * 1024;

    const check = validateVideoUpload({ mimeType: contentType, size, maxSizeBytes });
    if (!check.ok) {
      return apiError(check.error, 400);
    }
    // validate 通过后 contentType 必为受支持的非空值，收窄类型
    const mime = contentType as string;

    const driver = await getStorageDriver(StorageChannel.VIDEO);

    if (!driver.supportsPresignedUpload) {
      const code = presignCodeForDriver(driver.name);
      return NextResponse.json({
        code,
        driver: driver.name.toUpperCase(),
        error:
          code === 'PRESIGN_UNSUPPORTED'
            ? '当前存储驱动为 LOCAL，不支持预签名直传，将使用普通上传'
            : `当前存储驱动（${driver.name}）不适合视频，请先在存储设置中将「视频相册」绑定到 S3 档案`,
      });
    }

    const result = await driver.getPresignedUploadUrl({
      contentType: mime,
      expiresIn: presignExpiresForSize(size),
    });

    return NextResponse.json({
      presignedUrl: result.presignedUrl,
      key: result.key,
      url: result.url,
      driver: driver.name.toUpperCase(),
      // PUT 直传的 Content-Type 必须与 presign 时一致（前端从这里取，不硬编码）
      contentType: mime,
      // 前端选文件后的实际大小上限（settings 可配），供二次校验
      maxSizeMb,
    });
  } catch (error) {
    return apiErrorFrom(error, '预签名失败', '视频预签名失败：', {
      message: error instanceof Error ? error.message : undefined,
      code: ErrorCode.BAD_REQUEST,
    });
  }
}
