/**
 * Sinh worker/src/frames.ts từ src/data/filters.json.
 * Chạy: npm run worker:frames  (hoặc node tools/gen-worker-frames.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filters = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/filters.json'), 'utf8'));

/*
 * `locketAliases`: id THẬT của Locket -> id khung của mình. App chỉ chắc chắn
 * render id thật (photobooth, photo_booth_4cut...), nên module đưa các id đó vào
 * nhóm đầu của bảng chọn và Worker vẽ PNG của mình lên ảnh.
 * Dùng chung nguồn với engine (LG_FILTER_ALIASES).
 */
const ALIASES = filters.locketAliases || {};

const byId = new Map(filters.filters.map((f) => [f.id, f]));
const asset = (id) => String(byId.get(id).asset).replace(/\\/g, '/');

const lines = [];
lines.push('/* Sinh tự động bởi tools/gen-worker-frames.mjs — không sửa tay. */');
lines.push('/* id filter → đường dẫn PNG trong assets/ (nối với ASSET_BASE). */');
lines.push('export const FRAMES: Record<string, string> = {');
for (const f of filters.filters) {
  lines.push(`  ${JSON.stringify(f.id)}: ${JSON.stringify(String(f.asset).replace(/\\/g, '/'))},`);
}
for (const [alias, target] of Object.entries(ALIASES)) {
  if (!byId.has(target)) {
    throw new Error('Alias ' + alias + ' trỏ tới id không có trong filters.json: ' + target);
  }
  lines.push(`  ${JSON.stringify(alias)}: ${JSON.stringify(asset(target))},`);
}
lines.push('};');
lines.push('');

const out = path.join(ROOT, 'worker/src/frames.ts');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
console.log('✔ worker/src/frames.ts — ' + (filters.filters.length + Object.keys(ALIASES).length) + ' khung (kèm ' + Object.keys(ALIASES).length + ' alias Locket)');
