/* =========================================================================
 * DNS wire format + DoH server (RFC 8484) cho ProjectMemoria.
 *
 * - Host trong HIJACK_HOSTS  -> trả A = PUBLIC_IP (TTL 60); AAAA/HTTPS -> NODATA
 * - Host trong BLOCK_HOSTS   -> NXDOMAIN
 * - Còn lại                  -> forward nguyên query tới Cloudflare/Google DoH
 * ========================================================================= */

import { HIJACK_SET, isBlockedHost, normalizeHost } from './constants.mjs';

const TYPE_A = 1;
const TYPE_AAAA = 28;
const CLASS_IN = 1;

/** Kiểm tra IPv4 "a.b.c.d" -> Buffer 4 byte, hoặc null nếu sai. */
export function ipv4ToBuffer(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) {
    if (!/^\d{1,3}$/.test(parts[i])) return null;
    const n = Number(parts[i]);
    if (n < 0 || n > 255) return null;
    out[i] = n;
  }
  return out;
}

/**
 * Parse phần Question của DNS query (wire format).
 * Trả null nếu không đọc được / qdcount !== 1.
 */
export function parseQuery(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const id = buf.readUInt16BE(0);
  const flags = buf.readUInt16BE(2);
  const qdcount = buf.readUInt16BE(4);
  if (qdcount !== 1) return null;

  let off = 12;
  const labels = [];
  let guard = 0;
  while (off < buf.length) {
    if (++guard > 128) return null;
    const len = buf[off];
    if (len === 0) { off += 1; break; }
    if (len & 0xc0) return null; // question không được nén
    if (len > 63 || off + 1 + len > buf.length) return null;
    labels.push(buf.slice(off + 1, off + 1 + len).toString('ascii'));
    off += 1 + len;
  }
  if (!labels.length || off + 4 > buf.length) return null;

  const qtype = buf.readUInt16BE(off);
  const qclass = buf.readUInt16BE(off + 2);
  const questionEnd = off + 4;
  return {
    id,
    flags,
    qname: labels.join('.').toLowerCase(),
    qtype,
    qclass,
    question: buf.slice(12, questionEnd)
  };
}

/**
 * Dựng DNS response tối giản: header + question (+ 1 answer A nếu có).
 * rcode: 0 = NOERROR, 2 = SERVFAIL, 3 = NXDOMAIN.
 */
export function buildResponse({ id, reqFlags = 0x0100, question, qtype = TYPE_A, qclass = CLASS_IN, rcode = 0, ip = null }) {
  const ipBuf = ip ? (Buffer.isBuffer(ip) ? ip : ipv4ToBuffer(ip)) : null;
  const addAnswer = !!(ipBuf && qtype === TYPE_A && qclass === CLASS_IN && rcode === 0);
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  /* QR=1, copy RD, RA=1, rcode */
  const flags = 0x8000 | (reqFlags & 0x0100) | 0x0080 | (rcode & 0x000f);
  header.writeUInt16BE(flags, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(addAnswer ? 1 : 0, 6);
  header.writeUInt16BE(0, 8);
  header.writeUInt16BE(0, 10);

  const parts = [header, question];
  if (addAnswer) {
    const ans = Buffer.alloc(16);
    ans.writeUInt16BE(0xc00c, 0); // con trỏ tới question name
    ans.writeUInt16BE(TYPE_A, 2);
    ans.writeUInt16BE(CLASS_IN, 4);
    ans.writeUInt32BE(60, 6); // TTL 60s
    ans.writeUInt16BE(4, 10);
    ipBuf.copy(ans, 12);
    parts.push(ans);
  }
  return Buffer.concat(parts);
}

/** Encode "a.b.c" thành phần QNAME (dùng trong test). */
export function encodeName(name) {
  const labels = String(name).split('.').filter(Boolean);
  const out = [];
  for (const l of labels) {
    const b = Buffer.from(l, 'ascii');
    if (b.length > 63) throw new Error('label quá dài');
    out.push(Buffer.from([b.length]), b);
  }
  out.push(Buffer.from([0]));
  return Buffer.concat(out);
}

/** Tạo DNS query A/AAAA đơn giản (dùng trong test). */
export function encodeQuery(name, qtype = TYPE_A, id = 0x1234) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  header.writeUInt16BE(0x0100, 2); // RD=1
  header.writeUInt16BE(1, 4);
  const tail = Buffer.alloc(4);
  tail.writeUInt16BE(qtype, 0);
  tail.writeUInt16BE(CLASS_IN, 2);
  return Buffer.concat([header, encodeName(name), tail]);
}

async function collectBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('body quá lớn');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * @param {{ publicIp: string, upstreams?: string[] }} opts
 */
export function createResolver({ publicIp, upstreams }) {
  const ipBuf = ipv4ToBuffer(publicIp);
  if (!ipBuf) throw new Error('PUBLIC_IP không phải IPv4 hợp lệ: ' + publicIp);
  const servers = (upstreams && upstreams.length)
    ? upstreams
    : ['https://cloudflare-dns.com/dns-query', 'https://dns.google/dns-query'];

  async function forward(queryBuffer) {
    let lastErr = null;
    for (const url of servers) {
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/dns-message',
            accept: 'application/dns-message'
          },
          body: queryBuffer,
          signal: AbortSignal.timeout(8000)
        });
        if (!resp.ok) throw new Error('upstream HTTP ' + resp.status);
        const ab = await resp.arrayBuffer();
        return Buffer.from(ab);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('không forward được DoH');
  }

  /** Trả Buffer response DNS cho query wire-format. */
  async function resolve(queryBuffer) {
    if (!Buffer.isBuffer(queryBuffer) || queryBuffer.length < 12) {
      throw new Error('DNS query không hợp lệ');
    }
    const q = parseQuery(queryBuffer);
    if (!q) {
      /* Không đọc được question (vd qdcount lạ): chuyển tiếp nguyên trạng. */
      return await forward(queryBuffer);
    }
    const host = normalizeHost(q.qname);

    const base = {
      id: q.id,
      reqFlags: q.flags,
      question: q.question,
      qtype: q.qtype,
      qclass: q.qclass
    };

    if (HIJACK_SET.has(host)) {
      if (q.qtype === TYPE_A) {
        return buildResponse({ ...base, rcode: 0, ip: ipBuf });
      }
      /* AAAA / HTTPS / SVCB / ... : NODATA để app dùng IPv4 A record. */
      return buildResponse({ ...base, rcode: 0, ip: null });
    }

    if (isBlockedHost(host)) {
      return buildResponse({ ...base, rcode: 3, ip: null });
    }

    try {
      return await forward(queryBuffer);
    } catch (e) {
      return buildResponse({ ...base, rcode: 2, ip: null });
    }
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url, 'https://dns.local');
    if (url.pathname !== '/dns-query' && url.pathname !== '/dns-query/') {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }

    let queryBuffer;
    try {
      if (req.method === 'POST') {
        queryBuffer = await collectBody(req, 65535);
      } else if (req.method === 'GET') {
        const dns = url.searchParams.get('dns');
        if (!dns) throw new Error('thiếu ?dns=');
        queryBuffer = Buffer.from(dns, 'base64url');
      } else {
        res.writeHead(405, { allow: 'GET, POST', 'content-type': 'text/plain; charset=utf-8' });
        res.end('method not allowed');
        return;
      }
      if (!queryBuffer.length) throw new Error('query rỗng');
    } catch (e) {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('bad request: ' + String((e && e.message) || e));
      return;
    }

    try {
      const answer = await resolve(queryBuffer);
      res.writeHead(200, {
        'content-type': 'application/dns-message',
        'content-length': answer.length,
        'cache-control': 'no-store'
      });
      res.end(answer);
    } catch (e) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('dns upstream error');
    }
  }

  return { resolve, handleRequest };
}
