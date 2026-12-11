# Xử lý sự cố — ProjectMemoria

## 1. Không có gì thay đổi sau khi cài

| Nguyên nhân | Cách kiểm tra / sửa |
|---|---|
| Chưa bật HTTPS Decrypt | Shadowrocket → Settings → bật HTTPS Decrypt |
| Chưa tin cậy CA | iOS Settings → General → About → Certificate Trust Settings |
| Chọn sai config | Tab Config → dấu ✓ phải nằm ở ProjectMemoria |
| Chưa Connect | Home → Connect; icon VPN phải hiện |
| Global Routing = Direct + rule chặn | Đổi sang **Config** hoặc **Proxy** |
| App dùng cache | Tắt hẳn Locket, mở lại; đợi 5 giây |
| Script 404 | Mở URL script bằng trình duyệt; kiểm tra user/repo/nhánh/case |

---

## 2. Video vẫn 15 giây

1. Kiểm tra build đúng: `dist/manifest.json` → `duration`.
2. Kiểm tra `[Script]` có `LG_RC_Response` và URL script mở được.
3. Xoá cache 304: config đã có `[Header Rewrite]`; nếu bạn tự sửa, giữ các dòng `header-del if-none-match`.
4. Thử tắt app, bật máy bay 2 giây rồi bật lại (đổi mạng để RC refresh).
5. Một số bản Locket giới hạn cứng thấp hơn; build lại:
   ```bash
   npm run build -- --duration 40
   ```

---

## 3. Photobooth báo "Không thể áp dụng bộ lọc"

- Kiểm tra filter đang chọn **không phải** `stk_*`. AI filter không được hỗ trợ.
- Mở bằng trình duyệt: URL ảnh asset phải trả ảnh, không 404.
- Kiểm tra `[Script]` có `LG_PB_Request` với pattern `generateFilteredImage`.
- Kiểm tra `requires-body=true` cho script đó.
- Thử đổi kiểu mock — một số bản Shadowrocket chỉ nhận 1 dạng:
  ```bash
  npm run build -- --mock-shape direct
  # hoặc
  npm run build -- --mock-shape wrapped
  ```
- Nếu vừa đổi host: build lại để asset URL đúng.

## 4. Bảng filter trống / không có cửa sổ chọn khung

Bản hiện tại dùng **đúng snapshot Gold đang chạy** (đối chiếu
`huanminh254/locket-gold/locket_gold.js` + `hachlo` + `HexDen`):

- **cả hai kiểu tên**: `showFilterButton`/`show_filter_button`,
  `createLookButtonEnabled`/`create_look_button_enabled`,
  `allowsCustomFilters`/`allows_custom_filters`,
  `referenceImageAttachmentEnabled`, `sheetEnabled`, `openSheetImmediately`,
  `pickerFilters`, `filterGroups`, `sheetFilters`, `remoteFilters`, `filters`
  (kèm alias snake_case);
- bộ key "đã mua": `is_subscriber`, `all_filters_free`, `can_use_all_filters`,
  `unlocked`, `allow_saving_all`, `free_filters: ["all"]`, `holiday_filters_*`;
- `sheetFilters`: **6 nhóm chuẩn của Locket** (Goofy / Looks / Celebrate / Cute /
  Costumes / Holidays) — id app đã biết — cộng **3 nhóm khung của mình**;
- `pickerFilters`: 75 id (35 chuẩn + 40 khung của mình);
- `remoteFilters`: **định nghĩa đầy đủ 40 khung của mình**, kiểu
  `style:"legacy"`, `type:"overlay"`, `filterType:"overlay"` (khung PNG là
  overlay). `title` trong entry là **String**, KHÔNG phải object.

### Hai lỗi từng làm mất nút filter

1. **`entries.camera_filters` bị ghi đè thành `"enabled"`.** Snapshot Gold thật
   dùng chính key này để chứa **JSON catalog** (giống `camera_filter_config`).
   Engine cũ merge `flags.json` nên ghi `"enabled"` → app parse JSON lỗi, không
   vẽ nút. Bản mới ghi `entries.camera_filters = camera_filter_config` (cùng JSON).
2. **`title` trong `remoteFilters` là object `{en, vi}`.** App decode `title`
   kiểu String; object làm decode hỏng cả bảng chọn (im lặng, không báo lỗi).
   Bản mới dùng `title` String.

`filters.json → locketPicker` giữ 6 nhóm chuẩn; `filters.json → groups` + `filters`
sinh 3 nhóm khung + `remoteFilters`. Icon nhỏ nằm ở `assets/icons/<id>.png`
(160×160) để bảng chọn không tải cả ảnh khung 1024×1024.

Không bọc config vào `celebrity_filter_config` nữa (HaChlo/HexDen đều bỏ trống;
bản trước bọc vào đây có thể làm app trộn catalog celebrity).

Top-level entries `showFilterButton` / `createLookButtonEnabled` /
`allowsCustomFilters` (camelCase + snake_case) và `cache_ttl_seconds` /
`client_cache_ttl_sec` = `"0"` cũng được ghi — app bản mới đọc các key này để
hiện nút và bỏ cache cấu hình.

**Chẩn đoán nhanh:** mỗi lần vá Remote Config, module báo notification
“Đã vá Remote Config: 9 nhóm · 75 filter · 40 khung riêng”. Nếu **không thấy**
notification khi mở Locket → app không gọi endpoint Remote Config (hoặc đang dùng
cache): xoá app khỏi đa nhiệm, tắt/bật lại Locket, hoặc cài lại Locket để xoá
cache. Beacon cũng được gửi về Worker: `GET /diag/list` (không cần khoá).

- 7 id photobooth cũ vẫn được Worker ánh xạ sang PNG của mình
  (`filters.json → locketAliases`), dùng chung cho engine và
  `tools/gen-worker-frames.mjs`.
- Kiểm tra `unlocked_filters`, `camera_filter_sheet_selection_enabled`,
  `camera_filters_enabled`, `camera_filter_sheet_enabled`,
  `camera_filter_picker_enabled` = `true` trong `flags.json`.
- Ảnh khung/icon phải tải được từ `assetBase` (mặc định jsDelivr). Icon vỡ / 404 →
  xem mục 4b bên dưới về asset.
- Muốn thêm khung: bỏ PNG vào `assets/frames/` → `npm run catalog` → tạo icon
  trong `assets/icons/` → `npm run worker:frames` →
  `npm run build -- --worker <url>` → deploy Worker.

## 4b. Chụp xong không có viền / caption là tên khung

- Ảnh không viền + caption là tên khung = app đã gọi `generateFilteredImage`
  nhưng server chỉ trả ảnh gốc (mock) — tức **chưa nối Worker** hoặc Worker lỗi.
- Kiểm tra `LocketGold.diag`:
  - `phase:"filter", reason:"worker"` → Worker đã trả ảnh ghép.
  - `phase:"filter", reason:"worker_fail"` → Worker lỗi/timeout.
  - `phase:"filter", reason:"mock"` → build chưa có `--worker` (hoặc `$httpClient`
    không có trong Shadowrocket bản của bạn).
- Dựng + nối Worker theo `docs/WORKER.vi.md`, build lại kèm
  `--worker https://<worker>.workers.dev`.
- Nếu caption tên khung vẫn xuất hiện dù ảnh đã có viền: đó là hành vi của app khi
  filter đi qua nhánh server; có thể xoá caption đó trước khi gửi (xem mục 8b).

## 4c. Asset khung 404 / icon vỡ

- Mặc định build dùng **jsDelivr** cho ảnh (`cdn.jsdelivr.net/gh/<user>/<repo>@main/assets`)
  vì raw.githubusercontent bị bóp băng thông ở VN → icon tải chậm/không tải.
  Đổi bằng `npm run build -- --asset-base https://...`.
- GitHub raw phân biệt hoa/thường → tên file phải khớp chính xác.
- Repo private → raw/jsDelivr trả 404; đổi sang public hoặc host khác (Pages/R2).
- Worker dùng chính `ASSET_BASE` này để tải PNG khung khi ghép ảnh.

## 5. Không thấy badge Gold

- Remote Config là tầng chính; RevenueCat chỉ phụ.
- Nếu `verification = .failed` trong log: bình thường, Locket hiện không chặn.
- Thử build `--revenuecat off` để loại trừ.
- Đảm bảo `api.locketcamera.com` nằm trong MITM.

## 6. App bị treo / request timeout

- Một script trả `$done({})` ở pha response → body rỗng. Bản này đã tránh; nếu bạn sửa engine, đừng làm vậy.
- Body quá lớn: engine chỉ đọc JSON API (không đọc body upload ảnh/video), và trả nguyên body gốc nếu không parse được.
- Gzip: engine trả `bodyBytes` nguyên vẹn; nếu bản Shadowrocket không hỗ trợ, tắt `Accept-Encoding` (đã làm ở request).

## 7. 304 Not Modified

- Triệu chứng: config cũ vẫn dùng, flag không đổi.
- Nguyên nhân: `If-None-Match` / ETag.
- Config đã xoá ở `[Header Rewrite]` + request script. Nếu bạn dùng `.sgmodule`, kiểm tra module đã bật.
- Thử Clear cache trong Shadowrocket (Settings → Clear Cache) rồi mở lại app.

## 8. Danh sách filter trống hoặc thiếu nhóm

- `camera_filter_config` do engine sinh; nếu JSON lỗi, app bỏ qua.
- Bản này copy nguyên `sheet_filters` + `picker_filters` + bộ key "đã mua" của
  HexDen (`is_subscriber`, `all_filters_free`, …), kèm `celebrity_filter_config`
  bọc cùng config. Không ghi `remoteFilters`. Chi tiết: mục 4.
- Chạy `npm run check` để validate.
- Kiểm tra `src/data/filters.json`: `locketPicker.picker` phải bằng hợp các
  `filter_ids` của `locketPicker.groups`; `locketAliases` phải trỏ tới id có trong
  `filters`. (Build/check báo lỗi nếu lệch.)
- Nếu chỉ thấy vài mục: app đang giữ cache cũ — xoá app khỏi đa nhiệm rồi mở lại;
  hoặc icon ảnh không tải được (xem mục 4c).
- Nếu bạn tự sửa dữ liệu, chạy lại build (không sửa tay `dist/`).

## 8b. Caption / quote không hiện hoặc thiếu

- Caption nằm trong `entries.overlay_items` của Remote Config; phải có `LG_RC_Response` chạy.
- Chạy `npm run quotes` rồi `npm run build` nếu vừa sửa `src/data/quotes.json`.
- `npm test` kiểm tra `overlay_items` đủ số, `overlay_id` không trùng và có section quote.
- App có thể giới hạn số caption hiển thị; bớt item trong `quotes.json` nếu cần.
- Xoá app khỏi đa nhiệm rồi mở lại để RC nạp lại danh sách.

## 9. Lỗi chứng chỉ / SSL

- Cài lại profile CA và bật trust.
- Tắt các app VPN khác đang chiếm VPN slot.
- Đảm bảo giờ hệ thống đúng (chứng chỉ có hạn).

## 10. Muốn quay lại như cũ

1. Config → chọn config cũ / Default.
2. Xoá module ProjectMemoria.
3. Tắt HTTPS Decrypt nếu không cần.
4. Xoá profile CA (tuỳ chọn).
5. Xoá app Locket và cài lại nếu app đã cache config quá lâu.

---

## Gỡ lỗi nâng cao

Engine ghi chẩn đoán vào `$persistentStore` key `LocketGold.diag` (JSON):

```
{ version, lastAt, events, phase, reason, rcKeys, filters, widget, ... }
```

Không có UI xem trực tiếp. Có thể tạo một script cron tạm thời để đọc và `$notify`, hoặc thêm tạm vào cuối engine:

```js
$notify('ProjectMemoria', 'diag', $persistentStore.read('LocketGold.diag') || 'empty');
```

Nhớ bỏ đoạn debug sau khi xong (không commit).
