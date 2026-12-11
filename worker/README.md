# `worker/` — Cloudflare Worker ghép khung

Xem hướng dẫn đầy đủ: [`docs/WORKER.vi.md`](../docs/WORKER.vi.md).

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put PM_KEY   # tuỳ chọn
npx wrangler deploy
```

Sau đó build module kèm Worker:

```bash
npm run build -- --worker https://projectmemoria-frame.<account>.workers.dev --worker-key <PM_KEY>
```

`src/frames.ts` được sinh từ `src/data/filters.json` bằng `npm run worker:frames`
(không sửa tay).
