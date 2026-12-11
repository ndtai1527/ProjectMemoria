/* =========================================================================
 * generateFilteredImage — Photobooth / khung viền không cần AI.
 *
 * Cơ chế: Locket gọi server để render ảnh đã ghép. Với filter dạng overlay
 * (khung, photobooth 4 ô), app tự ghép lớp viền ở client. Vì vậy chỉ cần trả
 * HTTP 200 kèm outputUrl = chính ảnh gốc, Locket sẽ render khung bình thường.
 *
 * Đây là lý do module chạy được mọi filter khung/photobooth mà không tốn
 * một đồng credit AI nào.
 * ========================================================================= */

var LG_PHOTO_KEYS = ['imageUrl', 'image_url', 'inputUrl', 'input_url', 'url', 'downloadUrl', 'download_url', 'photoUrl', 'photo_url'];
var LG_FILTER_KEYS = ['filterId', 'filter_id', 'filterUid', 'filter_uid', 'filter'];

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
/** Mọi filter trong catalog của module đều là overlay -> mock được. */
function lgIsMockableFilter(filterId, catalogIds) {
    if (!filterId) return false;
    if (catalogIds && catalogIds[filterId]) return true;
    var id = String(filterId).toLowerCase();
    return /^(khung_|frame_|pb_|photobooth|sinh_nh_|sticker_|cmt_|custom_|hom_nay_)/.test(id);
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
     *   - trực tiếp: { status, headers, body }   (Xwuan dùng, đã chạy thực tế)
     *   - bọc:       { response: { status, headers, body } } (Loon/Surge)
     * Mặc định trả cả hai; đổi bằng --mock-shape nếu cần.
     */
    direct.response = wrapped.response;
    return direct;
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
