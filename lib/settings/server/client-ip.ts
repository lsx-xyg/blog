/**
 * 从请求头提取真实客户端 IP（纯函数，无外部依赖，可独立单测）。
 *
 * 反向代理链路中 X-Forwarded-For 最左侧为原始客户端；无该头时退回 X-Real-IP。
 */
export function extractClientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || null;
  }
  return headers.get('x-real-ip')?.trim() || null;
}
