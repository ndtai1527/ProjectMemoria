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
 * camera_filter_config — dựng theo ĐÚNG snapshot mà app Locket Gold hiện tại
 * đọc (đối chiếu `nhb-1201/public_b1s_locket` → proxy/handler/camera_filter_config.json,
 * bản 8.0.0 đang chạy 12/2026):
 *
 *   - app đọc camelCase: showFilterButton, allowsCustomFilters,
 *     referenceImageAttachmentEnabled, sheetEnabled, openSheetImmediately,
 *     pickerFilters, filterGroups, sheetFilters, remoteFilters;
 *   - vẫn ghi thêm snake_case (show_filter_button, picker_filters, sheet_filters…)
 *     cho bản app cũ;
 *   - CHỈ dùng khung của mình (3 nhóm / 40 id) — giống B1s: không trộn id
 *     filter chuẩn của Locket vào picker, vì danh sách lẫn lộn làm app không
 *     vẽ nút sheet;
 *   - mỗi id phải có định nghĩa đầy đủ trong `remoteFilters` (imageUrl,
 *     overlayImageUrl, iconUrl, icon, colors, style "cutout", các cờ gold…);
 *   - bộ key "đã mua" giữ lại cho tương thích.
 *
 * Đây là thay đổi cốt lõi so với bản snake_case trước: nút filter bên trái do
 * `showFilterButton` (camelCase) trong object này quyết định, không phải entry
 * top-level cùng tên.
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
 * remoteFilters — giống module HaChlo/HexDen đang chạy.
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
 * Định nghĩa từng khung của mình. Kiểu entry lấy theo snapshot Gold đang chạy
 * (huanminh254/locket-gold): khung PNG là filter "overlay"/"legacy". TUYỆT ĐỐI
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
     * ghi "enabled" cho key đó, trong khi snapshot Gold thật (huanminh254)
     * dùng nó như config filter. Ghi đè bằng JSON để app nào đọc key này vẫn
     * có catalog.
     *
     * `celebrity_filter_config`: bản trước bọc config vào đây; không module
     * đang chạy nào làm vậy (HaChlo/HexDen bỏ trống). Xoá hẳn để app không
     * trộn catalog celebrity với catalog thường.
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
