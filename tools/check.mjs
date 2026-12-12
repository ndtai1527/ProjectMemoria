#!/usr/bin/env node
/**
 * Kiểm tra nhanh bản build trước khi đưa lên GitHub.
 *   node tools/check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warn = [];

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

for (const f of ['dist/ProjectMemoria.js', 'dist/ProjectMemoria.conf', 'dist/ProjectMemoria.sgmodule', 'dist/manifest.json']) {
  if (!fs.existsSync(path.join(ROOT, f))) errors.push('Thiếu ' + f);
}
if (errors.length) {
  console.error('✖ ' + errors.join('\n✖ '));
  process.exit(1);
}

const js = read('dist/ProjectMemoria.js');
const jsCode = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const conf = read('dist/ProjectMemoria.conf');
const mod = read('dist/ProjectMemoria.sgmodule');
const manifest = JSON.parse(read('dist/manifest.json'));

/* JS runtime */
if (/TextDecoder|TextEncoder/.test(jsCode)) errors.push('Engine dùng TextDecoder/TextEncoder — JSCore không có.');
if (/\$persistentStore\.write\([^,]+,\s*[^)]+\)/.test(jsCode) && /\$persistentStore\.write\(\s*[A-Za-z_$][\w$]*\s*,/.test(jsCode)) {
  warn.push('Kiểm tra lại thứ tự $persistentStore.write(value, key).');
}
if (/https?:\/\/[^"'\s]+\/assets\//.test(jsCode) && !jsCode.includes(manifest.assetBase)) {
  errors.push('Asset URL trong engine không khớp base lúc build.');
}

/* .conf */
if (conf.startsWith('#!')) errors.push('.conf không được bắt đầu bằng #!name.');
for (const sec of ['[General]', '[Rule]', '[Header Rewrite]', '[URL Rewrite]', '[Script]', '[Map Local]', '[MITM]']) {
  if (!conf.includes(sec)) errors.push('.conf thiếu ' + sec);
}
if (!/FINAL,(DIRECT|PROXY)/.test(conf)) warn.push('.conf không có FINAL rule.');

/* Script entries */
const lines = (text) => text.split(/\r?\n/).filter((l) => /^\S+\s*=\s*type=/.test(l));
const scripts = lines(conf);
const names = new Set();
for (const line of scripts) {
  const name = line.split('=')[0].trim();
  if (names.has(name)) errors.push('Trùng tên script: ' + name);
  names.add(name);
  const pattern = /pattern=([^,]+)/.exec(line);
  if (!pattern) {
    if (!/type=cron/.test(line)) errors.push('Script thiếu pattern: ' + name);
    continue;
  }
  try { new RegExp(pattern[1]); } catch (e) { errors.push('Regex lỗi ở ' + name + ': ' + e.message); }
  const sp = /script-path=(https:\/\/[^,]+)/.exec(line);
  if (!sp) errors.push('Script không dùng HTTPS: ' + name);
  if (!line.includes('requires-body') && line.includes('http-response')) warn.push(name + ' thiếu requires-body.');
}
if (!scripts.length) errors.push('.conf không có script nào.');
const ownScripts = scripts.filter((l) => /^LG_/.test(l));
if (!ownScripts.length) errors.push('.conf thiếu script LG_*.');
if (!ownScripts.every((l) => l.includes(manifest.scriptUrl.split('?')[0]))) {
  errors.push('script-path của LG_* không khớp manifest.');
}

/* MITM */
const mitm = /\[MITM\][\s\S]*?hostname\s*=\s*(.+)/.exec(conf);
if (!mitm) errors.push('.conf thiếu hostname MITM.');
else {
  for (const h of ['api.revenuecat.com', 'firebaseremoteconfig.googleapis.com', 'api.locketcamera.com', 'cloudfunctions.net']) {
    if (!mitm[1].includes(h)) errors.push('MITM thiếu ' + h);
  }
}

/* Module */
if (!mod.startsWith('#!name=')) errors.push('.sgmodule thiếu #!name.');
if (!mod.includes('%APPEND%')) errors.push('.sgmodule nên dùng %APPEND% cho MITM.');

/* Assets */
for (const f of JSON.parse(read('src/data/filters.json')).filters) {
  if (!fs.existsSync(path.join(ROOT, 'assets', f.asset))) errors.push('Thiếu asset: ' + f.asset);
}

/* Khung / sticker: flags bật catalog + sheet filter */
const flagsData = JSON.parse(read('src/data/flags.json'));
for (const key of [
  'unlocked_filters',
  'camera_filter_sheet_selection_enabled',
  'camera_frame_enabled',
  'camera_frame_overlay_enabled',
  'camera_frames',
  'photo_frame_enabled',
  'photo_frame_overlay_enabled',
  'photo_frames'
]) {
  if (!(key in flagsData)) errors.push('flags.json thiếu ' + key);
}

/* camera_filter_config: 6 nhóm chuẩn + 40 khung riêng qua remote_filters */
const filtersData = JSON.parse(read('src/data/filters.json'));
if (!/picker_filters/.test(jsCode)) errors.push('Engine thiếu picker_filters.');
if (!/sheet_filters/.test(jsCode)) errors.push('Engine thiếu sheet_filters.');
if (!/remote_filters/.test(jsCode)) errors.push('Engine thiếu remote_filters (app chỉ vẽ khung có định nghĩa).');
if (/remoteFilters\s*:/.test(jsCode)) errors.push('Engine không được gửi remoteFilters camelCase (dùng remote_filters).');
if (!/is_subscriber/.test(jsCode)) errors.push('Engine thiếu is_subscriber (key mở khoá bảng chọn).');
if (!/all_filters_free/.test(jsCode)) errors.push('Engine thiếu all_filters_free trong camera_filter_config.');
if (!/entries\.celebrity_filter_config/.test(jsCode)) errors.push('Engine thiếu celebrity_filter_config.');
for (const k of ['camera_frame_config', 'camera_frame_event', 'photo_frame_event']) {
  if (new RegExp('entries\\.' + k).test(jsCode)) errors.push('Engine ghi key không dùng: ' + k);
}
for (const k of ['showFilterButton', 'allowsCustomFilters', 'cache_ttl_seconds']) {
  if (!new RegExp('entries\\.' + k).test(jsCode)) errors.push('Engine thiếu entry ' + k + '.');
}
if (filtersData.filters.length !== manifest.catalog) errors.push('manifest.catalog lệch filters.json');
if (filtersData.groups.length !== manifest.groups) errors.push('manifest.groups lệch filters.json');
for (const g of filtersData.groups) {
  if (!g.title || !g.title.en || !g.title.vi) errors.push('Nhóm ' + g.id + ' thiếu title {en, vi}.');
  if (!Array.isArray(g.filterIds) || !g.filterIds.length) errors.push('Nhóm ' + g.id + ' rỗng.');
  for (const id of g.filterIds || []) {
    if (!filtersData.filters.some((f) => f.id === id)) errors.push('Nhóm ' + g.id + ' có id lạ: ' + id);
  }
}
/* Mỗi khung phải có icon nhỏ (assets/icons/<id>.png) cho bảng chọn. */
for (const f of filtersData.filters) {
  const iconPath = path.join(ROOT, 'assets', 'icons', f.id + '.png');
  if (!fs.existsSync(iconPath)) errors.push('Thiếu icon bảng chọn: assets/icons/' + f.id + '.png');
}

/* locketAliases: id thật của Locket -> id khung của mình (Worker). */
const aliases = filtersData.locketAliases || {};
if (!Object.keys(aliases).length) errors.push('filters.json thiếu locketAliases.');
for (const [alias, target] of Object.entries(aliases)) {
  if (!filtersData.filters.some((f) => f.id === target)) {
    errors.push('locketAliases: ' + alias + ' trỏ tới khung không có: ' + target);
  }
}

/* locketPicker: 6 nhóm chuẩn của Locket (id app đã biết). */
const picker = filtersData.locketPicker || {};
const pickerGroups = picker.groups || [];
const pickerIds = picker.picker || [];
if (!pickerGroups.length || !pickerIds.length) errors.push('filters.json thiếu locketPicker (nhóm chuẩn của Locket).');
if (!/locketPicker/.test(jsCode)) errors.push('Engine không đọc filters.json → locketPicker.');
const union = new Set(pickerGroups.flatMap((g) => g.filter_ids || []));
for (const id of pickerIds) {
  if (!union.has(id)) errors.push('locketPicker.picker có id không nằm trong nhóm: ' + id);
}
for (const id of union) {
  if (!pickerIds.includes(id)) errors.push('locketPicker.picker thiếu id của nhóm: ' + id);
}
for (const g of pickerGroups) {
  if (!g.title || !g.title.en) errors.push('locketPicker: nhóm thiếu title.en.');
  if (!Array.isArray(g.filter_ids) || !g.filter_ids.length) errors.push('locketPicker: nhóm rỗng.');
}
for (const g of pickerGroups) {
  for (const id of g.filter_ids || []) {
    if (filtersData.filters.some((f) => f.id === id)) {
      errors.push('locketPicker dùng id khung của mình (phải để ở nhóm riêng): ' + id);
    }
  }
}
if (manifest.worker && !/^https:\/\//.test(manifest.worker)) errors.push('manifest.worker không phải https.');

/* Worker ghép khung: frames.ts phải khớp filters.json */
const workerFrames = path.join(ROOT, 'worker/src/frames.ts');
if (!fs.existsSync(workerFrames)) errors.push('Thiếu worker/src/frames.ts (chạy: npm run worker:frames).');
else {
  const txt = fs.readFileSync(workerFrames, 'utf8');
  for (const f of filtersData.filters) {
    if (!txt.includes(JSON.stringify(f.id) + ':')) errors.push('worker/src/frames.ts thiếu id ' + f.id);
  }
  for (const alias of Object.keys(aliases)) {
    if (!txt.includes(JSON.stringify(alias) + ':')) errors.push('worker/src/frames.ts thiếu alias ' + alias);
  }
}
if (manifest.worker && !/workerUrl/.test(jsCode)) errors.push('manifest có worker nhưng engine không đọc workerUrl.');

/* Caption / quote */
const captions = JSON.parse(read('src/data/captions.json'));
const capIds = new Set();
const capTexts = new Set();
const dupTexts = [];
let capCount = 0;
let quoteCount = 0;
for (const section of captions) {
  for (const item of section.items || []) {
    capCount++;
    if (capIds.has(item.overlay_id)) errors.push('overlay_id trùng: ' + item.overlay_id);
    capIds.add(item.overlay_id);
    if (!item.caption || !item.caption.type) errors.push('caption thiếu type: ' + item.overlay_id);
    const text = String((item.caption && item.caption.text) || '').trim().toLowerCase();
    if (text) {
      if (capTexts.has(text)) dupTexts.push(item.overlay_id);
      capTexts.add(text);
    }
    if (String(item.overlay_id).startsWith('caption:quote_')) quoteCount++;
  }
}
if (dupTexts.length) errors.push('caption trùng nội dung: ' + dupTexts.join(', '));
if (capCount !== manifest.captions) errors.push('manifest.captions lệch: ' + manifest.captions + ' vs ' + capCount);
if (!quoteCount) errors.push('Thiếu quote trong captions.json (chạy: npm run quotes).');

if (warn.length) console.warn('⚠ ' + [...new Set(warn)].join('\n⚠ '));
if (errors.length) {
  console.error('✖ ' + errors.join('\n✖ '));
  process.exit(1);
}
console.log('✔ Check OK — ' + scripts.length + ' script, ' + manifest.catalog + ' khung, ' + capCount + ' caption (' + quoteCount + ' quote), worker ' + (manifest.worker ? 'on' : 'off') + ', build ' + manifest.build);
