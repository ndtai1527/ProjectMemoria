# CHECKPOINT — ProjectMemoria (Shadowrocket)

> Cập nhật: 2026-12-11 · Trạng thái: **đã push GitHub public và kiểm tra URL raw; còn kiểm chứng trên máy thật.**
> Host: **GitHub raw** — `https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main` (repo: https://github.com/ndtai1527/ProjectMemoria).

---

## 1. Đã xong

### 1.1 Cấu trúc repo
```
assets/            frames/ (41), stickers/ (41), widget/ (5), widget/daily/ (7)
src/engine/        01-lib → 02-data → 03-remoteconfig → 04-revenuecat
                   → 05-locketapi → 06-photobooth → 07-entry
src/data/          locket-catalog.json (32 id filter Locket), flags.json (296 key),
                   filters.json (40 asset dự phòng), captions.json (287 caption / 10 nhóm),
                   quotes.json (70 quote), widget.json,
                   extras.mjs (20 script mở rộng: YouTube, Spotify, ...)
tools/             build.mjs, gen-catalog.mjs, gen-quotes.mjs, check.mjs
test/              engine.test.mjs (16 test, pass 100%)
dist/              ProjectMemoria.js (~140KB), ProjectMemoria.conf,
                   ProjectMemoria.sgmodule, manifest.json
docs/              INSTALL.vi.md, TROUBLESHOOT.vi.md, AI.vi.md
README.md, CHECKPOINT.md, package.json
_legacy/           đồ cũ, đã .gitignore
```

### 1.2 Engine
- Remote Config: 296 flag + camera catalog **32 id filter có sẵn của Locket, 6 nhóm** (`sheet_filters` + `picker_filters`, snake_case, không `remoteFilters`) + widget frame + popup + 287 caption/quote (217 gốc + 70 quote/STT).
- RevenueCat: chèn Gold, map product → Gold, tạo `subscriber` nếu thiếu.
- `api.locketcamera.com`: badge Gold, unblur, unlock, mock `changeProfileInfo`.
- Photobooth/khung: request mock 200 + `outputUrl` = ảnh gốc **và** `{response:{...}}` (hỗ trợ cả 2 kiểu Shadowrocket).
- Response fallback: nếu mock không chạy, vẫn dọn lỗi thành 200.
- `stk_*` AI: passthrough, không gửi ảnh đi đâu.
- An toàn: không `$done({})` ở response, gzip/bytes passthrough, decode UTF-8 thủ công, body Uint8Array.
- Đã sửa: `is_gold` cho user object, category filter đúng `Frames`/`Photobooth`.
- Dọn dẹp: bỏ credit/URL tác giả cũ khỏi bản build; `npm run quotes` tự loại caption trùng nội dung; `npm run check` báo lỗi nếu trùng.

### 1.3 Build / config
- `npm run build` sinh JS + `.conf` + `.sgmodule` + manifest, tự kiểm tra asset tồn tại.
- `.conf`: General, Host, Rule (QUIC/Sentry + YouTube), Header Rewrite (ETag), URL Rewrite (chặn QC video), 27 script hook (7 LG + 20 mở rộng), Map Local, MITM 30 host.
- Phần mở rộng merge từ config All In One (duyvinh09): YouTube Premium, Spotify, SoundCloud, AlightMotion, PicsArt, Wink, Truecaller, Lightroom, KineMaster, CamScanner, BeautyPlus, iTunes, Snow, Meitu, Sub-Store. Đã loại Locket + RevenueCat + VSCO (VSCO chạy trên host RevenueCat, sẽ tranh chấp với hook Gold).
- `.sgmodule`: bản bổ sung, MITM `%APPEND%`, không có `FINAL`.
- Options: `--base`, `--duration` (mặc định 60), `--widget`, `--revenuecat off`, `--mock-shape both|direct|wrapped`, `--out`, `--quiet`.

### 1.4 Kiểm thử
- `npm test`: 16/16 pass (RC giữ key lạ, không phá URL; camera_frame_config/photo_frame_event; gzip; RevenueCat; photobooth JSON + Uint8Array; AI passthrough; API badge/402; request strip header; profile mock; passthrough).
- `npm run check`: validate section, regex, trùng tên script, HTTPS, MITM, asset.

---

## 2. Chưa làm

- [x] **Push GitHub public** `ndtai1527/ProjectMemoria` nhánh `main` — đã kiểm tra 4 URL raw trả 200, JS remote khớp hash local.
- [ ] **Test trên iPhone thật**: video 60s, photobooth, khung, caption, badge, widget.
- [ ] Photobooth 4-cut đủ 4 tấm: cần backend ghép ảnh + khung (Cloudflare Worker); JS Shadowrocket không xử lý ảnh được.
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
