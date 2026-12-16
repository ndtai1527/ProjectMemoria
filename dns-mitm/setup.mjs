#!/usr/bin/env node
/* =========================================================================
 * Sinh Root CA + leaf cert MITM + profile iOS cho ProjectMemoria DNS.
 *
 * Chạy trên server (Ubuntu/Debian có sẵn openssl):
 *   node setup.mjs --domain dns.example.com
 *   node setup.mjs --domain dns.example.com --leaf     # gia hạn leaf cert
 *   node setup.mjs --domain dns.example.com --force    # tạo lại CA + leaf
 *
 * File nhạy cảm (ca.key, mitm.key) chỉ nằm trong dns-mitm/data/ —
 * KHÔNG commit / KHÔNG chia sẻ. Chỉ cần cài ProjectMemoria.mobileconfig
 * (chứa CA công khai + DoH URL) lên iPhone.
 * ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HIJACK_HOSTS } from './constants.mjs';
import { buildProfile } from './profile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = { dataDir: path.join(__dirname, 'data') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--domain') out.domain = argv[++i];
    else if (a === '--data-dir') out.dataDir = path.resolve(argv[++i]);
    else if (a === '--openssl') out.openssl = argv[++i];
    else if (a === '--force') out.force = true;
    else if (a === '--leaf') out.leaf = true;
    else if (a === '--ca-only') out.caOnly = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error('Tham số lạ: ' + a);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Cách dùng:
  VPS (DoH + MITM):   node setup.mjs --domain dns.example.com [--data-dir DIR] [--force] [--leaf]
  Android box (ZeroTier, chỉ Root CA): node setup.mjs --ca-only`);
  process.exit(0);
}
if (args.caOnly && !args.domain) args.domain = 'box.local';

const fail = (msg) => { console.error('✖ ' + msg); process.exit(1); };

function findOpenssl(explicit) {
  const candidates = [
    explicit,
    process.env.OPENSSL_BIN,
    'openssl',
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'
  ].filter(Boolean);
  for (const bin of candidates) {
    const r = spawnSync(bin, ['version'], { encoding: 'utf8' });
    if (r.status === 0) return bin;
  }
  fail('Không tìm thấy openssl. Cài bằng: sudo apt install -y openssl');
}

function run(bin, a, cwd) {
  const r = spawnSync(bin, a, { encoding: 'utf8', cwd });
  if (r.status !== 0) {
    fail('openssl lỗi:\n' + (r.stderr || r.stdout || r.error || 'unknown'));
  }
  return r;
}

function chmodSafe(file, mode) {
  try { fs.chmodSync(file, mode); } catch (e) {}
}

const openssl = findOpenssl(args.openssl);
const dataDir = args.dataDir;
fs.mkdirSync(dataDir, { recursive: true });
chmodSafe(dataDir, 0o700);

const caKey = path.join(dataDir, 'ca.key');
const caCert = path.join(dataDir, 'ca.crt');
const leafKey = path.join(dataDir, 'mitm.key');
const leafCert = path.join(dataDir, 'mitm.crt');
const profilePath = path.join(dataDir, 'ProjectMemoria.mobileconfig');

const hasCa = fs.existsSync(caKey) && fs.existsSync(caCert);
const hasLeaf = fs.existsSync(leafKey) && fs.existsSync(leafCert);

if (args.leaf && !hasCa) {
  fail('Chưa có CA trong ' + dataDir + '. Chạy node setup.mjs --domain ... trước.');
}

/* ------------------------------- Root CA ------------------------------- */
if (args.force || !hasCa) {
  console.log('→ Tạo Root CA (ProjectMemoria Root CA)...');
  run(openssl, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', caKey, '-out', caCert,
    '-days', '3650', '-sha256',
    '-subj', '/CN=ProjectMemoria Root CA/O=ProjectMemoria',
    '-addext', 'basicConstraints=critical,CA:TRUE,pathlen:0',
    '-addext', 'keyUsage=critical,keyCertSign,cRLSign',
    '-addext', 'subjectKeyIdentifier=hash'
  ]);
  chmodSafe(caKey, 0o600);
} else {
  console.log('✔ Giữ Root CA hiện có: ' + caCert);
}

/* ------------------------------ Leaf cert ------------------------------ */
if (args.force || args.leaf || !hasLeaf) {
  console.log('→ Tạo leaf cert MITM cho ' + HIJACK_HOSTS.length + ' host...');
  run(openssl, ['genrsa', '-out', leafKey, '2048']);
  const csr = path.join(dataDir, 'mitm.csr');
  const ext = path.join(dataDir, 'mitm.ext');
  const serial = path.join(dataDir, 'ca.srl');
  run(openssl, [
    'req', '-new', '-key', leafKey, '-out', csr,
    '-subj', '/CN=ProjectMemoria MITM'
  ]);
  const san = HIJACK_HOSTS.map((h) => 'DNS:' + h);
  if (args.domain && !args.caOnly) san.push('DNS:' + args.domain);
  const extText = [
    'basicConstraints=critical,CA:FALSE',
    'keyUsage=critical,digitalSignature,keyEncipherment',
    'extendedKeyUsage=serverAuth',
    'subjectAltName=' + san.join(','),
    'subjectKeyIdentifier=hash',
    'authorityKeyIdentifier=keyid,issuer'
  ].join('\n') + '\n';
  fs.writeFileSync(ext, extText);
  /* -CAcreateserial không ghi đè serial cũ; dùng -CAserial nếu đã có. */
  const x509Args = [
    'x509', '-req', '-in', csr,
    '-CA', caCert, '-CAkey', caKey,
    fs.existsSync(serial) ? '-CAserial' : '-CAcreateserial',
    ...(fs.existsSync(serial) ? [serial] : []),
    '-out', leafCert, '-days', '800', '-sha256', '-extfile', ext
  ];
  run(openssl, x509Args);
  chmodSafe(leafKey, 0o600);
  try { fs.unlinkSync(csr); } catch (e) {}
  try { fs.unlinkSync(ext); } catch (e) {}
  console.log('✔ Leaf cert: ' + leafCert + ' (hạn 800 ngày)');
} else {
  console.log('✔ Giữ leaf cert hiện có: ' + leafCert);
}

/* ------------------------------ Profile iOS ---------------------------- */
if (args.domain) {
  const caPem = fs.readFileSync(caCert, 'utf8');
  const xml = buildProfile({ domain: args.domain, caCertPem: caPem, includeDoh: !args.caOnly });
  fs.writeFileSync(profilePath, xml, 'utf8');
  console.log('✔ Profile iOS: ' + profilePath);
  console.log('');
  if (args.caOnly) {
    console.log('Chế độ Android box (ZeroTier): profile chỉ chứa Root CA (DNS do ZeroTier trỏ về box).');
    console.log('Bước tiếp theo: xem dns-mitm/README-ANDROID.vi.md');
  } else {
    console.log('Bước tiếp theo:');
    console.log('  1. Cài cert HTTPS cho domain ' + args.domain + ' (certbot)');
    console.log('  2. Tạo .env từ .env.example (DOMAIN=' + args.domain + ', PUBLIC_IP=<IP VPS>)');
    console.log('  3. Chạy systemd service projectmemoria-dns');
    console.log('  4. Trên iPhone mở https://' + args.domain + '/projectmemoria.mobileconfig để tải profile');
    console.log('  5. Bật tin cậy Root CA trong Cài đặt > Cài đặt chung > Giới thiệu > Cài đặt tin cậy chứng chỉ');
  }
} else {
  console.log('ℹ Chưa truyền --domain nên bỏ qua tạo profile iOS.');
  console.log('  Chạy lại: node setup.mjs --domain dns.example.com');
}

console.log('');
console.log('⚠ Giữ bí mật các file trong ' + dataDir + ':');
console.log('   - ca.key  (PRIVATE KEY của Root CA — ai có file này đọc được HTTPS của máy bạn)');
console.log('   - mitm.key');
console.log('   - mitm.crt, ca.crt, ProjectMemoria.mobileconfig (có thể chia sẻ cho chính máy bạn)');
