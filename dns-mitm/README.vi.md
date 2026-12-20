# ProjectMemoria DNS + MITM (DoH + Root CA) — hướng dẫn tự dựng

> **Không có VPS / không đăng ký được Oracle?** Có hướng miễn phí dùng **Android box + ZeroTier** tại nhà: xem [`README-ANDROID.vi.md`](README-ANDROID.vi.md).

Cách hoạt động (không cần Shadowrocket, dùng VPS có IPv4 công cộng):

```
iPhone (cài profile: Root CA + DoH)
   │
   ├─ Hỏi DNS api.revenuecat.com / firebaseremoteconfig.googleapis.com
   │     → DoH server (VPS của bạn) trả về IP của chính VPS
   │
   ├─ Kết nối HTTPS tới IP VPS (cổng 443)
   │     → server dùng cert ký bằng Root CA của bạn, đọc & sửa JSON:
   │        • RevenueCat      → Gold, expires_date xa
   │        • Remote Config   → camera_filter_config (9 nhóm, 75 filter, 40 khung),
   │                            Gold, video 60s, caption, widget, chặn quảng cáo
   │
   └─ Domain khác → DoH forward lên Cloudflare/Google như bình thường,
       traffic đi thẳng, không qua VPS.
```

Server là **1 tiến trình Node.js** chạy trên VPS có IPv4 public (khuyến nghị **Oracle Cloud Always Free** — miễn phí vĩnh viễn, cần thẻ Visa/Mastercard để xác minh).

> ⚠️ **Chỉ dùng cá nhân.** Không bán, không chia sẻ, không thương mại. Việc mở Gold trái ToS Locket có thể bị khoá tài khoản — bạn tự chịu rủi ro.
>
> ⚠️ **Bảo mật Root CA:** file `dns-mitm/data/ca.key` + `mitm.key` là chìa khoá giải mã HTTPS của mọi máy tin cậy Root CA này. KHÔNG commit, KHÔNG gửi cho ai. Chỉ cài `ProjectMemoria.mobileconfig` (chỉ chứa cert công khai + DoH URL) lên chính iPhone của bạn. Giữ VPS an toàn (chỉ mở port 22/80/443, dùng SSH key).

---

## 1. Chuẩn bị VPS miễn phí — Oracle Cloud Always Free

> **Đã có VPS riêng (Ubuntu/Debian)?** Bỏ qua mục này, chỉ cần:
> - Ubuntu 22.04/24.04 hoặc Debian 12, RAM ≥ 512 MB, có **IPv4 công cộng**.
> - Mở inbound TCP **22, 80, 443** trên firewall/security group của nhà cung cấp (và `ufw allow 80,443/tcp` nếu dùng ufw).
> - Trỏ bản ghi **A** `dns.<domain>` về IP VPS; nếu domain ở Cloudflare thì tắt proxy (mây xám, **DNS only**).
>
> Rồi làm tiếp **mục 2**. Nếu VPS dùng CentOS/Alma/Rocky, thay `apt` bằng `dnf` và mở port bằng `firewall-cmd --add-service={http,https} --permanent && firewall-cmd --reload`.

1. Đăng ký tại <https://www.oracle.com/cloud/free/>.
   - Cần thẻ **Visa/Mastercard** (debit quốc tế hoặc credit) để xác minh (thường giữ ~$1 rồi hoàn).
   - Bị từ chối thì thử lại/đổi email; thông tin phải trùng thẻ.
   - **Home region**: chọn **Singapore** (gần Việt Nam). Always Free chỉ tạo được ở home region.
2. Tạo VM: **Compute → Instances → Create instance**
   - Image: **Ubuntu 24.04** (hoặc 22.04)
   - Shape: **VM.Standard.E2.1.Micro** (Always Free, 1/8 OCPU, 1 GB RAM — quá đủ) hoặc Ampere A1 nếu còn chỗ.
   - Networking: chọn VCN mặc định (có public subnet + Internet Gateway), nhớ **public IPv4**.
   - SSH keys: tải private key về máy (hoặc dán public key có sẵn).
3. Mở port: **Networking → VCN → Security Lists → Default Security List → Add Ingress Rules**
   - Source `0.0.0.0/0`, IP Protocol **TCP**, Destination Port Range **80**
   - Làm tương tự cho port **443**
4. Trỏ domain: tạo bản ghi **A** `dns.example.com` → IPv4 của VM.
   - Nếu domain đang ở Cloudflare: tắt proxy (mây xám, **DNS only**) vì cần iPhone kết nối thẳng tới IP VPS.
   - Kiểm tra: `nslookup dns.example.com 1.1.1.1`

> Ghi chú Oracle: VM Always Free có thể bị Oracle tắt nếu bị coi là "idle" 7 ngày (CPU/network thấp). Server đã có vòng keepalive nhẹ (~5% 1 core) để tránh việc này. Nếu vẫn bị tắt, vào console bấm Start lại (dữ liệu còn nguyên). Tài khoản để trống 30 ngày cũng có thể bị treo.

---

## 2. Cài trên VPS (SSH vào VM)

```bash
sudo apt update && sudo apt install -y git curl openssl certbot
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # phải >= 20

sudo git clone https://github.com/ndtai1527/ProjectMemoria.git /opt/projectmemoria
sudo chown -R ubuntu:ubuntu /opt/projectmemoria
cd /opt/projectmemoria/dns-mitm
```

Nếu dùng Ubuntu image của Oracle mà `iptables` chặn port 80/443 (kiểm tra `sudo iptables -L INPUT -n`), thêm:

```bash
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
sudo apt install -y iptables-persistent
sudo netfilter-persistent save
```

### 2.1. Sinh Root CA + leaf cert + profile iOS

Thay `dns.example.com` bằng domain của bạn:

```bash
node setup.mjs --domain dns.example.com
```

Lệnh này tạo trong `dns-mitm/data/`:
- `ca.crt` / `ca.key` — Root CA (hạn 10 năm)
- `mitm.crt` / `mitm.key` — leaf cert cho 4 host Locket (hạn 800 ngày)
- `ProjectMemoria.mobileconfig` — profile cài lên iPhone

### 2.2. Lấy cert HTTPS Let's Encrypt cho domain DoH

Port 80 phải mở từ Internet:

```bash
sudo certbot certonly --standalone -d dns.example.com \
  --agree-tos --no-eff-email -m ban@example.com \
  --deploy-hook "systemctl restart projectmemoria-dns"
```

Cert nằm ở `/etc/letsencrypt/live/dns.example.com/{fullchain,privkey}.pem`. Certbot tự gia hạn và restart service khi gia hạn.

### 2.3. Cấu hình + chạy service

```bash
cd /opt/projectmemoria/dns-mitm
cp .env.example .env
nano .env      # sửa DOMAIN=dns.example.com và PUBLIC_IP=<IPv4 của VPS>
sudo cp projectmemoria-dns.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now projectmemoria-dns
sudo systemctl status projectmemoria-dns --no-pager
journalctl -u projectmemoria-dns -n 30 --no-pager
```

Log phải thấy:

```
ProjectMemoria DNS+MITM đang chạy cổng 443
DoH domain  : https://dns.example.com/dns-query
Hijack IP   : 203.0.113.10
```

### 2.4. Kiểm tra từ máy tính của bạn

```bash
node /opt/projectmemoria/dns-mitm/check.mjs --domain dns.example.com --ip <IPv4 VPS>
```

Hoặc từ bất kỳ máy nào: mở `https://dns.example.com/` và `https://dns.example.com/health`.

---

## 3. Cài profile lên iPhone

1. Xoá / tắt các profile DNS/VPN khác đang dùng (NextDNS, Shadowrocket…).
2. Trên iPhone mở **Safari**: `https://dns.example.com/projectmemoria.mobileconfig`
   - Cho phép tải profile → **Đóng**.
3. **Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị → ProjectMemoria (Locket Gold) → Cài đặt** (nhập mật khẩu máy).
4. **Bật tin cậy Root CA** (bắt buộc, nếu không HTTPS tới server sẽ lỗi):
   **Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng chỉ** → bật **ProjectMemoria Root CA**.
5. Mở Locket. Lần đầu có thể chậm vài giây. Xem log trên VPS:

```bash
journalctl -u projectmemoria-dns -f
```

Bạn sẽ thấy các dòng kiểu:

```
firebaseremoteconfig.googleapis.com POST /v1/projects/... -> 200 [patched]
api.revenuecat.com GET /v1/subscribers/... -> 200 [patched]
us-central1-locket-4252a.cloudfunctions.net POST /generateFilteredImage -> 200 [mock]
```

Có `[patched]` ở Remote Config là app đã nhận `camera_filter_config` (Gold, video 60s, Photobooth, khung viền, caption, widget).

> Lần đầu mở Locket sau khi cài profile: nếu app chưa nhận Gold/khung, đóng hẳn app (vuốt lên) rồi mở lại.

---

## 4. Bảo trì & xử lý lỗi

| Triệu chứng | Cách kiểm tra / xử lý |
|---|---|
| Không mở được Locket / báo lỗi mạng | `systemctl status projectmemoria-dns`, `journalctl -u projectmemoria-dns -n 100`; kiểm tra port 443 ở Security List + `iptables`; `curl https://dns.example.com/health` |
| Safari báo "Không thể xác minh máy chủ" | Chưa bật tin cậy Root CA (bước 3.4) hoặc chưa cài profile |
| Điện thoại mất mạng sau khi cài profile | DoH server không chạy / port 443 bị chặn / domain chưa trỏ đúng IP. Tắt profile trong Cài đặt → VPN & Quản lý thiết bị để dùng mạng bình thường |
| iPhone không phân giải được DNS dù PC vẫn mở được `https://dns.example.com/health` | Chạy `node check.mjs --domain ... --ip ...`: nếu báo **không hỗ trợ HTTP/2** thì server đang chạy bản cũ — `cd /opt/projectmemoria && git pull && sudo systemctl restart projectmemoria-dns`. iOS cần ALPN `h2` |
| Mở Locket không có Gold/khung | Xem log có `[patched]` không. Nếu không có request nào tới server: profile chưa bật DoH hoặc còn VPN khác. Nếu có `[patched]` nhưng app vẫn cũ: đóng hẳn app rồi mở lại |
| `request body quá lớn` | Ảnh/video quá lớn gửi qua `api.locketcamera.com`; xem log. Có thể tăng `MAX_REQUEST_BODY` trong `server.mjs` (mặc định 128 MB) |
| Lỗi upstream 502 | VPS không ra Internet được hoặc upstream chặn; kiểm tra `curl https://api.revenuecat.com` trên VPS |
| `openssl lỗi` khi setup | `sudo apt install -y openssl` |
| Cert Let's Encrypt hết hạn | `sudo certbot renew --dry-run`; certbot timer tự gia hạn, deploy-hook restart service |
| Leaf cert MITM hết hạn (~800 ngày) | `cd /opt/projectmemoria/dns-mitm && node setup.mjs --domain dns.example.com --leaf && sudo systemctl restart projectmemoria-dns`. Root CA không đổi nên iPhone **không cần cài lại** |
| Muốn tạo lại toàn bộ CA | `node setup.mjs --domain dns.example.com --force` → phải tải & cài lại profile trên iPhone |

### Cập nhật engine (khi có bản build mới trong `dist/`)

```bash
cd /opt/projectmemoria
git pull
sudo systemctl restart projectmemoria-dns
```

### Gỡ hẳn

- iPhone: **Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị → xoá ProjectMemoria (Locket Gold)**; kiểm tra thêm trong **Cài đặt tin cậy chứng chỉ**.
- VPS: `sudo systemctl disable --now projectmemoria-dns` và xoá `/opt/projectmemoria` nếu không dùng nữa.

---

## 5. Ghi chú kỹ thuật

- **4 host được hijack**: `api.revenuecat.com`, `firebaseremoteconfig.googleapis.com`, `api.locketcamera.com`, `us-central1-locket-4252a.cloudfunctions.net`.
- **Chặn**: `firebaseremoteconfigrealtime.googleapis.com` (buộc app dùng fetch thường để vá), `sentry.io` (+ subdomain).
- Các domain khác: DoH forward lên Cloudflare/Google; không đi qua VPS, không bị đọc/sửa.
- Server nói **HTTP/2 + HTTP/1.1** trên cùng cổng 443: iOS DoH cần HTTP/2 (ALPN `h2`), còn Locket/client cũ vẫn dùng HTTP/1.1 nhờ `allowHTTP1`.
- Engine dùng lại đúng `dist/ProjectMemoria.js` của module Shadowrocket (chạy trong `node:vm` với `$request/$response/$done` giả lập) nên mọi bản vá Gold/khung/caption/widget đều áp dụng chung.
- Ảnh ghép khung (Photobooth/khung tự chế) vẫn gọi Cloudflare Worker có sẵn trong engine.
- TLS upstream được xác thực bình thường (không bỏ qua cert thật của RevenueCat/Google/Locket).
