# ProjectMemoria — Shadowrocket

Module mở khoá **Locket Gold** trên iOS qua Shadowrocket: video dài, Photobooth, khung viền, caption tiếng Việt, widget, huy hiệu Gold, chặn quảng cáo/telemetry.

> **Chỉ dùng cá nhân.** Không bán, không chia sẻ công khai, không dùng thương mại.
> Dự án cá nhân, không liên kết với Locket hay bất kỳ chủ sở hữu thương hiệu nào.

---

## Tính năng

| Tính năng | Trạng thái | Ghi chú |
|---|---|---|
| Locket Gold / huy hiệu Gold | ✅ | Remote Config + RevenueCat + badge API |
| Video 60 giây có tiếng | ✅ | Đổi bằng `--duration` khi build |
| Camera roll video dài | ✅ | Flag RC |
| Photobooth (4 ô + khung đơn) | ⚠️ | Mock `generateFilteredImage`; 4-cut cần backend ghép ảnh |
| Khung viền / sticker overlay | ✅ | 19 khung + sticker qua `camera_frame_config` / `photo_frame_event` |
| Caption & quote tiếng Việt | ✅ | 287 caption (217 gốc + 70 quote/STT), 10 nhóm |
| Widget frame | ✅ | 4 frame + 7 frame theo thứ |
| Filter camera màu | ✅ | Mở khoá bằng flag RC |
| Chặn quảng cáo / Sentry | ✅ | Rule + flag |
| YouTube / Spotify / SoundCloud / ... | ✅ | Merge từ All In One (`extras.mjs`), trừ Locket + RevenueCat |
| Bạn bè không giới hạn | ✅ | Flag RC |
| **Filter AI (`stk_*`)** | ⛔ | Cần backend AI, hiện passthrough |
| **AI generate ảnh** | ⛔ | Chừa cửa để bật sau |

---

## Kiến trúc

```
Locket app
   │  HTTPS (MITM)
   ├─ firebaseremoteconfig.googleapis.com ──► Remote Config patch
   │     Gold, video 60s, catalog filter, widget, caption, tắt QC
   ├─ api.revenuecat.com ───────────────────► chèn Gold vào subscriber
   ├─ api.locketcamera.com ─────────────────► badge, unblur, mock profile
   └─ .../generateFilteredImage ────────────► mock 200 + ảnh gốc
         (Photobooth/khung do app tự ghép, không tốn AI)
```

Toàn bộ engine là **một file JS** (`dist/ProjectMemoria.js`), được đăng ký nhiều lần với các `pattern` khác nhau. Asset nằm trong `assets/`, URL được sinh lúc build.

```
src/
  engine/     01-lib → 02-data → 03-remoteconfig → 04-revenuecat
              → 05-locketapi → 06-photobooth → 07-entry
  data/       locket-catalog.json (id filter Locket), flags.json, captions.json,
              quotes.json, widget.json, filters.json (asset dự phòng)
assets/       frames/, stickers/, widget/
tools/        build.mjs, gen-catalog.mjs, gen-quotes.mjs, check.mjs
dist/         ProjectMemoria.js, ProjectMemoria.conf, ProjectMemoria.sgmodule
```

---

## Cài đặt nhanh

Repo đã host public tại **https://github.com/ndtai1527/ProjectMemoria** (nhánh `main`).

1. Mở thử 2 URL sau bằng trình duyệt (phải trả nội dung, không 404):
   - `https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.conf`
   - `https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/assets/frames/khung_anh_o_kitty_v_sao.png`
2. Shadowrocket → **Config** → `+` → dán URL `.conf` → **Download** → chọn config → **Connect**.
3. Bật **HTTPS Decrypt**, cài & tin cậy chứng chỉ CA của Shadowrocket.
4. Đặt **Global Routing = Config** (hoặc Proxy nếu bạn muốn toàn bộ traffic qua node).

Chi tiết từng bước + ảnh minh hoạ: [docs/INSTALL.vi.md](docs/INSTALL.vi.md).
Lỗi thường gặp: [docs/TROUBLESHOOT.vi.md](docs/TROUBLESHOOT.vi.md).

> `.conf` **thay thế** config đang dùng và **không chứa node proxy**. Node/subscription vẫn nằm trong app.
> Muốn mọi traffic qua proxy: sửa dòng cuối `[Rule]` thành `FINAL,PROXY`.

---

## Build

Yêu cầu Node ≥ 20.

```bash
# Mặc định: GitHub raw ndtai1527/ProjectMemoria@main, video 60s
npm run build

# Đổi user/repo hoặc host khác (Cloudflare Pages, Worker…)
npm run build -- --base https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main

# Video 40s, widget theo thứ
npm run build -- --duration 40 --widget daily

# Tắt RevenueCat (chỉ dùng Remote Config)
npm run build -- --revenuecat off

# Nếu photobooth không hiện: thử đổi kiểu mock (mặc định both)
npm run build -- --mock-shape direct
npm run build -- --mock-shape wrapped
```

Kết quả trong `dist/`:

| File | Dùng cho |
|---|---|
| `ProjectMemoria.conf` | Config đầy đủ — **khuyên dùng** |
| `ProjectMemoria.sgmodule` | Module bổ sung (không thay config) |
| `ProjectMemoria.js` | Engine, host cùng repo |
| `manifest.json` | Build ID, hash, số filter, URL |

Sau khi build, chạy:

```bash
npm test        # 14 test engine trong vm
npm run check   # validate .conf, regex, MITM, asset
```

### Đổi catalog / thêm khung

1. Thêm file vào `assets/frames/` (tên file = `id` filter).
2. Chạy `npm run catalog` để sinh lại `src/data/filters.json` + `widget.json`.
3. `npm run build`.

Tên file nên theo tiền tố: `khung_`, `frame_`, `pb_`, `photobooth_`, `cmt_`, `stk_`.
`stk_*` được đánh dấu AI và **không** được mock.

### Thêm quote / caption

1. Mở `src/data/quotes.json`, thêm dòng vào mảng `quotes`:
   ```json
   { "text": "Câu quote ngắn", "icon": "✨", "palette": "sun" }
   ```
   `palette` chọn trong `palettes` cùng file (màu nền + màu chữ). Giữ mỗi câu ≤ 60 ký tự để vừa 1 dòng.
2. Chạy `npm run quotes` → cập nhật `src/data/captions.json` (section **💬 Quote & STT**).
3. `npm run build`.

Không sửa tay `captions.json` cho phần quote: chạy lại `npm run quotes` sẽ ghi đè section đó.
Muốn thêm nhóm caption khác, sửa trực tiếp `src/data/captions.json` theo đúng cấu trúc item hiện có.

---

## Giới hạn đã biết

- **RevenueCat Trusted Entitlements:** sửa body làm SDK báo `verification = .failed`. Đây là thông tin, Locket hiện không chặn. Tầng chính vẫn là Remote Config. Nếu tương lai app chặn chữ ký, build với `--revenuecat off`.
- **AI filter:** cần server thật (ảnh → ảnh, giữ khuôn mặt). Engine cố tình passthrough `stk_*`; đừng bật filter AI trong app. Xem [docs/AI.vi.md](docs/AI.vi.md) để biết cách mở lại.
- **Video dài:** phụ thuộc phiên bản Locket. 60s đã chạy được trên một số bản; máy khác có thể cần `--duration` thấp hơn.
- **Photobooth/khung:** app tự ghép overlay ở client. Nếu Locket đổi API (trả ảnh đã render sẵn), cần backend.
- **MITM:** chỉ áp dụng cho đúng các host trong `[MITM]`; không giải mã toàn bộ traffic.
- **iOS/Shadowrocket:** không hỗ trợ Loon/Quantumult X/Surge (dù cú pháp gần giống).

---

## Bảo mật & riêng tư

- Không có token, không gọi server lạ. Mọi patch chạy trên máy.
- Không upload ảnh/video đi đâu thêm.
- Không chặn thanh toán thật; chỉ mở khoá tính năng phía client.
- Rủi ro ToS của Locket do người dùng tự chịu.

---

## Cấu trúc config

`dist/ProjectMemoria.conf` gồm:

- `[General]` — DNS, bypass LAN, tắt IPv6.
- `[Host]` — chặn `firebaseremoteconfigrealtime`.
- `[Rule]` — REJECT QUIC/UDP (để MITM bắt TCP), chặn Sentry + quảng cáo YouTube, `FINAL,DIRECT`.
- `[Header Rewrite]` — xoá ETag/If-None-Match để tránh 304.
- `[URL Rewrite]` — chặn quảng cáo Google Video / YouTube.
- `[Script]` — 27 hook: 7 hook Locket (`LG_*`) + 20 script mở rộng (YouTube, Spotify, SoundCloud, PicsArt, ...).
- `[Map Local]` — trả rỗng cho quảng cáo `initplayback`.
- `[MITM]` — 30 host.

---

## Miễn trừ

Dự án chạy hoàn toàn trên máy, không liên kết với Locket, Apple hay chủ sở hữu thương hiệu nào.
Assets (khung, sticker, widget) chỉ dùng cho mục đích cá nhân; bạn tự chịu trách nhiệm khi sử dụng.
Rủi ro điều khoản dịch vụ (ToS) của Locket do người dùng tự chịu.
