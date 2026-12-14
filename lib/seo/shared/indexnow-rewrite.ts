/**
 * IndexNow 密钥文件的 middleware 改写判定（纯函数，便于单测）。
 *
 * 背景：IndexNow 协议要求密钥文件位于站点根目录 `https://{host}/{key}.txt`，
 *  middleware 把形如 `{hex}.txt` 的根路径改写到内部 API 路由。
 *
 * 冲突：站点所有权验证文件（如微信团队下发的验证文件）也是放在根目录的
 *  `{hex}.txt`，若不加白名单，会被 middleware 误改写，导致验证请求打不到
 *  public 下的真实静态文件。这里维护一个「静态验证文件白名单」，命中则放行。
 */

/** 必须直接由 public/ 静态文件 serve 的站点验证文件（文件名，不含前导 /） */
const STATIC_VERIFICATION_FILES = new Set<string>([
  '116292ebd0f81ef0334e0a6f85f03ed9.txt', // 微信站点归属验证
]);

/** 判断根路径文件名是否符合 IndexNow 密钥文件格式（8~128 位十六进制 + .txt） */
function isIndexNowKeyFileName(name: string): boolean {
  return /^[0-9a-f]{8,128}\.txt$/.test(name);
}

/**
 * 该路径是否应改写到 IndexNow API 路由。
 *
 * @param pathname 请求路径（如 `/116292ebd0f81ef0334e0a6f85f03ed9.txt`）
 */
export function shouldRewriteToIndexNow(pathname: string): boolean {
  // 去掉前导 /，只处理根路径单段文件
  const name = pathname.replace(/^\//, '');
  if (STATIC_VERIFICATION_FILES.has(name)) return false;
  return isIndexNowKeyFileName(name);
}
