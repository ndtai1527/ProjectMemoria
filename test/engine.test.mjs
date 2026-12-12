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

function run({ url, method = 'POST', requestBody, response, headers, httpClient, code = CODE }) {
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
  if (httpClient) sandbox.$httpClient = httpClient;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { timeout: 5000 });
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

test('camera_filter_config: 6 nhóm chuẩn Locket + 40 khung riêng (remote_filters)', () => {
  const payload = run({ url: RC_URL, response: { body: JSON.stringify({ state: 'NO_TEMPLATE', entries: {} }) } });
  const out = json(payload);

  assert.equal(out.entries.unlocked_filters, 'true');
  assert.equal(out.entries.camera_filter_sheet_selection_enabled, 'true');
  assert.equal(out.entries.showFilterButton, 'true');
  assert.equal(out.entries.allowsCustomFilters, 'true');
  assert.equal(out.entries.cache_ttl_seconds, '0');

  const camera = JSON.parse(out.entries.camera_filter_config);
  const FILTERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/filters.json'), 'utf8'));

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
    'remote_filters',
    'sheet_enabled',
    'sheet_filters',
    'show_filter_button',
    'unlocked'
  ]);
  assert.equal(camera.is_subscriber, true);
  assert.equal(camera.all_filters_free, true);
  assert.equal(camera.show_filter_button, true);
  assert.deepEqual(camera.free_filters, ['all']);

  /* Đủ nhóm chuẩn của Locket + nhóm khung của mình. */
  assert.equal(camera.sheet_filters.length, FILTERS.groups.length + FILTERS.locketPicker.groups.length);
  for (const g of FILTERS.locketPicker.groups) {
    assert.ok(
      camera.sheet_filters.some((x) => x.title.en === g.title.en),
      'thiếu nhóm chuẩn: ' + g.title.en
    );
  }
  for (const g of FILTERS.groups) {
    assert.ok(
      camera.sheet_filters.some((x) => x.title.en === g.title.en),
      'thiếu nhóm khung: ' + g.title.en
    );
  }

  /* Mọi id trong nhóm đều có trong picker, và ngược lại. */
  const union = [...new Set(camera.sheet_filters.flatMap((g) => g.filter_ids))];
  assert.deepEqual(camera.picker_filters.slice().sort(), union.slice().sort());
  assert.equal(camera.picker_filters.length, FILTERS.filters.length + FILTERS.locketPicker.picker.length);

  /* remote_filters: định nghĩa đầy đủ cho ĐÚNG 40 khung của mình. */
  const remoteIds = camera.remote_filters.map((f) => f.id);
  assert.equal(remoteIds.length, FILTERS.filters.length);
  assert.deepEqual(remoteIds.slice().sort(), FILTERS.filters.map((f) => f.id).sort());
  assert.equal(new Set(remoteIds).size, remoteIds.length);
  for (const f of camera.remote_filters) {
    assert.equal(f.uid, f.id, 'uid phải bằng id: ' + f.id);
    assert.ok(f.name, 'thiếu name: ' + f.id);
    assert.ok(f.imageUrl.startsWith(MANIFEST.assetBase + '/'), 'imageUrl sai: ' + f.id);
    assert.equal(f.overlayImageUrl, f.imageUrl);
    assert.ok(f.icon && f.icon.url.endsWith('/icons/' + f.id + '.png'), 'icon.url sai: ' + f.id);
    assert.equal(f.iconUrl, f.icon.url);
    assert.equal(f.overlay, true);
    assert.equal(f.style, 'cutout');
  }
  for (const g of FILTERS.groups) {
    for (const id of g.filterIds) {
      assert.ok(remoteIds.includes(id), 'khung thiếu remote_filters: ' + id);
    }
  }

  /* celebrity_filter_config: bọc CÙNG config. */
  const celebrity = JSON.parse(out.entries.celebrity_filter_config);
  assert.equal(celebrity.celebrityUid, 'locket_admin_custom');
  assert.deepEqual(celebrity.cameraFilterConfig, camera);

  /* Chỉ dùng snake_case; không ghi camera_frame_*. */
  assert.ok(!/remoteFilters/.test(out.entries.camera_filter_config));
  for (const k of ['camera_frame_config', 'camera_frame_event', 'photo_frame_event']) {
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

test('Filter id có sẵn của Locket (princess): KHÔNG mock, đi tiếp', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/p.jpg';
  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'princess' } })
  });
  assert.equal(payload.status, undefined);
  assert.equal(payload.body, undefined);
});

test('Alias Locket (photo_booth_4cut): chuyển sang Worker để vẽ khung của mình', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/q.jpg';
  const workerBody = JSON.stringify({ result: { outputUrl: 'data:image/jpeg;base64,BBBB', status: 200 } });
  const calls = [];
  const code = CODE.replace(/("workerUrl":\s*)"[^"]*"/, '$1"https://frame.test"');

  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'photo_booth_4cut' } }),
    code,
    httpClient: {
      post(opts, cb) {
        calls.push(opts);
        cb(null, { status: 200 }, workerBody);
      }
    }
  });

  assert.equal(calls.length, 1, 'photo_booth_4cut phải được chuyển sang Worker');
  assert.match(calls[0].body, /photo_booth_4cut/);
  assert.equal(payload.status, 200);
  assert.equal(json(payload).result.outputUrl, 'data:image/jpeg;base64,BBBB');
});

test('Worker: request khung được chuyển sang Worker, trả JSON của Worker', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/a.jpg';
  const workerBody = JSON.stringify({ result: { outputUrl: 'data:image/jpeg;base64,AAAA', status: 200 } });
  const calls = [];
  const code = CODE.replace(/("workerUrl":\s*)"[^"]*"/, '$1"https://frame.test"');
  assert.match(code, /frame\.test/);

  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'khung_anh_o_kitty_v_sao' } }),
    code,
    httpClient: {
      post(opts, cb) {
        calls.push(opts);
        cb(null, { status: 200 }, workerBody);
      }
    }
  });

  assert.equal(calls.length, 1, 'phải gọi Worker đúng 1 lần');
  assert.ok(calls[0].url.endsWith('/burn'), 'URL Worker phải là <base>/burn: ' + calls[0].url);
  assert.match(calls[0].body, /khung_anh_o_kitty_v_sao/);
  assert.equal(payload.status, 200);
  assert.equal(json(payload).result.outputUrl, 'data:image/jpeg;base64,AAAA');
});

test('Worker: lỗi/timeout thì trả ảnh gốc, không làm hỏng app', () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/b.jpg';
  const code = CODE.replace(/("workerUrl":\s*)"[^"]*"/, '$1"https://frame.test"');

  const payload = run({
    url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
    requestBody: JSON.stringify({ data: { imageUrl: photo, filterId: 'pb_holo_4cut' } }),
    code,
    httpClient: {
      post(opts, cb) { cb(new Error('boom'), null, ''); }
    }
  });

  assert.equal(payload.status, 200);
  assert.equal(json(payload).result.outputUrl, photo);
});

test('Worker không trả lời (response quá lớn/rớt mạng): trả ảnh gốc, không treo', async () => {
  const photo = 'https://firebasestorage.googleapis.com/v0/b/locket.appspot.com/o/c.jpg';
  /* Hạ watchdog 15s xuống 20ms để test chạy nhanh. */
  const code = CODE.replace(/("workerUrl":\s*)"[^"]*"/, '$1"https://frame.test"').replace(
    'var LG_WORKER_TIMEOUT_MS = 15000;',
    'var LG_WORKER_TIMEOUT_MS = 20;'
  );
  assert.notEqual(code, CODE.replace(/("workerUrl":\s*)"[^"]*"/, '$1"https://frame.test"'));

  let payload;
  const sandbox = {
    $done: (p) => { payload = p; },
    $persistentStore: { read: () => null, write: () => {} },
    $request: {
      url: 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage',
      method: 'POST',
      headers: { 'User-Agent': 'Locket/1.0' },
      body: JSON.stringify({ data: { imageUrl: photo, filterId: 'pb_holo_4cut' } })
    },
    $httpClient: { post() {} },
    setTimeout,
    clearTimeout,
    console: { log() {}, error() {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { timeout: 5000 });
  assert.equal(payload, undefined, 'callback không về thì chưa được $done');

  await new Promise((r) => setTimeout(r, 80));
  assert.equal(payload.status, 200);
  assert.equal(json(payload).result.outputUrl, photo);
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
