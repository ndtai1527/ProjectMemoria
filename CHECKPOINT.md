# CHECKPOINT — LocketGold (Shadowrocket)

> Cập nhật: 2026-12-11 · Trạng thái: **repo hoàn chỉnh, build + test + docs xong; còn kiểm chứng trên máy thật và push GitHub.**
> Host đã chọn: **GitHub raw** — `https://raw.githubusercontent.com/ductai/locketGold/main`.

---

## 1. Đã xong

### 1.1 Cấu trúc repo
```
assets/            frames/ (41), stickers/ (41), widget/ (5), widget/daily/ (7)
src/engine/        01-lib → 02-data → 03-remoteconfig → 04-revenuecat
                   → 05-locketapi → 06-photobooth → 07-entry
src/data/          filters.json (40 filter), flags.json (288 key),
                   captions.json (287 caption / 10 nhóm), quotes.json (70 quote), widget.json,
                   catalog-upstream.json (117 filter tham chiếu),
                   xwuan-entries.json (dictionary gốc)
tools/             build.mjs, gen-catalog.mjs, gen-quotes.mjs, merge-xwuan-flags.mjs, check.mjs
test/              engine.test.mjs (15 test, pass 100%)
dist/              LocketGold.js (~110KB), LocketGold.conf,
                   LocketGold.sgmodule, manifest.json
docs/              INSTALL.vi.md, TROUBLESHOOT.vi.md, AI.vi.md
README.md, CREDITS.md, CHECKPOINT.md, package.json
_legacy/           đồ cũ, đã .gitignore
```

### 1.2 Engine
- Remote Config: 288 flag + camera catalog 40 filter + widget frame + popup + 287 caption/quote (217 gốc + 70 quote/STT).
- RevenueCat: chèn Gold, map product → Gold, tạo `subscriber` nếu thiếu.
- `api.locketcamera.com`: badge Gold, unblur, unlock, mock `changeProfileInfo`.
- Photobooth/khung: request mock 200 + `outputUrl` = ảnh gốc **và** `{response:{...}}` (hỗ trợ cả 2 kiểu Shadowrocket).
- Response fallback: nếu mock không chạy, vẫn dọn lỗi thành 200.
- `stk_*` AI: passthrough, không gửi ảnh đi đâu.
- An toàn: không `$done({})` ở response, gzip/bytes passthrough, decode UTF-8 thủ công, body Uint8Array.
- Đã sửa: `is_gold` cho user object, category filter đúng `Frames`/`Photobooth`.

### 1.3 Build / config
- `npm run build` sinh JS + `.conf` + `.sgmodule` + manifest, tự kiểm tra asset tồn tại.
- `.conf`: General, Host, Rule (QUIC/Sentry), Header Rewrite (ETag), 7 script hook, MITM 5 host.
- `.sgmodule`: bản bổ sung, MITM `%APPEND%`, không có `FINAL`.
- Options: `--base`, `--duration` (mặc định 60), `--widget`, `--revenuecat off`, `--mock-shape both|direct|wrapped`, `--out`, `--quiet`.

### 1.4 Kiểm thử
- `npm test`: 14/14 pass (RC giữ key lạ, không phá URL; gzip; RevenueCat; photobooth JSON + Uint8Array; AI passthrough; API badge/402; request strip header; profile mock; passthrough).
- `npm run check`: validate section, regex, trùng tên script, HTTPS, MITM, asset.

---

## 2. Chưa làm

- [ ] **Push GitHub public**: repo chưa tồn tại. Token trên máy là tài khoản `ndtai1527` (không phải `ductai`). Người dùng chọn *để sau*; xem mục 3 để push đúng base.
- [ ] **Test trên iPhone thật**: video 60s, photobooth, khung, caption, badge, widget.
- [ ] Nếu Locket đổi API: cập nhật `05`/`06`/`07` và chạy lại test.
- [ ] (Tuỳ chọn) Bật AI filter theo `docs/AI.vi.md`.
- [ ] (Tuỳ chọn) Thêm ảnh preview filter nếu app yêu cầu field khác.

---

## 3. Lệnh tiếp tục

```powershell
cd C:\Users\ductai\Documents\locketGold
npm test
npm run check

# ⚠ CHỌN ĐÚNG TÀI KHOẢN TRƯỚC KHI BUILD
# Token GitHub trên máy đang đăng nhập 'ndtai1527'. Repo ductai/locketGold CHƯA tồn tại.
# Nếu push bằng tài khoản đó:
npm run build -- --base https://raw.githubusercontent.com/ndtai1527/locketGold/main
# Nếu tạo repo dưới tài khoản 'ductai' thì giữ base mặc định (đã build sẵn):
#   npm run build

# Repo local đã có git + commit; chỉ cần remote + push
git remote set-url origin https://github.com/<user>/locketGold.git
git push -u origin main
```

Sau khi push, kiểm tra 3 URL (đổi `<user>` cho khớp):

```
https://raw.githubusercontent.com/<user>/locketGold/main/dist/LocketGold.conf
https://raw.githubusercontent.com/<user>/locketGold/main/dist/LocketGold.js
https://raw.githubusercontent.com/<user>/locketGold/main/assets/frames/khung_anh_o_kitty_v_sao.png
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
