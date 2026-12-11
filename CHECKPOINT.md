# CHECKPOINT — ProjectMemoria (Shadowrocket)

> Cập nhật: 2026-12-11 · Trạng thái: **`camera_filter_config` COPY NGUYÊN HexDen (8 nhóm / 47 id / 14 key snake_case, đối chiếu từng byte) + `celebrity_filter_config`; 7 id photobooth của Locket được Worker vẽ PNG của mình. Build `mxir204p`. Chờ xác nhận nút chọn khung đã trở lại.**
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
test/              engine.test.mjs (19 test, pass 100%)
dist/              ProjectMemoria.js (~140KB), ProjectMemoria.conf,
                   ProjectMemoria.sgmodule, manifest.json
docs/              INSTALL.vi.md, TROUBLESHOOT.vi.md, AI.vi.md, WORKER.vi.md
README.md, CHECKPOINT.md, package.json
_legacy/           đồ cũ, đã .gitignore
```

### 1.2 Engine
- Remote Config: `camera_filter_config` **đúng dạng HexDen** (bản đã kiểm chứng mở được bảng chọn): snake_case, `sheet_filters` + `picker_filters`, bộ key "đã mua" (`is_subscriber`, `all_filters_free`, `can_use_all_filters`, `unlocked`, `allow_saving_all`, `free_filters:["all"]`, `holiday_filters_*`). **Không** gửi `remoteFilters` / camelCase / `celebrity_filter_config` — gửi kèm làm app bỏ qua cả config (chỉ còn 3 filter mặc định).
- `camera_filter_config` copy nguyên HexDen: `filters.json → locketPicker` (8 nhóm, 47 id), engine gửi đúng 14 key snake_case. **Không dùng id tự chế trong picker** — app hiện tại chỉ vẽ id nó biết, id lạ làm mất nút chọn khung.
- 7 id photobooth thật (`photobooth`, `photo_booth_4cut`, `korean_photobooth`, `photobooth_bw`, `photobooth_retro`, `vintage_photobooth`, `life4cuts`) → `filters.json → locketAliases` → engine + `worker/src/frames.ts` (Worker vẽ PNG của mình).
- `celebrity_filter_config` bọc cùng config (giữ lại — bỏ đi thì mất nút chọn khung).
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
- Options: `--base`, `--duration` (mặc định 60), `--widget`, `--revenuecat off`, `--mock-shape both|direct|wrapped`, `--worker <https URL>`, `--worker-key <secret>`, `--out`, `--quiet`.

### 1.4 Worker ghép khung
- `worker/src/index.ts`: `GET /health`, `GET /frames`, `POST /burn` (body request Locket) và `GET /burn?f=<id>&u=<photoUrl>` (xem trước).
- Tải ảnh + PNG khung (jsDelivr), cover-crop 1024×1024, vẽ khung bằng Photon (`@cf-wasm/photon`), trả JPEG base64 trong `result.outputUrl` đúng dạng Locket chờ.
- Quét body đệ quy để lấy `imageUrl`/`input_url`… và id filter (kể cả `prompt`); không lưu ảnh.
- `PM_KEY` (secret, tuỳ chọn) kiểm tra header `X-PM-Key`.
- Đo local: decode + composite + encode ≈ 1.2s CPU → **cần Workers Paid** (Free 10ms sẽ lỗi 1102).
- `worker/package.json`, `wrangler.toml`, `tsconfig.json`; `tsc --noEmit` pass.

### 1.5 Kiểm thử
- `npm test`: 19/19 pass (RC giữ key lạ, không phá URL; schema camera filter mới; gzip; RevenueCat; photobooth JSON + Uint8Array; AI passthrough; Worker forward + fallback; API badge/402; request strip header; profile mock; passthrough).
- `npm run check`: validate section, regex, trùng tên script, HTTPS, MITM, asset, `worker/src/frames.ts` khớp `filters.json`.

---

## 2. Chưa làm

- [x] **Push GitHub public** `ndtai1527/ProjectMemoria` nhánh `main` — đã kiểm tra URL raw trả 200, JS remote khớp hash local.
- [ ] **Test trên iPhone thật**: bảng chọn khung mới, video 60s, caption, badge, widget.
- [x] **Deploy Worker** Cloudflare — `https://projectmemoria-frame.ductai1527.workers.dev` (đã test `/health` 200, `/burn` trả JPEG), build `mxiph6mu` bật `worker on`. Xem `docs/WORKER.vi.md`.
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

# Có Worker ghép khung:
npm run build -- --worker https://projectmemoria-frame.<account>.workers.dev --worker-key <PM_KEY>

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
