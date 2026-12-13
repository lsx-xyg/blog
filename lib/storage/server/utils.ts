import { randomUUID } from 'crypto';
import { extname } from 'path';
import sharp from 'sharp';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE } from '@/lib/types/storage';

/** 生成存储键：YYYY/MM/uuid.ext
 * 按日期分目录，UUID 文件名避免冲突，保留原扩展名
 */
export function generateKey(originalFilename: string): string {
  const ext = getExtension(originalFilename);
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const uuid = randomUUID().replace(/-/g, '');
  return `${year}/${month}/${uuid}${ext}`;
}

/** 从文件名提取扩展名（包含点，如 .jpg） */
export function getExtension(filename: string): string {
  return extname(filename).toLowerCase();
}

/** 校验图片是否合法（MIME 类型 + 大小） */
export function validateImage(mimeType: string, size: number): { valid: boolean; error?: string } {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return {
      valid: false,
      error: `不支持的图片格式：${mimeType}，仅支持 ${ALLOWED_IMAGE_MIME_TYPES.join(', ')}`,
    };
  }
  if (size > MAX_IMAGE_SIZE) {
    return {
      valid: false,
      error: `图片大小超过限制：${(size / 1024 / 1024).toFixed(2)}MB，最大 ${MAX_IMAGE_SIZE / 1024 / 1024}MB`,
    };
  }
  return { valid: true };
}

/** 从 MIME 类型推断扩展名 */
export function mimeToExt(mimeType: string): string {
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  return map[mimeType] || '';
}

/** sharp 探测到的真实格式 → 允许的 MIME（与 ALLOWED_IMAGE_MIME_TYPES 对齐） */
const DETECTED_FORMAT_TO_MIME: Record<string, string> = {
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

/**
 * 校验图片「真实内容」与声明的 MIME 是否一致（P1 安全加固）。
 *
 * validateImage 只信客户端传来的 Content-Type，攻击者可把任意文件
 * 标成 image/png 绕过。本函数用 sharp 解码嗅探真实格式：
 * - 无法解码（非图片 / 损坏文件）→ 拒绝
 * - 真实格式不在白名单 → 拒绝
 * - 真实格式与声明 MIME 不一致 → 拒绝
 */
export async function validateImageContent(
  buffer: Buffer,
  declaredMimeType: string,
): Promise<{ valid: boolean; error?: string }> {
  let format: string | undefined;
  try {
    format = (await sharp(buffer).metadata()).format;
  } catch {
    return { valid: false, error: '文件内容不是有效的图片' };
  }

  if (!format) {
    return { valid: false, error: '无法识别图片格式' };
  }

  const detectedMime = DETECTED_FORMAT_TO_MIME[format.toLowerCase()];
  if (!detectedMime) {
    return { valid: false, error: `不支持的图片格式：${format}` };
  }

  const normalizedDeclared =
    declaredMimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : declaredMimeType.toLowerCase();
  if (normalizedDeclared !== detectedMime) {
    return {
      valid: false,
      error: `图片真实格式（${detectedMime}）与声明类型（${declaredMimeType}）不一致`,
    };
  }

  return { valid: true };
}
