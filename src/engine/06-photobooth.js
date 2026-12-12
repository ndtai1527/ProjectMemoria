/* =========================================================================
 * generateFilteredImage — chỉ dùng cho filter TỰ CHẾ (ảnh trong assets/).
 *
 * Filter có id của Locket thì không can thiệp: để server Locket trả ảnh đã
 * ghép thật. Với filter tự chế, app App Store không tự ghép overlay PNG từ
 * URL ngoài, nên mock 200 + outputUrl = ảnh gốc ít nhất giúp ảnh không lỗi
 * ("Không thể áp dụng bộ lọc"). Muốn có viền thật cho ảnh tự chọn thì cần
 * backend ghép ảnh.
 * ========================================================================= */

/*
 * Worker ghép khung trả lời trong ~2s. Callback của Shadowrocket không phải lúc
 * nào cũng về (response lớn / mạng rớt); quá hạn này thì trả ảnh gốc, KHÔNG để
 * request treo (treo = app không chụp được).
 */
var LG_WORKER_TIMEOUT_MS = 15000;

var LG_PHOTO_KEYS = ['imageUrl', 'image_url', 'inputUrl', 'input_url', 'url', 'downloadUrl', 'download_url', 'photoUrl', 'photo_url'];
var LG_FILTER_KEYS = ['filterId', 'filter_id', 'filterUid', 'filter_uid', 'filter'];

/*
 * Id THẬT của Locket -> asset PNG của mình (`locketAliases` trong
 * src/data/filters.json, dùng chung với tools/gen-worker-frames.mjs).
 * App chỉ chắc chắn render các id photobooth thật, nên nhóm đầu của bảng chọn
 * dùng id thật rồi Worker vẽ khung của mình.
 */
var LG_FILTER_ALIASES = (LG_DATA.filters && LG_DATA.filters.locketAliases) || {};

var LG_PHOTO_REGEX = /https?:\/\/[^\s"'<>\\]+\.(jpg|jpeg|png|webp|heic)[^\s"'<>\\]*|https?:\/\/firebasestorage\.googleapis\.com\/[^\s"'<>\\]+|https?:\/\/[^\s"'<>\\]*locket[^\s"'<>\\]*/i;

function lgFirstString(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (var i = 0; i < keys.length; i++) {
        var v = obj[keys[i]];
        if (typeof v === 'string' && v) return v;
    }
    return '';
}

function lgExtractPhotoUrl(rawBody) {
    if (!rawBody) return '';
    var text = lgBodyText(rawBody);

    var data = lgJson(text);
    if (data && typeof data === 'object') {
        var direct = lgFirstString(data, LG_PHOTO_KEYS);
        if (direct) return direct;
        if (data.data && typeof data.data === 'object') {
            var nested = lgFirstString(data.data, LG_PHOTO_KEYS);
            if (nested) return nested;
        }
        if (data.result && typeof data.result === 'object') {
            var inResult = lgFirstString(data.result, LG_PHOTO_KEYS);
            if (inResult) return inResult;
        }
    }

    var m = text.match(LG_PHOTO_REGEX);
    if (m && m[0]) {
        return String(m[0]).replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/\\/g, '');
    }
    return '';
}

function lgExtractFilterId(rawBody) {
    var data = lgJson(lgBodyText(rawBody));
    if (!data || typeof data !== 'object') return '';
    var id = lgFirstString(data, LG_FILTER_KEYS);
    if (id) return id;
    if (data.data && typeof data.data === 'object') {
        id = lgFirstString(data.data, LG_FILTER_KEYS);
        if (id) return id;
    }
    if (data.result && typeof data.result === 'object') {
        id = lgFirstString(data.result, LG_FILTER_KEYS);
        if (id) return id;
    }
    return '';
}
/**
 * Chỉ mock filter TỰ CHẾ của module (ảnh trong assets/). Filter id có sẵn của
 * Locket (photobooth, cutesy, flower_crown...) phải đi tiếp để server Locket
 * ghép ảnh thật — mock sẽ trả ảnh gốc và làm mất hiệu ứng.
 */
function lgIsMockableFilter(filterId, catalogIds) {
    if (!filterId) return false;
    if (catalogIds && catalogIds[filterId]) return true;
    var id = String(filterId).toLowerCase();
    if (LG_FILTER_ALIASES[id]) return true;
    return /^(khung_|sinh_nh_|sticker_b_|cmt_locket|hom_nay_an_gi|custom_)/.test(id);
}

function lgMockFilterResponse(outputUrl) {
    var payload = {
        result: {
            outputUrl: outputUrl,
            output_url: outputUrl,
            url: outputUrl,
            imageUrl: outputUrl,
            image_url: outputUrl,
            status: 200,
            data: {
                outputUrl: outputUrl,
                output_url: outputUrl,
                url: outputUrl,
                imageUrl: outputUrl,
                image_url: outputUrl
            }
        }
    };
    var headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
    };
    var body = JSON.stringify(payload);
    var direct = { status: 200, headers: headers, body: body };
    var wrapped = { response: { status: 200, headers: headers, body: body } };
    var shape = LG_OPTIONS.mockShape || 'both';
    if (shape === 'direct') return direct;
    if (shape === 'wrapped') return wrapped;

    /*
     * Shadowrocket nhận mock theo 2 kiểu tuỳ bản:
     *   - trực tiếp: { status, headers, body }
     *   - bọc:       { response: { status, headers, body } } (Loon/Surge)
     * Mặc định trả cả hai; đổi bằng --mock-shape nếu cần.
     */
    direct.response = wrapped.response;
    return direct;
}

/**
 * Chuyển request generateFilteredImage sang Worker ghép khung.
 *
 * Shadowrocket chạy JS nhưng không decode/encode được ảnh, nên phần vẽ khung
 * phải nằm ở Worker (Cloudflare). Worker nhận nguyên body request của Locket,
 * tự lấy imageUrl + filterId, ghép khung và trả JSON đúng dạng app chờ.
 *
 * Trả true nếu đã gửi (kết quả về qua callback done(ok, body)).
 */
function lgForwardToWorker(rawBody, done) {
    var base = LG_OPTIONS.workerUrl ? String(LG_OPTIONS.workerUrl).replace(/\/+$/, '') : '';
    if (!base) return false;

    var url = base + '/burn';
    var headers = { 'Content-Type': 'application/json' };
    if (LG_OPTIONS.workerKey) headers['X-PM-Key'] = String(LG_OPTIONS.workerKey);

    if (typeof $httpClient !== 'undefined' && $httpClient && $httpClient.post) {
        $httpClient.post({ url: url, headers: headers, body: rawBody }, function (err, resp, data) {
            if (err || !data) return done(false, '');
            var status = Number((resp && (resp.status || resp.statusCode)) || 0);
            done(status === 200, String(data));
        });
        return true;
    }

    if (typeof $task !== 'undefined' && $task && $task.fetch) {
        $task.fetch({ url: url, method: 'POST', headers: headers, body: rawBody }).then(
            function (r) {
                done(!!r && Number(r.status) === 200, r && r.body ? String(r.body) : '');
            },
            function () { done(false, ''); }
        );
        return true;
    }

    return false;
}

/** Ép mọi field URL trong response filter về ảnh dự phòng, xoá error. */
function lgCleanFilterResponse(obj, fallbackUrl) {
    if (!obj || typeof obj !== 'object') return obj;
    delete obj.error;
    delete obj.errors;

    if (!obj.result || typeof obj.result !== 'object') {
        obj.result = { status: 200, is_gold: true, unlocked: true, is_locked: false, requires_gold: false };
    }
    var r = obj.result;
    delete r.error;
    delete r.errors;
    r.is_locked = false;
    r.requires_gold = false;
    r.unlocked = true;
    r.status = 200;

    if (fallbackUrl) {
        var fields = ['outputUrl', 'output_url', 'url', 'imageUrl', 'image_url'];
        var targets = [r, r.data, obj.data];
        for (var t = 0; t < targets.length; t++) {
            var target = targets[t];
            if (!target || typeof target !== 'object') continue;
            for (var f = 0; f < fields.length; f++) {
                if (target[fields[f]] !== undefined) target[fields[f]] = fallbackUrl;
            }
        }
        r.outputUrl = fallbackUrl;
        r.output_url = fallbackUrl;
        r.url = fallbackUrl;
        r.imageUrl = fallbackUrl;
        r.image_url = fallbackUrl;
    }
    return obj;
}
