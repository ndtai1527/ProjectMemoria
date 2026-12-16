/* =========================================================================
 * ProjectMemoria DNS + MITM — hằng số dùng chung.
 *
 * Chỉ những host dưới đây bị DoH trỏ về server MITM; mọi domain khác được
 * forward nguyên vẹn lên Cloudflare/Google DoH như bình thường.
 * ========================================================================= */

/** Host trả về IP của server MITM (và được cấp cert trong leaf cert). */
export const HIJACK_HOSTS = [
  'api.revenuecat.com',
  'firebaseremoteconfig.googleapis.com',
  'api.locketcamera.com',
  'us-central1-locket-4252a.cloudfunctions.net'
];

/** Host bị chặn (NXDOMAIN): realtime RC sẽ rơi về fetch thường; Sentry hết gửi. */
export const BLOCK_HOSTS = [
  'firebaseremoteconfigrealtime.googleapis.com',
  'sentry.io'
];

/** Chặn cả subdomain của các host này (vd abc.sentry.io). */
export const BLOCK_SUFFIXES = [
  '.sentry.io'
];

/**
 * Host cần chạy engine ở pha response (vá JSON).
 * cloudfunctions (generateFilteredImage) chỉ cần chạy pha request (mock/Worker),
 * response của Locket trả về giữ nguyên như module Shadowrocket.
 */
export const RESPONSE_PATCH_HOSTS = [
  'api.revenuecat.com',
  'firebaseremoteconfig.googleapis.com',
  'api.locketcamera.com'
];

export const HIJACK_SET = new Set(HIJACK_HOSTS);
export const BLOCK_SET = new Set(BLOCK_HOSTS);
export const RESPONSE_PATCH_SET = new Set(RESPONSE_PATCH_HOSTS);

/** Trả true nếu host (không kèm port) bị chặn. */
export function isBlockedHost(host) {
  const h = String(host || '').toLowerCase();
  if (BLOCK_SET.has(h)) return true;
  for (const s of BLOCK_SUFFIXES) {
    if (h.endsWith(s)) return true;
  }
  return false;
}

/** Bỏ port khỏi Host header: "api.revenuecat.com:443" -> "api.revenuecat.com". */
export function normalizeHost(host) {
  return String(host || '').trim().toLowerCase().replace(/:\d+$/, '');
}
