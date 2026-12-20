# CHECKPOINT — ProjectMemoria (Shadowrocket + DNS/MITM)

> **Hướng mới (2026-12-16): `dns-mitm/`** — DoH + Root CA + server Node MITM trên VPS IPv4 public (miễn phí: Oracle Cloud Always Free), dùng lại `dist/ProjectMemoria.js` qua `node:vm`. Gồm `server.mjs` (DoH + HTTPS MITM SNI), `setup.mjs` (CA/leaf openssl + `.mobileconfig`), `check.mjs`, `README.vi.md`. Không cần Shadowrocket/PC bật 24/7. Đã test local: DoH hijack/NODATA/NXDOMAIN/forward, profile, RevenueCat Gold, Remote Config `camera_filter_config`, mock `changeProfileInfo`. Lưu ý: `b57819a` từng vô tình ghi đè `src/engine/03-remoteconfig.js`, `test/engine.test.mjs`, `tools/check.mjs` về bản snake_case cũ — đã khôi phục từ `aec310c`; build mới `mxq60xjp`.
>
> **Bổ sung (2026-12-16): chế độ Android box (Allwinner H313, root) + ZeroTier** — miễn phí, không cần VPS/IP công cộng/domain. `setup.mjs --ca-only` sinh profile chỉ có Root CA; `server.mjs` thêm `DNS_UDP_PORT` (DNS UDP cho ZeroTier Custom DNS), `PROFILE_HTTP_PORT` (tải profile trước khi tin cậy CA), `PROFILE_CA_ONLY`, keepalive mặc định tắt; `profile.mjs` `includeDoh=false`; `.env.android.example`, `README-ANDROID.vi.md`. Test local: HTTP profile CA-only, UDP DNS hijack/NXDOMAIN/forward, MITM SNI RevenueCat + Locket API. Test 29/29 pass, build `mxq6wzof`.
>
> **Bổ sung (2026-12-20): HTTP/2 cho DoH** — `server.mjs` chuyển sang `http2.createSecureServer({ allowHTTP1: true })` để iOS DoH đàm phán ALPN `h2` (RFC 8484 khuyến nghị HTTP/2; nếu chỉ có HTTP/1.1, iPhone có thể không phân giải được dù PC vẫn mở được `/health`). Vẫn giữ HTTP/1.1 cho client cũ. `check.mjs` thêm kiểm tra ALPN `h2`. Đã test local: h2 `/health`, h2 DoH hijack, h2 MITM RevenueCat, và h1 vẫn chạy.
>
> Cập nhật trước: 2026-12-12 · Trạng thái: **Đã sửa nguyên nhân "chụp không ra khung, không thấy gì gửi Worker": response `/burn` lặp data URL ở 15 vị trí (phình 7.5×, đo được 3.08 MB với ảnh 205 KB) nên Shadowrocket không nhận nổi body → request treo, app báo lỗi. Worker giờ chỉ trả 3 bản (`result.outputUrl` + `result.data` + `data`, 615 KB, đo live). Thêm watchdog 15s phía module (callback không về → trả ảnh gốc thay vì treo) + beacon `filter_worker_send` để phân biệt "module không gửi" với "Worker trả quá lớn/chậm". Sửa luôn `/diag/list`: `reverse` không phải option KV nên danh sách chỉ hiện beacon cũ nhất. Config RC giữ nguyên bản đã chứng minh trên máy (`ee53f37`). Build `mxk2utym` (hash `8080d8cea2`), worker version `3956b531`. 21/21 test pass.**
> Host: **GitHub raw** — `https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main` (repo: https://github.com/ndtai1527/ProjectMemoria).

---

## 1. Đã xong

### 1.1 Cấu trúc repo
```
assets/            frames/ (40), stickers/ (41), widget/ (5), widget/daily/ (7)
src/engine/        01-lib → 02-data → 03-remoteconfig → 04-revenuecat
                   → 05-locketapi → 06-photobooth → 07-entry
src/data/          filters.json (40 khung + 3 nhóm + picker), flags.json (296 key),
                   captions.json (287 caption / 10 nhóm),
                   quotes.json (70 quote), widget.json,
                   extras.mjs (20 script mở rộng: YouTube, Spotify, ...)
worker/            Cloudflare Worker ghép khung (Photon WASM), src/frames.ts tự sinh
tools/             build.mjs, gen-catalog.mjs, gen-quotes.mjs,
                   gen-worker-frames.mjs, check.mjs
test/              engine.test.mjs (21 test, pass 100%)
dist/              ProjectMemoria.js (~180KB), ProjectMemoria.conf,
                   ProjectMemoria.sgmodule, manifest.json
assets/icons/      40 icon 160×160 cho bảng chọn (sinh từ assets/frames)
docs/              INSTALL.vi.md, TROUBLESHOOT.vi.md, AI.vi.md, WORKER.vi.md
README.md, CHECKPOINT.md, package.json
_legacy/           đồ cũ, đã .gitignore
```

### 1.2 Engine
- Remote Config: `camera_filter_config` theo **snapshot Gold đang chạy** (đối chiếu `huanminh254/locket-gold` + `hachlo` + `HexDen`): đủ **camelCase và snake_case** (`showFilterButton`/`show_filter_button`, `createLookButtonEnabled`, `pickerFilters`, `filterGroups`, `sheetFilters`, `remoteFilters`, `filters` + alias snake), bộ key "đã mua" (`is_subscriber`, `all_filters_free`, `can_use_all_filters`, `unlocked`, `allow_saving_all`, `free_filters:["all"]`, `holiday_filters_*`). Top-level thêm `showFilterButton` / `createLookButtonEnabled` / `allowsCustomFilters` / `cache_ttl_seconds` / `client_cache_ttl_sec` = `"0"` để ép app hiện nút và bỏ cache.
- **Lỗi đã sửa:** `entries.camera_filters` (số nhiều) từng bị flags.json ghi đè thành `"enabled"`; snapshot Gold thật dùng chính key này làm JSON catalog. Bản mới ghi `entries.camera_filters = camera_filter_config` (cùng JSON).
- **Lỗi đã sửa:** `title` trong `remoteFilters` từng là object `{en,vi}` — app decode `title` kiểu String nên hỏng cả bảng chọn. Bản mới dùng `title` String (hoặc bỏ hẳn), entry kiểu `style:"legacy"`, `type:"overlay"`, `filterType:"overlay"`.
- `camera_filter_config`: 6 nhóm chuẩn Locket (Goofy / Looks / Celebrate / Cute / Costumes / Holidays — `filters.json → locketPicker`) + 3 nhóm khung của mình; 75 id picker; **40 `remoteFilters`** định nghĩa đầy đủ — app chỉ vẽ id có định nghĩa.
- Icon bảng chọn riêng: `assets/icons/<id>.png` (160×160, sinh từ PNG khung) để không tải ảnh 1024×1024; `imageUrl`/`overlayImageUrl` vẫn là PNG khung đầy đủ.
- 7 id photobooth thật (`photobooth`, `photo_booth_4cut`, `korean_photobooth`, `photobooth_bw`, `photobooth_retro`, `vintage_photobooth`, `life4cuts`) vẫn có alias → `filters.json → locketAliases` → engine + `worker/src/frames.ts` (Worker vẽ PNG của mình).
- Không còn bọc `celebrity_filter_config` (bản trước bọc config vào đây; HaChlo/HexDen đều bỏ trống).
- Id asset không trùng id Locket: `pb_photobooth_4cut`, `pb_photobooth_cute`, `pb_photobooth_classic`.
- RevenueCat: chèn Gold, map product → Gold, tạo `subscriber` nếu thiếu.
- `api.locketcamera.com`: badge Gold, unblur, unlock, mock `changeProfileInfo`.
- Photobooth/khung: có `--worker` → chuyển `generateFilteredImage` sang Worker (`POST /burn`), lỗi/timeout thì trả ảnh gốc; không có Worker thì mock 200 + `outputUrl` = ảnh gốc (cả `{status,headers,body}` và `{response:{...}}`).
- Response fallback: nếu mock không chạy, vẫn dọn lỗi thành 200.
- `stk_*` AI: passthrough, không gửi ảnh đi đâu.
- An toàn: không `$done({})` ở response, gzip/bytes passthrough, decode UTF-8 thủ công, body Uint8Array.
- Đã sửa: `is_gold` cho user object, category filter đúng `Frames`/`Photobooth`.
- Dọn dẹp: bỏ credit/URL tác giả cũ khỏi bản build; `npm run quotes` tự loại caption trùng nội dung; `npm run check` báo lỗi nếu trùng.

### 1.3 Build / config
- `npm run build` sinh JS + `.conf` + `.sgmodule` + manifest, tự kiểm tra asset tồn tại; `npm run build` cũng sinh `worker/src/frames.ts`.
- `.conf`: General, Host, Rule (QUIC/Sentry + YouTube), Header Rewrite (ETag), URL Rewrite (chặn QC video), 27 script hook (7 LG + 20 mở rộng), Map Local, MITM 30 host.
- Phần mở rộng merge từ config All In One (duyvinh09): YouTube Premium, Spotify, SoundCloud, AlightMotion, PicsArt, Wink, Truecaller, Lightroom, KineMaster, CamScanner, BeautyPlus, iTunes, Snow, Meitu, Sub-Store. Đã loại Locket + RevenueCat + VSCO (VSCO chạy trên host RevenueCat, sẽ tranh chấp với hook Gold).
- `.sgmodule`: bản bổ sung, MITM `%APPEND%`, không có `FINAL`.
- Options: `--base`, `--duration` (mặc định 60), `--widget`, `--revenuecat off`, `--mock-shape both|direct|wrapped`, `--worker <https URL>`, `--worker-key <secret>` (không khuyến khích — file JS công khai nên khoá lộ), `--out`, `--quiet`.

### 1.4 Worker ghép khung
- `worker/src/index.ts`: `GET /health`, `GET /frames`, `POST /burn` (body request Locket) và `GET /burn?f=<id>&u=<photoUrl>` (xem trước).
- Beacon chẩn đoán: `GET /diag?e=<event>&...` ghi vào KV `PM_DIAG` (TTL 7 ngày); `GET /diag/list` và `GET /diag/clear` (mở, không cần khoá). Module gửi `rc_request` / `rc_skip` / `rc_patched` / `filter_request` / `filter_worker` — kèm `host` + `state` để biết app gọi endpoint nào và có thật sự nhận & vá Remote Config.
- Tải ảnh + PNG khung (jsDelivr), cover-crop 1024×1024, vẽ khung bằng Photon (`@cf-wasm/photon`), trả JPEG base64 trong `result.outputUrl` đúng dạng Locket chờ.
- Quét body đệ quy để lấy `imageUrl`/`input_url`… và id filter (kể cả `prompt`); không lưu ảnh.
- Không đặt `PM_KEY`: file JS công khai nên khoá nằm trong module cũng lộ; Worker mở cho `/burn` và `/diag`.
- Đo local: decode + composite + encode ≈ 1.2s CPU → **cần Workers Paid** (Free 10ms sẽ lỗi 1102).
- `worker/package.json`, `wrangler.toml`, `tsconfig.json`; `tsc --noEmit` pass.

### 1.5 Kiểm thử
- `npm test`: 20/20 pass (RC giữ key lạ, không phá URL; schema camera filter 6+3 nhóm / 40 remote_filters / icon; gzip; RevenueCat; photobooth JSON + Uint8Array; AI passthrough; Worker forward + fallback; API badge/402; request strip header; profile mock; passthrough).
- `npm run check`: validate section, regex, trùng tên script, HTTPS, MITM, asset (kể cả `assets/icons/<id>.png`), `worker/src/frames.ts` khớp `filters.json`.

---

## 2. Chưa làm

- [x] **Push GitHub public** `ndtai1527/ProjectMemoria` nhánh `main` — đã kiểm tra URL raw trả 200, JS remote khớp hash local.
- [ ] **Test trên iPhone thật**: bảng chọn khung mới (9 nhóm) + chọn khung Photobooth ra ảnh có viền của mình; xem notification “Đã vá Remote Config …” và `GET /diag/list`.
- [x] **Deploy Worker** Cloudflare — `https://projectmemoria-frame.ductai1527.workers.dev` (đã test `/health` 200, `/burn` trả JPEG, `/diag/list` 200), build `mxis4rdr` bật `worker on` + KV `PM_DIAG`, **không đặt `PM_KEY`**. Xem `docs/WORKER.vi.md`.
- [ ] Photobooth 4-cut đủ 4 tấm: Worker hiện chỉ vẽ 1 khung lên 1 ảnh.
- [ ] Nếu Locket đổi API: cập nhật `05`/`06`/`07` và chạy lại test.
- [ ] (Tuỳ chọn) Bật AI filter theo `docs/AI.vi.md`.
- [ ] (Tuỳ chọn) Thêm ảnh preview filter nếu app yêu cầu field khác.

---

## 3. Lệnh tiếp tục

```powershell
cd C:\Users\ductai\Documents\ProjectMemoria
npm test
npm run check

# Base mặc định đúng repo public:
#   https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main
npm run build

# Có Worker ghép khung (không cần khoá):
npm run build -- --worker https://projectmemoria-frame.<account>.workers.dev

# Cập nhật code lên GitHub (remote đã trỏ đúng)
git add -A
git commit -m "build: ..."
git push
```

Repo: https://github.com/ndtai1527/ProjectMemoria — remote `origin` đã trỏ sẵn.

Sau khi push, kiểm tra 3 URL:

```
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.conf
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.js
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/assets/frames/khung_anh_o_kitty_v_sao.png
```

> Shadowrocket chỉ tải được URL HTTPS công khai → repo phải **public** (hoặc host riêng).
> Repo private sẽ khiến raw trả 404 và script không chạy.

---

## 4. Quyết định quan trọng

| Hạng mục | Giá trị |
|---|---|
| Host | GitHub raw |
| Video | 60s (`--duration` để đổi) |
| AI | Không bật; `stk_*` passthrough |
| Khung tự chế | Worker Cloudflare (`--worker`), không có thì trả ảnh gốc |
| Output Worker | JPEG 1024×1024, `result.outputUrl` data URL |
| Mock shape | Trả cả `{status,headers,body}` và `{response:{...}}` |
| RevenueCat | Bật (tắt bằng `--revenuecat off`) |
| FINAL | `DIRECT` (đổi `PROXY` nếu cần) |
| Ngôn ngữ | Tiếng Việt |

---

## 5. Bẫy Shadowrocket

- `$done({})` ở response = body rỗng → engine luôn trả body gốc.
- Không `TextDecoder`/`TextEncoder`; `$persistentStore.write(value, key)`.
- `?v=` chỉ cache-buster; raw GitHub phân biệt hoa/thường.
- Cần HTTPS Decrypt + CA tin cậy + Global Routing Config/Proxy.
- `max-size` chặn body lớn; API response dùng `-1` để không cắt JSON.
