# CHECKPOINT â€” ProjectMemoria (Shadowrocket)

> Cáº­p nháº­t: 2026-12-11 Â· Tráº¡ng thÃ¡i: **`camera_filter_config` theo schema Ä‘ang cháº¡y 12/2026: 6 nhÃ³m chuáº©n Locket + 3 nhÃ³m khung cá»§a mÃ¬nh, 75 id picker, 40 `remote_filters` (Ä‘á»‹nh nghÄ©a Ä‘áº§y Ä‘á»§) + icon 160Ã—160; kÃ¨m beacon cháº©n Ä‘oÃ¡n vá» Worker KV. Build `mxirva0g`. Chá» xÃ¡c nháº­n báº£ng chá»n trÃªn mÃ¡y tháº­t.**
> Host: **GitHub raw** â€” `https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main` (repo: https://github.com/ndtai1527/ProjectMemoria).

---

## 1. ÄÃ£ xong

### 1.1 Cáº¥u trÃºc repo
```
assets/            frames/ (40), stickers/ (41), widget/ (5), widget/daily/ (7)
src/engine/        01-lib â†’ 02-data â†’ 03-remoteconfig â†’ 04-revenuecat
                   â†’ 05-locketapi â†’ 06-photobooth â†’ 07-entry
src/data/          filters.json (40 khung + 3 nhÃ³m + picker), flags.json (296 key),
                   captions.json (287 caption / 10 nhÃ³m),
                   quotes.json (70 quote), widget.json,
                   extras.mjs (20 script má»Ÿ rá»™ng: YouTube, Spotify, ...)
worker/            Cloudflare Worker ghÃ©p khung (Photon WASM), src/frames.ts tá»± sinh
tools/             build.mjs, gen-catalog.mjs, gen-quotes.mjs,
                   gen-worker-frames.mjs, check.mjs
test/              engine.test.mjs (20 test, pass 100%)
dist/              ProjectMemoria.js (~180KB), ProjectMemoria.conf,
                   ProjectMemoria.sgmodule, manifest.json
assets/icons/      40 icon 160Ã—160 cho báº£ng chá»n (sinh tá»« assets/frames)
docs/              INSTALL.vi.md, TROUBLESHOOT.vi.md, AI.vi.md, WORKER.vi.md
README.md, CHECKPOINT.md, package.json
_legacy/           Ä‘á»“ cÅ©, Ä‘Ã£ .gitignore
```

### 1.2 Engine
- Remote Config: `camera_filter_config` theo **schema Ä‘ang cháº¡y 12/2026** (Ä‘á»‘i chiáº¿u `hachlo/Locket_Unlocked_Clean.js` + Xwuan): snake_case, `sheet_filters` + `picker_filters` + `remote_filters`, bá»™ key "Ä‘Ã£ mua" (`is_subscriber`, `all_filters_free`, `can_use_all_filters`, `unlocked`, `allow_saving_all`, `free_filters:["all"]`, `holiday_filters_*`). Top-level thÃªm `showFilterButton` / `allowsCustomFilters` / `cache_ttl_seconds` / `client_cache_ttl_sec` = `"0"` Ä‘á»ƒ Ã©p app hiá»‡n nÃºt vÃ  bá» cache.
- `camera_filter_config`: 6 nhÃ³m chuáº©n Locket (Goofy / Looks / Celebrate / Cute / Costumes / Holidays â€” `filters.json â†’ locketPicker`) + 3 nhÃ³m khung cá»§a mÃ¬nh; 75 id picker; **40 `remote_filters`** Ä‘á»‹nh nghÄ©a Ä‘áº§y Ä‘á»§ (`uid/id/name/title/imageUrl/iconUrl/overlayImageUrl/colors/style:"cutout"/â€¦`) â€” app chá»‰ váº½ id cÃ³ Ä‘á»‹nh nghÄ©a.
- Icon báº£ng chá»n riÃªng: `assets/icons/<id>.png` (160Ã—160, sinh tá»« PNG khung) Ä‘á»ƒ khÃ´ng táº£i áº£nh 1024Ã—1024; `imageUrl`/`overlayImageUrl` váº«n lÃ  PNG khung Ä‘áº§y Ä‘á»§.
- 7 id photobooth tháº­t (`photobooth`, `photo_booth_4cut`, `korean_photobooth`, `photobooth_bw`, `photobooth_retro`, `vintage_photobooth`, `life4cuts`) váº«n cÃ³ alias â†’ `filters.json â†’ locketAliases` â†’ engine + `worker/src/frames.ts` (Worker váº½ PNG cá»§a mÃ¬nh).
- `celebrity_filter_config` bá»c cÃ¹ng config (giá»¯ láº¡i â€” bá» Ä‘i thÃ¬ máº¥t nÃºt chá»n khung).
- Id asset khÃ´ng trÃ¹ng id Locket: `pb_photobooth_4cut`, `pb_photobooth_cute`, `pb_photobooth_classic`.
- RevenueCat: chÃ¨n Gold, map product â†’ Gold, táº¡o `subscriber` náº¿u thiáº¿u.
- `api.locketcamera.com`: badge Gold, unblur, unlock, mock `changeProfileInfo`.
- Photobooth/khung: cÃ³ `--worker` â†’ chuyá»ƒn `generateFilteredImage` sang Worker (`POST /burn`), lá»—i/timeout thÃ¬ tráº£ áº£nh gá»‘c; khÃ´ng cÃ³ Worker thÃ¬ mock 200 + `outputUrl` = áº£nh gá»‘c (cáº£ `{status,headers,body}` vÃ  `{response:{...}}`).
- Response fallback: náº¿u mock khÃ´ng cháº¡y, váº«n dá»n lá»—i thÃ nh 200.
- `stk_*` AI: passthrough, khÃ´ng gá»­i áº£nh Ä‘i Ä‘Ã¢u.
- An toÃ n: khÃ´ng `$done({})` á»Ÿ response, gzip/bytes passthrough, decode UTF-8 thá»§ cÃ´ng, body Uint8Array.
- ÄÃ£ sá»­a: `is_gold` cho user object, category filter Ä‘Ãºng `Frames`/`Photobooth`.
- Dá»n dáº¹p: bá» credit/URL tÃ¡c giáº£ cÅ© khá»i báº£n build; `npm run quotes` tá»± loáº¡i caption trÃ¹ng ná»™i dung; `npm run check` bÃ¡o lá»—i náº¿u trÃ¹ng.

### 1.3 Build / config
- `npm run build` sinh JS + `.conf` + `.sgmodule` + manifest, tá»± kiá»ƒm tra asset tá»“n táº¡i; `npm run build` cÅ©ng sinh `worker/src/frames.ts`.
- `.conf`: General, Host, Rule (QUIC/Sentry + YouTube), Header Rewrite (ETag), URL Rewrite (cháº·n QC video), 27 script hook (7 LG + 20 má»Ÿ rá»™ng), Map Local, MITM 30 host.
- Pháº§n má»Ÿ rá»™ng merge tá»« config All In One (duyvinh09): YouTube Premium, Spotify, SoundCloud, AlightMotion, PicsArt, Wink, Truecaller, Lightroom, KineMaster, CamScanner, BeautyPlus, iTunes, Snow, Meitu, Sub-Store. ÄÃ£ loáº¡i Locket + RevenueCat + VSCO (VSCO cháº¡y trÃªn host RevenueCat, sáº½ tranh cháº¥p vá»›i hook Gold).
- `.sgmodule`: báº£n bá»• sung, MITM `%APPEND%`, khÃ´ng cÃ³ `FINAL`.
- Options: `--base`, `--duration` (máº·c Ä‘á»‹nh 60), `--widget`, `--revenuecat off`, `--mock-shape both|direct|wrapped`, `--worker <https URL>`, `--worker-key <secret>`, `--out`, `--quiet`.

### 1.4 Worker ghÃ©p khung
- `worker/src/index.ts`: `GET /health`, `GET /frames`, `POST /burn` (body request Locket) vÃ  `GET /burn?f=<id>&u=<photoUrl>` (xem trÆ°á»›c).
- Beacon cháº©n Ä‘oÃ¡n: `GET /diag?e=<event>&...` ghi vÃ o KV `PM_DIAG` (TTL 7 ngÃ y); `GET /diag/list` vÃ  `GET /diag/clear` (cáº§n header `X-PM-Key`). Module gá»­i `rc_request` / `rc_skip` / `rc_patched` / `filter_request` / `filter_worker` â€” cho biáº¿t thiáº¿t bá»‹ cÃ³ tháº­t sá»± nháº­n & vÃ¡ Remote Config.
- Táº£i áº£nh + PNG khung (jsDelivr), cover-crop 1024Ã—1024, váº½ khung báº±ng Photon (`@cf-wasm/photon`), tráº£ JPEG base64 trong `result.outputUrl` Ä‘Ãºng dáº¡ng Locket chá».
- QuÃ©t body Ä‘á»‡ quy Ä‘á»ƒ láº¥y `imageUrl`/`input_url`â€¦ vÃ  id filter (ká»ƒ cáº£ `prompt`); khÃ´ng lÆ°u áº£nh.
- `PM_KEY` (secret, tuá»³ chá»n) kiá»ƒm tra header `X-PM-Key`.
- Äo local: decode + composite + encode â‰ˆ 1.2s CPU â†’ **cáº§n Workers Paid** (Free 10ms sáº½ lá»—i 1102).
- `worker/package.json`, `wrangler.toml`, `tsconfig.json`; `tsc --noEmit` pass.

### 1.5 Kiá»ƒm thá»­
- `npm test`: 20/20 pass (RC giá»¯ key láº¡, khÃ´ng phÃ¡ URL; schema camera filter 6+3 nhÃ³m / 40 remote_filters / icon; gzip; RevenueCat; photobooth JSON + Uint8Array; AI passthrough; Worker forward + fallback; API badge/402; request strip header; profile mock; passthrough).
- `npm run check`: validate section, regex, trÃ¹ng tÃªn script, HTTPS, MITM, asset (ká»ƒ cáº£ `assets/icons/<id>.png`), `worker/src/frames.ts` khá»›p `filters.json`.

---

## 2. ChÆ°a lÃ m

- [x] **Push GitHub public** `ndtai1527/ProjectMemoria` nhÃ¡nh `main` â€” Ä‘Ã£ kiá»ƒm tra URL raw tráº£ 200, JS remote khá»›p hash local.
- [ ] **Test trÃªn iPhone tháº­t**: báº£ng chá»n khung má»›i (9 nhÃ³m) + chá»n khung Photobooth ra áº£nh cÃ³ viá»n cá»§a mÃ¬nh; xem notification â€œÄÃ£ vÃ¡ Remote Config â€¦â€ vÃ  `GET /diag/list`.
- [x] **Deploy Worker** Cloudflare â€” `https://projectmemoria-frame.ductai1527.workers.dev` (Ä‘Ã£ test `/health` 200, `/burn` tráº£ JPEG, `/diag/list` 200), build `mxirva0g` báº­t `worker on` + KV `PM_DIAG`. Xem `docs/WORKER.vi.md`.
- [ ] Photobooth 4-cut Ä‘á»§ 4 táº¥m: Worker hiá»‡n chá»‰ váº½ 1 khung lÃªn 1 áº£nh.
- [ ] Náº¿u Locket Ä‘á»•i API: cáº­p nháº­t `05`/`06`/`07` vÃ  cháº¡y láº¡i test.
- [ ] (Tuá»³ chá»n) Báº­t AI filter theo `docs/AI.vi.md`.
- [ ] (Tuá»³ chá»n) ThÃªm áº£nh preview filter náº¿u app yÃªu cáº§u field khÃ¡c.

---

## 3. Lá»‡nh tiáº¿p tá»¥c

```powershell
cd C:\Users\ductai\Documents\ProjectMemoria
npm test
npm run check

# Base máº·c Ä‘á»‹nh Ä‘Ãºng repo public:
#   https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main
npm run build

# CÃ³ Worker ghÃ©p khung:
npm run build -- --worker https://projectmemoria-frame.<account>.workers.dev --worker-key <PM_KEY>

# Cáº­p nháº­t code lÃªn GitHub (remote Ä‘Ã£ trá» Ä‘Ãºng)
git add -A
git commit -m "build: ..."
git push
```

Repo: https://github.com/ndtai1527/ProjectMemoria â€” remote `origin` Ä‘Ã£ trá» sáºµn.

Sau khi push, kiá»ƒm tra 3 URL:

```
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.conf
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/dist/ProjectMemoria.js
https://raw.githubusercontent.com/ndtai1527/ProjectMemoria/main/assets/frames/khung_anh_o_kitty_v_sao.png
```

> Shadowrocket chá»‰ táº£i Ä‘Æ°á»£c URL HTTPS cÃ´ng khai â†’ repo pháº£i **public** (hoáº·c host riÃªng).
> Repo private sáº½ khiáº¿n raw tráº£ 404 vÃ  script khÃ´ng cháº¡y.

---

## 4. Quyáº¿t Ä‘á»‹nh quan trá»ng

| Háº¡ng má»¥c | GiÃ¡ trá»‹ |
|---|---|
| Host | GitHub raw |
| Video | 60s (`--duration` Ä‘á»ƒ Ä‘á»•i) |
| AI | KhÃ´ng báº­t; `stk_*` passthrough |
| Khung tá»± cháº¿ | Worker Cloudflare (`--worker`), khÃ´ng cÃ³ thÃ¬ tráº£ áº£nh gá»‘c |
| Output Worker | JPEG 1024Ã—1024, `result.outputUrl` data URL |
| Mock shape | Tráº£ cáº£ `{status,headers,body}` vÃ  `{response:{...}}` |
| RevenueCat | Báº­t (táº¯t báº±ng `--revenuecat off`) |
| FINAL | `DIRECT` (Ä‘á»•i `PROXY` náº¿u cáº§n) |
| NgÃ´n ngá»¯ | Tiáº¿ng Viá»‡t |

---

## 5. Báº«y Shadowrocket

- `$done({})` á»Ÿ response = body rá»—ng â†’ engine luÃ´n tráº£ body gá»‘c.
- KhÃ´ng `TextDecoder`/`TextEncoder`; `$persistentStore.write(value, key)`.
- `?v=` chá»‰ cache-buster; raw GitHub phÃ¢n biá»‡t hoa/thÆ°á»ng.
- Cáº§n HTTPS Decrypt + CA tin cáº­y + Global Routing Config/Proxy.
- `max-size` cháº·n body lá»›n; API response dÃ¹ng `-1` Ä‘á»ƒ khÃ´ng cáº¯t JSON.

