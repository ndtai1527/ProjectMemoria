#!/usr/bin/env node
/* =========================================================================
 * Kiểm tra nhanh server DoH + MITM sau khi deploy:
 *   node check.mjs --domain dns.example.com --ip 203.0.113.10
 *
 * - GET https://<domain>/health                (server + cert Let's Encrypt)
 * - GET https://<domain>/projectmemoria.mobileconfig
 * - DoH A api.revenuecat.com        -> phải là PUBLIC_IP
 * - DoH A firebaseremoteconfig...   -> phải là PUBLIC_IP
 * - DoH A example.com               -> phải forward được (không phải PUBLIC_IP)
 * - DoH A blocked realtime          -> NXDOMAIN
 * ========================================================================= */

import { encodeQuery, parseQuery } from './dns.mjs';
import { HIJACK_HOSTS, BLOCK_HOSTS } from './constants.mjs';
import http2 from 'node:http2';

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : '';
}

const domain = String(arg('domain') || process.env.DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const publicIp = arg('ip') || process.env.PUBLIC_IP || '';
if (!domain || !publicIp) {
  console.error('Cách dùng: node check.mjs --domain dns.example.com --ip 203.0.113.10');
  process.exit(2);
}

let failed = 0;
function ok(msg) { console.log('✔ ' + msg); }
function bad(msg) { failed++; console.log('✖ ' + msg); }

async function dohQuery(name, qtype = 1) {  const q = encodeQuery(name, qtype, 0x4242);
  const resp = await fetch(`https://${domain}/dns-query`, {
    method: 'POST',
    headers: { 'content-type': 'application/dns-message', accept: 'application/dns-message' },
    body: q,
    signal: AbortSignal.timeout(10000)
  });
  if (!resp.ok) throw new Error('DoH HTTP ' + resp.status);
  const buf = Buffer.from(await resp.arrayBuffer());
  const p = parseQuery(buf);
  const flags = buf.readUInt16BE(2);
  const ancount = buf.readUInt16BE(6);
  let ip = '';
  if (ancount >= 1) {
    let off = 12;
    while (off < buf.length) {
      const len = buf[off];
      if (len === 0) { off += 1; break; }
      if (len & 0xc0) { off += 2; break; }
      off += 1 + len;
    }
    off += 4; // qtype + qclass
    if (off < buf.length) {
      if ((buf[off] & 0xc0) === 0xc0) off += 2;
      else while (off < buf.length && buf[off]) off += 1 + buf[off] + 1;
      if (off + 10 <= buf.length) {
        const type = buf.readUInt16BE(off);
        const rdlen = buf.readUInt16BE(off + 8);
        off += 10;
        if (type === 1 && rdlen === 4 && off + 4 <= buf.length) {
          ip = `${buf[off]}.${buf[off + 1]}.${buf[off + 2]}.${buf[off + 3]}`;
        }
      }
    }
  }
  return { rcode: flags & 0x0f, ancount, ip, qname: p ? p.qname : name };
}

/* iOS dùng DoH qua HTTP/2 (ALPN h2). Nếu server chỉ nói HTTP/1.1, iPhone có thể
 * không phân giải được mặc dù curl/fetch trên PC vẫn chạy. */
function checkHttp2() {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    let client;
    try {
      client = http2.connect(`https://${domain}`, { timeout: 10000 });
    } catch (e) {
      finish({ ok: false, err: e.message });
      return;
    }
    client.on('error', (e) => finish({ ok: false, err: e.message }));
    client.on('connect', () => {
      if (client.alpnProtocol !== 'h2') finish({ ok: false, err: 'ALPN=' + client.alpnProtocol });
    });
    const req = client.request({ ':path': '/health' });
    let status = 0;
    req.on('response', (h) => { status = h[':status']; });
    req.on('error', (e) => finish({ ok: false, err: e.message }));
    req.on('data', () => {});
    req.on('end', () => {
      try { client.close(); } catch (e) {}
      finish({ ok: status === 200, status });
    });
  });
}

async function main() {
  const h2 = await checkHttp2();
  if (h2.ok) ok('DoH hỗ trợ HTTP/2 (ALPN h2) — cần cho DNS profile của iOS');
  else bad(`DoH không hỗ trợ HTTP/2 (${h2.err || 'HTTP ' + h2.status}) — iPhone có thể không phân giải được`);

  try {
    const r = await fetch(`https://${domain}/health`, { signal: AbortSignal.timeout(10000) });
    if (r.ok) ok(`https://${domain}/health trả HTTP ${r.status}`);
    else bad(`/health trả HTTP ${r.status}`);
  } catch (e) {
    bad(`Không kết nối được https://${domain}/health: ${e.message}`);
  }

  try {
    const r = await fetch(`https://${domain}/projectmemoria.mobileconfig`, { signal: AbortSignal.timeout(10000) });
    const text = await r.text();
    if (r.ok && text.includes('com.apple.dnsSettings.managed') && text.includes('com.apple.security.root')) {
      ok('Profile .mobileconfig tải được (có Root CA + DoH)');
    } else {
      bad('Profile .mobileconfig nội dung không đúng');
    }
  } catch (e) {
    bad(`Không tải được profile: ${e.message}`);
  }

  for (const host of HIJACK_HOSTS.slice(0, 2)) {
    try {
      const res = await dohQuery(host, 1);
      if (res.rcode === 0 && res.ancount >= 1 && res.ip === publicIp) ok(`DoH ${host} A -> ${res.ip}`);
      else bad(`DoH ${host} A -> ${res.ip || '(rỗng)'} (mong đợi ${publicIp})`);
    } catch (e) {
      bad(`DoH ${host} lỗi: ${e.message}`);
    }
  }

  for (const host of BLOCK_HOSTS.slice(0, 1)) {
    try {
      const res = await dohQuery(host, 1);
      if (res.rcode === 3) ok(`DoH ${host} -> NXDOMAIN (đã chặn)`);
      else bad(`DoH ${host} -> rcode ${res.rcode} (mong đợi NXDOMAIN=3)`);
    } catch (e) {
      bad(`DoH ${host} lỗi: ${e.message}`);
    }
  }

  try {
    const res = await dohQuery('example.com', 1);
    if (res.rcode === 0 && res.ancount >= 1 && res.ip && res.ip !== publicIp) ok(`DoH example.com forward -> ${res.ip}`);
    else bad(`DoH example.com forward thất bại (rcode ${res.rcode}, ip ${res.ip || 'rỗng'})`);
  } catch (e) {
    bad(`DoH example.com lỗi: ${e.message}`);
  }

  console.log(failed ? `\n${failed} kiểm tra thất bại.` : '\nTất cả kiểm tra DoH đều đạt.');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
