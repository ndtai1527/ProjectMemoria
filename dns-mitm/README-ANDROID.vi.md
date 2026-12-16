# ProjectMemoria trên Android box (ZeroTier) — miễn phí, không cần VPS

Dành cho box **Allwinner H313, 2GB RAM, Android, có root** (hoặc box Android khác tương tự). Không cần IP công cộng, không cần domain, không cần VPS, không cần bật PC.

```
iPhone (ZeroTier One + Root CA)
   │  VPN ZeroTier: Custom DNS = IP ZeroTier của box (vd 10.147.20.5)
   │
   ├─ Hỏi DNS api.revenuecat.com / firebaseremoteconfig.googleapis.com
   │     → DNS server trên box trả về 10.147.20.5 (IP ZeroTier của box)
   │
   ├─ Kết nối HTTPS tới 10.147.20.5:443 (đi qua ZeroTier, không cần mở port router)
   │     → iptables (root) redirect 443 → 9443
   │     → server Node MITM bằng cert ký Root CA của bạn:
   │        • RevenueCat      → Gold, expires_date xa
   │        • Remote Config   → camera_filter_config (9 nhóm, 75 filter, 40 khung),
   │                            Gold, video 60s, caption, widget, chặn quảng cáo
   │        • Locket API      → huy hiệu Gold, mock Photobooth
   │
   └─ Domain khác → DNS server forward lên Cloudflare/Google DoH; traffic đi thẳng.
```

> ⚠️ **Chỉ dùng cá nhân.** Không bán, không chia sẻ, không thương mại. Việc mở Gold trái ToS Locket có thể bị khoá tài khoản — bạn tự chịu rủi ro.
>
> ⚠️ **Bảo mật:** file `dns-mitm/data/ca.key` + `mitm.key` là chìa khoá giải mã HTTPS của máy tin cậy Root CA này. Chỉ để trên box, KHÔNG gửi ai. Giữ mạng ZeroTier ở chế độ **Private**, chỉ authorize đúng box và iPhone của bạn.

---

## 1. Chuẩn bị Android box

1. **Bật root** theo cách của box (Cài đặt → Tùy chọn nhà phát triển → Root, hoặc app root có sẵn). Kiểm tra sau khi cài Termux: lệnh `su -c id` phải ra `uid=0(root)`.
2. **Cài Termux** (bản F-Droid hoặc GitHub, KHÔNG dùng bản Play Store cũ):
   - Tải APK Termux tại <https://f-droid.org/packages/com.termux/> rồi cài qua USB/ADB hoặc trình duyệt trên box.
   - Box phải cho phép cài ứng dụng ngoài (Unknown sources).
3. Mở Termux, cài gói:
   ```bash
   pkg update && pkg upgrade -y
   pkg install -y nodejs-lts git openssl tsu termux-api
   node -v
   ```
   - Nếu `nodejs-lts` không có trong repo Termux, dùng `pkg install -y nodejs`. Node phải **>= 18** (tốt nhất 20+).
   - `tsu` dùng để chạy lệnh root. Nếu không cài được `tsu`, dùng thẳng `su -c '...'`.
4. Giữ box không ngủ:
   - Cài đặt → Tùy chọn nhà phát triển → bật **Stay awake** (Sạc thì không ngủ).
   - Cài đặt → Ứng dụng → Termux → Pin → **Không hạn chế** (Unrestricted).
   - Nên cắm **dây Ethernet** nếu có; Wi-Fi cũng được nhưng có thể chập chờn.
   - Trong Termux chạy `termux-wake-lock` (giữ CPU thức khi tắt màn hình).

---

## 2. Tạo mạng ZeroTier

1. Đăng ký tài khoản miễn phí tại <https://my.zerotier.com> → **Create A Network**.
2. Ghi lại **Network ID** (16 ký tự hex). Vào network → kiểm tra **IPv4 Auto-Assign** đang bật (mặc định sẽ cấp dải kiểu `10.147.x.y/24`).
3. Cài **ZeroTier One** lên Android box:
   - Nếu box có CH Play: tìm **ZeroTier One** → cài.
   - Nếu không có CH Play: tải APK ZeroTier One từ APKMirror (gói `com.zerotier.one`) rồi cài qua USB/ADB.
   - Mở app → nút **+** → nhập Network ID → **Add Network** → bật công tắc VPN của ZeroTier.
4. Trên ZeroTier Central → network → **Members**: thấy box xuất hiện → tick **Auth** để cho vào mạng. Ghi lại **Managed IP** của box, ví dụ `10.147.20.5`.
   - Nên bấm vào member → ô **Managed IPs** → nhập cố định `10.147.20.5/24` (hoặc IP bạn chọn trong dải) rồi lưu để IP không đổi sau này.

> Chưa cài iPhone vội — làm xong server ở mục 3–4 rồi mới bật Custom DNS trên iPhone để khỏi mất mạng tạm thời.

---

## 3. Cài server lên box (Termux)

```bash
cd ~
git clone --depth 1 https://github.com/ndtai1527/ProjectMemoria.git
cd ~/ProjectMemoria/dns-mitm

# Sinh Root CA + leaf cert MITM + profile chỉ chứa Root CA (không cần domain)
node setup.mjs --ca-only
```

Lệnh này tạo trong `~/ProjectMemoria/dns-mitm/data/`:
- `ca.crt` / `ca.key` — Root CA (hạn 10 năm)
- `mitm.crt` / `mitm.key` — leaf cert cho 4 host Locket (hạn 800 ngày)
- `ProjectMemoria.mobileconfig` — profile iOS chỉ chứa Root CA

Tạo file cấu hình:

```bash
cd ~/ProjectMemoria/dns-mitm
cp .env.android.example .env
nano .env
```

Sửa **`PUBLIC_IP`** thành IP ZeroTier của box (ví dụ `10.147.20.5`), các dòng còn lại giữ nguyên:

```env
DOMAIN=box.local
PUBLIC_IP=10.147.20.5
PORT=9443
DOH_CERT=./data/mitm.crt
DOH_KEY=./data/mitm.key
PROFILE_CA_ONLY=1
DNS_UDP_PORT=5353
PROFILE_HTTP_PORT=8080
KEEPALIVE_INTERVAL_MS=0
UPSTREAM_DOH=https://cloudflare-dns.com/dns-query,https://dns.google/dns-query
```

### Thêm rule iptables (chỉ cần 1 lần, nhưng phải chạy lại mỗi lần reboot — xem mục 6)

MITM bắt buộc nghe cổng 443 và DNS là cổng 53; Node chạy dưới user Termux thường (không cần root) ở cổng 9443/5353, root chỉ redirect:

```bash
su -c 'iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-ports 9443'
su -c 'iptables -t nat -A PREROUTING -p udp --dport 53 -j REDIRECT --to-ports 5353'
```

Nếu `su` báo lỗi cú pháp, thử `tsu` rồi chạy lần lượt:
```bash
iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-ports 9443
iptables -t nat -A PREROUTING -p udp --dport 53 -j REDIRECT --to-ports 5353
exit
```
Nếu không tìm thấy `iptables`, dùng đường dẫn `/system/bin/iptables`.

### Chạy server

```bash
cd ~/ProjectMemoria/dns-mitm
nohup node server.mjs >> ~/pm.log 2>&1 &
sleep 1
tail -n 20 ~/pm.log
```

Log phải thấy:

```
ProjectMemoria DNS+MITM đang chạy cổng 9443
Chế độ    : Root CA only (Android box + ZeroTier)
Hijack IP   : 10.147.20.5
Host MITM   : api.revenuecat.com, firebaseremoteconfig.googleapis.com, ...
DNS UDP     : 0.0.0.0:5353
Profile HTTP: http://10.147.20.5:8080/projectmemoria.mobileconfig
```

Kiểm tra nhanh trong Termux:

```bash
# Profile HTTP trả được?
curl -s http://127.0.0.1:8080/health | head -c 100; echo
# Trang chủ HTTPS local (bỏ qua xác thực cert vì mới chỉ có Root CA riêng)
curl -sk https://127.0.0.1:9443/health | head -c 100; echo
```

---

## 4. Cài lên iPhone

1. **ZeroTier One** trên App Store (yêu cầu iOS 12+ — máy iOS 15.6 của bạn chạy được).
2. Mở ZeroTier → **+** → nhập Network ID → **bật "Use Custom DNS servers"** → nhập **IP ZeroTier của box** (`10.147.20.5`) → Add Network → bật VPN.
   - Nếu app không có ô Custom DNS: vào ZeroTier Central → Members → authorize iPhone trước, rồi thử lại/ cập nhật app ZeroTier.
3. Quay lại ZeroTier Central → Members → tick **Auth** cho iPhone.
4. Trên iPhone mở Safari: `http://10.147.20.5:8080/projectmemoria.mobileconfig`
   - Cho phép tải profile → **Đóng**.
   - Nếu Safari không chịu tải qua HTTP: dùng AirDrop/Email gửi file `~/ProjectMemoria/dns-mitm/data/ProjectMemoria.mobileconfig` từ box sang iPhone rồi mở file, hoặc copy lên một link HTTPS bất kỳ (file này chỉ chứa cert công khai + cấu hình, không chứa private key).
5. **Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị → ProjectMemoria (Locket Gold) → Cài đặt** (nhập mật khẩu máy).
6. **Bật tin cậy Root CA** (bắt buộc):
   **Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng chỉ** → bật **ProjectMemoria Root CA**.
7. Mở Safari kiểm tra `http://10.147.20.5:8080/health` (qua ZeroTier) thấy trang là được; sau đó mở Locket.
8. Xem log trên box để chắc chắn request đã tới:
   ```bash
   tail -f ~/pm.log
   ```
   Sẽ thấy các dòng kiểu:
   ```
   firebaseremoteconfig.googleapis.com POST /v1/projects/... -> 200 [patched]
   api.revenuecat.com GET /v1/subscribers/... -> 200 [patched]
   us-central1-locket-4252a.cloudfunctions.net POST /generateFilteredImage -> 200 [mock]
   ```
   Nếu app chưa nhận Gold/khung: vuốt đóng hẳn Locket rồi mở lại.

> **Lưu ý:** ZeroTier VPN phải **luôn bật** khi dùng Locket (vì DNS và kết nối tới box đi qua ZeroTier). Khi tắt ZeroTier, DNS trở về bình thường, iPhone vẫn có mạng bình thường nhưng Locket sẽ không còn Gold/khung (không bị mất mạng như profile DoH).

---

## 5. Kiểm tra nhanh nếu có lỗi

| Triệu chứng | Nguyên nhân / cách xử lý |
|---|---|
| iPhone mất mạng sau khi bật Custom DNS | Server trên box chưa chạy, hoặc thiếu rule `udp 53 -> 5353`, hoặc `PUBLIC_IP` trong `.env` không đúng IP ZeroTier của box. Tắt VPN ZeroTier để có mạng lại, kiểm tra `~/pm.log`, `su -c 'iptables -t nat -L PREROUTING -n -v'` |
| Không mở được `http://10.147.20.5:8080/` trên iPhone | Box/iPhone chưa được authorize trong ZeroTier Central; VPN ZeroTier trên iPhone/box chưa bật; IP sai; Android tắt ngầm app ZeroTier (đặt Pin → Không hạn chế cho cả ZeroTier) |
| Mở Locket nhưng không có Gold/khung | Xem `tail -f ~/pm.log`: nếu **không có dòng request nào** → DNS chưa trỏ về box (kiểm tra Custom DNS trong app ZeroTier, bật/tắt lại VPN). Nếu có `[patched]` → đóng hẳn Locket mở lại |
| Locket báo lỗi mạng | Thiếu rule `tcp 443 -> 9443` (kiểm tra `iptables -t nat -L PREROUTING -n -v`), hoặc server chưa chạy |
| Safari báo "Không thể xác minh máy chủ" | Chưa bật tin cậy Root CA (mục 4.6) |
| `su: not found` / không có quyền root | Bật lại root trong cài đặt box, cấp quyền root cho Termux trong app quản lý root |
| Termux bị tắt khi tắt màn hình | `termux-wake-lock`; Pin → Không hạn chế; bật Stay awake trong Tùy chọn nhà phát triển |
| Box khởi động lại mất rule iptables / server | Làm mục 6 |
| Lỗi upstream 502 | Box mất Internet hoặc không ra được Cloudflare/Google; kiểm tra Wi-Fi/Ethernet trên box |

---

## 6. Tự chạy khi box khởi động

### Cách 1: Termux:Boot (dễ nhất)
1. Cài **Termux:Boot** từ F-Droid: <https://f-droid.org/packages/com.termux.boot/> → mở app một lần (để hệ thống cho phép chạy script khi boot).
2. Tạo script:
   ```bash
   mkdir -p ~/.termux/boot
   nano ~/.termux/boot/start.sh
   ```
   Nội dung:
   ```sh
   #!/data/data/com.termux/files/usr/bin/sh
   termux-wake-lock

   su -c 'iptables -t nat -C PREROUTING -p tcp --dport 443 -j REDIRECT --to-ports 9443 2>/dev/null || iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-ports 9443'
   su -c 'iptables -t nat -C PREROUTING -p udp --dport 53 -j REDIRECT --to-ports 5353 2>/dev/null || iptables -t nat -A PREROUTING -p udp --dport 53 -j REDIRECT --to-ports 5353'

   cd "$HOME/ProjectMemoria/dns-mitm"
   nohup node server.mjs >> "$HOME/pm.log" 2>&1 &
   ```
   ```bash
   chmod +x ~/.termux/boot/start.sh
   ```
3. Trong cài đặt Android của box: thêm **Termux**, **Termux:Boot**, **ZeroTier** vào danh sách tự khởi động / Pin → Không hạn chế (một số box có "Startup manager" riêng).
4. Trong ZeroTier app trên box: bật tự kết nối (nếu có), và trong Android Settings → VPN → ZeroTier → bật **Always-on VPN** nếu box hỗ trợ.
5. Khởi động lại box để thử: sau ~1 phút mở iPhone kiểm tra `http://10.147.20.5:8080/health`.

### Cách 2: Magisk / root script (nếu box root bằng Magisk)
Đặt script tương tự vào `/data/adb/service.d/pm.sh` (chmod 755) — script chạy với quyền root lúc boot; khi đó có thể bỏ `su -c` và chạy `node` trực tiếp bằng user Termux hoặc root.

---

## 7. Cập nhật & bảo trì

- **Cập nhật engine mới** (khi repo có build mới trong `dist/`):
  ```bash
  cd ~/ProjectMemoria && git pull
  pkill -f 'node server.mjs' || true
  cd ~/ProjectMemoria/dns-mitm
  nohup node server.mjs >> ~/pm.log 2>&1 &
  ```
- **Leaf cert MITM hết hạn (~800 ngày)**: Root CA không đổi nên iPhone **không cần cài lại**:
  ```bash
  cd ~/ProjectMemoria/dns-mitm
  node setup.mjs --ca-only --leaf
  pkill -f 'node server.mjs' || true
  nohup node server.mjs >> ~/pm.log 2>&1 &
  ```
- **Tạo lại toàn bộ CA**: `node setup.mjs --ca-only --force` → phải cài lại profile Root CA trên iPhone.
- **Gỡ hẳn**: xoá profile ProjectMemoria trên iPhone (Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị) + tắt/xoá VPN ZeroTier; trên box `pkill -f 'node server.mjs'`, xoá `~/.termux/boot/start.sh` và thư mục `~/ProjectMemoria`.

---

## 8. Ghi chú kỹ thuật

- 4 host Locket bị DNS trả về IP ZeroTier của box: `api.revenuecat.com`, `firebaseremoteconfig.googleapis.com`, `api.locketcamera.com`, `us-central1-locket-4252a.cloudfunctions.net`.
- Chặn NXDOMAIN: `firebaseremoteconfigrealtime.googleapis.com`, `sentry.io` (+ subdomain).
- DNS server UDP nghe cổng 5353, root redirect UDP 53 → 5353; MITM HTTPS nghe 9443, root redirect TCP 443 → 9443. Node chạy quyền Termux thường (không root) để an toàn hơn.
- iPhone dùng ZeroTier Custom DNS trỏ về box nên không cần domain, không cần Let's Encrypt; cert HTTPS cho 4 host Locket do Root CA của bạn ký.
- Khi tắt ZeroTier VPN, iPhone dùng DNS bình thường, không bị mất mạng.
- Engine dùng lại đúng `dist/ProjectMemoria.js` qua `node:vm`, nên mọi bản vá Gold/khung/caption/widget đều dùng chung với bản Shadowrocket/VPS.
- TLS upstream được xác thực bình thường (không bỏ qua cert thật của RevenueCat/Google/Locket).
