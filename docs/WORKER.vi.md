# Worker ghép khung (Cloudflare) — ProjectMemoria

> Dùng cho bộ khung PNG tự chọn (Hello Kitty, Shin-chan, photobooth 4 ô…).
> **Không AI**, không gửi ảnh đi đâu ngoài Worker của bạn (ảnh chỉ nằm trong RAM).

**Đang dùng:** `https://projectmemoria-frame.ductai1527.workers.dev` (đã deploy,
**không đặt khoá** — module là mã nguồn mở nên khoá nằm trong JS cũng chỉ là
hình thức; build `dist` hiện tại đã bật Worker).

## Vì sao cần Worker

App Locket bản App Store **không tự vẽ** lớp PNG tải từ URL ngoài:

- Bảng filter chỉ hiện id kèm định nghĩa trong `camera_filter_config`.
- Khi chụp, app gọi `generateFilteredImage` và chờ server trả ảnh **đã ghép**.
- Shadowrocket chạy JS nhưng không decode/encode được JPG/PNG → không tự ghép được.

Ba repo độc lập (B1sTeam, Xwuan, tduck1412) đều ghép ảnh ở server. Bản này dùng
đúng cách đó, nhưng Worker nằm trong tài khoản Cloudflare của bạn.

## Luồng

```
Locket (chọn khung) ──► generateFilteredImage
        │
        ▼
Shadowrocket (ProjectMemoria.js)
        │  POST /burn  (nguyên body request, có imageUrl + filterId)
        ▼
Cloudflare Worker ──► tải ảnh chụp + PNG khung
        │            cover-crop 1024×1024 → vẽ khung (alpha)
        ▼
JSON { result.outputUrl: "data:image/jpeg;base64,..." } ──► app lưu ảnh đã ghép
```

Nếu Worker lỗi/timeout, module tự trả ảnh gốc để app **không báo lỗi bộ lọc**.
Watchdog phía module là 15s (`LG_WORKER_TIMEOUT_MS`): callback không về thì trả
ảnh gốc thay vì treo request.

### Kích thước response (quan trọng)

`outputUrl` là data URL của ảnh JPEG 1024×1024 (~200 KB base64). Response chỉ
trả **3 bản** (`result.outputUrl`, `result.data.outputUrl`,
`data.outputUrl`) ≈ 615 KB; app đọc `result.outputUrl`. Bản cũ lặp data URL ở
15 vị trí nên response phình **7.5×**
(đo được 3.08 MB với ảnh 205 KB; ảnh chụp thật còn lớn hơn) — Shadowrocket
không nhận nổi body đó nên request treo, app báo lỗi và beacon
`filter_worker` không bao giờ được gửi. Thêm trường URL mới thì cập nhật test
`test/engine.test.mjs` ("Worker: request khung được chuyển sang Worker") và giữ
response dưới ~1 MB.

## Deploy (một lần)

Yêu cầu: Node ≥ 20, tài khoản Cloudflare + **Workers Paid ($5/tháng)**. Ghép ảnh
1024×1024 tốn ~1.2s CPU, Workers Free (10ms) sẽ lỗi `1102`.

```bash
cd worker
npm install
npx wrangler login
# Không đặt PM_KEY: file JS công khai nên khoá sẽ lộ; chỉ cần khi muốn chặn ké.
npx wrangler deploy
```

Kết quả có dạng:

```
https://projectmemoria-frame.<account>.workers.dev
```

Kiểm tra:

```bash
curl https://projectmemoria-frame.<account>.workers.dev/health
# {"ok":true,"service":"projectmemoria-frame","version":"1.0.0","frames":47,"diag":true}
```

Xem trước ghép ảnh (không cần app):

```
https://projectmemoria-frame.<account>.workers.dev/burn?f=<filterId>&u=<URL ảnh https>
```

Trả thẳng file JPEG 1024×1024.

## Chẩn đoán thiết bị (`/diag`)

Module gửi beacon nhỏ mỗi khi gặp Remote Config / request filter. Dữ liệu nằm
trong KV `PM_DIAG` (TTL 7 ngày), **không** chứa ảnh hay nội dung cá nhân:

```
GET /diag?e=rc_patched&keys=359&groups=9&picker=75&remote=40
GET /diag?e=rc_request
GET /diag?e=filter_request&f=pb_photobooth_4cut&m=1
GET /diag/list     → 100 sự kiện mới nhất (mở, không cần khoá)
GET /diag/clear    → xoá beacon
```

Tạo KV (một lần) rồi thêm binding vào `wrangler.toml`:

```bash
npx wrangler kv namespace create PM_DIAG
# [[kv_namespaces]] binding = "PM_DIAG"  id = "<id trả về>"
npx wrangler deploy
```

Xem nhanh từ máy tính:

```bash
curl https://projectmemoria-frame.<account>.workers.dev/diag/list
```

Nếu **không** có `rc_request` / `rc_patched` khi mở Locket → app không gọi
endpoint Remote Config (hoặc đang dùng cache): tắt hẳn Locket khỏi đa nhiệm,
mở lại; nếu vẫn không có, cài lại Locket để xoá cache cấu hình.

## Nối vào module

Build lại kèm URL Worker (**không cần khoá**):

```bash
npm run build -- \
  --worker https://projectmemoria-frame.<account>.workers.dev
```

Hoặc đặt biến môi trường để `npm test` (build lại `dist/`) không làm mất URL:

```powershell
$env:LG_WORKER = "https://projectmemoria-frame.<account>.workers.dev"
npm test
npm run build
```

Rồi commit `dist/`, push, cập nhật config trong Shadowrocket (nút Update) và
tắt hẳn Locket khỏi đa nhiệm để Remote Config nạp lại.

Kiểm tra nhanh trong app: chọn 1 khung của bạn → chụp → ảnh phải có viền.
Nếu ảnh sạch (không viền) mà caption là tên khung, xem `LocketGold.diag`:

- `phase:"filter", reason:"worker"` → Worker đã trả ảnh ghép.
- `phase:"filter", reason:"worker_fail"` → Worker lỗi; mở
  `https://<worker>/health` và xem log `wrangler tail`.
- `phase:"filter", reason:"mock"` → build chưa có URL Worker.

## Cấu hình

`wrangler.toml` → `[vars]`:

| Biến | Ý nghĩa |
|---|---|
| `ASSET_BASE` | Gốc chứa `assets/` (mặc định jsDelivr của repo). Đổi sang R2/Pages nếu muốn. |
| `PHOTO_UA` | User-Agent khi tải ảnh chụp từ CDN Locket. |

Secret (tuỳ chọn, **không khuyến khích** vì module công khai):

| Secret | Ý nghĩa |
|---|---|
| `PM_KEY` | Nếu đặt, module phải gửi `X-PM-Key`; nhưng khoá nằm trong JS công khai nên chỉ là chốt chặn nhẹ. Không đặt = Worker mở. |

## CPU / chi phí

Mỗi ảnh cần decode + crop/resize + composite + encode. Đo trên máy local
(Photon WASM): ~1.2s CPU cho ảnh 1024×1024.

- **Workers Free**: giới hạn 10ms CPU/request → chắc chắn lỗi `1102`.
- **Workers Paid** ($5/tháng): 30s CPU mặc định → thoải mái. Đây là mức cần dùng.

## Thêm khung mới

1. Bỏ PNG vào `assets/frames/`.
2. `npm run catalog` → sinh lại `src/data/filters.json` (id = tên file không đuôi).
3. `npm run worker:frames` → sinh `worker/src/frames.ts`.
4. `cd worker && npx wrangler deploy` (nếu chỉ thêm ảnh thì không cần deploy lại
   Worker, vì Worker tải PNG theo URL do module gửi).
5. `npm run build -- --worker <url>` → push `dist/`.

## Giới hạn

- Ảnh được cover-crop về vuông 1024×1024 (giống khung Locket).
- Frame PNG phải là ảnh vuông hoặc sẽ bị scale về 1024×1024.
- Photobooth 4 ô thật (ghép 4 tấm) chưa làm — hiện chỉ vẽ 1 khung lên 1 ảnh.
- AI filter (`stk_*`) vẫn đi thẳng ra server Locket, không qua Worker.
