#!/usr/bin/env node
/**
 * Trộn quote/STT từ src/data/quotes.json vào src/data/captions.json.
 * Chạy lại nhiều lần vẫn đúng (idempotent): chỉ thay section "💬 Quote & STT".
 *
 *   node tools/gen-quotes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUOTES_FILE = path.join(ROOT, 'src/data/quotes.json');
const CAPTIONS_FILE = path.join(ROOT, 'src/data/captions.json');
const SECTION = '💬 Quote & STT';
const ID_PREFIX = 'caption:quote_';

const fail = (msg) => {
  console.error('✖ ' + msg);
  process.exit(1);
};

const quotes = JSON.parse(fs.readFileSync(QUOTES_FILE, 'utf8'));
const captions = JSON.parse(fs.readFileSync(CAPTIONS_FILE, 'utf8'));

if (!Array.isArray(quotes.quotes) || !quotes.quotes.length) fail('quotes.json không có mục "quotes".');
const palettes = quotes.palettes || {};

const seen = new Set();
const items = quotes.quotes.map((q, i) => {
  const text = String(q.text || '').trim();
  if (!text) fail('Quote #' + (i + 1) + ' rỗng.');
  if (text.length > 60) fail('Quote quá dài (' + text.length + ' ký tự): ' + text);
  const key = text.toLowerCase();
  if (seen.has(key)) fail('Quote trùng: ' + text);
  seen.add(key);

  const palette = palettes[q.palette];
  if (!palette) fail('Quote "' + text + '" dùng palette lạ: ' + q.palette);

  return {
    overlay_id: ID_PREFIX + String(i + 1).padStart(2, '0'),
    source: 'remote',
    caption: {
      background: { colors: palette.colors },
      icon: { data: q.icon || '💬', type: 'emoji' },
      max_lines: 1,
      text,
      localized_text: { en: text, vn: text },
      text_color: palette.text,
      type: 'static_content'
    }
  };
});

/* Bỏ section cũ + mọi item quote cũ (kể cả nằm lẫn ở section khác). */
const cleaned = captions
  .filter((s) => s.section !== SECTION)
  .map((s) => ({ ...s, items: (s.items || []).filter((it) => !String(it.overlay_id || '').startsWith(ID_PREFIX)) }));

cleaned.push({ section: SECTION, items });

/* Bỏ caption trùng nội dung (giữ bản xuất hiện trước) + kiểm tra overlay_id. */
const ids = new Set();
const texts = new Set();
let dropped = 0;
for (const s of cleaned) {
  const kept = [];
  for (const it of s.items || []) {
    if (ids.has(it.overlay_id)) fail('overlay_id trùng: ' + it.overlay_id);
    ids.add(it.overlay_id);

    const key = String((it.caption && it.caption.text) || '').trim().toLowerCase();
    if (key) {
      if (texts.has(key)) {
        dropped++;
        continue;
      }
      texts.add(key);
    }
    kept.push(it);
  }
  s.items = kept;
}

fs.writeFileSync(CAPTIONS_FILE, JSON.stringify(cleaned, null, 2) + '\n');

const total = cleaned.reduce((n, s) => n + s.items.length, 0);
console.log('✔ ' + items.length + ' quote → ' + SECTION);
if (dropped) console.log('  bỏ ' + dropped + ' caption trùng nội dung');
console.log('  sections: ' + cleaned.length + ' · items: ' + total + ' · file: src/data/captions.json');
