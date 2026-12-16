/**
 * Test phần DNS + MITM server (không cần mạng, không cần openssl):
 * - DNS wire: hijack A, NODATA AAAA, NXDOMAIN
 * - Profile iOS: đủ Root CA + DoH URL
 * - Engine wrapper: chạy lại dist/ProjectMemoria.js cho RevenueCat, Remote Config,
 *   mock generateFilteredImage.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  encodeQuery,
  parseQuery,
  buildResponse,
  createResolver
} from '../dns-mitm/dns.mjs';
import { buildProfile } from '../dns-mitm/profile.mjs';
import { createEngine, directPayload, isMockResponse } from '../dns-mitm/engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_PATH = path.join(ROOT, 'dist/ProjectMemoria.js');

const RC_URL = 'https://firebaseremoteconfig.googleapis.com/v1/projects/locket-4252a/namespaces/firebase:fetch';
const REV_URL = 'https://api.revenuecat.com/v1/subscribers/locket-user';
const PB_URL = 'https://us-central1-locket-4252a.cloudfunctions.net/generateFilteredImage';

test('DNS: parse query + hijack A + NODATA AAAA + NXDOMAIN', async () => {
  const q = encodeQuery('api.revenuecat.com', 1, 0x4321);
  const parsed = parseQuery(q);
  assert.equal(parsed.qname, 'api.revenuecat.com');
  assert.equal(parsed.qtype, 1);
  assert.equal(parsed.qclass, 1);

  const resolver = createResolver({ publicIp: '203.0.113.10' });

  const resA = await resolver.resolve(q);
  assert.equal(resA.readUInt16BE(0), 0x4321);
  assert.equal(resA.readUInt16BE(2) & 0x0f, 0);
  assert.equal(resA.readUInt16BE(6), 1, 'phải có 1 answer A');
  assert.equal(resA.readUInt16BE(resA.length - 14), 1, 'type A');
  assert.equal(resA.readUInt16BE(resA.length - 6), 4, 'rdlength 4');
  assert.deepEqual([...resA.subarray(resA.length - 4)], [203, 0, 113, 10]);

  const resAAAA = await resolver.resolve(encodeQuery('api.revenuecat.com', 28, 7));
  assert.equal(resAAAA.readUInt16BE(2) & 0x0f, 0);
  assert.equal(resAAAA.readUInt16BE(6), 0, 'AAAA phải NODATA');

  const resBlocked = await resolver.resolve(encodeQuery('firebaseremoteconfigrealtime.googleapis.com', 1, 9));
  assert.equal(resBlocked.readUInt16BE(2) & 0x0f, 3, 'phải NXDOMAIN');
  assert.equal(resBlocked.readUInt16BE(6), 0);

  const resSentry = await resolver.resolve(encodeQuery('abc.sentry.io', 1, 10));
  assert.equal(resSentry.readUInt16BE(2) & 0x0f, 3, 'subdomain sentry cũng bị chặn');
});

test('DNS: buildResponse thủ công', () => {
  const q = encodeQuery('firebaseremoteconfig.googleapis.com', 1, 0x1111);
  const parsed = parseQuery(q);
  const res = buildResponse({
    id: parsed.id,
    reqFlags: parsed.flags,
    question: parsed.question,
    qtype: parsed.qtype,
    qclass: parsed.qclass,
    ip: '198.51.100.7'
  });
  assert.equal(res.readUInt16BE(6), 1);
  assert.deepEqual([...res.subarray(res.length - 4)], [198, 51, 100, 7]);
});

test('Profile iOS: có Root CA + DoH URL + trust settings keys', () => {
  const xml = buildProfile({
    domain: 'dns.example.com',
    caCertPem: '-----BEGIN CERTIFICATE-----\nAQIDBA==\n-----END CERTIFICATE-----\n'
  });
  assert.match(xml, /com\.apple\.security\.root/);
  assert.match(xml, /com\.apple\.dnsSettings\.managed/);
  assert.match(xml, /<string>HTTPS<\/string>/);
  assert.match(xml, /<string>https:\/\/dns\.example\.com\/dns-query<\/string>/);
  assert.match(xml, /<data>AQIDBA==<\/data>/);
  assert.match(xml, /<string>Configuration<\/string>/);
});

test('Profile iOS: chế độ Android box chỉ có Root CA, không có DoH', () => {
  const xml = buildProfile({
    domain: 'box.local',
    caCertPem: '-----BEGIN CERTIFICATE-----\nAQIDBA==\n-----END CERTIFICATE-----\n',
    includeDoh: false
  });
  assert.match(xml, /com\.apple\.security\.root/);
  assert.doesNotMatch(xml, /com\.apple\.dnsSettings\.managed/);
  assert.doesNotMatch(xml, /dns-query/);
  assert.match(xml, /<data>AQIDBA==<\/data>/);
});

test('Engine wrapper: request phase bỏ header cache/encoding', async () => {
  const engine = createEngine(ENGINE_PATH);
  const payload = await engine.run({
    request: {
      url: REV_URL,
      method: 'GET',
      headers: {
        'If-None-Match': '"abc"',
        'Accept-Encoding': 'gzip',
        Authorization: 'Bearer token-xyz'
      },
      body: ''
    }
  });
  assert.equal(payload.headers.Authorization, 'Bearer token-xyz');
  assert.equal(payload.headers['If-None-Match'], undefined);
  assert.equal(payload.headers['Accept-Encoding'], undefined);
  assert.equal(isMockResponse(payload), false);
});

test('Engine wrapper: RevenueCat response được chèn Gold', async () => {
  const engine = createEngine(ENGINE_PATH);
  const original = { subscriber: {} };
  const payload = await engine.run({
    response: {
      url: REV_URL,
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(original)
    }
  });
  assert.equal(payload.status, 200);
  const out = JSON.parse(payload.body);
  assert.ok(out.subscriber.entitlements.Gold, 'phải có entitlement Gold');
  assert.ok(out.subscriber.subscriptions.locket_1600_1y, 'phải có subscription');
  assert.match(out.subscriber.entitlements.Gold.expires_date, /^9999-/);
});

test('Engine wrapper: Remote Config được vá camera_filter_config', async () => {
  const engine = createEngine(ENGINE_PATH);
  const original = { state: 'NO_TEMPLATE', entries: { khac: 'giu-nguyen' } };
  const payload = await engine.run({
    response: {
      url: RC_URL,
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(original)
    }
  });
  assert.equal(payload.status, 200);
  const out = JSON.parse(payload.body);
  assert.equal(out.entries.khac, 'giu-nguyen');
  assert.equal(out.entries.gold_active, 'true');
  const cam = JSON.parse(out.entries.camera_filter_config);
  assert.ok(cam.sheet_filters.length >= 6, 'có 6 nhóm chuẩn + nhóm khung');
  assert.equal(cam.remote_filters.length, 40, '40 khung riêng');
  assert.equal(cam.show_filter_button, true);
  assert.equal(out.entries.camera_filters, out.entries.camera_filter_config);
  // payload headers do engine trả về: bỏ Content-Length/Encoding cũ
  assert.equal(payload.headers['Content-Encoding'], undefined);
  assert.equal(payload.headers['Content-Length'], undefined);
});

test('Engine wrapper: mock generateFilteredImage trả ảnh gốc', async () => {
  const engine = createEngine(ENGINE_PATH);
  const photo = 'https://example.com/photo.jpg';
  const payload = await engine.run({
    request: {
      url: PB_URL,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: photo })
    }
  });
  assert.equal(isMockResponse(payload), true);
  const p = directPayload(payload);
  assert.equal(p.status, 200);
  const out = JSON.parse(p.body);
  assert.equal(out.result.outputUrl, photo);
});
