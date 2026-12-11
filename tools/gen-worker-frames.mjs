/**
 * Sinh worker/src/frames.ts từ src/data/filters.json.
 * Chạy: npm run worker:frames  (hoặc node tools/gen-worker-frames.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filters = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/filters.json'), 'utf8'));

const lines = [];
lines.push('/* Sinh tự động bởi tools/gen-worker-frames.mjs — không sửa tay. */');
lines.push('/* id filter → đường dẫn PNG trong assets/ (nối với ASSET_BASE). */');
lines.push('export const FRAMES: Record<string, string> = {');
for (const f of filters.filters) {
  lines.push(`  ${JSON.stringify(f.id)}: ${JSON.stringify(String(f.asset).replace(/\\/g, '/'))},`);
}
lines.push('};');
lines.push('');

const out = path.join(ROOT, 'worker/src/frames.ts');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
console.log('✔ worker/src/frames.ts — ' + filters.filters.length + ' khung');
