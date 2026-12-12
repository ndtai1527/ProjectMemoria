/* =========================================================================
 * Entry — một file JS phục vụ tất cả hook.
 *
 * Shadowrocket gọi cùng một script cho nhiều pattern; script tự nhận biết
 * đang ở pha request hay response và đang gặp host nào.
 *
 * Quy ước an toàn:
 *   - Response: KHÔNG BAO GIỜ kết thúc bằng $done({}) — đó là body rỗng.
 *     Luôn trả lại body gốc nếu không sửa được.
 *   - Request: $done({}) = đi tiếp không đổi; $done({status,headers,body})
 *     = mock luôn response (dùng cho photobooth + changeProfileInfo).
 * ========================================================================= */

var LG_CATALOG_INDEX = null;

function lgCatalogIds() {
    if (LG_CATALOG_INDEX) return LG_CATALOG_INDEX;
    var idx = {};
    var list = (LG_DATA.filters && LG_DATA.filters.filters) || [];
    for (var i = 0; i < list.length; i++) idx[list[i].id] = true;
    LG_CATALOG_INDEX = idx;
    return idx;
}

function lgCatalogCount() {
    var n = 0;
    var idx = lgCatalogIds();
    for (var id in idx) {
        if (Object.prototype.hasOwnProperty.call(idx, id)) n++;
    }
    return n;
}

function lgRequestUrl() {
    try {
        if (typeof $request !== 'undefined' && $request && $request.url) return String($request.url);
        if (typeof $response !== 'undefined' && $response && $response.url) return String($response.url);
    } catch (e) {}
    return '';
}

function lgHostOf(url) {
    var m = String(url || '').match(/^https?:\/\/([^\/?#]+)/i);
    return m ? m[1] : '';
}

function lgBytesToArrayBuffer(bytes) {
    var buf = new ArrayBuffer(bytes.length);
    var view = new Uint8Array(buf);
    for (var i = 0; i < bytes.length; i++) view[i] = bytes[i];
    return buf;
}

function lgStatus() {
    try {
        return Number($response.status || $response.statusCode || 200) || 200;
    } catch (e) { return 200; }
}

/** Trả body gốc nguyên vẹn (string / byte / gzip / rỗng). */
function lgPassBody(body) {
    if (!body) return lgDone({});
    if (body.kind === 'gzip') return lgDone({ bodyBytes: lgBytesToArrayBuffer(body.bytes) });
    if (body.kind === 'bytes') return lgDone({ bodyBytes: lgBytesToArrayBuffer(body.bytes) });
    return lgDone({ body: body.text });
}

/** Header response sạch: bỏ encoding/length vì body đã bị sửa. */
function lgPatchedHeaders(extra) {
    var headers = lgCopyHeaders($response.headers);
    lgDropHeaders(headers, [
        'Content-Encoding', 'content-encoding',
        'Content-Length', 'content-length',
        'Transfer-Encoding', 'transfer-encoding'
    ]);
    headers['Content-Type'] = 'application/json; charset=utf-8';
    if (extra) {
        for (var k in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, k)) headers[k] = extra[k];
        }
    }
    return headers;
}

function lgIsRemoteConfig(url) {
    return url.indexOf('firebaseremoteconfig') >= 0;
}

function lgIsRevenueCat(url) {
    return url.indexOf('revenuecat.com') >= 0;
}

function lgIsLocketApi(url) {
    return url.indexOf('api.locketcamera.com') >= 0;
}

function lgIsGenerateFilter(url) {
    return url.indexOf('generateFilteredImage') >= 0;
}

/* ------------------------------- RESPONSE ------------------------------- */

function lgHandleRemoteConfig(url, body) {
    var host = lgHostOf(url);
    var bodyLen = body && body.text ? String(body.text).length : 0;

    /* Beacon NGAY khi handler response chạy: phân biệt "DNS chặn, không có
     * response" với "có response nhưng patch lỗi". */
    lgDiagBeacon('rc_response', { kind: body && body.kind, len: bodyLen, host: host });

    if (body.kind !== 'string' && body.kind !== 'bytes') {
        lgWriteDiag({ phase: 'rc', reason: body.kind });
        lgDiagBeacon('rc_skip', { kind: body.kind, host: host });
        lgNotifyThrottled('rc_skip', 'ProjectMemoria', 'Bỏ qua Remote Config: body ' + body.kind);
        return lgPassBody(body);
    }

    var obj = lgJson(body.text);
    if (!obj) {
        lgWriteDiag({ phase: 'rc', reason: 'parse_fail' });
        lgDiagBeacon('rc_skip', { kind: body.kind, len: bodyLen, host: host });
        lgNotifyThrottled('rc_skip', 'ProjectMemoria', 'Bỏ qua Remote Config: JSON không đọc được');
        return lgPassBody(body);
    }

    var patched;
    try {
        patched = lgPatchRemoteConfig(obj);
    } catch (e) {
        lgDiagBeacon('rc_error', {
            step: 'patch',
            msg: String((e && e.message) || e || 'unknown'),
            host: host
        });
        lgNotifyThrottled('rc_error', 'ProjectMemoria', 'Lỗi vá Remote Config: ' + ((e && e.message) || e));
        return lgPassBody(body);
    }

    if (!patched) {
        lgWriteDiag({ phase: 'rc', reason: 'no_entries' });
        lgDiagBeacon('rc_skip', { kind: body.kind, reason: 'no_entries', host: host, state: obj.state || '' });
        lgNotifyThrottled('rc_skip', 'ProjectMemoria', 'Bỏ qua Remote Config: không có entries');
        return lgPassBody(body);
    }

    var keyCount = 0;
    for (var k in patched.entries) {
        if (Object.prototype.hasOwnProperty.call(patched.entries, k)) keyCount++;
    }

    /* Đếm cấu hình filter để biết app có nhận đúng bảng chọn không. */
    var stats = { groups: 0, picker: 0, remote: 0, camKeys: 0, camFiltersJson: 0, createLook: 0 };
    try {
        var cam = lgJson(patched.entries.camera_filter_config || '');
        if (cam) {
            stats.groups = (cam.sheetFilters || cam.sheet_filters || []).length;
            stats.picker = (cam.pickerFilters || cam.picker_filters || []).length;
            stats.remote = (cam.remoteFilters || cam.remote_filters || []).length;
            stats.camKeys = Object.keys(cam).length;
            stats.createLook = cam.createLookButtonEnabled ? 1 : 0;
        }
        var cam2 = lgJson(patched.entries.camera_filters || '');
        stats.camFiltersJson = cam2 ? 1 : 0;
    } catch (e) {}

    var outBody;
    try {
        outBody = JSON.stringify(patched);
    } catch (e) {
        lgDiagBeacon('rc_error', {
            step: 'stringify',
            msg: String((e && e.message) || e || 'unknown'),
            host: host
        });
        return lgPassBody(body);
    }

    lgWriteDiag({
        phase: 'rc',
        reason: 'patched',
        rcKeys: keyCount,
        filters: lgCatalogCount(),
        widget: LG_OPTIONS.widgetFrame || 'default'
    });
    lgDiagBeacon('rc_patched', {
        keys: keyCount,
        groups: stats.groups,
        picker: stats.picker,
        remote: stats.remote,
        camKeys: stats.camKeys,
        camFiltersJson: stats.camFiltersJson,
        createLook: stats.createLook,
        len: outBody.length,
        host: host,
        state: obj.state || ''
    });
    lgNotifyThrottled(
        'rc_ok',
        'ProjectMemoria',
        'Đã vá Remote Config: ' + stats.groups + ' nhóm · ' + stats.picker +
        ' filter · ' + stats.remote + ' khung riêng'
    );
    return lgDone({ status: lgStatus(), headers: lgPatchedHeaders(), body: outBody });
}

function lgHandleRevenueCat(url, body) {
    if (body.kind !== 'string' && body.kind !== 'bytes') {
        lgWriteDiag({ phase: 'rev', reason: body.kind });
        return lgPassBody(body);
    }

    if (!lgRevIsSubscriberUrl(url) && url.indexOf('product_entitlement_mapping') < 0) {
        return lgPassBody(body);
    }

    var obj = lgJson(body.text);
    if (!obj) return lgPassBody(body);

    var changed = lgPatchRevenueCat(obj, lgRevIsSubscriberUrl(url));
    if (!changed) return lgPassBody(body);

    lgWriteDiag({ phase: 'rev', reason: 'patched' });
    return lgDone({ status: lgStatus(), headers: lgPatchedHeaders(), body: JSON.stringify(obj) });
}

function lgHandleLocketApi(body) {
    if (body.kind !== 'string' && body.kind !== 'bytes') {
        return lgPassBody(body);
    }

    var text = body.text;
    var trimmed = text.replace(/^\s+/, '');
    if (trimmed.charAt(0) === '<') return lgPassBody(body);

    var obj = lgJson(text);
    if (!obj) return lgPassBody(body);

    lgPatchLocketApi(obj);

    var status = lgStatus();
    if (status === 402 || status === 403) status = 200;

    lgWriteDiag({ phase: 'api', reason: 'patched' });
    return lgDone({ status: status, headers: lgPatchedHeaders(), body: JSON.stringify(obj) });
}

/** Fallback: nếu request-mock không chạy, dọn response lỗi thành 200 + ảnh gốc. */
function lgHandleGenerateFilterResponse(body) {
    if (body.kind !== 'string' && body.kind !== 'bytes') return lgPassBody(body);

    var obj = lgJson(body.text);
    if (!obj) return lgPassBody(body);

    var fallback = '';
    try {
        if (typeof $request !== 'undefined' && $request && $request.body) {
            fallback = lgExtractPhotoUrl($request.body);
        }
    } catch (e) {}

    lgCleanFilterResponse(obj, fallback);

    return lgDone({
        status: 200,
        headers: lgPatchedHeaders({ 'Access-Control-Allow-Origin': '*' }),
        body: JSON.stringify(obj)
    });
}

/* ------------------------------- REQUEST ------------------------------- */

/**
 * Photobooth / khung viền: trả 200 + outputUrl = ảnh gốc.
 * Chỉ chặn filter nằm trong catalog (hoặc tiền tố khung/photobooth) và
 * KHÔNG chặn filter AI (stk_*) — AI cần backend thật.
 */
function lgRequestHeaders(alsoEncoding) {
    try {
        if (typeof $request !== 'undefined' && $request && $request.headers) {
            return { headers: lgCleanRequestHeaders($request.headers, alsoEncoding) };
        }
    } catch (e) {}
    return {};
}

function lgHandleGenerateFilterRequest() {
    var rawBody = '';
    try {
        if (typeof $request !== 'undefined' && $request && $request.body) rawBody = $request.body;
    } catch (e) {}

    var photoUrl = lgExtractPhotoUrl(rawBody);
    var filterId = lgExtractFilterId(rawBody);
    var mockable = lgIsMockableFilter(filterId, lgCatalogIds());
    lgDiagBeacon('filter_request', {
        f: filterId || '-',
        m: mockable ? 1 : 0,
        w: LG_OPTIONS.workerUrl ? 1 : 0,
        p: photoUrl ? 1 : 0
    });

    if (!mockable && filterId && /^stk_/i.test(filterId)) {
        lgWriteDiag({ phase: 'filter', reason: 'ai_passthrough', filter: filterId });
        return lgDone(lgRequestHeaders(false));
    }

    if (photoUrl && (mockable || !filterId)) {
        /* Có Worker -> nhờ Worker vẽ khung thật; lỗi thì trả ảnh gốc như cũ. */
        if (mockable && LG_OPTIONS.workerUrl) {
            /* Beacon trước khi gửi: thiếu 'filter_worker' mà có 'filter_worker_send'
             * nghĩa là Worker trả về quá lớn / quá chậm, không phải module không gửi. */
            lgDiagBeacon('filter_worker_send', { f: filterId || 'unknown' });
            var timer = null;
            /* Xoá watchdog: callback đã về (thành công hay lỗi đều xử lý ngay). */
            var clearTimer = function () {
                if (timer === null) return;
                try { clearTimeout(timer); } catch (e) {}
                timer = null;
            };
            try {
                if (typeof setTimeout === 'function') {
                    timer = setTimeout(function () {
                        timer = null;
                        lgWriteDiag({ phase: 'filter', reason: 'worker_timeout', filter: filterId || 'unknown' });
                        lgDiagBeacon('filter_worker', { ok: 0, f: filterId || 'unknown', to: 1 });
                        lgDone(lgMockFilterResponse(photoUrl));
                    }, LG_WORKER_TIMEOUT_MS);
                }
            } catch (e) {}
            var forwarded = lgForwardToWorker(lgBodyText(rawBody), function (ok, workerBody) {
                clearTimer();
                if (ok && workerBody) {
                    lgWriteDiag({ phase: 'filter', reason: 'worker', filter: filterId || 'unknown' });
                    lgDiagBeacon('filter_worker', { ok: 1, f: filterId || 'unknown' });
                    lgDone({
                        status: 200,
                        headers: {
                            'Content-Type': 'application/json; charset=utf-8',
                            'Access-Control-Allow-Origin': '*'
                        },
                        body: workerBody
                    });
                    return;
                }
                lgWriteDiag({ phase: 'filter', reason: 'worker_fail', filter: filterId || 'unknown' });
                lgDiagBeacon('filter_worker', { ok: 0, f: filterId || 'unknown' });
                lgDone(lgMockFilterResponse(photoUrl));
            });
            if (forwarded) return;
            clearTimer();
        }

        lgWriteDiag({ phase: 'filter', reason: 'mock', filter: filterId || 'unknown' });
        return lgDone(lgMockFilterResponse(photoUrl));
    }

    lgWriteDiag({ phase: 'filter', reason: 'no_photo_url', filter: filterId || 'unknown' });
    return lgDone(lgRequestHeaders(false));
}

function lgHandleStripRequest(url) {
    var alsoEncoding = lgIsRemoteConfig(url) || lgIsRevenueCat(url) || lgIsLocketApi(url);
    if (lgIsRemoteConfig(url)) lgDiagBeacon('rc_request', { host: lgHostOf(url) });
    lgWriteDiag({ phase: 'request', reason: 'stripped' });
    return lgDone(lgRequestHeaders(alsoEncoding));
}

/* -------------------------------- MAIN -------------------------------- */

function lgMain() {
    var url = lgRequestUrl();
    var isResponse = typeof $response !== 'undefined' && $response;

    if (isResponse) {
        var body = lgReadBody($response);

        if (lgIsRemoteConfig(url)) return lgHandleRemoteConfig(url, body);
        if (lgIsRevenueCat(url)) return lgHandleRevenueCat(url, body);
        if (lgIsGenerateFilter(url)) return lgHandleGenerateFilterResponse(body);
        if (lgIsLocketApi(url)) return lgHandleLocketApi(body);

        return lgPassBody(body);
    }

    if (lgIsGenerateFilter(url)) return lgHandleGenerateFilterRequest();

    if (url.indexOf('changeProfileInfo') >= 0) {
        lgWriteDiag({ phase: 'profile', reason: 'mock' });
        return lgDone(lgChangeProfileMock());
    }

    if (lgIsRemoteConfig(url) || lgIsRevenueCat(url) || lgIsLocketApi(url)) {
        return lgHandleStripRequest(url);
    }

    return lgDone({});
}

try {
    lgMain();
} catch (e) {
    /* Không bao giờ để request treo: luôn trả về một payload hợp lệ. */
    lgWriteDiag({ phase: 'exception', reason: String((e && e.message) || e) });
    try {
        if (typeof $response !== 'undefined' && $response) {
            lgPassBody(lgReadBody($response));
        } else {
            lgDone({});
        }
    } catch (e2) {
        lgDone({});
    }
}
