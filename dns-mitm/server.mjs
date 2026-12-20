#!/usr/bin/env node
/* =========================================================================
 * ProjectMemoria DNS + MITM server (1 tiến trình Node, không cần Nginx).
 *
 * Cổng 443 làm 2 việc, phân biệt bằng SNI/Host:
 *
 *   1. DoH domain của bạn (vd dns.example.com):
 *        - GET/POST /dns-query            -> DNS over HTTPS (RFC 8484)
 *        - GET /projectmemoria.mobileconfig -> tải profile iOS (CA + DoH URL)
 *        - GET /                          -> trang kiểm tra
 *      TLS dùng cert Let's Encrypt của domain (certbot).
 *
 *   2. Các host Locket (api.revenuecat.com, firebaseremoteconfig.googleapis.com,
 *      api.locketcamera.com, us-central1-locket-4252a.cloudfunctions.net):
 *        - TLS do leaf cert ký bằng Root CA của ProjectMemoria
 *        - Chạy engine dist/ProjectMemoria.js để vá RevenueCat + Remote Config
 *          (Gold, video 60s, camera_filter_config, Photobooth, khung, caption...)
 *      TLS upstream xác thực cert thật của host.
 *
 * Cấu hình: biến môi trường hoặc file dns-mitm/.env (xem .env.example).
 * ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import https from 'node:https';
import http from 'node:http';
import http2 from 'node:http2';
import dgram from 'node:dgram';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import {
  HIJACK_HOSTS,
  HIJACK_SET,
  RESPONSE_PATCH_SET,
  normalizeHost
} from './constants.mjs';
import { createResolver } from './dns.mjs';
import { createEngine, directPayload, isMockResponse } from './engine.mjs';
import { buildProfile } from './profile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* ------------------------------- .env ------------------------------- */

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 1) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadDotEnv(path.join(__dirname, '.env'));

const fail = (msg) => { console.error('✖ ' + msg); process.exit(1); };
const log = (...a) => console.log(new Date().toISOString(), ...a);
const verbose = /^(1|true|yes|on)$/i.test(String(process.env.VERBOSE || ''));
const vlog = (...a) => { if (verbose) log(...a); };

/* ------------------------------ config ------------------------------ */

function normalizeDomain(v) {
  const d = String(v || '').trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '');
  if (!d || /[\s/<>"']/.test(d)) fail('DOMAIN không hợp lệ (vd dns.example.com)');
  return d;
}

const domain = normalizeDomain(process.env.DOMAIN);
const publicIp = String(process.env.PUBLIC_IP || '').trim();
if (!publicIp) fail('Thiếu PUBLIC_IP (IPv4 công cộng của VPS, hoặc IP ZeroTier của box) trong .env');
const port = Number(process.env.PORT || 443);
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const caCertPath = process.env.CA_CERT || path.join(dataDir, 'ca.crt');
const leafCertPath = process.env.LEAF_CERT || path.join(dataDir, 'mitm.crt');
const leafKeyPath = process.env.LEAF_KEY || path.join(dataDir, 'mitm.key');
const dohCertPath = process.env.DOH_CERT || `/etc/letsencrypt/live/${domain}/fullchain.pem`;
const dohKeyPath = process.env.DOH_KEY || `/etc/letsencrypt/live/${domain}/privkey.pem`;
const enginePath = path.resolve(process.env.ENGINE_PATH || path.join(__dirname, '../dist/ProjectMemoria.js'));
const upstreams = String(process.env.UPSTREAM_DOH || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
/* Chế độ Android box + ZeroTier:
 * - PROFILE_CA_ONLY=1: profile chỉ chứa Root CA (DNS do ZeroTier trỏ về box)
 * - DNS_UDP_PORT=5353: bật DNS server UDP (root iptables redirect 53 -> 5353)
 * - PROFILE_HTTP_PORT=8080: phục vụ profile qua HTTP để cài trước khi tin cậy CA */
const profileCaOnly = /^(1|true|yes|on)$/i.test(String(process.env.PROFILE_CA_ONLY || ''));
const dnsUdpPort = Number(process.env.DNS_UDP_PORT || 0);
const profileHttpPort = Number(process.env.PROFILE_HTTP_PORT || 0);

for (const [label, p] of [
  ['CA cert', caCertPath],
  ['Leaf cert', leafCertPath],
  ['Leaf key', leafKeyPath],
  ['DoH cert', dohCertPath],
  ['DoH key', dohKeyPath],
  ['Engine', enginePath]
]) {
  if (!fs.existsSync(p)) {
    fail(`Thiếu ${label}: ${p}\n  Chạy setup: node setup.mjs --domain ${domain}\n  Và cấp cert HTTPS (certbot) hoặc trỏ DOH_CERT/DOH_KEY vào data/mitm.crt + data/mitm.key (Android box)`);
  }
}

/* ------------------------------ TLS ------------------------------ */

const mitmCert = fs.readFileSync(leafCertPath);
const mitmKey = fs.readFileSync(leafKeyPath);
const mitmContext = tls.createSecureContext({ key: mitmKey, cert: mitmCert });

let dohState = null;

function loadDohState() {
  const key = fs.readFileSync(dohKeyPath);
  const cert = fs.readFileSync(dohCertPath);
  const mtime = Math.max(
    fs.statSync(dohCertPath).mtimeMs,
    fs.statSync(dohKeyPath).mtimeMs
  );
  dohState = {
    key,
    cert,
    mtime,
    ctx: tls.createSecureContext({ key, cert }),
    checkedAt: Date.now()
  };
  return dohState;
}

function refreshDohState() {
  if (!dohState) return loadDohState();
  /* Kiểm tra cert mới (certbot renew) tối đa mỗi 30s. */
  if (Date.now() - dohState.checkedAt < 30000) return dohState;
  try {
    const mtime = Math.max(
      fs.statSync(dohCertPath).mtimeMs,
      fs.statSync(dohKeyPath).mtimeMs
    );
    dohState.checkedAt = Date.now();
    if (mtime !== dohState.mtime) {
      log('Phát hiện cert DoH thay đổi, nạp lại:', dohCertPath);
      loadDohState();
    }
  } catch (e) {
    log('Không đọc lại được cert DoH:', String(e.message || e));
  }
  return dohState;
}

const initialDoh = loadDohState();

function onSni(servername, cb) {
  const name = normalizeHost(servername);
  try {
    if (name === domain) {
      const st = refreshDohState();
      return cb(null, st.ctx);
    }
    if (HIJACK_SET.has(name)) return cb(null, mitmContext);
    return cb(new Error('SNI không được hỗ trợ: ' + name));
  } catch (e) {
    return cb(e);
  }
}

/* ------------------------------ engine ------------------------------ */

const resolver = createResolver({ publicIp, upstreams });
const engine = createEngine(enginePath);

/* --------------------------- HTTP helpers --------------------------- */

const MAX_REQUEST_BODY = 128 * 1024 * 1024; // 128 MB (video 60s)
const HOP_REQUEST = new Set([
  'connection', 'proxy-connection', 'keep-alive', 'transfer-encoding',
  'upgrade', 'te', 'trailer'
]);
const HOP_RESPONSE = new Set([
  'connection', 'proxy-connection', 'keep-alive', 'transfer-encoding', 'upgrade'
]);

async function readAll(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('request body quá lớn (>' + limit + ' bytes)');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function payloadBodyToBuffer(p) {
  if (p && p.bodyBytes !== undefined && p.bodyBytes !== null) {
    try {
      return Buffer.from(p.bodyBytes);
    } catch (e) {
      try {
        return Buffer.from(new Uint8Array(p.bodyBytes));
      } catch (e2) {
        return Buffer.alloc(0);
      }
    }
  }
  if (p && p.body !== undefined && p.body !== null) {
    return Buffer.from(String(p.body), 'utf8');
  }
  return Buffer.alloc(0);
}

function sanitizeResponseHeaders(h, { stripEncoding = false } = {}) {
  const out = {};
  if (!h || typeof h !== 'object') return out;
  for (const [k, v] of Object.entries(h)) {
    const lk = String(k).toLowerCase();
    if (HOP_RESPONSE.has(lk) || lk === 'content-length' || lk === 'alt-svc') continue;
    if (stripEncoding && lk === 'content-encoding') continue;
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

function sendBuffer(res, status, headers, body, method) {
  const code = Number(status) || 200;
  const h = sanitizeResponseHeaders(headers);
  if (!h['Content-Type'] && !h['content-type']) h['Content-Type'] = 'application/octet-stream';
  const noBody = method === 'HEAD' || code === 204 || code === 304 || (code >= 100 && code < 200);
  const buf = noBody ? Buffer.alloc(0) : body;
  h['Content-Length'] = String(noBody && code !== 304 && code !== 204 ? (body ? body.length : 0) : buf.length);
  res.writeHead(code, h);
  res.end(buf);
}

function decodeBody(buf, contentEncoding) {
  const enc = String(contentEncoding || '').toLowerCase().trim();
  if (!enc || enc === 'identity') return { body: buf, decoded: true };
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return { body: zlib.gunzipSync(buf), decoded: true };
    if (enc === 'br') return { body: zlib.brotliDecompressSync(buf), decoded: true };
    if (enc === 'deflate') return { body: zlib.inflateSync(buf), decoded: true };
  } catch (e) {}
  return { body: buf, decoded: false };
}

function looksText(headers, url, buf) {
  const ct = String((headers && headers['content-type']) || '').toLowerCase();
  if (/json|text|javascript|xml|html|x-www-form-urlencoded/.test(ct)) return true;
  if (url.includes('generateFilteredImage')) return true;
  if (!buf || !buf.length) return false;
  if (ct === '' || /octet-stream/.test(ct)) {
    const sample = buf.subarray(0, Math.min(buf.length, 512));
    if (sample.includes(0)) return false;
    const s = sample.toString('latin1').trimStart();
    if (s.startsWith('{') || s.startsWith('[')) return true;
  }
  return false;
}

function forwardUpstream({ host, req, reqHeaders, bodyBuf }) {
  return new Promise((resolve, reject) => {
    const headers = {};
    for (const [k, v] of Object.entries(reqHeaders || {})) {
      const lk = String(k).toLowerCase();
      /* Bỏ pseudo-header HTTP/2 (:path, :authority...) — không gửi được qua HTTP/1.1. */
      if (lk.startsWith(':')) continue;
      if (HOP_REQUEST.has(lk)) continue;
      if (lk === 'host' || lk === 'accept-encoding' || lk === 'expect') continue;
      if (v === undefined) continue;
      headers[lk] = v;
    }
    headers.host = host;
    headers['accept-encoding'] = 'identity';

    const upReq = https.request({
      host,
      port: 443,
      servername: host,
      method: req.method,
      path: req.url,
      headers,
      timeout: 45000
    }, (upRes) => {
      const chunks = [];
      upRes.on('data', (c) => chunks.push(c));
      upRes.on('end', () => {
        resolve({
          status: upRes.statusCode || 502,
          headers: upRes.headers || {},
          body: Buffer.concat(chunks)
        });
      });
      upRes.on('error', reject);
    });
    upReq.on('timeout', () => upReq.destroy(new Error('upstream timeout')));
    upReq.on('error', reject);
    if (bodyBuf && bodyBuf.length) upReq.write(bodyBuf);
    upReq.end();
  });
}

/* ------------------------------ MITM ------------------------------ */

async function handleMitm(req, res, host) {
  const url = `https://${host}${req.url}`;
  const pathname = String(req.url || '/').split('?')[0];
  let mock = false;
  let patched = false;
  let finalStatus = 502;

  try {
    const bodyBuf = await readAll(req, MAX_REQUEST_BODY);
    /* Chuẩn hoá header: HTTP/2 dùng :authority/:path, HTTP/1.1 dùng host.
     * Engine chỉ cần dạng HTTP/1.1 nên bỏ pseudo-header và thêm host. */
    const reqHeaders = {};
    for (const [k, v] of Object.entries(req.headers || {})) {
      if (String(k).startsWith(':')) continue;
      reqHeaders[k] = v;
    }
    if (!reqHeaders.host) reqHeaders.host = host;

    /* Engine pha request: bỏ header cache/encoding + mock generateFilteredImage,
     * changeProfileInfo (không cần truyền body lớn vào engine). */
    const engineNeedsBody = url.includes('generateFilteredImage');
    const engineReqPayload = await engine.run({
      request: {
        url,
        method: req.method,
        headers: reqHeaders,
        body: engineNeedsBody ? bodyBuf.toString('utf8') : ''
      }
    });

    if (isMockResponse(engineReqPayload)) {
      const p = directPayload(engineReqPayload);
      const outBody = payloadBodyToBuffer(p);
      const outStatus = Number(p.status || 200) || 200;
      const outHeaders = sanitizeResponseHeaders(p.headers || {
        'Content-Type': 'application/json; charset=utf-8'
      }, { stripEncoding: true });
      mock = true;
      finalStatus = outStatus;
      sendBuffer(res, outStatus, outHeaders, outBody, req.method);
      log(`${host} ${req.method} ${pathname} -> ${outStatus} [mock]`);
      return;
    }

    const forwardReqHeaders = (engineReqPayload && engineReqPayload.headers) || reqHeaders;

    let up;
    try {
      up = await forwardUpstream({
        host,
        req,
        reqHeaders: forwardReqHeaders,
        bodyBuf
      });
    } catch (e) {
      finalStatus = 502;
      log(`${host} ${req.method} ${pathname} -> 502 upstream lỗi: ${String((e && e.message) || e)}`);
      sendBuffer(res, 502, { 'Content-Type': 'application/json; charset=utf-8' }, Buffer.from(JSON.stringify({
        error: 'upstream_error',
        message: String((e && e.message) || e)
      })), req.method);
      return;
    }

    const dec = decodeBody(up.body, up.headers['content-encoding']);
    let body = dec.body;
    let status = up.status;
    let headers = { ...up.headers };
    if (dec.decoded) delete headers['content-encoding'];

    const shouldPatch = RESPONSE_PATCH_SET.has(host) && dec.decoded &&
      looksText(headers, url, body);

    if (shouldPatch) {
      const engineResPayload = await engine.run({
        response: {
          url,
          status: up.status,
          headers: { ...up.headers },
          body: body.toString('utf8')
        }
      });
      const p = directPayload(engineResPayload);
      const hasKeys = engineResPayload && typeof engineResPayload === 'object' &&
        Object.keys(engineResPayload).length > 0;
      if (hasKeys) {
        if (p.status !== undefined) status = Number(p.status) || up.status;
        if (p.headers && typeof p.headers === 'object') {
          headers = { ...p.headers };
          delete headers['content-encoding'];
          delete headers['Content-Encoding'];
        }
        if (p.bodyBytes !== undefined && p.bodyBytes !== null) {
          body = payloadBodyToBuffer({ bodyBytes: p.bodyBytes });
        } else if (p.body !== undefined && p.body !== null) {
          body = Buffer.from(String(p.body), 'utf8');
        }
        if (p.status !== undefined || p.headers !== undefined) patched = true;
      }
    }

    finalStatus = Number(status) || 200;
    sendBuffer(res, finalStatus, headers, body, req.method);
    log(`${host} ${req.method} ${pathname} -> ${finalStatus}${patched ? ' [patched]' : ''}`);
  } catch (e) {
    const msg = String((e && e.message) || e);
    log(`${host} ${req.method} ${pathname} -> lỗi: ${msg}`);
    if (!res.headersSent) {
      finalStatus = 502;
      sendBuffer(res, 502, { 'Content-Type': 'application/json; charset=utf-8' }, Buffer.from(JSON.stringify({
        error: 'mitm_error',
        message: msg
      })), req.method);
    } else {
      try { res.end(); } catch (e2) {}
    }
  }
}

/* ------------------------------ DoH host ------------------------------ */

function serveProfile(res) {
  const caPem = fs.readFileSync(caCertPath, 'utf8');
  const xml = buildProfile({ domain, caCertPem: caPem, includeDoh: !profileCaOnly });
  const buf = Buffer.from(xml, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'application/x-apple-aspen-config',
    'Content-Disposition': 'attachment; filename="ProjectMemoria.mobileconfig"',
    'Cache-Control': 'no-store',
    'Content-Length': String(buf.length)
  });
  res.end(buf);
}

function serveHome(res) {
  const dnsLine = profileCaOnly
    ? `<p>DNS: ZeroTier Custom DNS → <code>${publicIp}</code> (UDP 53)</p>`
    : `<p>DoH: <code>https://${domain}/dns-query</code></p>`;
  const html = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ProjectMemoria DNS</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.5}
a.btn{display:inline-block;padding:12px 18px;border-radius:10px;background:#111;color:#fff;text-decoration:none;font-weight:600}
code{background:#f2f2f2;padding:2px 5px;border-radius:4px}</style></head>
<body>
<h1>ProjectMemoria DNS đang chạy ✅</h1>
${dnsLine}
<p><a class="btn" href="/projectmemoria.mobileconfig">Tải profile iOS (.mobileconfig)</a></p>
<ol>
<li>Mở link trên bằng Safari trên iPhone → Cho phép → Cài đặt → Cài đặt chung → VPN &amp; Quản lý thiết bị → cài profile.</li>
<li>Bật tin cậy Root CA: Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng chỉ → bật <b>ProjectMemoria Root CA</b>.</li>
<li>Mở Locket. Chỉ dùng cá nhân.</li>
</ol>
</body></html>`;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(html))
  });
  res.end(html);
}

async function handleRequest(req, res) {
  /* HTTP/1.1 gửi Host, HTTP/2 gửi :authority. */
  const host = normalizeHost((req.headers && (req.headers.host || req.headers[':authority'])) || '');
  if (!host) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('missing host');
    return;
  }

  if (host === domain) {
    const pathname = String(req.url || '/').split('?')[0];
    if (pathname === '/dns-query' || pathname === '/dns-query/') {
      await resolver.handleRequest(req, res);
      return;
    }
    if (req.method === 'GET' && (pathname === '/projectmemoria.mobileconfig' ||
        pathname === '/profile.mobileconfig' || pathname === '/profile')) {
      serveProfile(res);
      return;
    }
    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      serveHome(res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }

  if (HIJACK_SET.has(host)) {
    await handleMitm(req, res, host);
    return;
  }

  res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('misdirected request');
}

/* ------------------------------ server ------------------------------ */

/* HTTP/2 + HTTP/1.1 trên cùng cổng 443:
 * - DoH của iOS dùng HTTP/2 (RFC 8484 khuyến nghị), nên phải bật h2.
 * - allowHTTP1: true để Locket/engine và các client HTTP/1.1 cũ vẫn chạy. */
const server = http2.createSecureServer({
  key: initialDoh.key,
  cert: initialDoh.cert,
  allowHTTP1: true,
  SNICallback: onSni
}, (req, res) => {
  handleRequest(req, res).catch((e) => {
    log('Lỗi xử lý request:', String((e && e.message) || e));
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('internal error');
    } else {
      try { res.end(); } catch (e2) {}
    }
  });
});

server.on('error', (err) => {
  log('Lỗi server:', String((err && err.message) || err));
  process.exit(1);
});
server.on('tlsClientError', (err) => vlog('TLS client error:', String((err && err.message) || err)));
server.on('sessionError', (err) => vlog('HTTP/2 session error:', String((err && err.message) || err)));
server.on('streamError', (err) => vlog('HTTP/2 stream error:', String((err && err.message) || err)));
server.on('clientError', (err, socket) => {
  vlog('HTTP client error:', String((err && err.message) || err));
  try { socket.destroy(); } catch (e) {}
});

/* DNS server UDP (chế độ Android box + ZeroTier: iPhone dùng Custom DNS).
 * Bật bằng DNS_UDP_PORT (vd 5353 + root iptables redirect 53 -> 5353). */
function startUdpDns() {
  if (!Number.isFinite(dnsUdpPort) || dnsUdpPort <= 0) return;
  const sock = dgram.createSocket('udp4');
  sock.on('message', async (msg, rinfo) => {
    try {
      const answer = await resolver.resolve(msg);
      sock.send(answer, rinfo.port, rinfo.address, () => {});
    } catch (e) {
      vlog('DNS UDP lỗi:', String((e && e.message) || e));
    }
  });
  sock.on('error', (err) => log('Lỗi DNS UDP:', String((err && err.message) || err)));
  sock.bind(dnsUdpPort, '0.0.0.0', () => {
    log(`DNS UDP     : 0.0.0.0:${dnsUdpPort}`);
  });
}

/* HTTP profile server (cài Root CA trước khi iPhone tin cậy CA của mình). */
function startProfileHttp() {
  if (!Number.isFinite(profileHttpPort) || profileHttpPort <= 0) return;
  const httpServer = http.createServer((req, res) => {
    const pathname = String(req.url || '/').split('?')[0];
    if (req.method === 'GET' && (pathname === '/projectmemoria.mobileconfig' ||
        pathname === '/profile.mobileconfig' || pathname === '/profile')) {
      serveProfile(res);
      return;
    }
    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      serveHome(res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });
  httpServer.on('error', (err) => log('Lỗi HTTP profile:', String((err && err.message) || err)));
  httpServer.listen(profileHttpPort, '0.0.0.0', () => {
    log(`Profile HTTP: http://${publicIp}:${profileHttpPort}/projectmemoria.mobileconfig`);
  });
}

/* Giữ VM khỏi bị Oracle Always Free coi là idle (CPU < 20% trong 7 ngày).
 * Mặc định TẮT; bật bằng KEEPALIVE_INTERVAL_MS=200 (xem .env.example cho Oracle). */
function startKeepAlive() {
  const interval = Number(process.env.KEEPALIVE_INTERVAL_MS ?? 0);
  const busy = Number(process.env.KEEPALIVE_BUSY_MS ?? 0);
  if (!Number.isFinite(interval) || !Number.isFinite(busy) || interval <= 0 || busy <= 0) return;
  log(`Keepalive Oracle idle: bận ${busy}ms mỗi ${interval}ms`);
  setInterval(() => {
    const end = Date.now() + busy;
    let x = 1;
    while (Date.now() < end) x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    if (x === 0) log('?');
  }, interval);
}

server.listen(port, '0.0.0.0', () => {
  log(`ProjectMemoria DNS+MITM đang chạy cổng ${port} (HTTP/2 + HTTP/1.1)`);
  if (profileCaOnly) log('Chế độ    : Root CA only (Android box + ZeroTier)');
  else log(`DoH domain  : https://${domain}/dns-query`);
  log(`Hijack IP   : ${publicIp}`);
  log(`Host MITM   : ${HIJACK_HOSTS.join(', ')}`);
  if (!profileCaOnly && port === 443) log(`Profile     : https://${domain}/projectmemoria.mobileconfig`);
  startUdpDns();
  startProfileHttp();
  startKeepAlive();
});

process.on('unhandledRejection', (e) => log('unhandledRejection:', String((e && e.message) || e)));
process.on('uncaughtException', (e) => log('uncaughtException:', String((e && e.stack) || e)));

function shutdown(sig) {
  log('Nhận ' + sig + ', đóng server...');
  try { server.close(() => process.exit(0)); } catch (e) { process.exit(0); }
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
