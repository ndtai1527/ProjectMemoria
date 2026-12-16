/* =========================================================================
 * Chạy lại đúng engine Shadowrocket (dist/ProjectMemoria.js) trên server Node.
 *
 * Mỗi lần gọi tạo 1 sandbox mới mô phỏng runtime Shadowrocket:
 *   $request / $response / $done / $httpClient / $persistentStore / $notification
 * Nhờ vậy toàn bộ logic Gold, camera_filter_config, widget, caption, mock
 * Photobooth... dùng chung một nguồn code, không phải viết lại.
 * ========================================================================= */

import fs from 'node:fs';
import vm from 'node:vm';

export function createEngine(enginePath) {
  const code = fs.readFileSync(enginePath, 'utf8');
  const script = new vm.Script(code, { filename: 'ProjectMemoria.js' });

  /**
   * @param {{ request?: object, response?: object, timeoutMs?: number }} input
   * @returns {Promise<object>} payload engine truyền cho $done
   */
  function run({ request, response, timeoutMs = 20000 }) {
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const finish = (payload) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(payload && typeof payload === 'object' ? payload : {});
      };

      timer = setTimeout(() => finish({}), timeoutMs);

      const sandbox = {
        $done: (payload) => finish(payload),
        $persistentStore: { read: () => null, write: () => true },
        $notification: { post: () => {} },
        $httpClient: {
          get: (opts, cb) => {
            if (typeof cb === 'function') cb('disabled', null, '');
          },
          post: (opts, cb) => {
            const url = String((opts && opts.url) || '');
            fetch(url, {
              method: 'POST',
              headers: (opts && opts.headers) || {},
              body: opts ? opts.body : undefined,
              signal: AbortSignal.timeout(18000)
            })
              .then(async (r) => {
                const data = await r.text();
                if (typeof cb === 'function') {
                  cb(null, { status: r.status, statusCode: r.status }, data);
                }
              })
              .catch((err) => {
                if (typeof cb === 'function') cb(String((err && err.message) || err), null, '');
              });
          }
        },
        console: { log() {}, warn() {}, error() {} },
        setTimeout: (fn, ms, ...args) => setTimeout(fn, ms, ...args),
        clearTimeout: (t) => clearTimeout(t)
      };

      if (request !== undefined) sandbox.$request = request;
      if (response !== undefined) sandbox.$response = response;

      try {
        script.runInNewContext(sandbox, { timeout: 10000 });
      } catch (e) {
        finish({});
      }
    });
  }

  return { run };
}

/**
 * Payload mock dạng "direct" (status ở top-level) hay "wrapped"
 * ({ response: { status, headers, body } }) -> luôn trả object direct.
 */
export function directPayload(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const hasDirect = payload.status !== undefined || payload.body !== undefined ||
    payload.bodyBytes !== undefined || payload.headers !== undefined;
  if (hasDirect) return payload;
  if (payload.response && typeof payload.response === 'object') return payload.response;
  return payload;
}

/** Payload có phải mock response (không phải chỉ sửa header request) không. */
export function isMockResponse(payload) {
  const p = directPayload(payload);
  return p.status !== undefined || p.body !== undefined || p.bodyBytes !== undefined;
}
