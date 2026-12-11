#!/usr/bin/env node
/**
 * Build ProjectMemoria cho Shadowrocket.
 *
 *   node tools/build.mjs --base https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main
 *
 * Tùy chọn:
 *   --base <url>       Gốc HTTPS chứa repo (mặc định: GitHub raw của ndtai1527/ProjectMemoria@main)
 *   --asset-base <url> Gốc CDN cho ảnh (mặc định: jsDelivr suy ra từ --base)
 *   --duration <giây>  Độ dài video Gold (mặc định 60, kẹp 5..600)
 *   --widget <id>      royal_gold | kitty_shin | lowg | citopia | daily | random
 *   --revenuecat off   Bỏ hook RevenueCat (chỉ dùng Remote Config)
 *   --worker <url>     Cloudflare Worker ghép khung (hoặc env LG_WORKER)
 *   --worker-key <k>   Khoá chung với Worker (header X-PM-Key; hoặc env LG_WORKER_KEY)
 *   --out <dir>        Thư mục xuất (mặc định dist)
 *   --quiet            Ít log
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { EXTRA } from '../src/data/extras.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const out = { base: 'https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base') out.base = argv[++i];
    else if (a === '--asset-base') out.assetBase = argv[++i];
    else if (a === '--duration') out.duration = Number(argv[++i]);
    else if (a === '--widget') out.widget = argv[++i];
    else if (a === '--revenuecat') out.revenuecat = argv[++i];
    else if (a === '--mock-shape') out.mockShape = argv[++i];
    else if (a === '--worker') out.worker = argv[++i];
    else if (a === '--worker-key') out.workerKey = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--quiet') out.quiet = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error('Tham số lạ: ' + a);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(0);
}

const log = (...a) => { if (!args.quiet) console.log(...a); };
const fail = (msg) => { console.error('✖ ' + msg); process.exit(1); };

/* ----------------------------- cấu hình ----------------------------- */

const base = String(args.base || '').replace(/\/+$/, '');
if (!/^https:\/\//.test(base)) fail('--base phải là URL https:// (Shadowrocket không tải được file local).');

/*
 * Asset (ảnh khung/filter) nên phục vụ qua jsDelivr thay vì raw.githubusercontent:
 * raw GitHub bị bóp băng thông ở VN -> app tải icon rất chậm, filter/khung hiện thiếu.
 * Tự suy ra jsDelivr từ base GitHub raw; ghi đè bằng --asset-base nếu cần.
 */
function jsdelivrBase(githubRaw) {
  const m = githubRaw.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (!m) return '';
  return `https://cdn.jsdelivr.net/gh/${m[1]}/${m[2]}@${m[3]}/assets`;
}
const assetBase = String(args.assetBase || jsdelivrBase(base) || base + '/assets').replace(/\/+$/, '');
if (!/^https:\/\//.test(assetBase)) fail('--asset-base phải là URL https://');

const duration = Math.min(600, Math.max(5, Math.round(Number(args.duration || 60))));
const revenueCat = String(args.revenuecat || 'on').toLowerCase() !== 'off';
const mockShape = String(args.mockShape || 'both').toLowerCase();
if (!['both', 'direct', 'wrapped'].includes(mockShape)) fail('--mock-shape phải là both | direct | wrapped');

/*
 * Worker ghép khung (Cloudflare). Để trống = không ghép, chỉ trả ảnh gốc.
 * Ví dụ: --worker https://projectmemoria-frame.<account>.workers.dev
 * Có thể đặt qua biến môi trường LG_WORKER / LG_WORKER_KEY để `npm test`
 * (build lại dist) không làm mất URL Worker.
 */
const workerUrl = String(args.worker || process.env.LG_WORKER || '').replace(/\/+$/, '');
if (workerUrl && !/^https:\/\//.test(workerUrl)) fail('--worker phải là URL https://');
const workerKey = String(args.workerKey || process.env.LG_WORKER_KEY || '');
const outDir = path.resolve(ROOT, args.out || 'dist');

/* ------------------------------- data ------------------------------- */

function readJson(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) fail('Thiếu file: ' + rel);
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    fail('JSON lỗi ở ' + rel + ': ' + e.message);
  }
}

const filters = readJson('src/data/filters.json');
const flags = readJson('src/data/flags.json');
const captions = readJson('src/data/captions.json');
const widget = readJson('src/data/widget.json');

/* Catalog phải tự nhất quán: picker là hợp của các nhóm, không id lạ. */
const groupIds = new Set((filters.groups || []).flatMap((g) => g.filterIds));
for (const id of filters.picker || []) {
  if (!groupIds.has(id)) fail('picker có id không nằm trong nhóm nào: ' + id);
}
for (const id of groupIds) {
  if (!(filters.picker || []).includes(id)) fail('nhóm có id thiếu trong picker: ' + id);
}
if (!(filters.picker || []).length) fail('src/data/filters.json: picker rỗng');
for (const g of filters.groups || []) {
  if (!g.title || !g.title.en || !g.title.vi) fail('nhóm ' + g.id + ' thiếu title {en, vi}');
}

/* Mọi asset phải tồn tại thật — tránh filter hiện icon vỡ. */
const missing = [];
for (const f of filters.filters || []) {
  if (!f.asset) missing.push(f.id + ' (thiếu asset)');
  else if (!fs.existsSync(path.join(ROOT, 'assets', f.asset))) missing.push(f.id + ' -> assets/' + f.asset);
}
const widgetAssets = [
  ...Object.values(widget.frames || {}),
  ...Object.values(widget.daily || {}),
  ...(widget.popup && widget.popup.asset ? [{ asset: widget.popup.asset }] : [])
];
for (const w of widgetAssets) {
  if (w.asset && !fs.existsSync(path.join(ROOT, 'assets', w.asset))) missing.push('widget -> assets/' + w.asset);
}
if (missing.length) {
  fail('Asset không tồn tại:\n  - ' + missing.join('\n  - ') + '\nChạy: node tools/gen-catalog.mjs');
}

/* Thay {{DUR}} đệ quy, chỉ trong string. */
function withDuration(node) {
  if (typeof node === 'string') return node.replace(/\{\{DUR\}\}/g, String(duration));
  if (Array.isArray(node)) return node.map(withDuration);
  if (node && typeof node === 'object') {
    const out = {};
    for (const k of Object.keys(node)) out[k] = withDuration(node[k]);
    return out;
  }
  return node;
}

const widgetIds = Object.keys(widget.frames || {});
const widgetChoice = args.widget || widget.default || 'royal_gold';
const validWidgets = new Set([...widgetIds, 'daily', 'random']);
if (!validWidgets.has(widgetChoice)) {
  fail('--widget không hợp lệ. Chọn: ' + [...validWidgets].join(', '));
}

const data = {
  filters,
  flags: withDuration(flags),
  captions,
  widget
};

/* ------------------------------ engine ------------------------------ */

const engineDir = path.join(ROOT, 'src/engine');
const engineFiles = fs
  .readdirSync(engineDir)
  .filter((f) => /^\d+-.*\.js$/.test(f))
  .sort();

if (engineFiles.length < 7) fail('Thiếu file engine (cần 01..07): ' + engineFiles.join(', '));

let engine = engineFiles
  .map((f) => fs.readFileSync(path.join(engineDir, f), 'utf8').replace(/\s+$/, '') + '\n')
  .join('\n');

const buildId = Date.now().toString(36);
const options = {
  version: buildId,
  assetBase: assetBase,
  duration,
  widgetFrame: widgetChoice,
  revenueCat: revenueCat ? 'on' : 'off',
  mockShape: mockShape,
  workerUrl: workerUrl,
  workerKey: workerKey,
  includeAiFilters: false
};

if (!engine.includes('/*@@OPTIONS@@*/')) fail('02-data.js thiếu marker /*@@OPTIONS@@*/');
if (!engine.includes('/*@@DATA@@*/')) fail('02-data.js thiếu marker /*@@DATA@@*/');

engine = engine
  .replace('/*@@OPTIONS@@*/', JSON.stringify(options, null, 4))
  .replace('/*@@DATA@@*/', JSON.stringify(data));

const banner = `/*!
 * ProjectMemoria for Shadowrocket — build ${buildId}
 * Video ${duration}s · ${filters.filters.length} khung · widget ${widgetChoice} · RevenueCat ${revenueCat ? 'on' : 'off'} · Worker ${workerUrl ? 'on' : 'off'}
 * Chỉ dùng cá nhân. Không bán, không phân phối lại.
 */`;

const js = banner + '\n' + engine;
const hash = crypto.createHash('sha256').update(js).digest('hex').slice(0, 10);
const scriptUrl = `${base}/dist/ProjectMemoria.js?v=${hash}`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'ProjectMemoria.js'), js);

/* ------------------------------- .conf ------------------------------ */

const RULE_LINES = [
  '# Chặn QUIC/UDP để Locket dùng TCP/HTTP (MITM mới bắt được)',
  'AND,((DOMAIN,firebaseremoteconfig.googleapis.com),(PROTOCOL,UDP)),REJECT',
  'AND,((DOMAIN,api.revenuecat.com),(PROTOCOL,UDP)),REJECT',
  'AND,((DOMAIN,api.locketcamera.com),(PROTOCOL,UDP)),REJECT',
  'AND,((DOMAIN-SUFFIX,locketcamera.com),(PROTOCOL,UDP)),REJECT',
  '',
  '# Tắt telemetry của Locket',
  'DOMAIN-SUFFIX,sentry.io,REJECT',
  '',
  '# Chặn kênh realtime: ép app dùng fetch thường để module vá được',
  'DOMAIN,firebaseremoteconfigrealtime.googleapis.com,REJECT',
  '',
  '# --- Phần mở rộng tổng hợp: chặn quảng cáo YouTube ---',
  ...EXTRA.rules,
  '',
  '# Mặc định đi thẳng: MITM vẫn hoạt động, không phá internet của bạn.',
  '# Nếu cần toàn bộ traffic qua node, đổi thành: FINAL,PROXY',
  'FINAL,DIRECT'
];

const HEADER_LINES = [
  '# Xóa cache/ETag để không bị 304 Not Modified (304 = app dùng config cũ)',
  ...['api.revenuecat.com', 'firebaseremoteconfig.googleapis.com', 'api.locketcamera.com']
    .flatMap((host) => {
      const esc = host.replace(/\./g, '\\.');
      const pattern = host === 'api.revenuecat.com'
        ? `^https?:\\/\\/${esc}\\/.+\\/(receipts|subscribers)`
        : `^https?:\\/\\/${esc}\\/.+`;
      return [
        `${pattern} header-del if-none-match`,
        `${pattern} header-del If-None-Match`,
        `${pattern} header-del if-modified-since`,
        `${pattern} header-del If-Modified-Since`,
        `${pattern} header-del x-revenuecat-etag`,
        `${pattern} header-del X-RevenueCat-ETag`,
        `${pattern} header-del x-goog-if-none-match`
      ];
    })
];

const PB_PATTERN = String.raw`^https?:\/\/(us-central1-locket-4252a\.cloudfunctions\.net|api\.locketcamera\.com)\/generateFilteredImage`;
const RC_PATTERN = String.raw`^https?:\/\/firebaseremoteconfig\.googleapis\.com\/v1\/projects\/locket-4252a\/.+`;
const REV_PATTERN = String.raw`^https?:\/\/api\.revenuecat\.com\/.+\/(receipts$|subscribers\/[^/]+$|product_entitlement_mapping$)`;
const REV_REQ_PATTERN = String.raw`^https?:\/\/api\.revenuecat\.com\/.+\/(receipts|subscribers|product_entitlement_mapping)`;
const API_PATTERN = String.raw`^https?:\/\/api\.locketcamera\.com\/.+`;
/* Bỏ generateFilteredImage vì script riêng của Photobooth cần đọc body. */
const API_REQ_PATTERN = String.raw`^https?:\/\/api\.locketcamera\.com\/(?!generateFilteredImage).+`;

const scriptLines = [
  '# --- Firebase Remote Config: Gold, video, filter, caption, widget, chặn QC ---',
  `LG_RC_Request = type=http-request, pattern=${RC_PATTERN}, script-path=${scriptUrl}, requires-body=false, timeout=60`,
  `LG_RC_Response = type=http-response, pattern=${RC_PATTERN}, script-path=${scriptUrl}, requires-body=true, max-size=-1, timeout=60`,
  '',
  '# --- RevenueCat: chèn Gold vào subscriber ---'
];
if (revenueCat) {
  scriptLines.push(
    `LG_RevCat_Request = type=http-request, pattern=${REV_REQ_PATTERN}, script-path=${scriptUrl}, requires-body=false, timeout=60`,
    `LG_RevCat_Response = type=http-response, pattern=${REV_PATTERN}, script-path=${scriptUrl}, requires-body=true, max-size=-1, timeout=60`
  );
} else {
  scriptLines.push('# (đã tắt bằng --revenuecat off)');
}
scriptLines.push(
  '',
  '# --- api.locketcamera.com: huy hiệu Gold, bỏ blur/khoá, mock changeProfileInfo ---',
  `LG_Api_Response = type=http-response, pattern=${API_PATTERN}, script-path=${scriptUrl}, requires-body=true, max-size=-1, timeout=60`,
  `LG_Api_Request = type=http-request, pattern=${API_REQ_PATTERN}, script-path=${scriptUrl}, requires-body=false, timeout=60`,
  '',
  '# --- generateFilteredImage: Photobooth/khung không cần AI — trả ảnh gốc ---',
  `LG_PB_Request = type=http-request, pattern=${PB_PATTERN}, script-path=${scriptUrl}, requires-body=true, max-size=-1, timeout=60`,
  '',
  '# --- Phần mở rộng tổng hợp (YouTube Premium, Spotify, SoundCloud, ...) ---',
  ...EXTRA.scripts
);

const MITM_HOSTS = [
  'api.revenuecat.com',
  'firebaseremoteconfig.googleapis.com',
  'api.locketcamera.com',
  '*.locketcamera.com',
  'us-central1-locket-4252a.cloudfunctions.net',
  ...EXTRA.mitmHosts
];

const conf = `# ============================================================
#  ProjectMemoria — Shadowrocket config
#  Build ${buildId} · video ${duration}s · ${filters.filters.length} khung · Worker ${workerUrl ? 'on' : 'off'}
#
#  CÁCH DÙNG
#   1. Host repo này trên HTTPS (GitHub raw / Pages / Worker).
#   2. Shadowrocket → Config → + → dán URL file .conf → Download.
#   3. Chọn config → Connect. Bật HTTPS Decrypt + cài & tin cậy CA.
#   4. Global Routing = Config (hoặc Proxy nếu bạn muốn).
#
#  LƯU Ý: file .conf THAY THẾ config hiện tại. Nó không chứa node proxy,
#  nên node/subscription của bạn vẫn giữ nguyên trong app.
#  Cần toàn bộ traffic qua proxy? Đổi dòng cuối [Rule] thành FINAL,PROXY.
# ============================================================

[General]
bypass-system = true
skip-proxy = 127.0.0.1, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, 100.64.0.0/10, 17.0.0.0/8, localhost, *.local, *.lan, captive.apple.com
tun-excluded-routes = 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4, 255.255.255.255/32
dns-server = system
fallback-dns-server = 1.1.1.1, 8.8.8.8
ipv6 = false
prefer-ipv6 = false
icmp-auto-reply = true
private-ip-answer = true

[Host]
firebaseremoteconfigrealtime.googleapis.com = 0.0.0.0

[Rule]
${RULE_LINES.join('\n')}

[Header Rewrite]
${HEADER_LINES.join('\n')}

[URL Rewrite]
${EXTRA.urlRewrite.join('\n')}

[Script]
${scriptLines.join('\n')}

[Map Local]
${EXTRA.mapLocal.join('\n')}

[MITM]
hostname = ${MITM_HOSTS.join(', ')}
`;

fs.writeFileSync(path.join(outDir, 'ProjectMemoria.conf'), conf);

/* ----------------------------- .sgmodule ---------------------------- */

const module = `#!name=ProjectMemoria
#!desc=Locket Gold: video ${duration}s, Photobooth, khung viền, caption VI, widget, chặn QC. Chỉ dùng cá nhân.
#!category=ProjectMemoria

[Rule]
${RULE_LINES.filter((l) => !/^FINAL,/.test(l)).join('\n')}

[Header Rewrite]
${HEADER_LINES.join('\n')}

[URL Rewrite]
${EXTRA.urlRewrite.join('\n')}

[Script]
${scriptLines.join('\n')}

[MITM]
hostname = %APPEND% ${MITM_HOSTS.join(', ')}
`;

fs.writeFileSync(path.join(outDir, 'ProjectMemoria.sgmodule'), module);

/* ------------------------------ manifest ---------------------------- */

const manifest = {
  build: buildId,
  hash,
  duration,
  widget: widgetChoice,
  revenueCat,
  mockShape,
  base,
  scriptUrl,
  assetBase: options.assetBase,
  catalog: filters.filters.length,
  groups: filters.groups.length,
  worker: workerUrl || null,
  assets: filters.filters.length,
  captions: captions.reduce((n, s) => n + (s.items ? s.items.length : 0), 0),
  flags: Object.keys(data.flags).length,
  files: ['ProjectMemoria.js', 'ProjectMemoria.conf', 'ProjectMemoria.sgmodule']
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

log('✔ dist/ProjectMemoria.js        ' + (js.length / 1024).toFixed(1) + ' KB');
log('✔ dist/ProjectMemoria.conf');
log('✔ dist/ProjectMemoria.sgmodule');
log('');
log('  base       : ' + base);
log('  script     : ' + scriptUrl);
log('  assets     : ' + options.assetBase);
log('  video      : ' + duration + 's');
log('  filters    : ' + filters.filters.length + ' khung (' + filters.groups.length + ' nhóm)');
log('  captions   : ' + manifest.captions);
log('  widget     : ' + widgetChoice);
log('  revenuecat : ' + (revenueCat ? 'on' : 'off'));
log('  mock shape : ' + mockShape);
