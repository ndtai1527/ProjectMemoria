import fs from 'node:fs';

const flags = JSON.parse(fs.readFileSync('src/data/flags.json', 'utf8'));
const xw = JSON.parse(fs.readFileSync('src/data/xwuan-entries.json', 'utf8'));

const generated = new Set([
  'camera_filter_config',
  'celebrity_filter_config',
  'overlay_items',
  'widget_frame_event',
  'feature_discovery_popup_config'
]);

const added = [];
const skipped = [];
for (const [k, v] of Object.entries(xw)) {
  if (Object.prototype.hasOwnProperty.call(flags, k)) continue;
  if (generated.has(k)) { skipped.push([k, 'generated']); continue; }
  if (/_url$|Url$|URL$|_uri$/.test(k)) { skipped.push([k, 'url-key']); continue; }
  if (typeof v !== 'string') { skipped.push([k, 'non-string']); continue; }
  if (/mhiep20077|Xwuan19|https?:\/\//.test(v)) { skipped.push([k, 'external-url']); continue; }
  flags[k] = v;
  added.push(k);
}

const sorted = {};
for (const k of Object.keys(flags).sort()) sorted[k] = flags[k];
fs.writeFileSync('src/data/flags.json', JSON.stringify(sorted, null, 2) + '\n');

console.log('added', added.length);
console.log(added.join('\n'));
console.log('\nskipped', skipped.length);
console.log(skipped.map(([k, r]) => k + ' -> ' + r).join('\n'));
