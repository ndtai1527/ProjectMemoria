# Cửa mở cho AI filter (chưa bật)

Bản hiện tại **cố tình không** mock filter AI (`stk_*`). Photobooth/khung chỉ cần app ghép overlay ở client; AI filter thì cần server thật vì phải biến đổi khuôn mặt/ảnh.

## Vì sao không dùng AI free trực tiếp từ app

- Locket gửi ảnh + prompt tới `generateFilteredImage`; response phải là URL ảnh đã xử lý.
- App không giữ API key, không gọi thẳng Gemini/OpenAI được.
- Script Shadowrocket chạy trên điện thoại, không nên nhúng token.
- Ảnh selfie là dữ liệu nhạy cảm; gửi lên bên thứ ba cần cân nhắc.

## Kiến trúc đề xuất

```
Locket → (request hook) → Worker của bạn → AI backend
                              ↑
                     ảnh gốc + prompt + filterId
                              ↓
                     upload ảnh kết quả → trả outputUrl
```

Chỉ cần thay nhánh `stk_*` trong `07-entry.js`:

```js
if (/^stk_/i.test(filterId)) {
    // thay vì passthrough:
    // 1. POST { imageUrl, filterId, prompt } lên Worker
    // 2. Worker gọi AI, lưu ảnh, trả { outputUrl }
    // 3. $done({ result: { outputUrl: ... } })
}
```

Worker phải trả cùng shape:

```json
{ "result": { "outputUrl": "https://.../out.jpg", "status": 200 } }
```

## Backend gợi ý (đã khảo sát)

| Lớp | Model / dịch vụ | Free | Ghi chú |
|---|---|---|---|
| Rẻ, nhanh | Cloudflare Workers AI `@cf/black-forest-labs/flux-2-klein-4b` | ~90 ảnh/ngày | Ảnh vào < 512×512, 4 bước cố định, tối đa 4 ảnh tham chiếu |
| Chất lượng cao | Vertex AI Express Mode `gemini-3-pro-image` / `gemini-3.1-flash-image` | 90 ngày, không cần thẻ | 10 RPM, cần Google Cloud project |
| Tự host | Hugging Face Space ZeroGPU (Gradio) | phụ thuộc Space | Cần proxy Worker, queue có thể lâu |
| Không dùng | Pollinations | — | Chỉ text-to-image, không giữ danh tính |
| Không dùng | Gemini API free tier | — | Không có model ảnh trong free tier |
| Không dùng | OpenRouter free | — | 0 model ảnh free |

## Hợp đồng kỹ thuật

- Input: URL ảnh công khai (Firebase Storage) hoặc base64 nếu Worker hỗ trợ.
- Output: URL HTTPS ảnh JPEG/PNG, truy cập được từ app.
- Timeout: Locket chờ khá lâu nhưng nên giữ < 20s; Worker nên trả 202 + poll nếu lâu hơn.
- Bảo mật: token AI chỉ nằm trong Worker secret (`wrangler secret put`), không bao giờ trong `.conf`.
- Rate limit: giới hạn theo UID/thiết bị để tránh lạm dụng.
- Lưu ảnh: R2 (10GB free) hoặc Firebase Storage; xoá sau 24h nếu chỉ dùng tạm.

## Bật lại catalog AI

1. Thêm filter từ `src/data/catalog-upstream.json` (các id `stk_*`) vào `src/data/filters.json`.
2. Đảm bảo asset tương ứng có trong `assets/stickers/`.
3. Đặt `ai: true` cho các filter đó (hiện `lgBuildFilters` luôn `overlay: true` — cần sửa thành `overlay: !f.ai`).
4. Trong `06-photobooth.js`, `lgIsMockableFilter` phải trả `false` cho `ai: true`.
5. Trong `07-entry.js`, thêm nhánh gọi Worker như trên.

Chưa làm các bước này để bản hiện tại không gửi ảnh đi đâu và không bị lỗi "Không thể áp dụng bộ lọc".
