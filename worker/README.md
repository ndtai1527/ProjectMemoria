# `worker/` — Cloudflare Worker ghép khung

Xem hướng dẫn đầy đủ: [`docs/WORKER.vi.md`](../docs/WORKER.vi.md).

```bash
cd worker
npm install
npx wrangler login
npx wrangler deploy
```

Không cần đặt `PM_KEY`: module công khai nên khoá nằm trong JS cũng chỉ là hình thức.

Sau đó build module kèm Worker:

```bash
npm run build -- --worker https://projectmemoria-frame.<account>.workers.dev
```

`src/frames.ts` được sinh từ `src/data/filters.json` bằng `npm run worker:frames`
(không sửa tay).
