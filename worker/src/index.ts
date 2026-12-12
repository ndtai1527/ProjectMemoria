// ProjectMemoria — Cloudflare Worker ghép khung lên ảnh Locket (KHÔNG AI).
//
// Luồng:
//   chọn khung trong Locket → app gọi generateFilteredImage
//   → module Shadowrocket chuyển body sang Worker này (POST /burn)
//   → Worker tải ảnh chụp + PNG khung, cover-crop vuông 1024×1024, vẽ khung
//   → trả JSON đúng dạng Locket chờ (result.outputUrl = data:image/...)
//
// Không lưu ảnh, mọi thứ trong RAM. Không gọi dịch vụ AI nào.

import { PhotonImage, SamplingFilter, crop, resize, watermark } from "@cf-wasm/photon/workerd";
import { FRAMES } from "./frames";

export interface Env {
  /** Gốc assets (mặc định jsDelivr của repo). */
  ASSET_BASE?: string;
  /** Khoá chung với module (header X-PM-Key). Để trống = không kiểm tra. */
  PM_KEY?: string;
  /** User-Agent khi tải ảnh chụp từ CDN Locket. */
  PHOTO_UA?: string;
  /** KV lưu beacon chẩn đoán từ thiết bị (tuỳ chọn). */
  PM_DIAG?: KVNamespace;
}

const VERSION = "1.0.0";
const MAX_BYTES = 25 * 1024 * 1024;
const PHOTO_KEYS = [
  "imageUrl",
  "image_url",
  "inputUrl",
  "input_url",
  "downloadUrl",
  "download_url",
  "photoUrl",
  "photo_url",
  "url"
];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-PM-Key"
};

function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS }
  });
}

function walkJson(node: unknown, depth: number, visit: (obj: Record<string, unknown>) => void): void {
  if (!node || typeof node !== "object" || depth > 6) return;
  if (Array.isArray(node)) {
    for (const v of node) walkJson(v, depth + 1, visit);
    return;
  }
  visit(node as Record<string, unknown>);
  for (const k in node as Record<string, unknown>) walkJson((node as Record<string, unknown>)[k], depth + 1, visit);
}

const IMAGE_URL = /\.(jpe?g|png|webp|heic)(\?|$)|firebasestorage|googleusercontent|cloudinary|imgix|\.r2\.dev|workers\.dev/i;

/**
 * Lấy ảnh nguồn + id filter từ body request generateFilteredImage.
 * Body thật của Locket có thể bọc nhiều tầng (data/input/result…), nên quét đệ quy:
 *   - ảnh: giá trị https:// dưới các khoá quen thuộc (ưu tiên URL giống ảnh);
 *   - filter: bất kỳ chuỗi nào trùng id trong FRAMES (kể cả trường `prompt`).
 */
function extract(raw: string): { photoUrl: string; filterId: string } {
  let photoUrl = "";
  let filterId = "";
  let root: unknown = null;
  try {
    root = JSON.parse(raw);
  } catch (_) {
    root = null;
  }

  if (root && typeof root === "object") {
    const urls: string[] = [];
    walkJson(root, 0, (o) => {
      for (const k of PHOTO_KEYS) {
        const v = o[k];
        if (typeof v === "string" && /^https?:\/\//i.test(v)) urls.push(v);
      }
      if (!filterId) {
        for (const k in o) {
          const v = o[k];
          if (typeof v === "string" && Object.prototype.hasOwnProperty.call(FRAMES, v)) {
            filterId = v;
            break;
          }
        }
      }
    });
    photoUrl = urls.find((u) => IMAGE_URL.test(u)) || urls[0] || "";
  }

  if (!photoUrl) {
    const m = raw.match(/https?:\/\/[^\s"'<>\\)]+/i);
    if (m) photoUrl = m[0].replace(/\\u0026/g, "&").replace(/\\\//g, "/").replace(/\\/g, "");
  }
  if (!filterId) {
    const fallback = Object.keys(FRAMES).find((id) => raw.indexOf(id) !== -1);
    if (fallback) filterId = fallback;
  }
  return { photoUrl, filterId };
}

/* jsDelivr đôi khi trả 429 -> thử lại rồi fallback sang raw GitHub. */
function fallbackUrl(url: string): string {
  const m = url.match(/^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^@]+)@([^/]+)\/(.+)$/);
  if (!m) return "";
  return "https://raw.githubusercontent.com/" + m[1] + "/" + m[2] + "/" + m[3] + "/" + m[4];
}

async function fetchOnce(url: string, env: Env): Promise<Uint8Array> {
  const r = await fetch(url, {
    headers: {
      "User-Agent": env.PHOTO_UA || "Locket/3938",
      Accept: "image/*,*/*"
    },
    cf: { cacheTtl: 86400, cacheEverything: true }
  } as RequestInit);
  if (!r.ok) throw new Error("fetch " + r.status + " " + url.slice(0, 120));
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error("ảnh quá lớn: " + buf.byteLength);
  return new Uint8Array(buf);
}

async function fetchBytes(url: string, env: Env): Promise<Uint8Array> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fetchOnce(url, env);
    } catch (e) {
      lastErr = e;
      await new Promise((res) => setTimeout(res, 250));
    }
  }
  const alt = fallbackUrl(url);
  if (alt) {
    try {
      return await fetchOnce(alt, env);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

/** Cover-crop vuông 1024×1024. */
function square(img: PhotonImage): PhotonImage {
  const w = img.get_width();
  const h = img.get_height();
  const side = Math.min(w, h);
  const x = Math.floor((w - side) / 2);
  const y = Math.floor((h - side) / 2);
  const cropped = crop(img, x, y, x + side, y + side);
  try { img.free(); } catch (_) {}
  if (side === 1024) return cropped;
  const out = resize(cropped, 1024, 1024, SamplingFilter.Lanczos3);
  try { cropped.free(); } catch (_) {}
  return out;
}

/** Uint8Array → base64, chia lô để không tràn stack. */
function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[]);
  }
  return btoa(bin);
}

/**
 * Ghép khung lên ảnh, trả JPEG (nhỏ hơn PNG nhiều → data URL gửi về app gọn).
 * Mọi thứ trong RAM, không lưu.
 */
function burn(photoBytes: Uint8Array, frameBytes: Uint8Array): { bytes: Uint8Array; mime: string } {
  const sq = square(PhotonImage.new_from_byteslice(photoBytes));
  let frame = PhotonImage.new_from_byteslice(frameBytes);
  try {
    if (frame.get_width() !== 1024 || frame.get_height() !== 1024) {
      const r = resize(frame, 1024, 1024, SamplingFilter.Lanczos3);
      try { frame.free(); } catch (_) {}
      frame = r;
    }
    watermark(sq, frame, BigInt(0), BigInt(0));
    return { bytes: sq.get_bytes_jpeg(92), mime: "image/jpeg" };
  } finally {
    try { frame.free(); } catch (_) {}
    try { sq.free(); } catch (_) {}
  }
}

/*
 * Locket đọc ảnh ở result.outputUrl. Trước đây data URL bị lặp ở 15 vị trí
 * (response phình 7.5×: 3.08 MB với ảnh 205 KB, ảnh chụp thật còn lớn hơn):
 * Shadowrocket không nhận nổi body cỡ đó nên request có thể treo, không trả
 * callback. Giữ nguyên cấu trúc đã chạy được (result + result.data + data),
 * chỉ bỏ các alias URL trùng: 3 bản ≈ 615 KB thay vì 15.
 */
function locketShape(dataUrl: string): unknown {
  const inner = { outputUrl: dataUrl, status: 200 };
  return {
    ok: true,
    width: 1024,
    height: 1024,
    result: {
      outputUrl: dataUrl,
      status: 200,
      is_locked: false,
      is_gold: true,
      is_premium: true,
      requires_gold: false,
      requires_subscription: false,
      is_subscribed: true,
      unlocked: true,
      data: inner
    },
    data: inner
  };
}

/* ------------------------- Beacon chẩn đoán thiết bị -------------------------
 * Module Shadowrocket gọi GET /diag?e=<event>&... Sau đó /diag/list cho biết
 * thiết bị có thật sự nhận & vá Remote Config hay không.
 * -------------------------------------------------------------------------- */

const DIAG_TTL = 7 * 24 * 3600;

function diagAuthorized(req: Request, env: Env): boolean {
  const expectedKey = (env.PM_KEY || "").trim();
  if (!expectedKey) return true;
  return (req.headers.get("x-pm-key") || "").trim() === expectedKey;
}

async function diagWrite(req: Request, env: Env, url: URL): Promise<Response> {
  if (!env.PM_DIAG) return json({ error: "diag_disabled" }, 503);
  if (!diagAuthorized(req, env)) return json({ error: "unauthorized" }, 401);

  const data: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    data[key] = String(value).slice(0, 300);
  });
  data.t = new Date().toISOString();
  data.country = String((req as unknown as { cf?: { country?: string } }).cf?.country || "");
  data.ua = (req.headers.get("user-agent") || "").slice(0, 120);

  const ts = String(Date.now()).padStart(13, "0");
  const key = "e:" + ts + ":" + crypto.randomUUID().slice(0, 8);
  await env.PM_DIAG.put(key, JSON.stringify(data), { expirationTtl: DIAG_TTL });
  return json({ ok: true });
}

async function diagList(req: Request, env: Env): Promise<Response> {
  if (!env.PM_DIAG) return json({ error: "diag_disabled" }, 503);
  if (!diagAuthorized(req, env)) return json({ error: "unauthorized" }, 401);

  /*
   * Khoá có dạng "e:<ts 13 chữ số>:<uuid>" nên thứ tự lexicographic = thứ tự
   * thời gian. KV không có `reverse`, nên lấy lô lớn nhất rồi cắt lấy đuôi
   * (mới nhất) — nếu không, khi KV đã đầy thì chỉ thấy beacon cũ.
   */
  const listed = await env.PM_DIAG.list({ prefix: "e:", limit: 1000 });
  const items = await Promise.all(
    listed.keys.slice(-100).map(async (k) => {
      const raw = await env.PM_DIAG!.get(k.name);
      try {
        return JSON.parse(raw || "{}");
      } catch {
        return { key: k.name };
      }
    })
  );
  items.sort((a, b) => String(b.t).localeCompare(String(a.t)));
  return json({ ok: true, count: items.length, items });
}

async function diagClear(req: Request, env: Env): Promise<Response> {
  if (!env.PM_DIAG) return json({ error: "diag_disabled" }, 503);
  if (!diagAuthorized(req, env)) return json({ error: "unauthorized" }, 401);

  let removed = 0;
  for (let round = 0; round < 20; round++) {
    const listed = await env.PM_DIAG.list({ prefix: "e:", limit: 1000 });
    if (!listed.keys.length) break;
    await Promise.all(listed.keys.map((k) => env.PM_DIAG!.delete(k.name)));
    removed += listed.keys.length;
    if (listed.keys.length < 1000) break;
  }
  return json({ ok: true, removed });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === "/health" || url.pathname === "/") {
      return json({
        ok: true,
        service: "projectmemoria-frame",
        version: VERSION,
        frames: Object.keys(FRAMES).length,
        diag: !!env.PM_DIAG
      });
    }

    if (url.pathname === "/frames") return json({ ok: true, frames: FRAMES });
    if (url.pathname === "/diag") return diagWrite(req, env, url);
    if (url.pathname === "/diag/list") return diagList(req, env);
    if (url.pathname === "/diag/clear") return diagClear(req, env);

    if (url.pathname !== "/burn") return json({ error: "not_found" }, 404);
    if (req.method !== "POST" && req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

    const expectedKey = (env.PM_KEY || "").trim();
    if (expectedKey && (req.headers.get("x-pm-key") || "").trim() !== expectedKey) {
      return json({ error: "unauthorized" }, 401);
    }

    let photoUrl = "";
    let filterId = "";
    let preview = false;
    if (req.method === "GET") {
      /* GET /burn?f=<id>&u=<photoUrl> — xem trước trực tiếp (không qua app). */
      photoUrl = url.searchParams.get("u") || url.searchParams.get("url") || "";
      filterId = url.searchParams.get("f") || url.searchParams.get("filter") || "";
      preview = true;
    } else {
      const raw = await req.text();
      const got = extract(raw);
      photoUrl = got.photoUrl;
      filterId = got.filterId;
    }
    if (!photoUrl) return json({ error: "no_photo_url" }, 400);

    const rel = FRAMES[filterId];
    if (!rel) return json({ error: "unknown_filter", filter: filterId || "" }, 404);

    const assetBase = (env.ASSET_BASE || "").replace(/\/+$/, "");
    if (!/^https:\/\//.test(assetBase)) return json({ error: "bad_ASSET_BASE" }, 500);
    const frameUrl = assetBase + "/" + rel.replace(/^\/+/, "");

    try {
      const [photoBytes, frameBytes] = await Promise.all([fetchBytes(photoUrl, env), fetchBytes(frameUrl, env)]);
      const { bytes, mime } = burn(photoBytes, frameBytes);
      if (preview) {
        return new Response(bytes, {
          status: 200,
          headers: { "Content-Type": mime, "Cache-Control": "no-store", ...CORS }
        });
      }
      const b64 = bytesToBase64(bytes);
      return json(locketShape("data:" + mime + ";base64," + b64));
    } catch (e) {
      return json({ error: "burn_failed", message: String((e && (e as Error).message) || e).slice(0, 200) }, 500);
    }
  }
};
