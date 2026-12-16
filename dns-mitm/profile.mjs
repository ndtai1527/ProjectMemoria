/* =========================================================================
 * Sinh file cấu hình iOS (.mobileconfig) gồm:
 *   1. Root CA của ProjectMemoria (com.apple.security.root)
 *   2. DNS over HTTPS trỏ về server của bạn (com.apple.dnsSettings.managed)
 *
 * Sau khi cài, người dùng phải bật tin cậy Root CA trong:
 *   Cài đặt > Cài đặt chung > Giới thiệu > Cài đặt tin cậy chứng chỉ
 * ========================================================================= */

import crypto from 'node:crypto';

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function uuidFor(seed) {
  const h = crypto.createHash('sha256').update('projectmemoria:' + seed).digest('hex');
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '4' + h.slice(13, 16),
    '8' + h.slice(17, 20),
    h.slice(20, 32)
  ].join('-');
}

/** Lấy base64 DER từ PEM cert (bỏ header/footer và khoảng trắng). */
export function pemToDerBase64(pem) {
  const m = String(pem || '').match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/);
  if (!m) throw new Error('CA cert không đúng định dạng PEM');
  return m[1].replace(/\s+/g, '');
}

export function buildProfile({ domain, caCertPem, includeDoh = true }) {
  const d = String(domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!d || /[\s<>"']/.test(d)) throw new Error('DOMAIN không hợp lệ: ' + domain);
  const caBase64 = pemToDerBase64(caCertPem);
  const dohUrl = `https://${d}/dns-query`;

  const caUuid = uuidFor('ca:' + d);
  const dohUuid = uuidFor('doh:' + d);
  const profileUuid = uuidFor('profile:' + d);

  const caPayload = `    <dict>
      <key>PayloadCertificateFileName</key>
      <string>ProjectMemoria_RootCA.cer</string>
      <key>PayloadContent</key>
      <data>${caBase64}</data>
      <key>PayloadDescription</key>
      <string>Root CA để server ProjectMemoria giải mã HTTPS của Locket (chỉ dùng cá nhân).</string>
      <key>PayloadDisplayName</key>
      <string>ProjectMemoria Root CA</string>
      <key>PayloadIdentifier</key>
      <string>com.projectmemoria.ca.${xmlEscape(d)}</string>
      <key>PayloadType</key>
      <string>com.apple.security.root</string>
      <key>PayloadUUID</key>
      <string>${caUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>`;

  const dohPayload = includeDoh ? `
    <dict>
      <key>PayloadDescription</key>
      <string>DNS over HTTPS tới server ProjectMemoria.</string>
      <key>PayloadDisplayName</key>
      <string>ProjectMemoria DoH (${xmlEscape(d)})</string>
      <key>PayloadIdentifier</key>
      <string>com.projectmemoria.doh.${xmlEscape(d)}</string>
      <key>PayloadType</key>
      <string>com.apple.dnsSettings.managed</string>
      <key>PayloadUUID</key>
      <string>${dohUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>DNSSettings</key>
      <dict>
        <key>DNSProtocol</key>
        <string>HTTPS</string>
        <key>ServerURL</key>
        <string>${xmlEscape(dohUrl)}</string>
      </dict>
      <key>ProhibitDisablement</key>
      <false/>
    </dict>` : '';

  const description = includeDoh
    ? 'Cài Root CA + DNS over HTTPS của ProjectMemoria để mở khoá Locket Gold, Photobooth, khung viền.'
    : 'Cài Root CA của ProjectMemoria để server trên Android box giải mã HTTPS của Locket (chỉ dùng cá nhân).';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
${caPayload}${dohPayload}
  </array>
  <key>PayloadDescription</key>
  <string>${description}</string>
  <key>PayloadDisplayName</key>
  <string>ProjectMemoria (Locket Gold)</string>
  <key>PayloadIdentifier</key>
  <string>com.projectmemoria.profile.${xmlEscape(d)}</string>
  <key>PayloadOrganization</key>
  <string>ProjectMemoria</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${profileUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}
