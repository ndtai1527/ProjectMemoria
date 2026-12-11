import fs from 'node:fs';
import path from 'node:path';

const SRC = process.env.TEMP + '/lgsrc/xwuan/scripts/locket_firebase_response.js';
const text = fs.readFileSync(SRC, 'utf8');

// --- extract customPhotoboothFilters (117 filters) ---
const startF = text.indexOf('var customPhotoboothFilters = [');
const endF = text.indexOf('\n];', startF);
const filtersSrc = text.slice(text.indexOf('[', startF), endF + 2);
const allFilters = eval('(' + filtersSrc.replace(/;\s*$/, '') + ')');
console.log('filters parsed:', allFilters.length);

// --- extract overlay_items ---
const capKey = 'overlay_items: JSON.stringify(';
const startC = text.indexOf(capKey);
const endC = text.indexOf('\n        ])', startC);
const capSrc = text.slice(startC + capKey.length, endC + '\n        ]'.length);
const captions = eval('(' + capSrc.trim() + ')');
const capCount = captions.reduce((n, s) => n + s.items.length, 0);
console.log('caption sections:', captions.length, 'items:', capCount);

const outDir = path.resolve('src/data');
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'catalog-upstream.json'), JSON.stringify(allFilters, null, 2) + '\n');
fs.writeFileSync(path.join(outDir, 'captions.json'), JSON.stringify(captions, null, 2) + '\n');
console.log('written to', outDir);
