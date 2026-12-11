# Cài đặt ProjectMemoria trên Shadowrocket

> Thời gian: ~10 phút. Cần iPhone/iPad đã cài Shadowrocket (bản trả phí).

## 0. Chuẩn bị

- Repo đã push lên GitHub **public**, có `dist/` và `assets/`.
- Node ≥ 20 nếu muốn build lại trên máy tính.
- Shadowrocket đã cài và đang dùng được (có node/subscription).

Kiểm tra nhanh bằng trình duyệt điện thoại:

```
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.conf
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.js
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/assets/frames/khung_anh_o_kitty_v_sao.png
```

Cả 3 phải mở được nội dung. Nếu 404: sai user/repo/nhánh, repo private, hoặc chưa push `dist/`.

> GitHub raw phân biệt **hoa/thường**. `ProjectMemoria` khác `locketgold`.

---

## 1. Cài chứng chỉ CA của Shadowrocket

1. Shadowrocket → tab **Settings** → mục **Certificate** → **Install Certificate**.
2. iOS hỏi cài profile → **Allow** → vào **Settings (iOS)** → **General** → **VPN & Device Management** → cài profile.
3. Vào **Settings (iOS)** → **General** → **About** → **Certificate Trust Settings** → bật tin cậy cho **Shadowrocket**.

Không làm bước 3 thì HTTPS Decrypt bật nhưng không giải mã được → script không chạy.

---

## 2. Bật HTTPS Decrypt

1. Shadowrocket → tab **Settings** → **HTTPS Decrypt** (hoặc **MITM**) → bật.
2. Kiểm tra danh sách host có:
   - `api.revenuecat.com`
   - `firebaseremoteconfig.googleapis.com`
   - `api.locketcamera.com`
   - `*.locketcamera.com`
   - `us-central1-locket-4252a.cloudfunctions.net`

Nếu import `.conf`, danh sách này được tự điền từ `[MITM]`. Nếu dùng `.sgmodule`, nó được **append**.

---

## 3. Thêm config

### Cách A — dùng `.conf` (khuyên dùng)

1. Copy URL:
   ```
   https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.conf
   ```
2. Shadowrocket → tab **Config** → dấu `+` (góc trên) → dán URL → **Download**.
3. Config xuất hiện trong danh sách → chạm để chọn (dấu ✓).
4. Bật **Connect** ở Home.

`.conf` thay thế config đang dùng. **Không chứa node proxy** nên node/subscription của bạn vẫn còn; chỉ rule/script/MITM thay đổi.

### Cách B — dùng `.sgmodule` (bổ sung)

1. Copy URL:
   ```
   https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.sgmodule
   ```
2. Shadowrocket → **Config** → **Modules** (hoặc `+` → Module) → dán URL → cài.
3. Module chỉ thêm rule/script, **không** thay config hiện tại.

Dùng B nếu bạn đã có config riêng và không muốn mất.

---

## 4. Đặt chế độ định tuyến

Shadowrocket → Home → **Global Routing**:

- **Config** — rule trong config quyết định. Khuyên dùng: Locket đi thẳng, MITM vẫn hoạt động.
- **Proxy** — mọi traffic qua node. Dùng khi mạng chặn Locket.
- **Direct** — không qua node. MITM vẫn có thể chạy nếu Connect bật.

Nếu dùng `.conf` và muốn toàn bộ traffic qua proxy, sửa dòng cuối `[Rule]`:

```
FINAL,PROXY
```

---

## 5. Kiểm tra hoạt động

1. Tắt hẳn Locket (vuốt lên) rồi mở lại.
2. Đợi 2–5 giây sau khi vào camera.
3. Kỳ vọng:
   - Popup **Đã kích hoạt Locket Gold**.
   - Thanh video hiện **60s** (hoặc mức bạn build).
   - Mở filter → thấy nhóm **Photobooth**, **Khung viền**, **Vui nhộn**.
   - Chọn khung → chụp → ảnh có viền, không báo lỗi.
4. Kiểm tra Gold: vào profile → badge Gold; thử filter khoá.

---

## 6. Cập nhật

Khi sửa code:

```bash
npm run build
git add dist src assets
git commit -m "build: ..."
git push
```

Sau đó trong Shadowrocket:

- `.conf`: mở config → **Update** (hoặc tải lại từ URL).
- `.sgmodule`: mở module → **Update**.
- Script có `?v=<hash>` mới nên không bị cache cũ.

---

## 7. Gỡ cài đặt

1. Shadowrocket → Config → bỏ chọn config ProjectMemoria (chọn config cũ / Default).
2. Xoá module nếu đã cài.
3. Tắt HTTPS Decrypt nếu không dùng nữa.
4. (Tuỳ chọn) Xoá profile chứng chỉ trong Settings iOS.

---

## Ghi chú

- Không cần jailbreak.
- Không cần đăng nhập tài khoản lạ.
- Không ảnh hưởng ảnh/video đã đăng; chỉ đổi cách app đọc config.
- Nếu app tự cập nhật và tính năng ngừng hoạt động, xem [TROUBLESHOOT.vi.md](TROUBLESHOOT.vi.md).
