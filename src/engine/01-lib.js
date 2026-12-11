/* =========================================================================
 * ProjectMemoria — thư viện dùng chung
 * Chạy trong runtime JavaScriptCore của Shadowrocket: KHÔNG có TextDecoder,
 * KHÔNG có Node API, KHÔNG console.log. Viết ES5 để chắc chắn tương thích.
 * ========================================================================= */

var LG_STORE_KEY = 'LocketGold.diag';

function lgNow() {
    return Date.now ? Date.now() : new Date().getTime();
}

/* ------------------------------ Header ------------------------------ */

function lgCopyHeaders(h) {
    var out = {};
    if (!h || typeof h !== 'object') return out;
    for (var k in h) {
        if (Object.prototype.hasOwnProperty.call(h, k)) out[k] = h[k];
    }
    return out;
}

/** Xoá header theo tên, không phân biệt hoa thường. Trả về số header đã xoá. */
function lgDropHeaders(headers, names) {
    if (!headers || typeof headers !== 'object') return 0;
    var wanted = [];
    var i;
    for (i = 0; i < names.length; i++) wanted.push(String(names[i]).toLowerCase());
    var remove = [];
    for (var key in headers) {
        if (!Object.prototype.hasOwnProperty.call(headers, key)) continue;
        if (wanted.indexOf(String(key).toLowerCase()) >= 0) remove.push(key);
    }
    for (i = 0; i < remove.length; i++) {
        try { delete headers[remove[i]]; } catch (e) {}
    }
    return remove.length;
}

/**
 * Header gây 304 Not Modified + header gây body nén.
 * Bỏ Accept-Encoding để server trả body plain: script buộc phải đọc/sửa JSON.
 * Nếu giữ gzip, Shadowrocket đưa body đã giải nén ở phần lớn trường hợp, nhưng
 * trên một số bản iOS nó đưa raw gzip -> engine phải passthrough (không patch được).
 */
var LG_CACHE_HEADERS = [
    'If-None-Match',
    'If-Modified-Since',
    'X-RevenueCat-ETag',
    'X-Goog-If-None-Match',
    'X-Firebase-ETag',
    'ETag'
];

function lgCleanRequestHeaders(headers, alsoEncoding) {
    var out = lgCopyHeaders(headers);
    lgDropHeaders(out, LG_CACHE_HEADERS);
    if (alsoEncoding) lgDropHeaders(out, ['Accept-Encoding']);
    return out;
}

/* ------------------------------ Body ------------------------------ */

function lgBytesFrom(source) {
    if (!source) return null;
    if (typeof source === 'string') return null;
    try {
        if (typeof source.byteLength === 'number' && typeof source.length !== 'number') {
            return new Uint8Array(source);
        }
        if (typeof source.length === 'number') {
            var out = [];
            for (var i = 0; i < source.length; i++) out.push(source[i] & 0xff);
            return out;
        }
    } catch (e) {}
    return null;
}

function lgIsGzip(bytes) {
    return !!(bytes && bytes.length > 1 && bytes[0] === 0x1f && bytes[1] === 0x8b);
}

/** UTF-8 decode thủ công (runtime không có TextDecoder). */
function lgUtf8Decode(bytes) {
    var out = '';
    var i = 0;
    while (i < bytes.length) {
        var b = bytes[i] & 0xff;
        var cp;
        if (b < 0x80) { cp = b; i += 1; }
        else if (b >= 0xc0 && b < 0xe0) {
            cp = ((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f); i += 2;
        } else if (b >= 0xe0 && b < 0xf0) {
            cp = ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f); i += 3;
        } else if (b >= 0xf0) {
            cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12)
                | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f); i += 4;
        } else { cp = 0xfffd; i += 1; }

        if (cp > 0xffff) {
            cp -= 0x10000;
            out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
        } else {
            out += String.fromCharCode(cp);
        }
    }
    return out;
}

/**
 * Chuẩn hoá body response thành { kind, text, bytes }.
 * kind: string | bytes | gzip | empty | unknown
 */
function lgReadBody(response) {
    var src = null;
    if (response) {
        if (response.body !== undefined && response.body !== null) src = response.body;
        else if (response.bodyBytes !== undefined && response.bodyBytes !== null) src = response.bodyBytes;
    }
    if (src === null || src === undefined) return { kind: 'empty', text: '' };
    if (typeof src === 'string') {
        return src.length ? { kind: 'string', text: src } : { kind: 'empty', text: '' };
    }
    var bytes = lgBytesFrom(src);
    if (!bytes) return { kind: 'unknown', text: '' };
    if (!bytes.length) return { kind: 'empty', text: '' };
    if (lgIsGzip(bytes)) return { kind: 'gzip', text: '', bytes: bytes };
    return { kind: 'bytes', text: lgUtf8Decode(bytes), bytes: bytes };
}

function lgJson(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
}

/** $request.body / $response.body có thể là string hoặc Uint8Array. */
function lgBodyText(raw) {
    if (raw === null || raw === undefined) return '';
    if (typeof raw === 'string') return raw;
    var bytes = lgBytesFrom(raw);
    if (bytes) return lgUtf8Decode(bytes);
    return String(raw);
}

/* ------------------------------ Asset URL ------------------------------ */

function lgAssetUrl(relative) {
    var base = LG_OPTIONS.assetBase || '';
    if (!base) return relative;
    if (base.charAt(base.length - 1) === '/') base = base.slice(0, -1);
    var rel = String(relative || '');
    if (rel.charAt(0) === '/') rel = rel.slice(1);
    return base + '/' + rel;
}

/* ------------------------------ Diagnostics ------------------------------ */

function lgReadDiag() {
    try {
        if (typeof $persistentStore === 'undefined' || !$persistentStore.read) return {};
        var raw = $persistentStore.read(LG_STORE_KEY);
        if (!raw) return {};
        var parsed = lgJson(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
}

function lgWriteDiag(patch) {
    try {
        if (typeof $persistentStore === 'undefined' || !$persistentStore.write) return;
        var rec = lgReadDiag();
        rec.version = LG_OPTIONS.version;
        rec.lastAt = lgNow();
        rec.events = (rec.events || 0) + 1;
        for (var k in patch) {
            if (Object.prototype.hasOwnProperty.call(patch, k)) rec[k] = patch[k];
        }
        $persistentStore.write(JSON.stringify(rec), LG_STORE_KEY);
    } catch (e) {}
}

/* Thông báo hệ thống (Shadowrocket hỗ trợ $notification.post). */
function lgNotify(title, body) {
    try {
        if (typeof $notification !== 'undefined' && $notification && $notification.post) {
            $notification.post(String(title), '', String(body));
        }
    } catch (e) {}
}

/** Chỉ báo một lần trong `seconds` giây (tránh spam mỗi lần mở app). */
function lgNotifyThrottled(key, title, body, seconds) {
    try {
        if (typeof $persistentStore !== 'undefined' && $persistentStore.read && $persistentStore.write) {
            var storeKey = 'PM.notify.' + key;
            var last = Number($persistentStore.read(storeKey) || 0);
            if (last && lgNow() - last < (seconds || 600) * 1000) return;
            $persistentStore.write(String(lgNow()), storeKey);
        }
    } catch (e) {}
    lgNotify(title, body);
}

/**
 * Beacon chẩn đoán về Worker (KV) — cho biết thiết bị có thật sự nhận & vá
 * Remote Config hay không. Chỉ gửi tên sự kiện + vài con số, không dữ liệu cá nhân.
 */
function lgDiagBeacon(event, data) {
    try {
        var base = LG_OPTIONS.workerUrl ? String(LG_OPTIONS.workerUrl).replace(/\/+$/, '') : '';
        if (!base) return;
        var q = '?e=' + encodeURIComponent(String(event)) + '&v=' + encodeURIComponent(String(LG_OPTIONS.version || ''));
        if (data) {
            for (var k in data) {
                if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
                q += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(String(data[k]));
            }
        }
        var headers = {};
        if (LG_OPTIONS.workerKey) headers['X-PM-Key'] = String(LG_OPTIONS.workerKey);
        var target = base + '/diag' + q;
        if (typeof $httpClient !== 'undefined' && $httpClient && $httpClient.get) {
            $httpClient.get({ url: target, headers: headers }, function () {});
        } else if (typeof $task !== 'undefined' && $task && $task.fetch) {
            $task.fetch({ url: target, headers: headers }).then(function () {}, function () {});
        }
    } catch (e) {}
}

/* ------------------------------ $done ------------------------------ */

var LG_DONE = false;

/** Chỉ cho $done chạy một lần. Lần thứ hai bị bỏ qua (tránh treo request). */
function lgDone(payload) {
    if (LG_DONE) return false;
    LG_DONE = true;
    try { $done(payload || {}); } catch (e) {}
    return true;
}

/* ------------------------------ Misc ------------------------------ */

function lgHas(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

function lgDeepGet(obj, path) {
    var parts = path.split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
        if (!cur || typeof cur !== 'object') return undefined;
        cur = cur[parts[i]];
    }
    return cur;
}
