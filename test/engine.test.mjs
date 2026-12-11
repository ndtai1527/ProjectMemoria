/**
 * Test engine đã build trong dist/ProjectMemoria.js bằng vm — mô phỏng runtime
 * Shadowrocket ($request, $response, $done, $persistentStore).
 *
 * Chạy: npm test   (tự build trước)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE = fs.readFileSync(path.join(ROOT, 'dist/ProjectMemoria.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/manifest.json'), 'utf8'));

const RC_URL = 'https://firebaseremoteconfig.googleapis.com/v1/projects/locket-4252a/namespaces/firebase:fetch';
const REV_URL = 'https://api.revenuecat.com/v1/subscribers/locket-user';

function run({ url, method = 'POST', requestBody, response, headers }) {
  let payload;
  const sandbox = {
    $done: (p) => { payload = p; },
    $persistentStore: { read: () => null, write: () => {} },
    $request: {
      url,
      method,
      headers: headers === undefined ? { 'User-Agent': 'Locket/1.0', 'Accept-Encoding': 'gzip' } : headers,
      body: requestBody
    },
    console: { log() {}, error() {} }
  };
  if (response) sandbox.$response = { url, status: 200, headers: {}, ...response };
  vm.createContext(sandbox);
  vm.runInContext(CODE, sandbox, { timeout: 5000 });
  return payload;
}

function json(payload) {
  assert.equal(typeof payload.body, 'string', 'payload phải có body string');
  assert.notEqual(payload.body, '', 'body không được rỗng');
  return JSON.parse(payload.body);
}

test('Remote Config: patch Gold, giữ entry lạ, không phá key URL', () => {
  const original = {
    state: 'NO_TEMPLATE',
    entries: {
      custom_remote_url: 'https://example.com/x',
      another_service_url: 'https://example.com/y',
      gold_active: 'false'
    }
  };
  const payload = run({ url: RC_URL, response: { body: JSON.stringify(original) } });
  const out = json(payload);

  assert.equal(out.state, 'UPDATE');
  assert.equal(out.entries.custom_remote_url, 'https://example.com/x');
  assert.equal(out.entries.another_service_url, 'https://example.com/y');
  assert.equal(out.entries.gold_active, 'true');
  assert.equal(out.entries.is_gold, 'true');
  assert.equal(out.entries.max_video_length_seconds, String(MANIFEST.duration));
  assert.equal(out.entries.history_ads_mode, 'off');

  const captions = JSON.parse(out.entries.overlay_items);
  assert.equal(captions.reduce((n, s) => n + s.items.length, 0), MANIFEST.captions);

  const widget = JSON.parse(out.entries.widget_frame_event);
  assert.ok(widget.url.startsWith(MANIFEST.assetBase + '/'));
  assert.ok(widget.uid);

  assert.equal(payload.headers['Content-Encoding'], undefined);
  assert.equal(payload.headers['content-length'], undefined);
});

test('camera_filter_config: tối giản snake_case, chỉ id có sẵn của Locket', () => {
  const payload = run({ url: RC_URL, response: { body: JSON.stringify({ state: 'NO_TEMPLATE', entries: {} }) } });
  const out = json(payload);

  assert.equal(out.entries.unlocked_filters, 'true');
  assert.equal(out.entries.camera_filter_sheet_selection_enabled, 'true');

  const camera = JSON.parse(out.entries.camera_filter_config);

  /* Đúng bộ key của bản chạy được — không camelCase, không remoteFilters. */
  assert.deepEqual(Object.keys(camera).sort(), [
    'all_filters_free',
    'allow_saving_all',
    'allows_custom_filters',
    'can_use_all_filters',
    'free_filters',
    'holiday_filters_enabled',
    'holiday_filters_free',
    'is_subscriber',
    'open_sheet_immediately',
    'picker_filters',
    'reference_image_attachment_enabled',
    'sheet_enabled',
    'sheet_filters',
    'show_filter_button',
    'unlocked'
  ]);
  assert.equal(camera.remoteFilters, undefined);
  assert.equal(camera.filterGroups, undefined);
  assert.deepEqual(camera.free_filters, ['all']);

  assert.equal(camera.picker_filters.length, MANIFEST.catalog);
  assert.equal(camera.sheet_filters.length, MANIFEST.groups);
  assert.equal(new Set(camera.picker_filters).size, camera.picker_filters.length);

  const inGroups = new Set(camera.sheet_filters.flatMap((g) => g.filter_ids));
  for (const id of camera.picker_filters) {
    assert.ok(inGroups.has(id), 'picker id thiếu trong nhóm: ' + id);
  }
  for (const g of camera.sheet_filters) {
    assert.ok(g.title.en && g.title.vn, 'nhóm thiếu title en/vn');
    assert.deepEqual(Object.keys(g).sort(), ['filter_ids', 'title']);
    assert.ok(g.filter_ids.length > 0);
  }

  /*
   * Mọi id phải là id filter CÓ SẴN của Locket. Id tự chế (slug tên file PNG:
   * khung_*, pb_*, sinh_nh_*, sticker_*, cmt_*, hom_nay_*, frame_*) khiến app
   * không resolve được -> nhóm rỗng, mất cả nút filter.
   */
  const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/locket-catalog.json'), 'utf8'));
  const catalogIds = new Set(CATALOG.picker);
  assert.equal(camera.picker_filters.length, catalogIds.size);
  for (const id of camera.picker_filters) {
    assert.ok(catalogIds.has(id), 'picker có id ngoài locket-catalog.json: ' + id);
    assert.doesNotMatch(id, /^(khung_|pb_|sinh_nh_|cmt_|hom_nay_|frame_|photoboot$)/, 'id tự chế: ' + id);
    assert.doesNotMatch(id, /^(stk_|ai_)/, 'không bật filter AI trong picker: ' + id);
  }
  assert.ok(camera.picker_filters.includes('photobooth'), 'thiếu photobooth');
  assert.ok(camera.picker_filters.includes('life4cuts'), 'thiếu life4cuts');
  assert.ok(camera.picker_filters.length >= 20, 'picker quá ít: ' + camera.picker_filters.length);

  /* Các key từng làm app lệch nhánh render -> không được ghi nữa. */
  for (const k of ['celebrity_filter_config', 'camera_frame_config', 'camera_frame_event', 'photo_frame_event']) {
    assert.equal(out.entries[k], undefined, k + ' không được xuất hiện');
  }
});

test('overlay_items: caption đủ, id không trùng, có quote', () => {
  const payload = run({ url: RC_URL, response: { body: JSON.stringify({ state: 'NO_TEMPLATE', entries: {} }) } });
  const out = json(payload);
  const sections = JSON.parse(out.entries.overlay_items);
  const items = sections.flatMap((s) => s.items || []);

  assert.equal(items.length, MANIFEST.captions);
  assert.equal(new Set(items.map((i) => i.overlay_id)).size, items.length);
  assert.ok(sections.length >= 9);

  const quotes = items.filter((i) => i.overlay_id.startsWith('caption:quote_'));
  assert.ok(quotes.length >= 50, 'thiếu quote: ' + quotes.length);
  for (const q of quotes) {
    assert.equal(q.source, 'remote');
    assert.equal(q.caption.type, 'static_content');
    assert.ok(q.caption.text.length > 0);
    assert.ok(q.caption.background.colors.length >= 2);
    assert.ok(q.caption.localized_text.vn.length > 0);
  }
});

test('Remote Config: body lỗi/không JSON được trả nguyên vẹn', () => {
  const broken = '<html>upstream error</html>';
  const payload = run({ url: RC_URL, response: { body: broken } });
  assert.equal(payload.body, broken);
});

test('Remote Config: gzip passthrough bằng bodyBytes, không trả body rỗng', () => {
  const gz = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const payload = run({ url: RC_URL, response: { body: gz } });
  assert.equal(payload.body, undefined);
  assert.equal(payload.bodyBytes.byteLength, gz.length);
});

test('RevenueCat: chèn Gold vào subscriber + entitlement', () => {
  const original = {
    subscriber: { original_app_user_id: 'abc', subscriptions: {}, entitlements: {} }
  };
  const payload = run({ url: REV_URL, response: { body: JSON.stringify(original) } });
  const out = json(payload);

  assert.equal(out.subscriber.subscriptions.locket_1600_1y.expires_date, '9999-01-09T10:10:14Z');
  assert.equal(out.subscriber.entitlements.Gold.product_identifier, 'locket_1600_1y');
  assert.equal(out.subscriber.entitlements.gold.expires_date, '9999-01-09T10:10:14Z');
  assert.equal(out.subscriber.original_app_user_id, 'abc');
  assert.equal(out.Attention, 'Locket Gold activated');
});

test('RevenueCat: product_entitlement_mapping được map về Gold', () => {
  const payload = run({
    url: 'https://api.revenuecat.com/v1/product_entitlement_mapping',
    response: { body: JSON.stringify({ product_entitlement_mapping: {} }) }
  });
  const out = json(payload);
  assert.deepEqual(out.product_entitlement_mapping.locket_1600_1y, ['Gold']);
  assert.equal(out.subscriber, undefined);
});

test('Photobooth/khung: mock 200 + outputUrl = ảnh gốc (cả 2 kiểu mock)', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/a.jpg?alt=media';
  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'khung_anh_o_kitty_v_sao' } })
  });

  assert.equal(payload.status, 200);
  assert.equal(payload.response.status, 200);
  assert.equal(json(payload).result.outputUrl, photo);
  assert.equal(JSON.parse(payload.response.body).result.output_url, photo);
});

test('Photobooth: body dạng Uint8Array vẫn mock được', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/b.jpg';
  const raw = new TextEncoder().encode(JSON.stringify({ data: { imageUrl: photo, filterId: 'pb_holo_4cut' } }));
  const bytes = new Uint8Array(raw);
  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: bytes
  });
  assert.equal(payload.status, 200);
  assert.equal(json(payload).result.outputUrl, photo);
});

test('Filter id có sẵn của Locket (photobooth_bw): KHÔNG mock, đi tiếp', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/p.jpg';
  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'photobooth_bw' } })
  });
  assert.equal(payload.status, undefined);
  assert.equal(payload.body, undefined);
});

test('Filter AI (stk_*): không mock, chỉ đi tiếp', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/a.jpg';
  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'stk_rose_flower' } })
  });
  assert.equal(payload.status, undefined);
  assert.equal(payload.response, undefined);
  assert.ok(payload.headers);
});

test('api.locketcamera.com: gắn badge Gold + bỏ blur', () => {
  const body = JSON.stringify({
    data: { user: { is_gold: false, is_locked: true, blurred_url: 'https://x/blur.jpg' }, moments: [{ requires_gold: true }] }
  });
  const payload = run({ url: 'https://api.locketcamera.com/getUser', response: { body } });
  const out = json(payload);

  assert.equal(out.data.user.is_gold, true);
  assert.equal(out.data.user.is_locked, false);
  assert.equal(out.data.badge, 'locket_gold');
  assert.equal(out.data.moments[0].requires_gold, false);
});

test('api.locketcamera.com: 402/403 được hạ về 200', () => {
  const payload = run({
    url: 'https://api.locketcamera.com/getFilters',
    response: { status: 402, body: JSON.stringify({ result: { error: 'paywall', requires_gold: true, unlocked: false } }) }
  });
  assert.equal(payload.status, 200);
  const out = json(payload);
  assert.equal(out.result.requires_gold, false);
  assert.equal(out.result.unlocked, true);
});

test('api.locketcamera.com: request thường bỏ Accept-Encoding + ETag', () => {
  const payload = run({
    url: 'https://api.locketcamera.com/getMoments',
    headers: { 'Accept-Encoding': 'gzip', 'If-None-Match': 'W/"abc"', 'X-Client': 'locket' }
  });
  assert.equal(payload.headers['Accept-Encoding'], undefined);
  assert.equal(payload.headers['If-None-Match'], undefined);
  assert.equal(payload.headers['X-Client'], 'locket');
});

test('Request không có headers: không xoá sạch header', () => {
  const payload = run({ url: 'https://firebaseremoteconfig.googleapis.com/x', headers: null });
  assert.equal(payload.headers, undefined);
  assert.equal(Object.keys(payload).length, 0);
});

test('changeProfileInfo: mock profile Gold', () => {
  const payload = run({
    url: 'https://api.locketcamera.com/changeProfileInfo',
    requestBody: JSON.stringify({ data: { bio: 'hi' } })
  });
  assert.equal(payload.status, 200);
  const out = json(payload);
  assert.equal(out.data.is_gold, true);
  assert.equal(out.response, undefined);
});

test('Response không xử lý: trả body gốc, không rỗng', () => {
  const payload = run({ url: 'https://api.locketcamera.com/someBinary', response: { body: 'raw-data' } });
  assert.equal(payload.body, 'raw-data');
});
