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
 * camera_filter_config — dạng ĐANG CHẠY của các module hiện hành (đối chiếu
 * hachlo/Locket_Unlocked_Clean.js + Xwuan, cập nhật 12/2026):
 *
 *   - snake_case: show_filter_button, sheet_enabled, picker_filters,
 *     sheet_filters, remote_filters;
 *   - 6 nhóm chuẩn của Locket (Goofy / Looks / Celebrate / Cute / Costumes /
 *     Holidays) lấy từ filters.json → locketPicker — id app chắc chắn biết;
 *   - 40 khung của mình thêm bằng `remote_filters` (định nghĩa đầy đủ từng
 *     khung) + nhóm riêng + id trong picker_filters;
 *   - bộ key "đã mua": is_subscriber / all_filters_free / can_use_all_filters /
 *     free_filters ["all"] / allow_saving_all / holiday_filters_* + unlocked.
 *
 * App chỉ vẽ khung khi id có định nghĩa trong `remote_filters`; thiếu định
 * nghĩa thì khung bị bỏ. Vì vậy mọi id tự chế phải đi kèm entry remote_filters.
 */
var LG_PICKER = (LG_DATA.filters && LG_DATA.filters.locketPicker) || {};
var LG_CATALOG = (LG_DATA.filters && LG_DATA.filters.filters) || [];
var LG_CUSTOM_GROUPS = (LG_DATA.filters && LG_DATA.filters.groups) || [];

function lgGroupTitle(t) {
    t = t || {};
    var out = { en: t.en || '' };
    if (t.vi) out.vi = t.vi;
    if (t.vn) out.vn = t.vn;
    return out;
}

/* Nhóm chuẩn của Locket (id app đã biết) — copy từ locketPicker. */
function lgBuildBaseGroups() {
    var src = LG_PICKER.groups || [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
        var g = src[i];
        var ids = (g.filter_ids || []).slice();
        out.push({
            title: lgGroupTitle(g.title),
            filter_ids: ids,
            filterIds: ids.slice(),
            requires_gold: false,
            unlocked: true,
            free: true
        });
    }
    return out;
}

/* Nhóm khung của mình — mỗi nhóm kèm filter_ids + filterIds. */
function lgBuildCustomGroups() {
    var out = [];
    for (var i = 0; i < LG_CUSTOM_GROUPS.length; i++) {
        var g = LG_CUSTOM_GROUPS[i];
        var ids = (g.filterIds || []).slice();
        out.push({
            id: g.id || ('group_' + i),
            title: lgGroupTitle(g.title),
            filter_ids: ids,
            filterIds: ids.slice(),
            requires_gold: false,
            unlocked: true,
            free: true
        });
    }
    return out;
}

/* Định nghĩa đầy đủ cho từng khung của mình (schema đang chạy được). */
function lgBuildRemoteFilters() {
    var out = [];
    for (var i = 0; i < LG_CATALOG.length; i++) {
        var f = LG_CATALOG[i];
        var img = lgAssetUrl(f.asset);
        var ico = lgAssetUrl('icons/' + f.id + '.png');
        var color = f.color || '#FFD700';
        out.push({
            uid: f.id,
            id: f.id,
            name: f.name || f.id,
            title: { en: f.name || f.id, vi: f.name || f.id },
            category: 'Photobooth & Khung',
            prompt: f.name || f.id,
            style: 'cutout',
            overlay: true,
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
                sfSymbol: 'sparkles',
                symbol: 'sparkles',
                emoji: f.emoji || ''
            },
            outputUrl: null,
            badge: 'NEW',
            is_ai: false,
            filterType: 'cutout',
            type: 'normal',
            filter_type: 'normal',
            is_photobooth: false,
            photobooth_template_id: null,
            productUrl: null,
            textColor: '#FFFFFF',
            referenceImages: [],
            scale: 100,
            offset_x: 0,
            offset_y: 0,
            requires_gold: false,
            unlocked: true,
            free: true
        });
    }
    return out;
}

function lgBuildCameraConfig() {
    var groups = lgBuildCustomGroups().concat(lgBuildBaseGroups());
    var picker = [];
    var i, j;
    function add(id) {
        if (id && picker.indexOf(id) < 0) picker.push(id);
    }
    for (i = 0; i < LG_CUSTOM_GROUPS.length; i++) {
        var ids = LG_CUSTOM_GROUPS[i].filterIds || [];
        for (j = 0; j < ids.length; j++) add(ids[j]);
    }
    var basePicker = LG_PICKER.picker || [];
    for (i = 0; i < basePicker.length; i++) add(basePicker[i]);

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
        picker_filters: picker,
        remote_filters: lgBuildRemoteFilters()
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
     * camera_filter_config = cấu hình hiện hành: 6 nhóm chuẩn của Locket + 3
     * nhóm khung của mình, kèm `remote_filters` định nghĩa đầy đủ từng khung
     * (app chỉ vẽ id có định nghĩa). Xem đầu file.
     *
     * celebrity_filter_config: bọc CÙNG config — B1sTeam + Xwuan đều ghi key
     * này; nó là entry riêng, không làm thay đổi camera_filter_config.
     *
     * Top-level showFilterButton / allowsCustomFilters: hachlo (bản 12/2026)
     * ghi thêm dạng camelCase ở cấp entries — app bản mới đọc cả hai.
     *
     * cache_ttl_seconds / client_cache_ttl_sec = 0: buộc app không giữ cấu
     * hình cũ trong bộ nhớ đệm (Xwuan/Tobi ghi 2 key này).
     *
     * KHÔNG ghi camera_frame_config / camera_frame_event / photo_frame_event.
     */
    var cameraConfig = lgBuildCameraConfig();
    entries.camera_filter_config = JSON.stringify(cameraConfig);
    entries.celebrity_filter_config = JSON.stringify({
        celebrityUid: 'locket_admin_custom',
        cameraFilterConfig: cameraConfig
    });

    entries.showFilterButton = 'true';
    entries.allowsCustomFilters = 'true';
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
