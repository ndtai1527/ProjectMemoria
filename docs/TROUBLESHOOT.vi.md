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

## 4. Khung hiện nhưng ảnh trắng / icon vỡ / thiếu khung

- Asset 404 → sai base URL hoặc chưa push `assets/`.
- Mặc định build dùng **jsDelivr** cho ảnh (`cdn.jsdelivr.net/gh/<user>/<repo>@main/assets`)
  vì raw.githubusercontent bị bóp băng thông ở VN → icon tải chậm/không tải, filter hiện thiếu.
  Đổi bằng `npm run build -- --asset-base https://...`.
- GitHub raw phân biệt hoa/thường → tên file phải khớp chính xác.
- Repo private → raw trả 404; đổi sang public hoặc host khác (Pages/Worker).
- Build kiểm tra asset tồn tại; nếu bạn thêm file mới, chạy `npm run catalog` rồi build.
- Khung/sticker dùng `camera_frame_config` + `photo_frame_event` (engine sinh từ `filters.json`).
  Thiếu 2 key này (hoặc thiếu `unlocked_filters`,
  `camera_filter_sheet_selection_enabled`) thì app có thể không hiện nhóm khung.
- Locket bản cũ có thể chỉ đọc một phần `pickerFilters`; nếu khung nằm sau quá nhiều
  photobooth, thử build lại với danh sách khung đứng trước (sửa `picker` trong
  `src/data/filters.json`).
- Photobooth 4-cut cần server ghép 4 ảnh + khung rồi trả `data:image/...;base64`;
  script Shadowrocket không xử lý ảnh được → nếu chỉ ra 1 tấm là giới hạn hiện tại,
  cần backend (ví dụ Cloudflare Worker).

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
- `camera_frame_config` / `photo_frame_event` cũng do engine sinh; chúng quyết định
  danh sách khung/sticker và khung gắn lên ảnh chụp.
- Chạy `npm run check` để validate.
- Kiểm tra `filters.json` có `groups` và `picker`.
- Nếu group photobooth đứng trước làm khung bị che trên bản Locket cũ, đổi thứ tự
  `picker` (khung trước, photobooth sau) rồi build lại.
- Nếu bạn tự sửa `filters.json`, chạy lại build (không sửa tay `dist/`).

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
