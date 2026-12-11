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
 * camera_filter_config — bám ĐÚNG dạng HexDen (đã kiểm chứng mở được bảng chọn):
 *
 *   - snake_case, KHÔNG có `remoteFilters` / `celebrity_filter_config`;
 *   - `sheet_filters`: mảng nhóm {title {en,vi,vn}, filter_ids};
 *   - `picker_filters`: mảng id phẳng (hợp các nhóm);
 *   - bộ key "đã mua": is_subscriber / all_filters_free / can_use_all_filters /
 *     free_filters ["all"] / allow_saving_all / holiday_filters_* + unlocked.
 *
 * B1sTeam/Xwuan gửi thêm camelCase + `remoteFilters` (định nghĩa từng khung) và
 * app của họ vẫn chạy — nhưng trên app hiện tại, gửi kèm `remoteFilters` làm cả
 * config bị bỏ qua (chỉ còn 3 filter mặc định). Vì vậy bản này chỉ gửi đúng
 * các key HexDen dùng; ảnh/thumbnail khung do Worker lo.
 *
 * Nhóm đầu tiên dùng id THẬT của Locket (photobooth / photo_booth_4cut /
 * korean_photobooth / …) — đúng danh sách HexDen đang chạy được. Worker ánh xạ
 * các id đó sang PNG của mình (xem `locketAliases` trong filters.json). Các nhóm
 * sau là id tự chế (khung_*, pb_*, cmt_*); nếu app bản mới bỏ qua id tự chế thì
 * vẫn còn nhóm id thật ở đầu.
 */
/* Id thật của Locket cho photobooth — app chắc chắn biết các id này. */
var LG_REAL_PHOTOBOOTH_IDS = (function () {
    var map = (LG_DATA.filters && LG_DATA.filters.locketAliases) || {};
    var ids = [];
    for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k)) ids.push(k);
    }
    return ids;
})();

function lgBuildFilterGroups() {
    var src = (LG_DATA.filters && LG_DATA.filters.groups) || [];
    var out = [];

    /* Nhóm id thật đặt ĐẦU: nếu app bỏ qua id tự chế thì vẫn có bảng chọn dùng được. */
    out.push({
        title: { en: 'Photobooth', vi: 'Photobooth', vn: 'Photobooth' },
        filter_ids: LG_REAL_PHOTOBOOTH_IDS.slice()
    });

    for (var i = 0; i < src.length; i++) {
        var g = src[i];
        var t = g.title || {};
        /* HexDen dùng `vn`, B1sTeam dùng `vi` -> gửi cả hai. */
        out.push({
            title: { en: t.en || g.id, vi: t.vi || t.en || g.id, vn: t.vi || t.en || g.id },
            filter_ids: g.filterIds.slice()
        });
    }
    return out;
}

function lgBuildCameraConfig() {
    var groups = lgBuildFilterGroups();
    var picker = [];
    for (var i = 0; i < groups.length; i++) picker = picker.concat(groups[i].filter_ids);

    /* Đúng bộ key HexDen đang chạy được — không remoteFilters, không camelCase. */
    return {
        allows_custom_filters: true,
        show_filter_button: true,
        sheet_enabled: true,
        open_sheet_immediately: false,
        can_use_all_filters: true,
        all_filters_free: true,
        is_subscriber: true,
        unlocked: true,
        allow_saving_all: true,
        free_filters: ['all'],
        holiday_filters_enabled: true,
        holiday_filters_free: true,
        sheet_filters: groups,
        picker_filters: picker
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

    var entries = obj.entries;
    var flags = LG_DATA.flags || {};
    var k;

    for (k in flags) {
        if (Object.prototype.hasOwnProperty.call(flags, k)) {
            if (typeof flags[k] === 'string') entries[k] = flags[k];
        }
    }

    /*
     * Chỉ ghi camera_filter_config, đúng dạng HexDen (đã kiểm chứng trên máy thật).
     * KHÔNG ghi celebrity_filter_config / remoteFilters: gửi kèm chúng làm app
     * hiện tại bỏ qua cả config (chỉ còn 3 filter mặc định).
     * KHÔNG ghi camera_frame_config / camera_frame_event / photo_frame_event:
     *   - bản cấu hình đang chạy được không có các key này;
     *   - photo_frame_event/camera_frame_event là sự kiện khung ảnh của Locket
     *     (ngữ nghĩa khác), thêm sai schema dễ bị app biến thành caption chữ.
     */
    entries.camera_filter_config = JSON.stringify(lgBuildCameraConfig());

    var widget = lgBuildWidgetEntry();
    if (widget) entries.widget_frame_event = widget;

    if (LG_DATA.captions && LG_DATA.captions.length) {
        entries.overlay_items = JSON.stringify(LG_DATA.captions);
    }

    entries.feature_discovery_popup_config = lgBuildPopup();

    return obj;
}
