/*!
 * ProjectMemoria for Shadowrocket — build mxq60xjp
 * Video 60s · 40 khung · widget royal_gold · RevenueCat on · Worker on
 * Chỉ dùng cá nhân. Không bán, không phân phối lại.
 */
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

/* =========================================================================
 * Dữ liệu nhúng — được build.mjs sinh ra từ:
 *   src/data/filters.json   (khung / photobooth có asset thật)
 *   src/data/flags.json     (Remote Config entries)
 *   src/data/captions.json  (overlay_items)
 *   src/data/widget.json    (widget frame + popup)
 * Không sửa tay file này; sửa JSON rồi build lại.
 * ========================================================================= */

var LG_OPTIONS = {
    "version": "mxq60xjp",
    "assetBase": "https://cdn.jsdelivr.net/gh/ndtai1527/ProjectMemoria@main/assets",
    "duration": 60,
    "widgetFrame": "royal_gold",
    "revenueCat": "on",
    "mockShape": "both",
    "workerUrl": "https://projectmemoria-frame.ductai1527.workers.dev",
    "workerKey": "",
    "includeAiFilters": false
};

var LG_DATA = {"filters":{"version":1,"locketAliases":{"photobooth":"pb_photobooth_classic","photo_booth_4cut":"pb_photobooth_4cut","korean_photobooth":"pb_cortis_4cut","photobooth_bw":"pb_trung_bac_thao","photobooth_retro":"pb_vintage","vintage_photobooth":"pb_single_film_nostalgia","life4cuts":"pb_holo_4cut"},"filters":[{"id":"cmt_locket","name":"Comment Locket","category":"frames","asset":"frames/cmt_locket.png","emoji":"💬","color":"#BBDEFB"},{"id":"frame_ba_khi","name":"Ba Khỉ","category":"frames","asset":"frames/frame_ba_khi.png","emoji":"🐵","color":"#FFE0B2"},{"id":"hom_nay_an_gi","name":"Hôm Nay Ăn Gì?","category":"fun","asset":"frames/hom_nay_an_gi.png","emoji":"🍚","color":"#FFCC80"},{"id":"khung_anh_o_kitty_v_sao","name":"Hello Kitty & Sao","category":"frames","asset":"frames/khung_anh_o_kitty_v_sao.png","emoji":"⭐","color":"#780C23"},{"id":"khung_doraemon_shinchan_kitty","name":"Doraemon & Shin-chan","category":"frames","asset":"frames/khung_doraemon_shinchan_kitty.png","emoji":"🔵","color":"#90CAF9"},{"id":"khung_hello_kitty_h_ng_pastel","name":"Hello Kitty Hồng Pastel","category":"frames","asset":"frames/khung_hello_kitty_h_ng_pastel.png","emoji":"🎀","color":"#F8BBD0"},{"id":"khung_hello_kitty_pastel_ng_t_ng_o","name":"Hello Kitty Ngọt Ngào","category":"frames","asset":"frames/khung_hello_kitty_pastel_ng_t_ng_o.png","emoji":"🍬","color":"#F48FB1"},{"id":"khung_kh_ng_gian_xanh_pastel","name":"Không Gian Xanh","category":"frames","asset":"frames/khung_kh_ng_gian_xanh_pastel.png","emoji":"🌿","color":"#B2DFDB"},{"id":"khung_nh_hoa_pastel_vi_n_xanh_m_nh","name":"Nhành Hoa Pastel","category":"frames","asset":"frames/khung_nh_hoa_pastel_vi_n_xanh_m_nh.png","emoji":"🌸","color":"#C8E6C9"},{"id":"khung_nh_n_pastel_vi_n_ren","name":"Pastel Viền Ren","category":"frames","asset":"frames/khung_nh_n_pastel_vi_n_ren.png","emoji":"🤍","color":"#E1BEE7"},{"id":"khung_nh_pastel_vi_n_s_h_i_c_u","name":"Pastel Sỏi Cầu","category":"frames","asset":"frames/khung_nh_pastel_vi_n_s_h_i_c_u.png","emoji":"🪷","color":"#B3E5FC"},{"id":"khung_nh_shin_chan_vi_n_m_nh","name":"Shin-chan Viền Mềm","category":"frames","asset":"frames/khung_nh_shin_chan_vi_n_m_nh.png","emoji":"💛","color":"#FFE082"},{"id":"khung_nh_vu_ng_m_ng_nh_n_b_c","name":"Vườn Mộng Nhẹ Nhàng","category":"frames","asset":"frames/khung_nh_vu_ng_m_ng_nh_n_b_c.png","emoji":"🌷","color":"#F8BBD0"},{"id":"khung_vu_ng_ng_i_sao_h_ng_pastel","name":"Ngôi Sao Hồng","category":"frames","asset":"frames/khung_vu_ng_ng_i_sao_h_ng_pastel.png","emoji":"🌟","color":"#F48FB1"},{"id":"khung_xanh_v_tay_sao_v_ng","name":"Xanh Vệt Sao Vàng","category":"frames","asset":"frames/khung_xanh_v_tay_sao_v_ng.png","emoji":"💫","color":"#FFF59D"},{"id":"pb_cortis_4cut","name":"Cortis 4 ô","category":"photobooth","asset":"frames/pb_cortis_4cut.png","emoji":"📸","color":"#F5E6D3"},{"id":"pb_cortis_v1","name":"pb cortis v1","category":"photobooth","asset":"frames/pb_cortis_v1.png","emoji":"🖼️","color":"#FFD6E0"},{"id":"pb_cortis_v2","name":"pb cortis v2","category":"photobooth","asset":"frames/pb_cortis_v2.png","emoji":"🖼️","color":"#FFD6E0"},{"id":"pb_denim_ripped_2x2","name":"Denim Ripped","category":"photobooth","asset":"frames/pb_denim_ripped_2x2.png","emoji":"👖","color":"#90CAF9"},{"id":"pb_ech_xanh","name":"Ếch Xanh","category":"photobooth","asset":"frames/pb_ech_xanh.png","emoji":"🐸","color":"#A5D6A7"},{"id":"pb_galaxy","name":"Galaxy","category":"photobooth","asset":"frames/pb_galaxy.png","emoji":"🌌","color":"#5C6BC0"},{"id":"pb_holo_4cut","name":"Holo 4 ô","category":"photobooth","asset":"frames/pb_holo_4cut.png","emoji":"✨","color":"#C8B6FF"},{"id":"pb_meo_dang_yeu_4cut","name":"Mèo Đáng Yêu","category":"photobooth","asset":"frames/pb_meo_dang_yeu_4cut.png","emoji":"🐱","color":"#FFD6E0"},{"id":"pb_photobooth_4cut","name":"Photobooth 4 ô","category":"photobooth","asset":"frames/pb_photobooth_4cut.png","emoji":"📸","color":"#FFD6E0"},{"id":"pb_photobooth_classic","name":"Photobooth Classic","category":"photobooth","asset":"frames/pb_photobooth_classic.png","emoji":"📷","color":"#D7CCC8"},{"id":"pb_photobooth_cute","name":"Photobooth Cute","category":"photobooth","asset":"frames/pb_photobooth_cute.png","emoji":"🥰","color":"#FFE4EC"},{"id":"pb_photobooth_hello_kitty","name":"Hello Kitty","category":"photobooth","asset":"frames/pb_photobooth_hello_kitty.png","emoji":"🎀","color":"#FFC1D9"},{"id":"pb_ripped_paper_4cut","name":"Giấy Rách","category":"photobooth","asset":"frames/pb_ripped_paper_4cut.png","emoji":"📷","color":"#E8DCC8"},{"id":"pb_scrapbook_ripped_4cut","name":"Scrapbook","category":"photobooth","asset":"frames/pb_scrapbook_ripped_4cut.png","emoji":"📒","color":"#E5D4BC"},{"id":"pb_shinchan_4cut","name":"Shin-chan","category":"photobooth","asset":"frames/pb_shinchan_4cut.png","emoji":"🎬","color":"#FFE082"},{"id":"pb_single_denim_ripped","name":"Denim (đơn)","category":"frames","asset":"frames/pb_single_denim_ripped.png","emoji":"👖","color":"#90CAF9"},{"id":"pb_single_film_nostalgia","name":"Film Nostalgia (đơn)","category":"frames","asset":"frames/pb_single_film_nostalgia.png","emoji":"🎞️","color":"#D7C4A3"},{"id":"pb_single_y2k_silver_holo","name":"Y2K Silver (đơn)","category":"frames","asset":"frames/pb_single_y2k_silver_holo.png","emoji":"💿","color":"#CFD8DC"},{"id":"pb_strawberry","name":"Dâu Tây","category":"photobooth","asset":"frames/pb_strawberry.png","emoji":"🍓","color":"#FF9AA2"},{"id":"pb_supperman_4cut","name":"Supperman","category":"photobooth","asset":"frames/pb_supperman_4cut.png","emoji":"🦸","color":"#FFCDD2"},{"id":"pb_trung_bac_thao","name":"Trứng Bắc Thảo","category":"photobooth","asset":"frames/pb_trung_bac_thao.png","emoji":"🥚","color":"#CFD8DC"},{"id":"pb_vien_hello_kitty","name":"Viền Hello Kitty","category":"photobooth","asset":"frames/pb_vien_hello_kitty.png","emoji":"🎀","color":"#FFC1D9"},{"id":"pb_vintage","name":"Vintage","category":"photobooth","asset":"frames/pb_vintage.png","emoji":"🎞️","color":"#D7C4A3"},{"id":"sinh_nh_t_hello_kitty_ho_i_c","name":"Sinh Nhật Hello Kitty","category":"frames","asset":"frames/sinh_nh_t_hello_kitty_ho_i_c.png","emoji":"🎂","color":"#F8BBD0"},{"id":"sticker_b_nh_lu_n_minh_tu","name":"Bánh Luân Minh Tú","category":"frames","asset":"frames/sticker_b_nh_lu_n_minh_tu.png","emoji":"🖼️","color":"#FFE0B2"}],"groups":[{"id":"group_photobooth","title":{"en":"Photobooth 📸","vi":"Photobooth 📸"},"filterIds":["pb_cortis_4cut","pb_cortis_v1","pb_cortis_v2","pb_denim_ripped_2x2","pb_ech_xanh","pb_galaxy","pb_holo_4cut","pb_meo_dang_yeu_4cut","pb_photobooth_4cut","pb_photobooth_classic","pb_photobooth_cute","pb_photobooth_hello_kitty","pb_ripped_paper_4cut","pb_scrapbook_ripped_4cut","pb_shinchan_4cut","pb_strawberry","pb_supperman_4cut","pb_trung_bac_thao","pb_vien_hello_kitty","pb_vintage"]},{"id":"group_frames","title":{"en":"Khung viền 🖼️","vi":"Khung viền 🖼️"},"filterIds":["cmt_locket","frame_ba_khi","khung_anh_o_kitty_v_sao","khung_doraemon_shinchan_kitty","khung_hello_kitty_h_ng_pastel","khung_hello_kitty_pastel_ng_t_ng_o","khung_kh_ng_gian_xanh_pastel","khung_nh_hoa_pastel_vi_n_xanh_m_nh","khung_nh_n_pastel_vi_n_ren","khung_nh_pastel_vi_n_s_h_i_c_u","khung_nh_shin_chan_vi_n_m_nh","khung_nh_vu_ng_m_ng_nh_n_b_c","khung_vu_ng_ng_i_sao_h_ng_pastel","khung_xanh_v_tay_sao_v_ng","pb_single_denim_ripped","pb_single_film_nostalgia","pb_single_y2k_silver_holo","sinh_nh_t_hello_kitty_ho_i_c","sticker_b_nh_lu_n_minh_tu"]},{"id":"group_fun","title":{"en":"Vui nhộn 🍚","vi":"Vui nhộn 🍚"},"filterIds":["hom_nay_an_gi"]}],"picker":["pb_cortis_4cut","pb_cortis_v1","pb_cortis_v2","pb_denim_ripped_2x2","pb_ech_xanh","pb_galaxy","pb_holo_4cut","pb_meo_dang_yeu_4cut","pb_photobooth_4cut","pb_photobooth_classic","pb_photobooth_cute","pb_photobooth_hello_kitty","pb_ripped_paper_4cut","pb_scrapbook_ripped_4cut","pb_shinchan_4cut","pb_strawberry","pb_supperman_4cut","pb_trung_bac_thao","pb_vien_hello_kitty","pb_vintage","cmt_locket","frame_ba_khi","khung_anh_o_kitty_v_sao","khung_doraemon_shinchan_kitty","khung_hello_kitty_h_ng_pastel","khung_hello_kitty_pastel_ng_t_ng_o","khung_kh_ng_gian_xanh_pastel","khung_nh_hoa_pastel_vi_n_xanh_m_nh","khung_nh_n_pastel_vi_n_ren","khung_nh_pastel_vi_n_s_h_i_c_u","khung_nh_shin_chan_vi_n_m_nh","khung_nh_vu_ng_m_ng_nh_n_b_c","khung_vu_ng_ng_i_sao_h_ng_pastel","khung_xanh_v_tay_sao_v_ng","pb_single_denim_ripped","pb_single_film_nostalgia","pb_single_y2k_silver_holo","sinh_nh_t_hello_kitty_ho_i_c","sticker_b_nh_lu_n_minh_tu","hom_nay_an_gi"],"locketPicker":{"groups":[{"title":{"en":"Goofy"},"filter_ids":["okay_wig","influencer","looks_maxxing","toothless","bye_brows"]},{"title":{"en":"Looks"},"filter_ids":["bowling_ball","blonde_bleached","beard","bob_cut","buns","tatted","mohawk","braces","bye_brows"]},{"title":{"en":"Celebrate"},"filter_ids":["slimed","princess","disco_lights","cash_money","happy_birthday"]},{"title":{"en":"Cute"},"filter_ids":["cutesy","sticker_face","flower_crown","love_bug"]},{"title":{"en":"Costumes"},"filter_ids":["wedding","cowboy_cowgirl","giraffe","clown"]},{"title":{"en":"Holidays"},"filter_ids":["easter_bunney_cutout","easter_chick_cutout","bearded","leprechaun","lucky_face","sweet_hearts","elf_cutout","santa_cutout","frosty"]}],"picker":["okay_wig","influencer","looks_maxxing","toothless","bye_brows","bowling_ball","blonde_bleached","beard","bob_cut","buns","tatted","mohawk","braces","slimed","princess","disco_lights","cash_money","happy_birthday","cutesy","sticker_face","flower_crown","love_bug","wedding","cowboy_cowgirl","giraffe","clown","easter_bunney_cutout","easter_chick_cutout","bearded","leprechaun","lucky_face","sweet_hearts","elf_cutout","santa_cutout","frosty"]}},"flags":{"_comment":"Firebase Remote Config entries. 60 = build --duration (giây). Toàn bộ giá trị là string vì RC trả về string.","activity_bar_enabled":"true","ads_enabled":"false","ai_filters_enabled":"true","ai_likeness_enabled":"true","ai_styles_enabled":"true","all_filters_unlocked":"true","allow_holiday_effects":"true","android_get_latest_moment_v2":"true","android_gold_subscription_override":"true","android_subscribe_gold_button_enabled":"false","android_widget_frame_event_enabled":"true","audio_enabled":"true","audio_session_deactivation_enabled":"true","beta_features_enabled":"true","blocked_users_cached_sync_enabled":"true","cache_ttl_seconds":"0","calendar_delete_moment_enabled":"true","calendar_rewind_enabled":"false","camera":"{\"gold_max_duration\":60.0,\"goldMaxDuration\":60.0,\"max_duration\":60.0,\"maxDuration\":60.0,\"video_max_duration\":60.0,\"videoMaxDuration\":60.0,\"duration\":60.0,\"ultra_wide\":true,\"ultraWide\":true,\"volume_button\":true,\"volumeButton\":true,\"flash_button\":true,\"telephoto\":true,\"srgb\":true,\"lanczos\":true,\"quality_mbps\":0.9,\"qualityMbps\":0.9,\"video_sound_enabled\":true,\"microphone_enabled\":true,\"camera_microphone_enabled\":true,\"audio_enabled\":true}","camera_ai_filters_enabled":"true","camera_config":"{\"gold_max_duration\":60.0,\"max_duration\":60.0,\"video_max_duration\":60.0,\"quality_mbps\":0.9,\"video_sound_enabled\":true,\"microphone_enabled\":true}","camera_filter_enabled":"true","camera_filter_likeness_enabled":"true","camera_filter_picker_enabled":"true","camera_filter_sheet_enabled":"true","camera_filter_sheet_selection_enabled":"true","camera_filters_enabled":"true","camera_frame_enabled":"true","camera_frame_overlay_enabled":"true","camera_frames":"enabled","camera_likeness_enabled":"true","camera_max_duration":"60.0","camera_microphone_enabled":"true","camera_roll":"{\"enabled\":true,\"video_enabled\":true,\"video_upload_enabled\":true,\"longer_videos_enabled\":true,\"gold_max_duration\":60.0,\"goldMaxDuration\":60.0,\"video_max_duration\":60.0,\"videoMaxDuration\":60.0,\"max_duration\":60.0,\"maxDuration\":60.0,\"trim_max_duration\":60.0,\"trimMaxDuration\":60.0,\"camera_roll_max_duration\":60.0,\"cameraRollMaxDuration\":60.0,\"max_video_duration\":60.0,\"maxVideoDuration\":60.0,\"duration\":60.0,\"quality_mbps\":0.9,\"qualityMbps\":0.9,\"flash_button\":true,\"video_sound_enabled\":true,\"microphone_enabled\":true,\"audio_enabled\":true,\"sound_enabled\":true,\"trimmer\":{\"max_duration\":60.0,\"gold_max_duration\":60.0}}","camera_roll_duration":"60.0","camera_roll_longer_videos_enabled":"true","camera_roll_max_duration":"60.0","camera_roll_max_duration_sec":"60","camera_roll_preview_enabled":"true","camera_roll_trim_max_duration":"60.0","camera_roll_video_enabled":"true","camera_roll_video_max_duration":"60.0","camera_roll_video_max_duration_sec":"60","camera_roll_video_sound_enabled":"true","camera_roll_video_trim_max_duration":"60.0","camera_roll_video_upload_enabled":"true","camera_video_max_duration":"60.0","camera_volume_button_enabled":"true","can_record_long_video":"true","can_record_video_duration_seconds":"60","can_view_all_moments":"true","can_view_holiday_moments":"true","captions_enabled":"true","captions_long":"true","cdn_domain_replacements":"{}","cdn_domain_replacements_video":"true","celebrity_inbox_limit":"999999","chat_reactions_enabled":"true","chat_read_receipts":"true","chat_read_receipts_mark_as_delivered_extension":"true","client_cache_ttl_sec":"0","conversation_reactions":"true","conversations_enabled":"true","create_likeness_enabled":"true","custom_profile_pics":"true","custom_widget_frames":"enabled","custom_widget_frames_enabled":"true","efficient_history_cache_invalidation":"true","emoji_friend_suggestions":"true","extended_video_length_seconds":"60","face_filter_enabled":"true","face_filters_enabled":"true","feature_gates":"{\"app_icon_picker\":\"enabled\",\"camera_roll\":\"enabled\",\"camera_theme\":\"enabled\",\"locket_views\":\"enabled\",\"long_captions\":\"enabled\",\"longer_video\":\"enabled\",\"unlimited_friends\":\"enabled\",\"priority_support\":\"enabled\",\"profile_badge\":\"enabled\",\"remove_ads\":\"enabled\",\"video\":\"enabled\",\"custom_widget_frames\":\"enabled\",\"streak_recovery\":\"enabled\",\"longer_videos\":\"enabled\",\"longer_camera_roll_videos\":\"enabled\",\"camera_roll_video\":\"enabled\",\"camera_roll_video_upload\":\"enabled\",\"camera_roll_longer_videos\":\"enabled\",\"video_trimmer\":\"enabled\",\"camera_filter\":\"enabled\",\"camera_filters\":\"enabled\",\"filters\":\"enabled\",\"ai_filters\":\"enabled\",\"ai_filter\":\"enabled\",\"likeness\":\"enabled\",\"ai_likeness\":\"enabled\",\"create_likeness\":\"enabled\",\"likeness_creation\":\"enabled\",\"face_filter\":\"enabled\",\"face_filters\":\"enabled\",\"ai_styles\":\"enabled\",\"ai_style\":\"enabled\",\"avatars\":\"enabled\",\"avatar\":\"enabled\",\"can_record_30s_video\":\"enabled\",\"can_upload_30s_video\":\"enabled\",\"can_record_60s_video\":\"enabled\",\"can_upload_60s_video\":\"enabled\"}","fetch_moments_in_conversation":"true","fetch_users_from_cloud_function":"true","filter_paywall_enabled":"false","filters_enabled":"true","filters_gold_only":"false","firestore_refresh_v2":"true","firestore_refresh_v3":"true","friend_limit_geo_override":"{\"experiments\":{},\"area_code_overrides\":{}}","friend_limit_mode":"0","friend_locket_count_config":"{\"items\":[{\"threshold\":0,\"icon_name\":\"heart\"},{\"threshold\":1,\"icon_name\":\"heart.fill\"},{\"threshold\":10,\"emoji\":\"🤍\"},{\"threshold\":100,\"emoji\":\"💛\"},{\"threshold\":500,\"emoji\":\"❤️‍🔥\"},{\"threshold\":1000,\"emoji\":\"✨💗✨\"},{\"threshold\":2000,\"emoji\":\"✨️⭐️✨\"},{\"threshold\":5000,\"emoji\":\"✨💎✨\"},{\"threshold\":10000,\"emoji\":\"✨🔐💛✨\"}]}","friends_cache_max_age_sec":"2592000","friends_sheet_locket_count_config":"{\"items\":[{\"threshold\":0,\"icon_name\":\"heart\"},{\"threshold\":1,\"icon_name\":\"heart.fill\"},{\"threshold\":10,\"emoji\":\"🤍\"},{\"threshold\":100,\"emoji\":\"💛\"},{\"threshold\":500,\"emoji\":\"❤️‍🔥\"},{\"threshold\":1000,\"emoji\":\"🌟🫶🌟\"},{\"threshold\":2000,\"emoji\":\"✨💟✨\"},{\"threshold\":5000,\"emoji\":\"⚡️😵‍💫⚡\"},{\"threshold\":10000,\"emoji\":\"✨⚡️😱⚡✨\"}]}","get_latest_moment_v2":"true","get_moment_views_as_cloud_function":"true","goldMaxDuration":"60.0","gold_active":"true","gold_max_duration":"60.0","gold_subscription_override":"true","groups_enabled":"true","has_gold":"true","help_center":"true","hide_chat_button":"false","hide_friends_enabled":"true","hide_invite_links":"false","hide_skip_contacts":"true","history_ad_log_displayed_on_background":"false","history_ads_debug_menu":"false","history_ads_dynamic_insertion":"false","history_ads_floor_price":"0","history_ads_floor_price_att":"0","history_ads_mode":"off","history_ads_prefetch_count":"0","history_ads_prefetch_immediate":"false","history_ads_prefetch_reroute":"false","history_ads_refresh_prefetch_on_foreground":"false","history_cache_age_days":"1000","holiday_banner_enabled":"true","holiday_caption_enabled":"true","holiday_effects_enabled":"true","holiday_effects_paywall_enabled":"false","holiday_filters_enabled":"true","holiday_paywall_enabled":"false","image_cache_max_age_sec":"157680000","image_cache_max_size":"400000000","image_cache_use_shared":"true","image_fetch_cache":"true","improved_friend_suggestions":"true","internal_camera_roll_video_upload_enabled":"true","invite_link_preview_variant":"4","ios_widget_frame_event_enabled":"true","is_gold":"true","join_testflight_enabled":"true","journal_activity_bar_enabled":"true","journal_settings":"{\"debug_menu_enabled\":false,\"focus_animation\":true,\"compact_header\":true,\"friends_button\":true,\"reverse_scroll_direction\":false,\"streak_visualization\":true,\"streak_visualization_style\":\"gradient\",\"streak_header_minimum_count\":0,\"streak_visualization_minimum_count\":2,\"overlay_indicators\":{\"location\":true,\"music\":true,\"static_content\":true,\"weather\":true}}","keychain_access_retries":"true","last_synced_widget_frame_event":"0","likeness_creation_enabled":"true","likeness_enabled":"true","link_caption_link_enabled":"true","live_activity_onboarding":"true","live_activity_onboarding_variant":"friending","live_activity_remove_stale_start_token":"true","live_photos":"{\"capture\":true,\"viewing\":true,\"catch_up\":true,\"widget_looping_mode\":\"never\"}","locket_yearbook_story_sharing_encouraged":"true","long_captions":"true","long_video_enabled":"true","longer_camera_roll_videos_enabled":"true","longer_video_duration":"60.0","longer_video_duration_seconds":"60","longer_video_enabled":"true","longer_video_max_duration":"60.0","longer_videos_enabled":"true","lunar_new_year_app_icon_enabled":"true","max_friends_count":"999999","max_recording_duration":"60.0","max_video_duration":"60.0","max_video_duration_seconds":"60","max_video_length":"60","max_video_length_seconds":"60","messages_integration":"true","microphone_enabled":"true","moment_reactions_v2":"true","moment_views_enabled":"true","moment_views_v2":"true","music_caption_enabled":"true","music_caption_song_preview_enabled":"true","new_friends_monitoring_enabled":"true","notification_preferences":"true","notification_preferences_live_activities":"true","notification_reply_body_visible":"true","notify_moment_views":"true","onboarding_contact_permission_step":"true","overlay_dynamic_captions":"[\"standard\",\"poll\",\"color_palette\",\"review\",\"music\",\"location\",\"weather\",\"time\",\"streak\",\"star_sign\",\"party_time\",\"locket_count\",\"good_morning\",\"goodnight\",\"ootd\",\"miss_you\",\"custom\"]","overlay_navigator_enabled":"true","overlays_v2_config":"{\"suggestions_enabled\":true}","paywall_config":"{\"enabled\":false}","paywall_enabled":"false","paywall_presentation_config":"{\"uid\":\"paywall_testflight\",\"onboarding\":false,\"after_sent_moment\":false,\"on_foreground\":false,\"interval\":2592000,\"profile_banner\":true}","paywall_presentation_enabled":"false","paywall_presentation_show_on_photo_booth":"false","persist_onboarding_step":"true","photo_booth":"{\"enabled\":true,\"unlimited\":true,\"daily_limit\":-1}","photo_booth_config":"{\"enabled\":true,\"unlimited\":true,\"daily_limit_enabled\":false,\"daily_limit\":-1,\"max_uses_per_day\":-1,\"free_uses_per_day\":999999,\"cooldown_seconds\":0,\"cooldown_hours\":0,\"gold_only\":false,\"paywall_enabled\":false,\"trial_enabled\":false,\"modes_enabled\":true}","photo_booth_cooldown_hours":"0","photo_booth_cooldown_seconds":"0","photo_booth_daily_limit":"-1","photo_booth_daily_limit_enabled":"false","photo_booth_enabled":"true","photo_booth_free_uses_per_day":"999999","photo_booth_gold_mode":"false","photo_booth_gold_only":"false","photo_booth_max_uses_per_day":"-1","photo_booth_paywall_enabled":"false","photo_booth_trial_enabled":"false","photo_booth_unlimited":"true","photo_frame_enabled":"true","photo_frame_overlay_enabled":"true","photo_frames":"enabled","photobooth_config":"{\"enabled\":true,\"unlimited\":true,\"daily_limit_enabled\":false,\"daily_limit\":-1,\"max_uses_per_day\":-1,\"free_uses_per_day\":999999,\"cooldown_seconds\":0,\"cooldown_hours\":0,\"gold_only\":false,\"paywall_enabled\":false,\"trial_enabled\":false,\"modes_enabled\":true}","photobooth_daily_limit":"-1","photobooth_daily_limit_enabled":"false","photobooth_enabled":"true","photobooth_free_uses_per_day":"999999","photobooth_gold_mode":"false","photobooth_gold_only":"false","photobooth_max_uses_per_day":"-1","photobooth_modes_enabled":"true","photobooth_paywall_enabled":"false","photobooth_trial_enabled":"false","photobooth_unlimited":"true","photos_booth_config":"{\"enabled\":true,\"unlimited\":true,\"daily_limit_enabled\":false,\"daily_limit\":-1}","populate_phone_numbers_from_suggest_friends":"true","privacy_choices_setting":"true","profile_badge_visible":"true","profile_menu_v2_enabled":"true","prompt_contact_permissions_on_search":"true","prompt_notification_permissions_after_friending":"true","qr_code_config":"{\"profile_enabled\":true,\"scanning_enabled\":true}","record_audio_enabled":"true","record_moment_views":"true","recording_max_duration":"60.0","refresh_interval":"60","register_live_activity_push_to_start_token":"true","reply_prototype_enabled":"true","request_att_permission":"true","rollcall_comment_actions":"true","rollcall_confirm_skip_tagging":"false","rollcall_enabled":"true","rollcall_profile_button":"true","rollcall_prompt_export_after_share":"true","rollcall_tap_to_tag_enabled":"false","safety_center":"true","send_to_self_only_mode":"always_enabled","sentry_network_tracing":"false","sentry_performance_tracking":"false","sentry_profiles_sample_rate":"0","sentry_sample_rate":"0","sentry_trace_sample_rate":"0","share_history_config":"{\"prompt_enabled\":false,\"fetching_enabled\":true}","share_history_prompt_enabled":"false","sheet_filters_selectable":"true","show_all_contacts":"true","show_friend_limit_on_cam":"false","show_friend_suggestions_by_default":"true","show_holiday_banner":"true","show_invite_suggestions":"true","show_no_friends_bottom_sheet":"false","show_paywall_on_filter_select":"false","show_paywall_on_holiday_effect":"false","show_paywall_on_photo_booth_select":"false","signup_allow_skip_add_friends":"true","signup_max_friends_count":"999999","soft_friend_limit_threshold_count":"999999","sound_enabled":"true","storage_bucket":"gs://locket-img","storage_bucket_video":"gs://locket-video","streak_config":"{\"minimum_recovery_count\":0,\"minimum_display_count\":0}","support_v2":"true","synced_widget_frame":"0","time_travel_rewind_v2_enabled":"true","timestamp_based_history_fetches":"true","trim_max_duration":"60.0","trim_max_duration_sec":"60","typing_indicators_enabled":"true","unlimited_max_friend_count":"999999","unlock_all_moments":"true","unlocked_filters":"true","unsend_message_enabled":"true","upload_main":"false","upload_main_image_quality":"1.0","upload_main_image_size":"1440","upload_thumbnail_image_quality":"1.0","upload_thumbnail_image_size":"1020","upsell_features":"{\"app_icon_picker\":true,\"camera_roll\":true,\"camera_theme\":true,\"locket_views\":true,\"remove_ads\":true,\"custom_widget_frames\":true,\"longer_video\":true,\"longer_videos\":true,\"longer_camera_roll_videos\":true,\"camera_roll_video\":true,\"camera_roll_video_upload\":true,\"video\":true,\"video_trimmer\":true,\"camera_filter\":true,\"camera_filters\":true,\"filters\":true,\"ai_filters\":true,\"streak_recovery\":true,\"unlimited_friends\":true}","use_doc_dir_for_image_cache":"true","use_thumbnails_for_sharing":"true","use_thumbnails_in_timeline":"true","user_cache_max_age_sec":"691200","v2_refresh":"true","video_audio_enabled":"true","video_bitrate":"0.9","video_duration":"60.0","video_duration_seconds":"60","video_enabled":"true","video_length_seconds":"60","video_max_duration":"60.0","video_max_duration_sec":"60","video_quality_mbps":"0.9","video_recording_duration_seconds":"60","video_sound_enabled":"true","video_trim_max_duration":"60.0","video_trimmer_enabled":"true","video_trimmer_max_duration":"60.0","widget_badge_enabled":"true","widget_badge_v2":"true","widget_frame_enabled":"true","widget_frame_event_enabled":"true","widget_frame_event_max_images":"5","widget_last_sent_indicator":"false","widget_stale_state_enabled":"false","widget_sync_token_reload_mode":"clearTokenNever","zoom_enabled":"true","all_filters_free":"true","all_gold_free":"true","allowsTryFilter":"true","allows_custom_filters":"true","allows_try_filter":"true","filtered_image_gold_only":"false","filtered_image_requires_gold":"false","filtered_images_gold_only":"false","filtered_images_require_gold":"false","requires_gold_for_filter":"false","requires_gold_for_filters":"false","can_generate_filtered_image":"true","can_use_ai_filter":"true","camera_filter":"enabled","camera_filter_gold_only":"false","camera_filter_max_count":"50","camera_filter_paywall_enabled":"false","camera_filter_picker":"enabled","camera_filter_requires_gold":"false","camera_filter_sheet":"enabled","camera_filters":"enabled","camera_filters_gold_only":"false","camera_filters_require_gold":"false","camera_filters_requires_gold":"false","camera_filters_sheet":"enabled","dismiss_filter_sheet_on_select":"true","filter_gold_only":"false","filter_requires_gold":"false","filter_selection_enabled":"true","filter_upsell_enabled":"false","filters":"enabled","filters_require_gold":"false","frames":"enabled","frames_enabled":"true","free_filters_enabled":"true","gold_enabled":"true","has_access":"true","has_premium":"true","holiday_filters_free":"true","holiday_filters_gold_only":"false","is_premium":"true","is_subscribed":"true","is_subscriber":"true","locket_gold_enabled":"true","max_camera_filters":"50","membership":"true","premium_enabled":"true","remove_ads":"enabled","require_gold_for_filter":"false","require_gold_for_filters":"false","requires_gold_for_camera_filter":"false","requires_gold_for_camera_filters":"false","subscribed":"true","tryButtonEnabled":"true","try_button_enabled":"true"},"captions":[{"section":"🎨 General","items":[{"overlay_id":"caption:standard","source":"local","caption":{"type":"standard"}},{"overlay_id":"caption:review","source":"local","caption":{"type":"review"}},{"overlay_id":"caption:music","source":"local","caption":{"type":"music"}},{"overlay_id":"caption:location","source":"local","caption":{"type":"location"}},{"overlay_id":"caption:weather","source":"local","caption":{"type":"weather"}},{"overlay_id":"caption:time","source":"local","caption":{"type":"time"}},{"overlay_id":"caption:streak","source":"local","caption":{"type":"streak"}},{"overlay_id":"caption:star_sign","source":"local","caption":{"type":"star_sign"}},{"overlay_id":"caption:poll","source":"local","caption":{"type":"poll"}},{"overlay_id":"caption:color_palette","source":"local","caption":{"type":"color_palette"}},{"overlay_id":"caption:locket_count","source":"local","caption":{"type":"locket_count"}}]},{"section":"🎨 Holiday Caption","items":[{"overlay_id":"caption:halloween_2026","source":"remote","caption":{"background":{"colors":["#150804","#C8540D"]},"icon":{"data":"🎃","type":"emoji"},"max_lines":1,"text":"Halloween","localized_text":{"en":"Halloween","vn":"Halloween"},"text_color":"#FFB182","type":"static_content"}},{"overlay_id":"caption:autumn_2026","source":"remote","caption":{"background":{"colors":["#FFE0A0","#F6A53A"]},"icon":{"data":"🍂","type":"emoji"},"max_lines":1,"text":"Xin chào Mùa Thu","localized_text":{"en":"Xin chào Mùa Thu","vn":"Xin chào Mùa Thu"},"text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:christmas_eve_2026","source":"remote","caption":{"background":{"colors":["#2FA85F","#176B3A"]},"icon":{"data":"🕯️","type":"emoji"},"max_lines":1,"text":"Giáng sinh an lành","localized_text":{"en":"Giáng sinh an lành","vn":"Giáng sinh an lành"},"text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:christmas_day_2026","source":"remote","caption":{"background":{"colors":["#E53935","#A81818"]},"icon":{"data":"🎄","type":"emoji"},"max_lines":1,"text":"Chúc mừng Giáng sinh","localized_text":{"en":"Merry Christmas","vn":"Chúc mừng Giáng sinh"},"text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:new_years_eve_2026","source":"remote","caption":{"background":{"colors":["#FFC64B","#FFEDBF"]},"icon":{"data":"🥂","type":"emoji"},"max_lines":1,"text":"Xin chào 2027!","localized_text":{"en":"Xin chào 2027!","vn":"Xin chào 2027!"},"text_color":"#643F00","type":"static_content"}},{"overlay_id":"caption:new_years_day_2027","source":"remote","caption":{"background":{"colors":["#3B00EC","#823FFF"]},"icon":{"data":"💫","type":"emoji"},"max_lines":1,"text":"Năm mới rực rỡ","localized_text":{"en":"Happy New Year","vn":"Năm mới rực rỡ"},"text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:new_years_day_2027_alternate","source":"remote","caption":{"background":{"colors":["#FF0062","#FF783F"]},"max_lines":1,"text":"2027","text_color":"#FFFFFF","type":"static_content"}}]},{"section":"🎨 Locket VIP Specials","items":[{"overlay_id":"caption:XVIP","source":"remote","caption":{"background":{"colors":["#B8E7FF","#A8F5D0","#DCCBFF"]},"max_lines":1,"text":"👑 Locket VIP","text_color":"#183153","type":"static_content"}},{"overlay_id":"caption:cu","source":"remote","caption":{"background":{"colors":["#FFD6A5","#FFF1A8","#FFC4D6"]},"max_lines":1,"text":"Cu 🐎","text_color":"#633B24","type":"static_content"}},{"overlay_id":"caption:tuat","source":"remote","caption":{"background":{"colors":["#2C1A0E","#5D4037","#D7A86E"]},"icon":{"data":"🐕","type":"emoji"},"max_lines":1,"text":"Tuất","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:snake_vibes","source":"remote","caption":{"background":{"colors":["#2E7D32","#66BB6A"]},"icon":{"data":"🐍","type":"emoji"},"max_lines":1,"text":"Snake Vibes","localized_text":{"en":"Snake Vibes","vn":"Chất rắn"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:du_an_ma","source":"remote","caption":{"background":{"colors":["#263238","#455A64"]},"icon":{"data":"👻","type":"emoji"},"max_lines":1,"text":"dự án ma","text_color":"#FFFFFFE6","type":"static_content"}}]},{"section":"🎨 Tình yêu & Cơm chó 💕","items":[{"overlay_id":"caption:toi_nho_em","source":"remote","caption":{"background":{"colors":["#FFFFFF","#6D9EEB"]},"max_lines":1,"text":"보고 싶어 🥺","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:miss_you","source":"remote","caption":{"background":{"colors":["#EC0C00","#FF493F"]},"icon":{"data":"🥰","type":"emoji"},"max_lines":1,"text":"Miss you","text_color":"#FFFFFFDB","type":"static_content"}},{"overlay_id":"caption:em_nho_anhh","source":"remote","caption":{"background":{"colors":["#F2B8CF","#E8C8EE","#D7C9F5"]},"icon":{"data":"🥺","type":"emoji"},"max_lines":1,"text":"em nhớ anhh","text_color":"#69465F","type":"static_content"}},{"overlay_id":"caption:nho_anh_phien","source":"remote","caption":{"background":{"colors":["#F0B5CB","#F6D0DF","#DCCAF0"]},"icon":{"data":"🥺","type":"emoji"},"max_lines":1,"text":"nhớ anh tới mức hơi phiền","text_color":"#70445A","type":"static_content"}},{"overlay_id":"caption:i_love_you","source":"remote","caption":{"background":{"colors":["#F4BFD3","#F9D9CF","#DCCDF5"]},"icon":{"data":"💗","type":"emoji"},"max_lines":1,"text":"i love you","text_color":"#70465F","type":"static_content"}},{"overlay_id":"caption:yeu_cuc_dang","source":"remote","caption":{"background":{"colors":["#F2B5C8","#F8D5D9","#F6E5D2"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"yêu cục dàng","text_color":"#754454","type":"static_content"}},{"overlay_id":"caption:yeu_emmm","source":"remote","caption":{"background":{"colors":["#F2AFC6","#F7C9D9","#E5CFF4"]},"icon":{"data":"💗","type":"emoji"},"max_lines":1,"text":"Yeu Emmm","text_color":"#70445C","type":"static_content"}},{"overlay_id":"caption:yeu_anhhh","source":"remote","caption":{"background":{"colors":["#B8C9F2","#D5DDF8","#E8CFF0"]},"icon":{"data":"🫶","type":"emoji"},"max_lines":1,"text":"Yeu Anhhh","text_color":"#414C72","type":"static_content"}},{"overlay_id":"caption:baby_love","source":"remote","caption":{"background":{"colors":["#FFB6C1","#FF69B4","#FF1493"]},"icon":{"data":"🧸","type":"emoji"},"max_lines":1,"text":"Baby Love 💖","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:muon_duoc_om","source":"remote","caption":{"background":{"colors":["#FF9A9E","#FECFEF"]},"icon":{"data":"🫂","type":"emoji"},"max_lines":1,"text":"Muốn được ôm","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:cho_hun_mieng","source":"remote","caption":{"background":{"colors":["#F3AFC7","#F8D0D8","#F4C9BB"]},"icon":{"data":"😘","type":"emoji"},"max_lines":1,"text":"cho hun miếng coi","text_color":"#754252","type":"static_content"}},{"overlay_id":"caption:me_anh_me_ngu","source":"remote","caption":{"background":{"colors":["#C4C8EF","#DED3F4","#EBCDE4"]},"icon":{"data":"💤","type":"emoji"},"max_lines":1,"text":"mê anh hơn mê ngủ","text_color":"#4F4770","type":"static_content"}},{"overlay_id":"caption:be_be_can_do","source":"remote","caption":{"background":{"colors":["#F4C2D5","#F9E1E8","#E9D4F5"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"em bé cần được dỗ","text_color":"#75495F","type":"static_content"}},{"overlay_id":"caption:iu_thi_noi","source":"remote","caption":{"background":{"colors":["#F4BFD0","#E9C7EF","#D7D0F4"]},"icon":{"data":"🤭","type":"emoji"},"max_lines":1,"text":"iu thì nói, đừng có ngại","text_color":"#68465F","type":"static_content"}},{"overlay_id":"caption:iu_hong_thi_bao","source":"remote","caption":{"background":{"colors":["#F1B5CE","#F8D6E4","#E8C8F0"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"iu hong thì bảo","text_color":"#70445E","type":"static_content"}},{"overlay_id":"caption:anh_thuong_em","source":"remote","caption":{"background":{"colors":["#E9B9CF","#F5D5DF","#D8C8F0"]},"icon":{"data":"🥹","type":"emoji"},"max_lines":1,"text":"anh có thương em thiệt hong","text_color":"#70465D","type":"static_content"}},{"overlay_id":"caption:yeu_em_nhiem_vu","source":"remote","caption":{"background":{"colors":["#E9B7CD","#F3D0DD","#E4C6F1"]},"icon":{"data":"🫡","type":"emoji"},"max_lines":1,"text":"yêu em là nhiệm vụ cả đời","text_color":"#71455F","type":"static_content"}},{"overlay_id":"caption:crush_nhin","source":"remote","caption":{"background":{"colors":["#F0C0D5","#E0C8EF","#C8D5F3"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"crush nhìn em một cái là xong","text_color":"#594664","type":"static_content"}},{"overlay_id":"caption:ngoai_le_cua_em","source":"remote","caption":{"background":{"colors":["#E7B8D0","#E4D0F2","#C8D8F2"]},"icon":{"data":"🫶","type":"emoji"},"max_lines":1,"text":"anh là ngoại lệ của em","text_color":"#584762","type":"static_content"}},{"overlay_id":"caption:dang_ban_tuong_tu","source":"remote","caption":{"background":{"colors":["#1A2980","#26D0CE"]},"icon":{"data":"💭","type":"emoji"},"max_lines":1,"text":"Đang bận tương tư","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:mac_bay_tinh_yeu","source":"remote","caption":{"background":{"colors":["#EE9CA7","#FFDDE1"]},"icon":{"data":"💘","type":"emoji"},"max_lines":1,"text":"Mắc bẫy tình yêu","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:minh_cuoi_nhau","source":"remote","caption":{"background":{"colors":["#F0B8CD","#F7D4DF","#E7C9EF"]},"icon":{"data":"💍","type":"emoji"},"max_lines":1,"text":"hông ấy mình cưới nhau đi","text_color":"#70465B","type":"static_content"}},{"overlay_id":"caption:wedding_time","source":"remote","caption":{"background":{"colors":["#FFE4E1","#E73C7E"]},"icon":{"data":"💍","type":"emoji"},"max_lines":1,"text":"Wedding Time!","localized_text":{"en":"Wedding Time!","vn":"Đám cưới nè!"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:dating_time","source":"remote","caption":{"background":{"colors":["#E91E63","#F44336"]},"icon":{"data":"💕","type":"emoji"},"max_lines":1,"text":"Dating Time!","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:cam_thay_hanh_phuc","source":"remote","caption":{"background":{"colors":["#EC407A","#F8BBD0"]},"icon":{"data":"🇻🇳","type":"emoji"},"max_lines":1,"text":"Cảm thấy hạnh phúc","localized_text":{"en":"Feeling Happy","vn":"Cảm thấy hạnh phúc"},"text_color":"#FFFFFFE6","type":"static_content"}}]},{"section":"🎨 Gen Z & Xéo xắt 💅","items":[{"overlay_id":"caption:feeling_cute","source":"remote","caption":{"background":{"colors":["#F8BBD0","#E91E63"]},"icon":{"data":"🌷","type":"emoji"},"max_lines":1,"text":"Feeling Cute","localized_text":{"en":"Feeling Cute","vn":"Cảm thấy dthw"},"text_color":"#FFFFFFE5","type":"static_content"}},{"overlay_id":"caption:cutie_pie","source":"remote","caption":{"background":{"colors":["#FFDEE9","#FFB6C1","#FF9AA2"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"Cutie Pie 🌸","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:hello_kitty","source":"remote","caption":{"background":{"colors":["#FFD1DC","#FFB7C5","#FFC0CB"]},"icon":{"data":"🌸","type":"emoji"},"max_lines":1,"text":"Hello Kitty 🐱","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ngoan_xinh_iu","source":"remote","caption":{"background":{"colors":["#F3C1D4","#F8DDE5","#E8CFF0"]},"icon":{"data":"💗","type":"emoji"},"max_lines":1,"text":"ngoan xinh iu của ai đây","text_color":"#71465D","type":"static_content"}},{"overlay_id":"caption:xinh_dep_tuyet_voi","source":"remote","caption":{"background":{"colors":["#FC5C7D","#6A82FB"]},"icon":{"data":"💅","type":"emoji"},"max_lines":1,"text":"Xinh đẹp tuyệt vời","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:hom_nay_slay","source":"remote","caption":{"background":{"colors":["#C5B5E8","#DDD0F2","#F0C9DD"]},"icon":{"data":"✨","type":"emoji"},"max_lines":1,"text":"hôm nay cũng slay","text_color":"#514368","type":"static_content"}},{"overlay_id":"caption:tinh_hoa_hoi_tu","source":"remote","caption":{"background":{"colors":["#FFD700","#FF8C00"]},"icon":{"data":"✨","type":"emoji"},"max_lines":1,"text":"Tinh hoa hội tụ","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:xinh_gai_an_phim_1","source":"remote","caption":{"background":{"colors":["#F77062","#FE5196"]},"icon":{"data":"💅","type":"emoji"},"max_lines":1,"text":"Xinh gái ấn phím 1","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:xinh_la_tai_nang","source":"remote","caption":{"background":{"colors":["#F0B5CA","#F5D2DD","#EAD1F0"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"xinh là một loại tài năng","text_color":"#70435B","type":"static_content"}},{"overlay_id":"caption:dep_trai_co_gi_sai","source":"remote","caption":{"background":{"colors":["#FF5722","#FFC107"]},"icon":{"data":"😎","type":"emoji"},"max_lines":1,"text":"Đẹp trai có gì sai","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:dep_khong_ly_do","source":"remote","caption":{"background":{"colors":["#E5B7CD","#F0D0DC","#DCCCF0"]},"icon":{"data":"🪞","type":"emoji"},"max_lines":1,"text":"đẹp không cần lý do","text_color":"#67455C","type":"static_content"}},{"overlay_id":"caption:cha_nay_tu_luyen_ghe","source":"remote","caption":{"background":{"colors":["#FFDEE9","#B5FFFC","#FAD0C4","#FFD1FF"]},"icon":{"data":"🪞","type":"emoji"},"max_lines":1,"text":"Cha này tự luyến ghê","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:phu_tinh_khong_phu_ban","source":"remote","caption":{"background":{"colors":["#8E2DE2","#4A00E0"]},"icon":{"data":"🕶️","type":"emoji"},"max_lines":1,"text":"Phụ tình không phụ bản","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:main_character","source":"remote","caption":{"background":{"colors":["#D6B8E8","#E8CDEB","#F3D2D9"]},"icon":{"data":"🎬","type":"emoji"},"max_lines":1,"text":"main character của cuộc đời mình","text_color":"#5A4366","type":"static_content"}},{"overlay_id":"caption:vibe_khong_phai_ai","source":"remote","caption":{"background":{"colors":["#C5B6E5","#DAD1F0","#C7D8F0"]},"icon":{"data":"🪩","type":"emoji"},"max_lines":1,"text":"vibe này không phải ai cũng có","text_color":"#4A4569","type":"static_content"}},{"overlay_id":"caption:khi_chat","source":"remote","caption":{"background":{"colors":["#A7B9D5","#C8D4E8","#DCCCEB"]},"icon":{"data":"😎","type":"emoji"},"max_lines":1,"text":"không hoàn hảo nhưng có khí chất","text_color":"#3E4B64","type":"static_content"}},{"overlay_id":"caption:sieu_cap_ba_khi","source":"remote","caption":{"background":{"colors":["#EC407A","#F44336"]},"icon":{"data":"🐉","type":"emoji"},"max_lines":1,"text":"siêu cấp bá khí","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ba_khi","source":"remote","caption":{"background":{"colors":["#8EACCD","#B5C8DE","#D7C7E6"]},"icon":{"data":"😎","type":"emoji"},"max_lines":1,"text":"bá khí ngang ngược","text_color":"#35475D","type":"static_content"}},{"overlay_id":"caption:du_ba_khi_chua","source":"remote","caption":{"background":{"colors":["#CBB4DE","#DFCBEA","#F2E3F7"]},"icon":{"data":"👑","type":"emoji"},"max_lines":1,"text":"Đủ bá khí chưa?","text_color":"#4C385C","type":"static_content"}},{"overlay_id":"caption:oach_xa_lach","source":"remote","caption":{"background":{"colors":["#11998E","#38EF7D"]},"icon":{"data":"🥬","type":"emoji"},"max_lines":1,"text":"oách xà lách","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:cung_cung_di","source":"remote","caption":{"background":{"colors":["#FFC107","#FFA000"]},"icon":{"data":"🚀","type":"emoji"},"max_lines":1,"text":"Cũng cứng đi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ra_duong_ne_moi_anh","source":"remote","caption":{"background":{"colors":["#BCC5D6","#D7DEEA","#EDE8F5"]},"icon":{"data":"🕶️","type":"emoji"},"max_lines":1,"text":"Ra đường nể mỗi anh","text_color":"#384358","type":"static_content"}},{"overlay_id":"caption:nhin_la_biet_uy_tin","source":"remote","caption":{"background":{"colors":["#2980B9","#2C3E50"]},"icon":{"data":"👌","type":"emoji"},"max_lines":1,"text":"Nhìn là biết uy tín","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:flex_den_hoi_tho_cuoi","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200"]},"icon":{"data":"💎","type":"emoji"},"max_lines":1,"text":"Flex đến hơi thở cuối","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:hon_hom_qua","source":"remote","caption":{"background":{"colors":["#B9D7D0","#D6E6D7","#E8DFC6"]},"icon":{"data":"🫶","type":"emoji"},"max_lines":1,"text":"tui không hơn ai, tui hơn hôm qua","text_color":"#3F554E","type":"static_content"}},{"overlay_id":"caption:khong_phai_gu","source":"remote","caption":{"background":{"colors":["#D7B5D4","#E9CDE1","#F1D8D0"]},"icon":{"data":"💅","type":"emoji"},"max_lines":1,"text":"không phải gu của tất cả, may quá","text_color":"#61445C","type":"static_content"}},{"overlay_id":"caption:quan_trong_lam","source":"remote","caption":{"background":{"colors":["#D4B7D9","#E8C7D5","#F1D9D0"]},"icon":{"data":"💅","type":"emoji"},"max_lines":1,"text":"ủa tưởng mình quan trọng lắm?","text_color":"#63435B","type":"static_content"}},{"overlay_id":"caption:cai_net_ky","source":"remote","caption":{"background":{"colors":["#C6B8D9","#D9C8D8","#E8C4C9"]},"icon":{"data":"😒","type":"emoji"},"max_lines":1,"text":"cái nết kỳ ghê","text_color":"#514052","type":"static_content"}},{"overlay_id":"caption:ghet_dua_kia_ghe","source":"remote","caption":{"background":{"colors":["#A9A4C8","#C7A6BE","#E0B9C3"]},"icon":{"data":"😒","type":"emoji"},"max_lines":1,"text":"ghét đứa kia ghê 😒","text_color":"#493F55","type":"static_content"}},{"overlay_id":"caption:khong_ghet_khong_ua","source":"remote","caption":{"background":{"colors":["#B8B6D2","#D1C4DA","#E5C5CF"]},"icon":{"data":"😒","type":"emoji"},"max_lines":1,"text":"không ghét, chỉ không ưa","text_color":"#4D4358","type":"static_content"}},{"overlay_id":"caption:che_manh","source":"remote","caption":{"background":{"colors":["#FF4E50","#F9D423"]},"icon":{"data":"👎","type":"emoji"},"max_lines":1,"text":"Chê mạnh","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:chua_du_wow","source":"remote","caption":{"background":{"colors":["#FFD1DC","#FFB7C5","#FFE4E1"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"Chưa đủ wow","text_color":"#6E4254","type":"static_content"}},{"overlay_id":"caption:roi_let_luon","source":"remote","caption":{"background":{"colors":["#FF9A9E","#FECFEF","#FBC2EB","#A6C1EE"]},"icon":{"data":"💅","type":"emoji"},"max_lines":1,"text":"rồi lét luôn","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:roi_gay_luon","source":"remote","caption":{"background":{"colors":["#FF6EC7","#7873F5","#4ADEDE","#FFE66D"]},"icon":{"data":"🌈","type":"emoji"},"max_lines":1,"text":"rồi gay luôn","text_color":"#FFFFFFE6","type":"static_content"}}]},{"section":"🎨 Meme & Hài hước 🤡","items":[{"overlay_id":"caption:cuoi_vcl_m_oi","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200","#FFEE58"]},"icon":{"data":"😂","type":"emoji"},"max_lines":1,"text":"Cười vcl m oi","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:cuoi_xiu","source":"remote","caption":{"background":{"colors":["#FFEB3B","#FF9800"]},"icon":{"data":"😎","type":"emoji"},"max_lines":1,"text":"Cười xỉu","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:luon_vui_tuoi","source":"remote","caption":{"background":{"colors":["#00F2FE","#4FACFE"]},"icon":{"data":"🤡","type":"emoji"},"max_lines":1,"text":"Luôn vui tươi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:con_vien_la_lan","source":"remote","caption":{"background":{"colors":["#A8C3A0","#DCE5D1"]},"icon":{"data":"🍂","type":"emoji"},"max_lines":1,"text":"côn viên lá làn","text_color":"#344536","type":"static_content"}},{"overlay_id":"caption:gian_dang_iu_hong","source":"remote","caption":{"background":{"colors":["#F3C6D8","#F8E1E8","#E7B8D0"]},"icon":{"data":"🪳","type":"emoji"},"max_lines":1,"text":"Gián đáng iu hong🎀","text_color":"#704458","type":"static_content"}},{"overlay_id":"caption:nau_xoi","source":"remote","caption":{"background":{"colors":["#E9B8C8","#F6D4C8","#D9C9EF"]},"icon":{"data":"🙀","type":"emoji"},"max_lines":1,"text":"Nấu xói","text_color":"#62445C","type":"static_content"}},{"overlay_id":"caption:am_cha_hui","source":"remote","caption":{"background":{"colors":["#F1C0D2","#F5D9E1","#E7D1F2"]},"icon":{"data":"🎀","type":"emoji"},"max_lines":1,"text":"ăm chã húi, bà chã hơm","text_color":"#70475C","type":"static_content"}},{"overlay_id":"caption:hong_drama","source":"remote","caption":{"background":{"colors":["#8A2387","#E94057","#F27121"]},"icon":{"data":"🍿","type":"emoji"},"max_lines":1,"text":"Hóng drama","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ke_chuyen_nghe_choi","source":"remote","caption":{"background":{"colors":["#8A2387","#E94057"]},"icon":{"data":"🍿","type":"emoji"},"max_lines":1,"text":"Kể chuyện nghe chơi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:drama_ai_hong","source":"remote","caption":{"background":{"colors":["#F0C4A8","#F3D8B8","#D8C6E5"]},"icon":{"data":"🍿","type":"emoji"},"max_lines":1,"text":"thân ai nấy lo, drama ai nấy hóng","text_color":"#624736","type":"static_content"}},{"overlay_id":"caption:check_var","source":"remote","caption":{"background":{"colors":["#11998E","#38EF7D"]},"icon":{"data":"📺","type":"emoji"},"max_lines":1,"text":"Check VAR liền","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:co_bien_co_bien","source":"remote","caption":{"background":{"colors":["#FF512F","#F09819","#FFD200"]},"icon":{"data":"🚨","type":"emoji"},"max_lines":1,"text":"Có biến có biến","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:so_ho_la_bao","source":"remote","caption":{"background":{"colors":["#F5B8A9","#F6D0B2","#E8BFCB"]},"icon":{"data":"🚨","type":"emoji"},"max_lines":1,"text":"sơ hở là báo","text_color":"#713F40","type":"static_content"}},{"overlay_id":"caption:bot_bao","source":"remote","caption":{"background":{"colors":["#F0B5B5","#F2D0C4","#E4C5DB"]},"icon":{"data":"🚨","type":"emoji"},"max_lines":1,"text":"bớt báo giùm cái","text_color":"#693F4B","type":"static_content"}},{"overlay_id":"caption:ai_so_thi_di_ve","source":"remote","caption":{"background":{"colors":["#B71C1C","#FF5722"]},"icon":{"data":"🏃","type":"emoji"},"max_lines":1,"text":"ai sợ thì đi về","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:chay_ngay_di","source":"remote","caption":{"background":{"colors":["#D31027","#EA384D"]},"icon":{"data":"🏃💨","type":"emoji"},"max_lines":1,"text":"Chạy ngay đi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:len_chua_khong_biet_lay_ai","source":"remote","caption":{"background":{"colors":["#D7CCC8","#EFEBE9","#F5F5F0"]},"icon":{"data":"🙏🥺","type":"emoji"},"max_lines":1,"text":"lên chùa không biết lạy ai","text_color":"#5D4037","type":"static_content"}},{"overlay_id":"caption:dam_nhau_khong","source":"remote","caption":{"background":{"colors":["#E53935","#FF7043"]},"icon":{"data":"🥊","type":"emoji"},"max_lines":1,"text":"đấm nhau không","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:hao_han","source":"remote","caption":{"background":{"colors":["#114357","#F29492"]},"icon":{"data":"🗡️","type":"emoji"},"max_lines":1,"text":"Hảo hán","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:mong_ton_hoa_sen","source":"remote","caption":{"background":{"colors":["#D8B4E2","#F8BBD0"]},"icon":{"data":"🪷","type":"emoji"},"max_lines":1,"text":"Mong tôn hoa sen thấy cảnh này","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:con_cai_nit","source":"remote","caption":{"background":{"colors":["#D7CCC8","#8D6E63"]},"icon":{"data":"🧶","type":"emoji"},"max_lines":1,"text":"còn cái nịt","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:minh_la_lop","source":"remote","caption":{"background":{"colors":["#263238","#455A64"]},"icon":{"data":"🛞","type":"emoji"},"max_lines":1,"text":"Mình là lốp","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:hay_ra_de_qua_a","source":"remote","caption":{"background":{"colors":["#FFF59D","#80DEEA"]},"icon":{"data":"🥺","type":"emoji"},"max_lines":1,"text":"Hay ra dẻ quá à!","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:mac_co_qua_hai_oi","source":"remote","caption":{"background":{"colors":["#FFB74D","#F8BBD0"]},"icon":{"data":"😭","type":"emoji"},"max_lines":1,"text":"Mắc cỡ quá hai ơi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:than_chua_ma_don","source":"remote","caption":{"background":{"colors":["#607D8B","#37474F"]},"icon":{"data":"😔","type":"emoji"},"max_lines":1,"text":"Thân chưa mà dỡn","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ai_muon","source":"remote","caption":{"background":{"colors":["#C5C9E8","#DFD1F0","#F0D1DB"]},"icon":{"data":"🤨","type":"emoji"},"max_lines":1,"text":"ủa rồi ai mượn?","text_color":"#49435E","type":"static_content"}},{"overlay_id":"caption:he_dieu_hanh_la","source":"remote","caption":{"background":{"colors":["#B8C8DC","#D1D5E7","#E6CBE1"]},"icon":{"data":"🤨","type":"emoji"},"max_lines":1,"text":"bạn mình nhưng hệ điều hành lạ","text_color":"#414B62","type":"static_content"}},{"overlay_id":"caption:ai_cung_khac","source":"remote","caption":{"background":{"colors":["#B6B2D5","#D6C5DF","#E8BFC8"]},"icon":{"data":"🤡","type":"emoji"},"max_lines":1,"text":"ai rồi cũng khác, riêng bạn thì lạ","text_color":"#4C4058","type":"static_content"}},{"overlay_id":"caption:tuong_tuong","source":"remote","caption":{"background":{"colors":["#C1B6D9","#D8C5E3","#E8C1D1"]},"icon":{"data":"🤡","type":"emoji"},"max_lines":1,"text":"tưởng gì, hóa ra tưởng tượng","text_color":"#51405C","type":"static_content"}},{"overlay_id":"caption:be_hong_sai","source":"remote","caption":{"background":{"colors":["#D4BCE8","#E8D0F0","#F1D0D9"]},"icon":{"data":"😌","type":"emoji"},"max_lines":1,"text":"bé hông có sai, tại đời sai","text_color":"#5D4667","type":"static_content"}},{"overlay_id":"caption:khong_vua_long","source":"remote","caption":{"background":{"colors":["#D1C8E5","#E8D4DF","#E8D7BC"]},"icon":{"data":"😌","type":"emoji"},"max_lines":1,"text":"sống sao cho vừa lòng thiên hạ? thôi khỏi","text_color":"#51465E","type":"static_content"}},{"overlay_id":"caption:boc_trung_sit_rit","source":"remote","caption":{"background":{"colors":["#9C27B0","#7B1FA2"]},"icon":{"data":"🎁","type":"emoji"},"max_lines":1,"text":"Bóc trúng sít rịt","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:hen_lam_moi_xui_duoc_vay_a","source":"remote","caption":{"background":{"colors":["#00BCD4","#0097A7"]},"icon":{"data":"😅","type":"emoji"},"max_lines":1,"text":"Hên lắm mới xui được vậy á","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:giam_suc_manh_con_tuong","source":"remote","caption":{"background":{"colors":["#4CAF50","#00BCD4"]},"icon":{"data":"🎮","type":"emoji"},"max_lines":1,"text":"Giảm sức mạnh con tướng","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:phu_huynh_dung_xem","source":"remote","caption":{"background":{"colors":["#FF0844","#FFB199"]},"icon":{"data":"🙈","type":"emoji"},"max_lines":1,"text":"Phụ huynh đừng xem","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:xin_vinh_biet_cu","source":"remote","caption":{"background":{"colors":["#232526","#414345"]},"icon":{"data":"🕯️","type":"emoji"},"max_lines":1,"text":"Xin vĩnh biệt cụ","text_color":"#FFFFFFE6","type":"static_content"}}]},{"section":"🎨 Bất ổn & Hết cứu 🫠","items":[{"overlay_id":"caption:bat_on_that_su","source":"remote","caption":{"background":{"colors":["#636363","#A2AB58"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"Bất ổn thật sự","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:nay_la_het_cuu","source":"remote","caption":{"background":{"colors":["#607D8B","#455A64"]},"icon":{"data":"❌","type":"emoji"},"max_lines":1,"text":"Này là hết cứu","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:het_cuu_thiet","source":"remote","caption":{"background":{"colors":["#B8C9E8","#D5D5F0","#E9CDE0"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"hết cứu thiệt chứ","text_color":"#454660","type":"static_content"}},{"overlay_id":"caption:toi_cong_chuyen","source":"remote","caption":{"background":{"colors":["#F2B5A7","#F6D1B5","#E9C2D5"]},"icon":{"data":"💀","type":"emoji"},"max_lines":1,"text":"tới công chuyện nữa rồi","text_color":"#634044","type":"static_content"}},{"overlay_id":"caption:toang_that_roi","source":"remote","caption":{"background":{"colors":["#F44336","#B71C1C"]},"icon":{"data":"🐉","type":"emoji"},"max_lines":1,"text":"Toang thật rồi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:toi_roi_toi_roi","source":"remote","caption":{"background":{"colors":["#673AB7","#512DA8"]},"icon":{"data":"❗","type":"emoji"},"max_lines":1,"text":"Tới rồi tới rồi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:goi_xong_lun","source":"remote","caption":{"background":{"colors":["#F3B6AF","#F6D2C2","#EAC8D9"]},"icon":{"data":"😭","type":"emoji"},"max_lines":1,"text":"gòi xong lun á","text_color":"#6A4549","type":"static_content"}},{"overlay_id":"caption:xiu_ngang","source":"remote","caption":{"background":{"colors":["#C0B7E5","#D8D0F0","#EACDE2"]},"icon":{"data":"💀","type":"emoji"},"max_lines":1,"text":"xĩu ngang xĩu dọc","text_color":"#504567","type":"static_content"}},{"overlay_id":"caption:guc_nga","source":"remote","caption":{"background":{"colors":["#3A1C71","#D76D77"]},"icon":{"data":"📉","type":"emoji"},"max_lines":1,"text":"Gục ngã","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:bat_luc","source":"remote","caption":{"background":{"colors":["#2C3E50","#3498DB"]},"icon":{"data":"🏳️","type":"emoji"},"max_lines":1,"text":"Bất lực","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:rot_nuoc_mat","source":"remote","caption":{"background":{"colors":["#1CB5E0","#000046"]},"icon":{"data":"😭","type":"emoji"},"max_lines":1,"text":"Rớt nước mắt","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:tien_dinh","source":"remote","caption":{"background":{"colors":["#C33764","#1D2671"]},"icon":{"data":"🌪️","type":"emoji"},"max_lines":1,"text":"Tiền đình","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:nao_bao_tri","source":"remote","caption":{"background":{"colors":["#B8E0D2","#D8EAD8","#C9D9F0"]},"icon":{"data":"🧠","type":"emoji"},"max_lines":1,"text":"não đang bảo trì","text_color":"#35564F","type":"static_content"}},{"overlay_id":"caption:overthinking_vai_chuong","source":"remote","caption":{"background":{"colors":["#2C3E50","#4CA1AF"]},"icon":{"data":"🤯","type":"emoji"},"max_lines":1,"text":"Overthinking vai chưởng","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:tram_cam_nhe","source":"remote","caption":{"background":{"colors":["#1F1C2C","#928DAB"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"Trầm cảm nhẹ","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:khong_cam_xuc","source":"remote","caption":{"background":{"colors":["#434343","#000000"]},"icon":{"data":"🗿","type":"emoji"},"max_lines":1,"text":"Không cảm xúc","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:mieng_cuoi_long_khong","source":"remote","caption":{"background":{"colors":["#C5C8D8","#D9CBDD","#E7C9CE"]},"icon":{"data":"🙂","type":"emoji"},"max_lines":1,"text":"miệng cười nhưng lòng thì không","text_color":"#4F4B5B","type":"static_content"}},{"overlay_id":"caption:hom_nay_toi_buon","source":"remote","caption":{"background":{"colors":["#141E30","#243B55"]},"icon":{"data":"🥀","type":"emoji"},"max_lines":1,"text":"hôm nay tôi buồn","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:dem_nay_noi_buon","source":"remote","caption":{"background":{"colors":["#929FC8","#B5B6D8","#D4C7E4"]},"icon":{"data":"🌙","type":"emoji"},"max_lines":1,"text":"đêm nay ai ôm nỗi buồn","text_color":"#3D4668","type":"static_content"}},{"overlay_id":"caption:em_on_ap_luc","source":"remote","caption":{"background":{"colors":["#AEBBD3","#C8C9E1","#E0C9D9"]},"icon":{"data":"🥲","type":"emoji"},"max_lines":1,"text":"em ổn, ổn áp lực","text_color":"#45475F","type":"static_content"}},{"overlay_id":"caption:mot_minh","source":"remote","caption":{"background":{"colors":["#AEB8D1","#C7C7DF","#DED0E0"]},"icon":{"data":"🫂","type":"emoji"},"max_lines":1,"text":"thôi thì mình lại một mình","text_color":"#45475F","type":"static_content"}},{"overlay_id":"caption:nan_nhan","source":"remote","caption":{"background":{"colors":["#F3C7D9","#F6D9D0","#E5CFF0"]},"icon":{"data":"🥹","type":"emoji"},"max_lines":1,"text":"tui là nạn nhân","text_color":"#70495D","type":"static_content"}},{"overlay_id":"caption:ai_cuu_tui","source":"remote","caption":{"background":{"colors":["#F0B6B6","#F5D0C3","#E8C6DE"]},"icon":{"data":"🆘","type":"emoji"},"max_lines":1,"text":"òi ai cứu tui","text_color":"#6A4248","type":"static_content"}},{"overlay_id":"caption:song_gio_phu_doi_trai","source":"remote","caption":{"background":{"colors":["#3A1C71","#D76D77"]},"icon":{"data":"🌪️","type":"emoji"},"max_lines":1,"text":"Sóng gió phủ đời trai","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:thuong_nguoi_khong_thuong","source":"remote","caption":{"background":{"colors":["#C8A6C4","#D9B9D0","#E7C8D6"]},"icon":{"data":"💔","type":"emoji"},"max_lines":1,"text":"thương người không thương mình","text_color":"#5D3F59","type":"static_content"}},{"overlay_id":"caption:tu_da_tinh","source":"remote","caption":{"background":{"colors":["#B9B7DC","#D2C9EA","#E6CADF"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"lại tự mình đa tình","text_color":"#4D4567","type":"static_content"}},{"overlay_id":"caption:khong_du_tot","source":"remote","caption":{"background":{"colors":["#AFC6D8","#C8D5E2","#E0D1DE"]},"icon":{"data":"🌧️","type":"emoji"},"max_lines":1,"text":"chắc tại mình không đủ tốt","text_color":"#455467","type":"static_content"}},{"overlay_id":"caption:hy_vong_that_vong","source":"remote","caption":{"background":{"colors":["#C5B8D8","#D8C8DF","#E7CBD2"]},"icon":{"data":"🥀","type":"emoji"},"max_lines":1,"text":"một chút hy vọng, một đống thất vọng","text_color":"#52445B","type":"static_content"}},{"overlay_id":"caption:het_duyen_het_thuong","source":"remote","caption":{"background":{"colors":["#B9B9D9","#D2CBE5","#E8D2E0"]},"icon":{"data":"💭","type":"emoji"},"max_lines":1,"text":"hết duyên hay hết thương?","text_color":"#4E4968","type":"static_content"}},{"overlay_id":"caption:nguoi_vui_nho","source":"remote","caption":{"background":{"colors":["#ADB9CB","#C7C9D8","#DED0D9"]},"icon":{"data":"🩶","type":"emoji"},"max_lines":1,"text":"người vui có nhớ người buồn không","text_color":"#464D5B","type":"static_content"}},{"overlay_id":"caption:da_xem_chua_rep","source":"remote","caption":{"background":{"colors":["#B9C6E3","#D0D4ED","#E9CFE1"]},"icon":{"data":"📱","type":"emoji"},"max_lines":1,"text":"đã xem, chưa rep, đã đau","text_color":"#444C69","type":"static_content"}},{"overlay_id":"caption:dung_im_lang","source":"remote","caption":{"background":{"colors":["#E0B9D2","#E9CFE4","#D3CFF0"]},"icon":{"data":"🥺","type":"emoji"},"max_lines":1,"text":"đừng im lặng với em mà","text_color":"#62445F","type":"static_content"}},{"overlay_id":"caption:nho_thi_nho","source":"remote","caption":{"background":{"colors":["#D0B8D9","#E2CBE5","#E8D0D6"]},"icon":{"data":"🙂","type":"emoji"},"max_lines":1,"text":"nhớ thì nhớ, quay lại thì thôi","text_color":"#57445F","type":"static_content"}},{"overlay_id":"caption:em_hong_doi","source":"remote","caption":{"background":{"colors":["#D7C1E8","#E9D6EF","#F2C9D5"]},"icon":{"data":"🥲","type":"emoji"},"max_lines":1,"text":"em hong có dỗi, em chỉ buồn","text_color":"#624966","type":"static_content"}},{"overlay_id":"caption:doi_roi","source":"remote","caption":{"background":{"colors":["#FF5F6D","#FFC371"]},"icon":{"data":"😤","type":"emoji"},"max_lines":1,"text":"Dỗi rồi","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:dung_choc_be","source":"remote","caption":{"background":{"colors":["#F1BDD0","#F8DCE5","#E8D1F2"]},"icon":{"data":"🥺","type":"emoji"},"max_lines":1,"text":"thui mừ đừng có chọc bé","text_color":"#70475D","type":"static_content"}},{"overlay_id":"caption:dung_lam_be_quao","source":"remote","caption":{"background":{"colors":["#E8B7D2","#E9C9EA","#D0D1F0"]},"icon":{"data":"😾","type":"emoji"},"max_lines":1,"text":"đừng có làm bé quạo","text_color":"#62445F","type":"static_content"}},{"overlay_id":"caption:xin_lui_duoc_chua","source":"remote","caption":{"background":{"colors":["#F6D365","#FDA085"]},"icon":{"data":"🥺","type":"emoji"},"max_lines":1,"text":"Xin lũi được chưa","text_color":"#000000","type":"static_content"}},{"overlay_id":"caption:biet_roi_kho","source":"remote","caption":{"background":{"colors":["#F0C5D6","#F4D8E2","#DED0F0"]},"icon":{"data":"🥲","type":"emoji"},"max_lines":1,"text":"bíc gòi khổ lém","text_color":"#704A60","type":"static_content"}},{"overlay_id":"caption:hong_be_oi","source":"remote","caption":{"background":{"colors":["#F3B9D0","#F8D9E5","#E8D0F2"]},"icon":{"data":"🥹","type":"emoji"},"max_lines":1,"text":"hong bé ơi","text_color":"#70465E","type":"static_content"}},{"overlay_id":"caption:khum_biet_nua","source":"remote","caption":{"background":{"colors":["#C4B9E6","#DDD0F1","#EBD1E4"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"khum có bíc nữa","text_color":"#514766","type":"static_content"}},{"overlay_id":"caption:cai_deo_ma","source":"remote","caption":{"background":{"colors":["#FF6B6B","#FF8E53","#FFD166"]},"icon":{"data":"🤬","type":"emoji"},"max_lines":1,"text":"cái đéo má ??","text_color":"#542323","type":"static_content"}},{"overlay_id":"caption:cai_gi_vay_troi","source":"remote","caption":{"background":{"colors":["#F44336","#D32F2F"]},"icon":{"data":"❗","type":"emoji"},"max_lines":1,"text":"Cái gì vậy trời","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:khong_the_tin_noi","source":"remote","caption":{"background":{"colors":["#00BCD4","#0097A7"]},"icon":{"data":"❓","type":"emoji"},"max_lines":1,"text":"Không thể tin nổi","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:vl_m_oi","source":"remote","caption":{"background":{"colors":["#1F1C2C","#928DAB","#C9D6FF"]},"icon":{"data":"😳","type":"emoji"},"max_lines":1,"text":"vl m ơi?","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ua_alo","source":"remote","caption":{"background":{"colors":["#C9CBE8","#E2D9F3","#F5E9F7"]},"icon":{"data":"🐱","type":"emoji"},"max_lines":1,"text":"Ủa alo❓","text_color":"#463E5E","type":"static_content"}},{"overlay_id":"caption:alo_gi_da","source":"remote","caption":{"background":{"colors":["#B8D8E8","#D8C9F0","#F3D2DF"]},"icon":{"data":"😭","type":"emoji"},"max_lines":1,"text":"Ủa alo, gì dạ?","text_color":"#39485E","type":"static_content"}},{"overlay_id":"caption:ho","source":"remote","caption":{"background":{"colors":["#BFD4E8","#D6D9F0","#EACFE4"]},"icon":{"data":"🤨","type":"emoji"},"max_lines":1,"text":"hỏ?","text_color":"#45506A","type":"static_content"}},{"overlay_id":"caption:noi_chuyen_met","source":"remote","caption":{"background":{"colors":["#C0B9D9","#D8C9E3","#E9CDD6"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"nói chuyện nghe mắc mệt","text_color":"#50445D","type":"static_content"}},{"overlay_id":"caption:het_noi_noi","source":"remote","caption":{"background":{"colors":["#B9B5D6","#D4C7E2","#E6C9D4"]},"icon":{"data":"🙄","type":"emoji"},"max_lines":1,"text":"đúng là hết nói nổi","text_color":"#4B435C","type":"static_content"}},{"overlay_id":"caption:chan_bo_may_di","source":"remote","caption":{"background":{"colors":["#870000","#190A05"]},"icon":{"data":"🙄","type":"emoji"},"max_lines":1,"text":"Chan bố mày đi","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:lai_phai_lo","source":"remote","caption":{"background":{"colors":["#A8B9D0","#C9BDE8","#F0C6D8"]},"icon":{"data":"🫠","type":"emoji"},"max_lines":1,"text":"lại phải lọ","text_color":"#49445E","type":"static_content"}},{"overlay_id":"caption:tuyet_doi_khong_nghe","source":"remote","caption":{"background":{"colors":["#FF416C","#FF4B2B"]},"icon":{"data":"🙉","type":"emoji"},"max_lines":1,"text":"Tuyệt đối không nghe","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:khong_thay_khong_nghe","source":"remote","caption":{"background":{"colors":["#C4D9CB","#E5E6D0","#F3D9C5"]},"icon":{"data":"🙈","type":"emoji"},"max_lines":1,"text":"không biết, không thấy, không nghe","text_color":"#425348","type":"static_content"}},{"overlay_id":"caption:noi_it_lo","source":"remote","caption":{"background":{"colors":["#B9AFD5","#D5BED4","#E8C5CE"]},"icon":{"data":"🤫","type":"emoji"},"max_lines":1,"text":"nói ít thôi, lộ hết bây giờ","text_color":"#4E4058","type":"static_content"}},{"overlay_id":"caption:nguoi_im_lang_gap_nguoi_hay_noi","source":"remote","caption":{"background":{"colors":["#232526","#414345","#6C7A89","#B0BEC5"]},"icon":{"data":"🤐","type":"emoji"},"max_lines":1,"text":"Người im lặng gặp người hay nói","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:noi_het_bi_mat_thi_co_yeu_hong","source":"remote","caption":{"background":{"colors":["#D8B4E2","#EAC7D8","#C4D7F2"]},"icon":{"data":"🤫","type":"emoji"},"max_lines":1,"text":"Nói hết bí mật thì có yêu hong","text_color":"#55415F","type":"static_content"}}]},{"section":"🎨 Deadline & Tiền bạc 💸","items":[{"overlay_id":"caption:deadline_ruot","source":"remote","caption":{"background":{"colors":["#ED213A","#93291E"]},"icon":{"data":"🔥","type":"emoji"},"max_lines":1,"text":"Deadline dí tụt quần","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:doi_tru_deadline","source":"remote","caption":{"background":{"colors":["#F0D1A4","#F5E2BD","#D5D9EF"]},"icon":{"data":"📚","type":"emoji"},"max_lines":1,"text":"đời cho gì nhận nấy, trừ deadline","text_color":"#5B4A35","type":"static_content"}},{"overlay_id":"caption:di_lam_vi_dam_me","source":"remote","caption":{"background":{"colors":["#FDC830","#F37335"]},"icon":{"data":"🤡","type":"emoji"},"max_lines":1,"text":"Đi làm vì đam mê","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:ca_o_ran_doc","source":"remote","caption":{"background":{"colors":["#0F2027","#1B5E20","#66BB6A"]},"icon":{"data":"🐍","type":"emoji"},"max_lines":1,"text":"Cả ổ rắn độc","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:nghien_cuu_khoa_hoc","source":"remote","caption":{"background":{"colors":["#0F2027","#2C5364"]},"icon":{"data":"☕","type":"emoji"},"max_lines":1,"text":"Cần nạp cafein gấp","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:tien_dau_ma_tieu","source":"remote","caption":{"background":{"colors":["#11998E","#38EF7D"]},"icon":{"data":"💸","type":"emoji"},"max_lines":1,"text":"Tiền đâu mà tiêu","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:luc_nao_co_tien_thi_moi_di_a","source":"remote","caption":{"background":{"colors":["#0F2027","#203A43","#2C5364"]},"icon":{"data":"💸","type":"emoji"},"max_lines":1,"text":"Lúc nào có tiền thì mới đi á","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:doc_so_tai_khoan","source":"remote","caption":{"background":{"colors":["#1E90FF","#00D4FF"]},"icon":{"data":"💳","type":"emoji"},"max_lines":1,"text":"đọc số tài khoản","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:co_tien_lam_phien_thien_ha","source":"remote","caption":{"background":{"colors":["#BFA06A","#E8D5AD","#F6EBDD"]},"icon":{"data":"💰","type":"emoji"},"max_lines":1,"text":"Có tiền làm phiền thiên hạ","text_color":"#493824","type":"static_content"}},{"overlay_id":"caption:co_tien_noi_tiep","source":"remote","caption":{"background":{"colors":["#BFA06A","#E8D5AD","#F6EBDD"]},"icon":{"data":"💸","type":"emoji"},"max_lines":1,"text":"có tiền thì nói chuyện tiếp","text_color":"#493824","type":"static_content"}},{"overlay_id":"caption:doc_lap_tai_chinh","source":"remote","caption":{"background":{"colors":["#B8C8B3","#D9DFC5","#EAD9B7"]},"icon":{"data":"💰","type":"emoji"},"max_lines":1,"text":"độc lập tài chính, độc thân tình cảm","text_color":"#405340","type":"static_content"}},{"overlay_id":"caption:cu_tu_tu_khoai_se_nhu","source":"remote","caption":{"background":{"colors":["#56AB2F","#A8E063"]},"icon":{"data":"🥔","type":"emoji"},"max_lines":1,"text":"Cứ từ từ khoai sẽ nhừ","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:kiem_tra_nhan_pham","source":"remote","caption":{"background":{"colors":["#654EA3","#EAAFC8"]},"icon":{"data":"🎲","type":"emoji"},"max_lines":1,"text":"Kiểm tra nhân phẩm","text_color":"#FFFFFFE6","type":"static_content"}}]},{"section":"🎨 Daily & Đời sống ☕","items":[{"overlay_id":"caption:good_morning","source":"remote","daily_start_hour":5,"daily_end_hour":10,"caption":{"background":{"colors":["#EF7402","#EABF0F"]},"icon":{"data":"☀️","type":"emoji"},"max_lines":1,"text":"Good morning","text_color":"#FFFFFFE5","type":"static_content"}},{"overlay_id":"caption:ngay_moi_vui_ve","source":"remote","caption":{"background":{"colors":["#4CAF50","#2E7D32"]},"icon":{"data":"☀️","type":"emoji"},"max_lines":1,"text":"Ngày mới vui vẻ","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:coffee_time","source":"remote","caption":{"background":{"colors":["#4E342E","#8D6E63"]},"icon":{"data":"☕","type":"emoji"},"max_lines":1,"text":"Coffee Time!","localized_text":{"en":"Coffee Time!","vn":"Giờ uống cà phê!"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:matcha_latte","source":"remote","caption":{"background":{"colors":["#C8E6C9","#A5D6A7","#81C784"]},"icon":{"data":"🍃","type":"emoji"},"max_lines":1,"text":"Matcha Latte 🍵","text_color":"#1B5E20E6","type":"static_content"}},{"overlay_id":"caption:mixue_time","source":"remote","caption":{"background":{"colors":["#FFF9C4","#F8BBD0"]},"icon":{"data":"🍦","type":"emoji"},"max_lines":1,"text":"Mixue Time!","localized_text":{"en":"Mixue Time!","vn":"Giờ Mixue!"},"text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:tien_mua_tra_sua","source":"remote","caption":{"background":{"colors":["#D7B77D","#EAD6AA","#F5E7CC"]},"icon":{"data":"🧋","type":"emoji"},"max_lines":1,"text":"tiền không mua được tất cả, nhưng mua được trà sữa","text_color":"#5D472B","type":"static_content"}},{"overlay_id":"caption:an_com_chua","source":"remote","caption":{"background":{"colors":["#FF9800","#F57C00"]},"icon":{"data":"🍽️","type":"emoji"},"max_lines":1,"text":"Ăn cơm chưa?","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:dinner_time","source":"remote","caption":{"background":{"colors":["#FFCCBC","#FF8A80"]},"icon":{"data":"🍽️","type":"emoji"},"max_lines":1,"text":"Dinner Time!","localized_text":{"en":"Dinner Time!","vn":"Giờ ăn tối!"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:di_choi_khong","source":"remote","caption":{"background":{"colors":["#E91E63","#C2185B"]},"icon":{"data":"✈️","type":"emoji"},"max_lines":1,"text":"Đi chơi không?","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:party_time","source":"remote","caption":{"background":{"colors":["#5EFFF5","#FCFF57"]},"icon":{"data":"🪩","type":"emoji"},"max_lines":1,"text":"Party Time!","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:tuyet_voi_uong_nao","source":"remote","caption":{"background":{"colors":["#F0C58E","#F5D9A9","#EBC6B8"]},"icon":{"data":"🥂","type":"emoji"},"max_lines":1,"text":"tuyệt vời, uống nào!","text_color":"#65462D","type":"static_content"}},{"overlay_id":"caption:shopping_time","source":"remote","caption":{"background":{"colors":["#B3E5FC","#FFFFFF"]},"icon":{"data":"🛍️","type":"emoji"},"max_lines":1,"text":"Shopping Time!","localized_text":{"en":"Shopping Time!","vn":"Giờ mua sắm!"},"text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:cinema_time","source":"remote","caption":{"background":{"colors":["#1A237E","#455A64"]},"icon":{"data":"🎬","type":"emoji"},"max_lines":1,"text":"Cinema Time!","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:tuyet_doi_dien_anh","source":"remote","caption":{"background":{"colors":["#455A64","#263238"]},"icon":{"data":"📷","type":"emoji"},"max_lines":1,"text":"Tuyệt đối điện ảnh","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:qua_la_dien_anh","source":"remote","caption":{"background":{"colors":["#26A69A","#00897B"]},"icon":{"data":"📷","type":"emoji"},"max_lines":1,"text":"Quá là điện ảnh","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:locket_time","source":"remote","caption":{"background":{"colors":["#ECEFF1","#B3E5FC"]},"icon":{"data":"📷","type":"emoji"},"max_lines":1,"text":"Locket Time!","text_color":"#000000E6","type":"static_content"}},{"overlay_id":"caption:ootd","source":"remote","caption":{"background":{"colors":["#FFFFFF","#DBDBDB"]},"icon":{"data":"🕶","type":"emoji"},"max_lines":1,"text":"OOTD","text_color":"#101010E6","type":"static_content"}},{"overlay_id":"caption:chilling_time","source":"remote","caption":{"background":{"colors":["#E1BEE7","#F8BBD0"]},"icon":{"data":"🌴","type":"emoji"},"max_lines":1,"text":"Chilling Time!","localized_text":{"en":"Chilling Time!","vn":"Giờ thư giãn!"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:graduation_day","source":"remote","caption":{"background":{"colors":["#1A237E","#283593"]},"icon":{"data":"🎓","type":"emoji"},"max_lines":1,"text":"Happy Graduation Day!","localized_text":{"en":"Happy Graduation Day!","vn":"Chúc mừng tốt nghiệp!"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:hoi_chieu_troi_mua","source":"remote","caption":{"background":{"colors":["#546E7A","#263238"]},"icon":{"data":"🌧️","type":"emoji"},"max_lines":1,"text":"Hồi chiều trời mưa...","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:rainy_day","source":"remote","caption":{"background":{"colors":["#6D4C41","#8D6E63","#BCAAA4"]},"icon":{"data":"☕","type":"emoji"},"max_lines":1,"text":"Rainy Day ☕🌧️","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:cam_lanh","source":"remote","caption":{"background":{"colors":["#2193B0","#6DD5ED"]},"icon":{"data":"🤧","type":"emoji"},"max_lines":1,"text":"Cảm lạnh","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:bau_troi_da_ly_huong","source":"remote","caption":{"background":{"colors":["#B8A1D9","#D8C6E8","#A9B8E8"]},"icon":{"data":"🌌","type":"emoji"},"max_lines":1,"text":"nhìn bầu trời màu dạ lý hương","text_color":"#FFFFFF","type":"static_content"}},{"overlay_id":"caption:night_vibes","source":"remote","caption":{"background":{"colors":["#B993D6","#8CA6DB","#C9B1FF"]},"icon":{"data":"🪐","type":"emoji"},"max_lines":1,"text":"Night Vibes 🌌","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:2am_thoughts","source":"remote","caption":{"background":{"colors":["#0F2027","#203A43","#2C5364"]},"icon":{"data":"💭","type":"emoji"},"max_lines":1,"text":"2:00 AM Thoughts 🌙","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:goodnight","source":"remote","daily_start_hour":19.5,"daily_end_hour":24,"caption":{"background":{"colors":["#370C6F","#575CD4"]},"icon":{"data":"🌙","type":"emoji"},"max_lines":1,"text":"Goodnight","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:ngu_ngon","source":"remote","caption":{"background":{"colors":["#3F51B5","#1A237E"]},"icon":{"data":"🌙","type":"emoji"},"max_lines":1,"text":"Ngủ ngon","text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:sweet_dream","source":"remote","caption":{"background":{"colors":["#A1C4FD","#C2E9FB","#E0F7FA"]},"icon":{"data":"☁️","type":"emoji"},"max_lines":1,"text":"Sweet Dream 🧊","text_color":"#1A237EE6","type":"static_content"}},{"overlay_id":"caption:nhiem_vu_di_ngu","source":"remote","caption":{"background":{"colors":["#AEBDE0","#C8D0EA","#DCD1E9"]},"icon":{"data":"🫡","type":"emoji"},"max_lines":1,"text":"nhiệm vụ hệ thống: đi ngủ","text_color":"#3F4B6A","type":"static_content"}}]},{"section":"💬 Quote & STT","items":[{"overlay_id":"caption:quote_01","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200"]},"icon":{"data":"☀️","type":"emoji"},"max_lines":1,"text":"Yêu đời trước, yêu người sau","localized_text":{"en":"Yêu đời trước, yêu người sau","vn":"Yêu đời trước, yêu người sau"},"text_color":"#4A2C00","type":"static_content"}},{"overlay_id":"caption:quote_02","source":"remote","caption":{"background":{"colors":["#A8E6CF","#DCEDC1"]},"icon":{"data":"🐢","type":"emoji"},"max_lines":1,"text":"Chậm một chút cũng không sao","localized_text":{"en":"Chậm một chút cũng không sao","vn":"Chậm một chút cũng không sao"},"text_color":"#1B4332","type":"static_content"}},{"overlay_id":"caption:quote_03","source":"remote","caption":{"background":{"colors":["#A8E6CF","#DCEDC1"]},"icon":{"data":"🌱","type":"emoji"},"max_lines":1,"text":"Đừng vội, mọi thứ rồi sẽ ổn","localized_text":{"en":"Đừng vội, mọi thứ rồi sẽ ổn","vn":"Đừng vội, mọi thứ rồi sẽ ổn"},"text_color":"#1B4332","type":"static_content"}},{"overlay_id":"caption:quote_04","source":"remote","caption":{"background":{"colors":["#BF953F","#FCF6BA"]},"icon":{"data":"✨","type":"emoji"},"max_lines":1,"text":"Hôm nay sống, hôm nay vui","localized_text":{"en":"Hôm nay sống, hôm nay vui","vn":"Hôm nay sống, hôm nay vui"},"text_color":"#5B3A00","type":"static_content"}},{"overlay_id":"caption:quote_05","source":"remote","caption":{"background":{"colors":["#6DD5ED","#2193B0"]},"icon":{"data":"🕊️","type":"emoji"},"max_lines":1,"text":"Bình yên bắt đầu từ chính mình","localized_text":{"en":"Bình yên bắt đầu từ chính mình","vn":"Bình yên bắt đầu từ chính mình"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_06","source":"remote","caption":{"background":{"colors":["#FFD3A5","#FD6585"]},"icon":{"data":"🫶","type":"emoji"},"max_lines":1,"text":"Cứ là chính mình thôi","localized_text":{"en":"Cứ là chính mình thôi","vn":"Cứ là chính mình thôi"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_07","source":"remote","caption":{"background":{"colors":["#C3B1E1","#8E7CC3"]},"icon":{"data":"🌼","type":"emoji"},"max_lines":1,"text":"Không ai định nghĩa được bạn","localized_text":{"en":"Không ai định nghĩa được bạn","vn":"Không ai định nghĩa được bạn"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_08","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"☕","type":"emoji"},"max_lines":1,"text":"Nghỉ một chút rồi đi tiếp","localized_text":{"en":"Nghỉ một chút rồi đi tiếp","vn":"Nghỉ một chút rồi đi tiếp"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_09","source":"remote","caption":{"background":{"colors":["#134E5E","#71B280"]},"icon":{"data":"🍀","type":"emoji"},"max_lines":1,"text":"Thành công là biết đủ","localized_text":{"en":"Thành công là biết đủ","vn":"Thành công là biết đủ"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_10","source":"remote","caption":{"background":{"colors":["#134E5E","#71B280"]},"icon":{"data":"🐌","type":"emoji"},"max_lines":1,"text":"Đi chậm mà chắc","localized_text":{"en":"Đi chậm mà chắc","vn":"Đi chậm mà chắc"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_11","source":"remote","caption":{"background":{"colors":["#2F80ED","#56CCF2"]},"icon":{"data":"🚀","type":"emoji"},"max_lines":1,"text":"Nỗ lực hôm nay, tự do ngày mai","localized_text":{"en":"Nỗ lực hôm nay, tự do ngày mai","vn":"Nỗ lực hôm nay, tự do ngày mai"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_12","source":"remote","caption":{"background":{"colors":["#232526","#414345"]},"icon":{"data":"🌟","type":"emoji"},"max_lines":1,"text":"Ước mơ cần người bắt đầu","localized_text":{"en":"Ước mơ cần người bắt đầu","vn":"Ước mơ cần người bắt đầu"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_13","source":"remote","caption":{"background":{"colors":["#232526","#414345"]},"icon":{"data":"🌙","type":"emoji"},"max_lines":1,"text":"Một mình cũng là một cách vui","localized_text":{"en":"Một mình cũng là một cách vui","vn":"Một mình cũng là một cách vui"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_14","source":"remote","caption":{"background":{"colors":["#0F2027","#203A43","#2C5364"]},"icon":{"data":"🌌","type":"emoji"},"max_lines":1,"text":"Cô đơn nhưng không cô độc","localized_text":{"en":"Cô đơn nhưng không cô độc","vn":"Cô đơn nhưng không cô độc"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_15","source":"remote","caption":{"background":{"colors":["#3E2723","#795548"]},"icon":{"data":"💤","type":"emoji"},"max_lines":1,"text":"Trái tim cần được nghỉ ngơi","localized_text":{"en":"Trái tim cần được nghỉ ngơi","vn":"Trái tim cần được nghỉ ngơi"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_16","source":"remote","caption":{"background":{"colors":["#6DD5ED","#2193B0"]},"icon":{"data":"🧘","type":"emoji"},"max_lines":1,"text":"Hít thở sâu, thả lỏng vai","localized_text":{"en":"Hít thở sâu, thả lỏng vai","vn":"Hít thở sâu, thả lỏng vai"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_17","source":"remote","caption":{"background":{"colors":["#FFD3A5","#FD6585"]},"icon":{"data":"🌈","type":"emoji"},"max_lines":1,"text":"Mọi chuyện rồi sẽ qua","localized_text":{"en":"Mọi chuyện rồi sẽ qua","vn":"Mọi chuyện rồi sẽ qua"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_18","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"🥲","type":"emoji"},"max_lines":1,"text":"Khóc xong rồi mỉm cười","localized_text":{"en":"Khóc xong rồi mỉm cười","vn":"Khóc xong rồi mỉm cười"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_19","source":"remote","caption":{"background":{"colors":["#3E2723","#795548"]},"icon":{"data":"📖","type":"emoji"},"max_lines":1,"text":"Vết thương cũng là một câu chuyện","localized_text":{"en":"Vết thương cũng là một câu chuyện","vn":"Vết thương cũng là một câu chuyện"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_20","source":"remote","caption":{"background":{"colors":["#2F80ED","#56CCF2"]},"icon":{"data":"🌊","type":"emoji"},"max_lines":1,"text":"Mạnh mẽ không phải là không khóc","localized_text":{"en":"Mạnh mẽ không phải là không khóc","vn":"Mạnh mẽ không phải là không khóc"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_21","source":"remote","caption":{"background":{"colors":["#BF953F","#FCF6BA"]},"icon":{"data":"😌","type":"emoji"},"max_lines":1,"text":"Tôi chọn vui vẻ hôm nay","localized_text":{"en":"Tôi chọn vui vẻ hôm nay","vn":"Tôi chọn vui vẻ hôm nay"},"text_color":"#5B3A00","type":"static_content"}},{"overlay_id":"caption:quote_22","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200"]},"icon":{"data":"🍋","type":"emoji"},"max_lines":1,"text":"Niềm vui nhỏ, hạnh phúc lớn","localized_text":{"en":"Niềm vui nhỏ, hạnh phúc lớn","vn":"Niềm vui nhỏ, hạnh phúc lớn"},"text_color":"#4A2C00","type":"static_content"}},{"overlay_id":"caption:quote_23","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"🙏","type":"emoji"},"max_lines":1,"text":"Biết ơn điều nhỏ bé","localized_text":{"en":"Biết ơn điều nhỏ bé","vn":"Biết ơn điều nhỏ bé"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_24","source":"remote","caption":{"background":{"colors":["#FF9A8B","#FF6A88","#FF99AC"]},"icon":{"data":"🧳","type":"emoji"},"max_lines":1,"text":"Đời là những chuyến đi","localized_text":{"en":"Đời là những chuyến đi","vn":"Đời là những chuyến đi"},"text_color":"#5A0F2A","type":"static_content"}},{"overlay_id":"caption:quote_25","source":"remote","caption":{"background":{"colors":["#FF9A8B","#FF6A88","#FF99AC"]},"icon":{"data":"🛤️","type":"emoji"},"max_lines":1,"text":"Đi đâu cũng được, miễn là đi","localized_text":{"en":"Đi đâu cũng được, miễn là đi","vn":"Đi đâu cũng được, miễn là đi"},"text_color":"#5A0F2A","type":"static_content"}},{"overlay_id":"caption:quote_26","source":"remote","caption":{"background":{"colors":["#FFB88C","#FF7E5F"]},"icon":{"data":"☀️","type":"emoji"},"max_lines":1,"text":"Nắng lên rồi, ra ngoài thôi","localized_text":{"en":"Nắng lên rồi, ra ngoài thôi","vn":"Nắng lên rồi, ra ngoài thôi"},"text_color":"#5B1A00","type":"static_content"}},{"overlay_id":"caption:quote_27","source":"remote","caption":{"background":{"colors":["#6DD5ED","#2193B0"]},"icon":{"data":"🌧️","type":"emoji"},"max_lines":1,"text":"Mưa rồi cũng tạnh","localized_text":{"en":"Mưa rồi cũng tạnh","vn":"Mưa rồi cũng tạnh"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_28","source":"remote","caption":{"background":{"colors":["#A8E6CF","#DCEDC1"]},"icon":{"data":"🍃","type":"emoji"},"max_lines":1,"text":"Gió mát, lòng nhẹ","localized_text":{"en":"Gió mát, lòng nhẹ","vn":"Gió mát, lòng nhẹ"},"text_color":"#1B4332","type":"static_content"}},{"overlay_id":"caption:quote_29","source":"remote","caption":{"background":{"colors":["#3E2723","#795548"]},"icon":{"data":"🎓","type":"emoji"},"max_lines":1,"text":"Người ta gọi đó là trưởng thành","localized_text":{"en":"Người ta gọi đó là trưởng thành","vn":"Người ta gọi đó là trưởng thành"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_30","source":"remote","caption":{"background":{"colors":["#FFD3A5","#FD6585"]},"icon":{"data":"🧸","type":"emoji"},"max_lines":1,"text":"Lớn rồi, đừng buồn chuyện nhỏ","localized_text":{"en":"Lớn rồi, đừng buồn chuyện nhỏ","vn":"Lớn rồi, đừng buồn chuyện nhỏ"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_31","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"💗","type":"emoji"},"max_lines":1,"text":"Yêu người, nhưng đừng quên mình","localized_text":{"en":"Yêu người, nhưng đừng quên mình","vn":"Yêu người, nhưng đừng quên mình"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_32","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"🤍","type":"emoji"},"max_lines":1,"text":"Thương mình một chút trước","localized_text":{"en":"Thương mình một chút trước","vn":"Thương mình một chút trước"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_33","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"🌸","type":"emoji"},"max_lines":1,"text":"Có những người đến để dạy ta","localized_text":{"en":"Có những người đến để dạy ta","vn":"Có những người đến để dạy ta"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_34","source":"remote","caption":{"background":{"colors":["#C3B1E1","#8E7CC3"]},"icon":{"data":"💫","type":"emoji"},"max_lines":1,"text":"Rồi sẽ có người xứng đáng","localized_text":{"en":"Rồi sẽ có người xứng đáng","vn":"Rồi sẽ có người xứng đáng"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_35","source":"remote","caption":{"background":{"colors":["#FFB88C","#FF7E5F"]},"icon":{"data":"⏳","type":"emoji"},"max_lines":1,"text":"Tình yêu không vội được","localized_text":{"en":"Tình yêu không vội được","vn":"Tình yêu không vội được"},"text_color":"#5B1A00","type":"static_content"}},{"overlay_id":"caption:quote_36","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"💞","type":"emoji"},"max_lines":1,"text":"Đúng người, đúng thời điểm","localized_text":{"en":"Đúng người, đúng thời điểm","vn":"Đúng người, đúng thời điểm"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_37","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"🏠","type":"emoji"},"max_lines":1,"text":"Nhớ nhà, nhớ mẹ","localized_text":{"en":"Nhớ nhà, nhớ mẹ","vn":"Nhớ nhà, nhớ mẹ"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_38","source":"remote","caption":{"background":{"colors":["#3E2723","#795548"]},"icon":{"data":"🕯️","type":"emoji"},"max_lines":1,"text":"Gia đình là chốn về","localized_text":{"en":"Gia đình là chốn về","vn":"Gia đình là chốn về"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_39","source":"remote","caption":{"background":{"colors":["#A8E6CF","#DCEDC1"]},"icon":{"data":"🫂","type":"emoji"},"max_lines":1,"text":"Bạn thân là liều thuốc","localized_text":{"en":"Bạn thân là liều thuốc","vn":"Bạn thân là liều thuốc"},"text_color":"#1B4332","type":"static_content"}},{"overlay_id":"caption:quote_40","source":"remote","caption":{"background":{"colors":["#BF953F","#FCF6BA"]},"icon":{"data":"😄","type":"emoji"},"max_lines":1,"text":"Cười lên, đời ngắn lắm","localized_text":{"en":"Cười lên, đời ngắn lắm","vn":"Cười lên, đời ngắn lắm"},"text_color":"#5B3A00","type":"static_content"}},{"overlay_id":"caption:quote_41","source":"remote","caption":{"background":{"colors":["#BF953F","#FCF6BA"]},"icon":{"data":"💸","type":"emoji"},"max_lines":1,"text":"Tiền hết thì kiếm, vui mất khó tìm","localized_text":{"en":"Tiền hết thì kiếm, vui mất khó tìm","vn":"Tiền hết thì kiếm, vui mất khó tìm"},"text_color":"#5B3A00","type":"static_content"}},{"overlay_id":"caption:quote_42","source":"remote","caption":{"background":{"colors":["#232526","#414345"]},"icon":{"data":"⏰","type":"emoji"},"max_lines":1,"text":"Làm việc đi, deadline không đợi","localized_text":{"en":"Làm việc đi, deadline không đợi","vn":"Làm việc đi, deadline không đợi"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_43","source":"remote","caption":{"background":{"colors":["#2F80ED","#56CCF2"]},"icon":{"data":"💻","type":"emoji"},"max_lines":1,"text":"Deadline là bạn thân","localized_text":{"en":"Deadline là bạn thân","vn":"Deadline là bạn thân"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_44","source":"remote","caption":{"background":{"colors":["#232526","#414345"]},"icon":{"data":"🔋","type":"emoji"},"max_lines":1,"text":"Hết pin thì sạc, hết tiền thì thôi","localized_text":{"en":"Hết pin thì sạc, hết tiền thì thôi","vn":"Hết pin thì sạc, hết tiền thì thôi"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_45","source":"remote","caption":{"background":{"colors":["#FFB88C","#FF7E5F"]},"icon":{"data":"🍜","type":"emoji"},"max_lines":1,"text":"Ăn trước rồi tính sau","localized_text":{"en":"Ăn trước rồi tính sau","vn":"Ăn trước rồi tính sau"},"text_color":"#5B1A00","type":"static_content"}},{"overlay_id":"caption:quote_46","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"🧋","type":"emoji"},"max_lines":1,"text":"Trà sữa chữa lành tâm hồn","localized_text":{"en":"Trà sữa chữa lành tâm hồn","vn":"Trà sữa chữa lành tâm hồn"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_47","source":"remote","caption":{"background":{"colors":["#C3B1E1","#8E7CC3"]},"icon":{"data":"🛌","type":"emoji"},"max_lines":1,"text":"Cuối tuần là để ngủ","localized_text":{"en":"Cuối tuần là để ngủ","vn":"Cuối tuần là để ngủ"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_48","source":"remote","caption":{"background":{"colors":["#0F2027","#203A43","#2C5364"]},"icon":{"data":"😴","type":"emoji"},"max_lines":1,"text":"Ngủ đủ giấc là một thành tựu","localized_text":{"en":"Ngủ đủ giấc là một thành tựu","vn":"Ngủ đủ giấc là một thành tựu"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_49","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"⏰","type":"emoji"},"max_lines":1,"text":"Sáng dậy được đã là giỏi","localized_text":{"en":"Sáng dậy được đã là giỏi","vn":"Sáng dậy được đã là giỏi"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_50","source":"remote","caption":{"background":{"colors":["#FFB88C","#FF7E5F"]},"icon":{"data":"🍚","type":"emoji"},"max_lines":1,"text":"Hôm nay ăn gì cũng ngon","localized_text":{"en":"Hôm nay ăn gì cũng ngon","vn":"Hôm nay ăn gì cũng ngon"},"text_color":"#5B1A00","type":"static_content"}},{"overlay_id":"caption:quote_51","source":"remote","caption":{"background":{"colors":["#232526","#414345"]},"icon":{"data":"🌙","type":"emoji"},"max_lines":1,"text":"Ngủ sớm là yêu thương bản thân","localized_text":{"en":"Ngủ sớm là yêu thương bản thân","vn":"Ngủ sớm là yêu thương bản thân"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_52","source":"remote","caption":{"background":{"colors":["#6DD5ED","#2193B0"]},"icon":{"data":"🧠","type":"emoji"},"max_lines":1,"text":"Suy nghĩ tích cực, đời tích cực","localized_text":{"en":"Suy nghĩ tích cực, đời tích cực","vn":"Suy nghĩ tích cực, đời tích cực"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_53","source":"remote","caption":{"background":{"colors":["#BF953F","#FCF6BA"]},"icon":{"data":"⚡","type":"emoji"},"max_lines":1,"text":"Năng lượng tốt lan toả","localized_text":{"en":"Năng lượng tốt lan toả","vn":"Năng lượng tốt lan toả"},"text_color":"#5B3A00","type":"static_content"}},{"overlay_id":"caption:quote_54","source":"remote","caption":{"background":{"colors":["#FF9A8B","#FF6A88","#FF99AC"]},"icon":{"data":"🔥","type":"emoji"},"max_lines":1,"text":"Đừng so sánh, cứ toả sáng","localized_text":{"en":"Đừng so sánh, cứ toả sáng","vn":"Đừng so sánh, cứ toả sáng"},"text_color":"#5A0F2A","type":"static_content"}},{"overlay_id":"caption:quote_55","source":"remote","caption":{"background":{"colors":["#C3B1E1","#8E7CC3"]},"icon":{"data":"🎨","type":"emoji"},"max_lines":1,"text":"Không ai giống ai","localized_text":{"en":"Không ai giống ai","vn":"Không ai giống ai"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_56","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200"]},"icon":{"data":"🌻","type":"emoji"},"max_lines":1,"text":"Hạnh phúc không ở đâu xa","localized_text":{"en":"Hạnh phúc không ở đâu xa","vn":"Hạnh phúc không ở đâu xa"},"text_color":"#4A2C00","type":"static_content"}},{"overlay_id":"caption:quote_57","source":"remote","caption":{"background":{"colors":["#A8E6CF","#DCEDC1"]},"icon":{"data":"📈","type":"emoji"},"max_lines":1,"text":"Hôm nay tốt hơn hôm qua là đủ","localized_text":{"en":"Hôm nay tốt hơn hôm qua là đủ","vn":"Hôm nay tốt hơn hôm qua là đủ"},"text_color":"#1B4332","type":"static_content"}},{"overlay_id":"caption:quote_58","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"🌷","type":"emoji"},"max_lines":1,"text":"Tôi đang học cách yêu chính mình","localized_text":{"en":"Tôi đang học cách yêu chính mình","vn":"Tôi đang học cách yêu chính mình"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_59","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"📸","type":"emoji"},"max_lines":1,"text":"Vụn vặt cũng là kỷ niệm","localized_text":{"en":"Vụn vặt cũng là kỷ niệm","vn":"Vụn vặt cũng là kỷ niệm"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_60","source":"remote","caption":{"background":{"colors":["#FFD3A5","#FD6585"]},"icon":{"data":"⏳","type":"emoji"},"max_lines":1,"text":"Giữ lấy khoảnh khắc này","localized_text":{"en":"Giữ lấy khoảnh khắc này","vn":"Giữ lấy khoảnh khắc này"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_61","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200"]},"icon":{"data":"☀️","type":"emoji"},"max_lines":1,"text":"Make today count","localized_text":{"en":"Make today count","vn":"Make today count"},"text_color":"#4A2C00","type":"static_content"}},{"overlay_id":"caption:quote_62","source":"remote","caption":{"background":{"colors":["#A8E6CF","#DCEDC1"]},"icon":{"data":"🌿","type":"emoji"},"max_lines":1,"text":"Slow down and breathe","localized_text":{"en":"Slow down and breathe","vn":"Slow down and breathe"},"text_color":"#1B4332","type":"static_content"}},{"overlay_id":"caption:quote_63","source":"remote","caption":{"background":{"colors":["#FFF6E5","#FFD9A0"]},"icon":{"data":"🤍","type":"emoji"},"max_lines":1,"text":"You are enough","localized_text":{"en":"You are enough","vn":"You are enough"},"text_color":"#5B3A1E","type":"static_content"}},{"overlay_id":"caption:quote_64","source":"remote","caption":{"background":{"colors":["#BF953F","#FCF6BA"]},"icon":{"data":"✨","type":"emoji"},"max_lines":1,"text":"Good vibes only","localized_text":{"en":"Good vibes only","vn":"Good vibes only"},"text_color":"#5B3A00","type":"static_content"}},{"overlay_id":"caption:quote_65","source":"remote","caption":{"background":{"colors":["#C3B1E1","#8E7CC3"]},"icon":{"data":"🌼","type":"emoji"},"max_lines":1,"text":"Little things matter","localized_text":{"en":"Little things matter","vn":"Little things matter"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_66","source":"remote","caption":{"background":{"colors":["#F8BBD0","#F48FB1"]},"icon":{"data":"🌸","type":"emoji"},"max_lines":1,"text":"Stay soft, stay strong","localized_text":{"en":"Stay soft, stay strong","vn":"Stay soft, stay strong"},"text_color":"#5A1E33","type":"static_content"}},{"overlay_id":"caption:quote_67","source":"remote","caption":{"background":{"colors":["#F7971E","#FFD200"]},"icon":{"data":"🍋","type":"emoji"},"max_lines":1,"text":"Enjoy the little things","localized_text":{"en":"Enjoy the little things","vn":"Enjoy the little things"},"text_color":"#4A2C00","type":"static_content"}},{"overlay_id":"caption:quote_68","source":"remote","caption":{"background":{"colors":["#FFD3A5","#FD6585"]},"icon":{"data":"💗","type":"emoji"},"max_lines":1,"text":"Be kind to yourself","localized_text":{"en":"Be kind to yourself","vn":"Be kind to yourself"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_69","source":"remote","caption":{"background":{"colors":["#6DD5ED","#2193B0"]},"icon":{"data":"📍","type":"emoji"},"max_lines":1,"text":"Here and now","localized_text":{"en":"Here and now","vn":"Here and now"},"text_color":"#FFFFFFE6","type":"static_content"}},{"overlay_id":"caption:quote_70","source":"remote","caption":{"background":{"colors":["#134E5E","#71B280"]},"icon":{"data":"🌱","type":"emoji"},"max_lines":1,"text":"Dream big, start small","localized_text":{"en":"Dream big, start small","vn":"Dream big, start small"},"text_color":"#FFFFFFE6","type":"static_content"}}]}],"widget":{"default":"royal_gold","placement":"below","frames":{"royal_gold":{"uid":"royal_gold_2026","asset":"widget/frame_royal_gold.png"},"kitty_shin":{"uid":"kitty_shin_2026","asset":"widget/frame_kitty_shinchan.png"},"lowg":{"uid":"lowg_l2k_2026","asset":"widget/frame_lowg_l2k.png"},"citopia":{"uid":"citopia_y2k_2026","asset":"widget/frame_citopia_y2k.png"}},"daily":{"0":{"uid":"frame_sun_robot_gamer","asset":"widget/daily/frame-sun-640.png"},"1":{"uid":"frame_mon_galaxy_cat","asset":"widget/daily/frame-mon-640.png"},"2":{"uid":"frame_tue_mecha_dragon","asset":"widget/daily/frame-tue-640.png"},"3":{"uid":"frame_wed_bamboo_rabbit","asset":"widget/daily/frame-wed-640.png"},"4":{"uid":"frame_thu_baby_bear","asset":"widget/daily/frame-thu-640.png"},"5":{"uid":"frame_fri_astro_boy","asset":"widget/daily/frame-fri-640.png"},"6":{"uid":"frame_sat_shin_chan","asset":"widget/daily/Shin-chan-1.png"}},"popup":{"title":"Đã kích hoạt Locket Gold ✨","body":"Video 60s • Photobooth • Khung viền • Caption VIP","asset":"widget/locket_gold.jpg"}}};

/* =========================================================================
 * Firebase Remote Config — bộ điều khiển tính năng của Locket.
 *
 * Endpoint: POST firebaseremoteconfig.googleapis.com/v1/projects/locket-4252a/*
 * Body: { state, templateVersion, entries: { key: "string" } }  — JSON phẳng,
 * KHÔNG chữ ký. Đây là nơi duy nhất mở được Gold + video dài + photobooth +
 * catalog filter mà app thật sự đọc.
 *
 * Nguyên tắc an toàn: chỉ ghi thêm/ghi đè key của mình. Không xoá key khác.
 * Nếu body không phải JSON hoặc gzip -> trả nguyên body, không làm hỏng app.
 * ========================================================================= */

/**
 * camera_filter_config — dựng theo đúng snapshot mà app Locket hiện tại đọc:
 *
 *   - app đọc camelCase: showFilterButton, createLookButtonEnabled,
 *     allowsCustomFilters, referenceImageAttachmentEnabled, sheetEnabled,
 *     openSheetImmediately, pickerFilters, filterGroups, sheetFilters,
 *     remoteFilters, filters;
 *   - vẫn ghi thêm snake_case (show_filter_button, picker_filters, sheet_filters…)
 *     cho bản app cũ;
 *   - 3 nhóm khung của mình + 6 nhóm filter chuẩn của Locket (id app đã biết);
 *   - mỗi id khung phải có định nghĩa đầy đủ trong `remoteFilters` (imageUrl,
 *     overlayImageUrl, iconUrl, icon, colors, style "legacy"/type "overlay",
 *     các cờ gold…);
 *   - bộ key "đã mua" giữ lại cho tương thích.
 *
 * Nút filter bên trái do `showFilterButton` / `createLookButtonEnabled` BÊN
 * TRONG object này quyết định, không phải entry top-level cùng tên.
 */
var LG_CATALOG = (LG_DATA.filters && LG_DATA.filters.filters) || [];
var LG_CUSTOM_GROUPS = (LG_DATA.filters && LG_DATA.filters.groups) || [];
var LG_BASE_GROUPS = (LG_DATA.filters && LG_DATA.filters.locketPicker && LG_DATA.filters.locketPicker.groups) || [];

function lgGroupTitle(t) {
    t = t || {};
    var en = t.en || '';
    return { en: en, vi: t.vi || t.vn || en, vn: t.vn || t.vi || en };
}

function lgGroupOfFilter(id) {
    for (var i = 0; i < LG_CUSTOM_GROUPS.length; i++) {
        var ids = LG_CUSTOM_GROUPS[i].filterIds || [];
        for (var j = 0; j < ids.length; j++) {
            if (ids[j] === id) return LG_CUSTOM_GROUPS[i];
        }
    }
    return null;
}

/* Một nhóm filter — đủ cả camelCase + snake_case như snapshot đang chạy. */
function lgMakeGroup(id, title, ids) {
    return {
        id: id,
        title: lgGroupTitle(title),
        name: (title && title.en) || '',
        filterIds: ids.slice(),
        filter_ids: ids.slice(),
        requires_gold: false,
        requiresGold: false,
        is_gold: false,
        isGold: false,
        unlocked: true,
        is_unlocked: true,
        isUnlocked: true,
        free: true
    };
}

/* Nhóm khung của mình. */
function lgBuildCustomGroups() {
    var out = [];
    for (var i = 0; i < LG_CUSTOM_GROUPS.length; i++) {
        var g = LG_CUSTOM_GROUPS[i];
        out.push(lgMakeGroup(g.id || ('group_frame_' + i), g.title, (g.filterIds || []).slice()));
    }
    return out;
}

/*
 * 6 nhóm filter CHUẨN của Locket (Goofy / Looks / Celebrate / Cute /
 * Costumes / Holidays). id app đã biết sẵn nên KHÔNG cần định nghĩa trong
 * remoteFilters — giống bản Gold đang chạy.
 */
function lgBuildBaseGroups() {
    var out = [];
    for (var i = 0; i < LG_BASE_GROUPS.length; i++) {
        var g = LG_BASE_GROUPS[i];
        var ids = (g.filter_ids || g.filterIds || []).slice();
        out.push(lgMakeGroup(g.id || ('group_std_' + i), g.title, ids));
    }
    return out;
}

/*
 * Định nghĩa từng khung của mình. Kiểu entry lấy theo snapshot Gold đang chạy:
 * khung PNG là filter "overlay"/"legacy". TUYỆT ĐỐI
 * không đặt `title` dạng object trong entry — app decode `title` là String,
 * object sẽ làm hỏng cả bảng chọn (đây là lỗi của bản trước).
 */
function lgBuildRemoteFilters() {
    var out = [];
    for (var i = 0; i < LG_CATALOG.length; i++) {
        var f = LG_CATALOG[i];
        var img = lgAssetUrl(f.asset);
        var ico = lgAssetUrl('icons/' + f.id + '.png');
        var color = f.color || '#FFD700';
        var group = lgGroupOfFilter(f.id);
        var isPb = /^pb_/.test(f.id) || (group && /photobooth/i.test(String(group.id)));
        out.push({
            uid: f.id,
            id: f.id,
            name: f.name || f.id,
            title: f.name || f.id,
            category: 'Photobooth',
            prompt: f.id,
            style: 'legacy',
            type: 'overlay',
            filterType: 'overlay',
            filter_type: 'overlay',
            filter_style: 'legacy',
            is_overlay: true,
            overlay: true,
            enabled: true,
            imageUrl: img,
            iconUrl: ico,
            overlayImageUrl: img,
            overlayImageURL: img,
            tintColor: color,
            colors: [color, color],
            captureButtonColors: [color, color],
            icon: {
                url: ico,
                iconUrl: ico,
                remoteImage: ico,
                sfSymbol: 'camera.viewfinder',
                symbol: 'camera.viewfinder',
                emoji: isPb ? '📸' : (f.emoji || '✨')
            },
            productUrl: '',
            textColor: '#FFFFFF',
            referenceImages: [],
            scale: 100,
            offset_x: 0,
            offset_y: 0,
            badge: 'NEW',
            is_ai: false,
            is_photobooth: false,
            photobooth_template_id: null,
            requires_gold: false,
            requiresGold: false,
            is_gold: false,
            isGold: false,
            unlocked: true,
            is_unlocked: true,
            isUnlocked: true,
            free: true,
            allowsTryFilter: true,
            allows_try_filter: true,
            tryButtonEnabled: true,
            try_button_enabled: true
        });
    }
    return out;
}

function lgBuildCameraConfig() {
    var custom = lgBuildCustomGroups();
    var base = lgBuildBaseGroups();
    var groups = custom.concat(base);
    var remote = lgBuildRemoteFilters();
    var picker = [];
    var i, j;

    /* Khung của mình đứng trước, rồi tới filter chuẩn của Locket. */
    for (i = 0; i < groups.length; i++) {
        var ids = groups[i].filterIds || [];
        for (j = 0; j < ids.length; j++) {
            if (picker.indexOf(ids[j]) < 0) picker.push(ids[j]);
        }
    }

    return {
        /* camelCase — app mới đọc bộ này */
        showFilterButton: true,
        createLookButtonEnabled: true,
        allowsCustomFilters: true,
        referenceImageAttachmentEnabled: true,
        sheetEnabled: true,
        openSheetImmediately: false,
        pickerFilters: picker.slice(),
        filterGroups: groups,
        sheetFilters: groups,
        remoteFilters: remote,
        filters: remote,

        /* snake_case — app cũ / đa số module đang chạy */
        show_filter_button: true,
        create_look_button_enabled: true,
        allows_custom_filters: true,
        reference_image_attachment_enabled: true,
        sheet_enabled: true,
        open_sheet_immediately: false,
        picker_filters: picker.slice(),
        filter_groups: groups,
        sheet_filters: groups,
        remote_filters: remote,

        /* bộ key "đã mua" */
        can_use_all_filters: true,
        all_filters_free: true,
        is_subscriber: true,
        allow_saving_all: true,
        free_filters: ['all'],
        holiday_filters_enabled: true,
        holiday_filters_free: true,

        /* cờ ở cấp object (một số bản app đọc ở đây) */
        requires_gold: false,
        requiresGold: false,
        is_gold: false,
        isGold: false,
        unlocked: true,
        is_unlocked: true,
        isUnlocked: true,
        free: true
    };
}

/** Widget frame đang chọn: royal_gold | kitty_shin | lowg | citopia | daily | random */
function lgActiveWidgetFrame() {
    var w = LG_DATA.widget || {};
    var choice = LG_OPTIONS.widgetFrame || w.default || 'royal_gold';

    if (choice === 'daily') {
        var now = new Date();
        var vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
        var day = (w.daily || {})[String(vn.getUTCDay())];
        if (!day) return null;
        return {
            uid: day.uid + '_' + vn.getUTCFullYear() + '_' + (vn.getUTCMonth() + 1) + '_' + vn.getUTCDate(),
            url: lgAssetUrl(day.asset),
            placement: w.placement || 'below'
        };
    }

    if (choice === 'random') {
        var keys = [];
        for (var k in (w.frames || {})) {
            if (Object.prototype.hasOwnProperty.call(w.frames, k)) keys.push(k);
        }
        if (!keys.length) return null;
        var picked = w.frames[keys[Math.floor(Math.random() * keys.length)]];
        return { uid: picked.uid, url: lgAssetUrl(picked.asset), placement: w.placement || 'below' };
    }

    var frame = (w.frames || {})[choice];
    if (!frame) return null;
    return { uid: frame.uid, url: lgAssetUrl(frame.asset), placement: w.placement || 'below' };
}

function lgBuildWidgetEntry() {
    var f = lgActiveWidgetFrame();
    if (!f) return null;
    return JSON.stringify({
        uid: f.uid,
        url: f.url,
        use_local_time_zone: true,
        placement: f.placement || 'below',
        start_at: '2020-01-01T00:00:00',
        end_at: '2099-12-31T23:59:59'
    });
}

/* --------------------------- Khung đơn / sticker ---------------------------
 * Khung do app gọi generateFilteredImage; module chuyển sang Worker ghép ảnh
 * (xem docs/WORKER.vi.md). Module không tự phát minh key camera_frame_config /
 * photo_frame_event: bản chạy được không có chúng, và chúng gây lệch nhánh render.
 * ------------------------------------------------------------------------ */

function lgBuildPopup() {
    var p = (LG_DATA.widget && LG_DATA.widget.popup) || {};
    return JSON.stringify({
        tag: 'LOCKET GOLD',
        tag_gradient: true,
        tag_style: 'gold_gradient',
        title: p.title || 'Đã kích hoạt Locket Gold ✨',
        feature_set: [{
            title: 'Locket Gold',
            body: p.body || 'Video dài • Photobooth • Khung viền • Caption VIP',
            imageURL: p.asset ? lgAssetUrl(p.asset) : ''
        }],
        primary_button_title: 'Vào dùng ngay',
        campaign: 'locket_gold_welcome_v1',
        start_at: '2020-01-01T00:00:00',
        end_at: '2099-12-31T23:59:59',
        use_local_time_zone: true
    });
}

/**
 * Ghi đè entries. Chỉ gọi khi body đã parse thành công.
 * @returns {object|null} object đã sửa, hoặc null nếu không có entries.
 */
function lgPatchRemoteConfig(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (!obj.entries || typeof obj.entries !== 'object') return null;

    obj.state = 'UPDATE';
    obj.templateVersion = String(lgNow());
    obj.Attention = 'Locket Gold activated';
    obj.vip = true;
    obj.is_gold = true;
    obj.enable_gold = true;

    var entries = obj.entries;
    var flags = LG_DATA.flags || {};
    var k;

    for (k in flags) {
        if (Object.prototype.hasOwnProperty.call(flags, k)) {
            if (typeof flags[k] === 'string') entries[k] = flags[k];
        }
    }

    /*
     * camera_filter_config = snapshot đầy đủ dạng camelCase + snake_case
     * (xem đầu file). Nút filter bên trái do `showFilterButton` /
     * `createLookButtonEnabled` BÊN TRONG object này quyết định — entry
     * top-level cùng tên chỉ là bản sao.
     *
     * `camera_filters` (số nhiều) cũng phải là CÙNG JSON này: flags.json đang
     * ghi "enabled" cho key đó, trong khi bản Gold thật đang chạy dùng nó như
     * config filter. Ghi đè bằng JSON để app nào đọc key này vẫn có catalog.
     *
     * `celebrity_filter_config`: bản trước bọc config vào đây; các module Gold
     * đang chạy đều bỏ trống. Xoá hẳn để app không trộn catalog celebrity với
     * catalog thường.
     */
    var cameraConfig = lgBuildCameraConfig();
    var cameraJson = JSON.stringify(cameraConfig);
    entries.camera_filter_config = cameraJson;
    entries.camera_filters = cameraJson;
    delete entries.celebrity_filter_config;

    /* Cờ filter — ép trực tiếp từng key, không phụ thuộc flags.json. */
    entries.camera_filter_sheet_enabled = 'true';
    entries.camera_filter_picker_enabled = 'true';
    entries.camera_filter_sheet_selection_enabled = 'true';
    entries.sheet_filters_selectable = 'true';
    entries.ai_filters_enabled = 'true';
    entries.ai_camera_filter = 'enabled';
    entries.ai_filter = 'enabled';
    entries.ai_filters = 'enabled';
    entries.camera_ai_filters_enabled = 'true';
    entries.face_filters_enabled = 'true';
    entries.ai_styles_enabled = 'true';
    entries.likeness_creation_enabled = 'true';
    entries.unlocked_filters = 'true';

    /* Photobooth — cả hai kiểu tên (app cũ/mới) + bật chế độ nhiều khung. */
    entries.enable_photo_booth = 'true';
    entries.enable_photobooth = 'true';
    entries.photo_booth_enabled = 'true';
    entries.photobooth_enabled = 'true';
    entries.photobooth_modes_enabled = 'true';

    /* feature_gates: mọi gate = enabled; upsell_features: mọi gate = false. */
    try {
        var gates = lgJson(entries.feature_gates || '{}') || {};
        for (var gk in gates) {
            if (Object.prototype.hasOwnProperty.call(gates, gk)) gates[gk] = 'enabled';
        }
        entries.feature_gates = JSON.stringify(gates);
        var upsell = lgJson(entries.upsell_features || '{}') || {};
        for (var uk in upsell) {
            if (Object.prototype.hasOwnProperty.call(upsell, uk)) upsell[uk] = false;
        }
        entries.upsell_features = JSON.stringify(upsell);
    } catch (e) {}

    /* Tắt mọi paywall/upsell có thể che nút filter. */
    entries.paywall_presentation_config = JSON.stringify({
        uid: 'paywall_disabled',
        onboarding: false,
        after_sent_moment: false,
        on_foreground: false,
        interval: 999999999,
        profile_banner: false
    });

    entries.showFilterButton = 'true';
    entries.show_filter_button = 'true';
    entries.createLookButtonEnabled = 'true';
    entries.create_look_button_enabled = 'true';
    entries.allowsCustomFilters = 'true';
    entries.allows_custom_filters = 'true';
    entries.camera_filter_fetch_cache_max_age_seconds = '0';
    entries.cache_ttl_seconds = '0';
    entries.client_cache_ttl_sec = '0';

    var widget = lgBuildWidgetEntry();
    if (widget) entries.widget_frame_event = widget;

    if (LG_DATA.captions && LG_DATA.captions.length) {
        entries.overlay_items = JSON.stringify(LG_DATA.captions);
    }

    entries.feature_discovery_popup_config = lgBuildPopup();

    return obj;
}

/* =========================================================================
 * RevenueCat — chèn Gold vào subscriber object.
 *
 * Lưu ý kỹ thuật (đừng bỏ qua):
 * RevenueCat dùng Trusted Entitlements (SDK iOS 4.25+): response có chữ ký số.
 * Sửa body -> SDK đánh dấu verification = .failed. Trạng thái này mang tính
 * THÔNG TIN; quyết định cuối cùng là app. Locket hiện không chặn. Vì vậy đây
 * là tầng "phụ" — tầng chính vẫn là Remote Config (03-remoteconfig.js).
 *
 * Nếu một ngày Locket bật kiểm tra chữ ký nghiêm ngặt, hãy đặt
 * LG_OPTIONS.revenueCat = 'off' và bỏ hook RevenueCat trong .conf.
 * ========================================================================= */

var LG_REV_PRODUCTS = [
    'locket_1600_1y',
    'locket_199_1m',
    'com.locket02.premium.yearly',
    'locket.premium.yearly'
];

var LG_REV_ENTITLEMENTS = ['Gold', 'gold', 'pro', 'premium', 'locket_gold'];

function lgRevSubscription() {
    var expire = '9999-01-09T10:10:14Z';
    var purchase = '2024-01-01T00:00:00Z';
    return {
        auto_resume_date: null,
        display_name: 'locket_1600_1y',
        is_sandbox: false,
        ownership_type: 'PURCHASED',
        billing_issues_detected_at: null,
        management_url: 'https://apps.apple.com/account/subscriptions',
        period_type: 'normal',
        price: { amount: 399000.0, currency: 'VND' },
        expires_date: expire,
        grace_period_expires_date: null,
        refunded_at: null,
        unsubscribe_detected_at: null,
        original_purchase_date: '2024-01-01T00:00:00Z',
        purchase_date: purchase,
        store: 'app_store',
        store_transaction_id: '2000001108724193'
    };
}

function lgRevEntitlement() {
    return {
        grace_period_expires_date: null,
        purchase_date: '2024-01-01T00:00:00Z',
        product_identifier: 'locket_1600_1y',
        expires_date: '9999-01-09T10:10:14Z'
    };
}

/** true nếu URL là endpoint trả về subscriber object. */
function lgRevIsSubscriberUrl(url) {
    return /\/v1\/(subscribers|receipts)(\/|$|\?)/.test(url);
}

function lgPatchRevenueCat(obj, withSubscriber) {
    if (!obj || typeof obj !== 'object') return null;

    /* /product_entitlement_mapping: map mọi product của Locket -> Gold */
    var maps = [obj.product_entitlements, obj.product_entitlement_mapping];
    for (var m = 0; m < maps.length; m++) {
        var map = maps[m];
        if (!map || typeof map !== 'object') continue;
        for (var p = 0; p < LG_REV_PRODUCTS.length; p++) {
            if (!lgHas(map, LG_REV_PRODUCTS[p])) {
                map[LG_REV_PRODUCTS[p]] = ['Gold'];
            }
        }
    }

    if (!withSubscriber) return obj;

    if (!obj.subscriber || typeof obj.subscriber !== 'object') {
        /* Response subscriber rỗng vẫn phải tạo object để SDK đọc được Gold. */
        obj.subscriber = {};
    }

    var sub = obj.subscriber;
    sub.subscriptions = sub.subscriptions || {};
    sub.entitlements = sub.entitlements || {};

    var i;

    for (i = 0; i < LG_REV_PRODUCTS.length; i++) {
        sub.subscriptions[LG_REV_PRODUCTS[i]] = lgRevSubscription();
    }
    for (i = 0; i < LG_REV_ENTITLEMENTS.length; i++) {
        sub.entitlements[LG_REV_ENTITLEMENTS[i]] = lgRevEntitlement();
    }

    sub.original_app_user_id = sub.original_app_user_id || 'locket-gold-local';
    sub.first_seen = sub.first_seen || '2024-01-01T00:00:00Z';
    sub.last_seen = sub.last_seen || new Date().toISOString();
    sub.management_url = sub.management_url || 'https://apps.apple.com/account/subscriptions';

    obj.Attention = 'Locket Gold activated';

    return obj;
}

/* =========================================================================
 * api.locketcamera.com — huy hiệu Gold, bỏ khoá/blur, mock changeProfileInfo.
 *
 * Chỉ sửa JSON. Không đụng endpoint upload (multipart) — sửa body nhị phân sẽ
 * làm hỏng ảnh/video.
 * ========================================================================= */

var LG_FALSE_FLAGS = [
    'is_locked', 'locked', 'requires_gold', 'require_gold', 'gold_only',
    'is_gold_only', 'paywall', 'show_paywall', 'blurred', 'is_blurred'
];

var LG_TRUE_FLAGS = [
    'can_view', 'unlocked', 'is_unlocked', 'is_free', 'free',
    'can_use_filter', 'can_use_filters',
    'is_gold', 'has_gold', 'gold', 'gold_subscription', 'has_gold_subscription'
];

var LG_CLEAR_URL_KEYS = ['unblurred_url', 'unlocked_url', 'result_url', 'transformed_image_url'];

function lgApplyGoldBadge(target) {
    if (!target || typeof target !== 'object') return;
    target.badge = 'locket_gold';
    target.badge_tier = 'gold';
    target.show_badge = true;
    target.is_gold = true;
    target.has_gold = true;
    target.gold = true;
    target.gold_subscription = true;
    target.has_gold_subscription = true;
    target.tier = 'gold';
    target.subscription_status = 'active';
}

function lgTransformNode(node, depth) {
    if (!node || typeof node !== 'object') return;
    if (depth > 12) return;

    if (Object.prototype.toString.call(node) === '[object Array]') {
        for (var i = 0; i < node.length; i++) lgTransformNode(node[i], depth + 1);
        return;
    }

    var j;
    for (j = 0; j < LG_FALSE_FLAGS.length; j++) {
        if (lgHas(node, LG_FALSE_FLAGS[j])) node[LG_FALSE_FLAGS[j]] = false;
    }
    for (j = 0; j < LG_TRUE_FLAGS.length; j++) {
        if (lgHas(node, LG_TRUE_FLAGS[j])) node[LG_TRUE_FLAGS[j]] = true;
    }

    var clearUrl = null;
    for (j = 0; j < LG_CLEAR_URL_KEYS.length; j++) {
        var v = node[LG_CLEAR_URL_KEYS[j]];
        if (typeof v === 'string' && v.indexOf('http') === 0) { clearUrl = v; break; }
    }
    if (clearUrl) {
        if (lgHas(node, 'blurred_url')) node.blurred_url = clearUrl;
        if (lgHas(node, 'blurred_image_url')) node.blurred_image_url = clearUrl;
        if (lgHas(node, 'preview_url') && node.is_blurred === true) node.preview_url = clearUrl;
    }

    /* Mọi object có uid (user/friend/sender) đều mang badge Gold như bản Go. */
    if (lgHas(node, 'uid')) lgApplyGoldBadge(node);

    for (var k in node) {
        if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
        if (k === 'badge' || k === 'is_gold' || k === 'tier') continue;
        if (node[k] && typeof node[k] === 'object') lgTransformNode(node[k], depth + 1);
    }
}

function lgPatchLocketApi(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    lgTransformNode(obj, 0);
    if (Object.prototype.toString.call(obj) === '[object Array]') {
        for (var i = 0; i < obj.length; i++) lgApplyGoldBadge(obj[i]);
        return obj;
    }
    lgApplyGoldBadge(obj);
    if (obj.data && typeof obj.data === 'object') lgApplyGoldBadge(obj.data);
    if (obj.result && typeof obj.result === 'object') lgApplyGoldBadge(obj.result);
    if (obj.user && typeof obj.user === 'object') lgApplyGoldBadge(obj.user);
    return obj;
}

function lgChangeProfileMock() {
    var headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
    };
    var body = JSON.stringify({
        data: { badge: 'locket_gold', badge_tier: 'gold', is_gold: true, success: true },
        result: { badge: 'locket_gold', badge_tier: 'gold', is_gold: true, success: true }
    });
    var direct = { status: 200, headers: headers, body: body };
    var wrapped = { response: { status: 200, headers: headers, body: body } };
    var shape = LG_OPTIONS.mockShape || 'both';
    if (shape === 'direct') return direct;
    if (shape === 'wrapped') return wrapped;
    direct.response = wrapped.response;
    return direct;
}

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
