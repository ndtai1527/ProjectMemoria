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

var LG_FILTER_CACHE = null;

/**
 * camera_filter_config — bản tối giản, đúng dạng đang chạy được.
 *
 * Vì sao KHÔNG dùng remoteFilters tự chế: Locket phân giải filter theo id trong
 * catalog sẵn có của app (id -> asset + cách vẽ khung ở client). Id tự chế
 * (khung_nh_..., pb_cortis_..., frame_...) khiến app không tìm thấy filter:
 *   - nhóm trong sheet rỗng (hoặc mất luôn nút filter),
 *   - ảnh chụp không có viền, chỉ còn tên filter gắn vào caption.
 * Vì vậy:
 *   - chỉ dùng id có sẵn (src/data/locket-catalog.json)
 *   - chỉ snake_case: sheet_filters (nhóm) + picker_filters (mảng id phẳng)
 *   - KHÔNG remoteFilters / filterGroups / sheetFilters camelCase
 */
function lgBuildCameraConfig() {
    var cat = LG_DATA.locketCatalog || { groups: [], picker: [] };
    var groups = [];
    var src = cat.groups || [];
    var i;
    for (i = 0; i < src.length; i++) {
        groups.push({
            title: { en: src[i].title.en, vn: src[i].title.vn },
            filter_ids: src[i].filterIds.slice()
        });
    }
    return {
        show_filter_button: true,
        allows_custom_filters: true,
        reference_image_attachment_enabled: true,
        sheet_enabled: true,
        open_sheet_immediately: false,
        can_use_all_filters: true,
        all_filters_free: true,
        is_subscriber: true,
        unlocked: true,
        allow_saving_all: true,
        /* Mảng id; ["all"] = mọi filter đều free. */
        free_filters: ['all'],
        holiday_filters_enabled: true,
        holiday_filters_free: true,
        sheet_filters: groups,
        picker_filters: (cat.picker || []).slice()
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
 * Khung/sticker do Locket tự vẽ theo id (xem locket-catalog.json). Module không
 * tự phát minh key camera_frame_config / photo_frame_event: bản chạy được không
 * có chúng, và chúng là nguồn gây lệch nhánh render.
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
     * Chỉ ghi camera_filter_config. KHÔNG ghi celebrity_filter_config /
     * camera_frame_config / camera_frame_event / photo_frame_event:
     *   - bản cấu hình đang chạy được không có các key này;
     *   - celebrity_filter_config thay catalog camera bằng 1 "celebrity filter";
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
