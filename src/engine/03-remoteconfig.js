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

function lgBuildFilters() {
    if (LG_FILTER_CACHE) return LG_FILTER_CACHE;
    var src = (LG_DATA.filters && LG_DATA.filters.filters) || [];
    var out = [];
    var i;
    for (i = 0; i < src.length && out.length < LG_MAX_FILTERS; i++) {
        var f = src[i];
        var url = lgAssetUrl(f.asset);
        var category = f.category === 'photobooth' ? 'Photobooth' : 'Frames';
        out.push({
            uid: f.id,
            id: f.id,
            name: f.name,
            category: category,
            /* prompt giữ nguyên id: nếu sau này bật AI, engine đọc prompt từ đây */
            prompt: f.id,
            style: 'cutout',
            type: 'normal',
            filterType: 'cutout',
            overlay: true,
            imageUrl: url,
            iconUrl: url,
            overlayImageUrl: url,
            overlayImageURL: url,
            tintColor: f.color,
            colors: [f.color, f.color],
            captureButtonColors: [f.color, f.color],
            textColor: '#FFFFFF',
            outputUrl: null,
            productUrl: null,
            referenceImages: [],
            icon: {
                url: url,
                iconUrl: url,
                remoteImage: url,
                sfSymbol: 'photo.on.rectangle',
                symbol: 'photo.on.rectangle',
                emoji: f.emoji
            },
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
    LG_FILTER_CACHE = out;
    return out;
}

function lgBuildGroups() {
    var src = (LG_DATA.filters && LG_DATA.filters.groups) || [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
        var g = src[i];
        out.push({
            id: g.id,
            title: g.title,
            filterIds: g.filterIds,
            filter_ids: g.filterIds,
            requires_gold: false,
            requiresGold: false,
            is_gold: false,
            isGold: false,
            unlocked: true,
            is_unlocked: true,
            isUnlocked: true,
            free: true
        });
    }
    return out;
}

function lgBuildCameraConfig() {
    var filters = lgBuildFilters();
    var groups = lgBuildGroups();
    var picker = (LG_DATA.filters && LG_DATA.filters.picker) || [];
    return {
        showFilterButton: true,
        allowsCustomFilters: true,
        canUseAllFilters: true,
        can_use_all_filters: true,
        allFiltersFree: true,
        all_filters_free: true,
        isSubscriber: true,
        is_subscriber: true,
        unlocked: true,
        allowSavingAll: true,
        allow_saving_all: true,
        /* Bản base thật của Locket dùng mảng id; [] = mọi filter đều free. */
        freeFilters: [],
        free_filters: [],
        holidayFiltersEnabled: true,
        holiday_filters_enabled: true,
        holidayFiltersFree: true,
        holiday_filters_free: true,
        holidayFiltersGoldOnly: false,
        holiday_filters_gold_only: false,
        maxFilters: LG_MAX_FILTERS,
        max_filters: LG_MAX_FILTERS,
        filterSelectionEnabled: true,
        filter_selection_enabled: true,
        referenceImageAttachmentEnabled: true,
        sheetEnabled: true,
        openSheetImmediately: false,
        pickerFilters: picker,
        picker_filters: picker,
        filterGroups: groups,
        filter_groups: groups,
        sheetFilters: groups,
        sheet_filters: groups,
        remoteFilters: filters,
        remote_filters: filters,
        filters: filters,
        show_filter_button: true,
        allows_custom_filters: true,
        reference_image_attachment_enabled: true,
        sheet_enabled: true,
        open_sheet_immediately: false
    };
}

function lgBuildCelebrityConfig() {
    return {
        celebrityUid: 'locket_admin_custom',
        cameraFilterConfig: lgBuildCameraConfig()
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

/* --------------------------- Khung đơn / sticker --------------------------- */

/** Filter không phải photobooth -> dùng làm khung đơn/sticker. */
function lgFrameFilters() {
    var src = (LG_DATA.filters && LG_DATA.filters.filters) || [];
    var out = [];
    var i;
    for (i = 0; i < src.length && out.length < LG_MAX_FILTERS; i++) {
        if (src[i].category === 'photobooth') continue;
        out.push({
            id: src[i].id,
            name: src[i].name || src[i].id,
            group: 'frames',
            url: lgAssetUrl(src[i].asset),
            premium: false
        });
    }
    return out;
}

/** Khung mặc định: ưu tiên filter "khung_*" đầu tiên, nếu không có thì filter đầu. */
function lgDefaultFrame() {
    var frames = lgFrameFilters();
    var i;
    for (i = 0; i < frames.length; i++) {
        if (frames[i].id.indexOf('khung_') === 0) return frames[i];
    }
    return frames.length ? frames[0] : null;
}

/** camera_frame_config — catalog khung đơn/sticker cho camera. */
function lgBuildCameraFrameConfig() {
    var frames = lgFrameFilters();
    var def = lgDefaultFrame();
    return JSON.stringify({
        enabled: true,
        default: def ? def.id : '',
        placement: 'above',
        frames: frames
    });
}

/** camera_frame_event / photo_frame_event — khung gắn lên ảnh chụp. */
function lgBuildPhotoFrameEvent() {
    var def = lgDefaultFrame();
    if (!def) return null;
    return JSON.stringify({
        uid: 'lg_frame_' + def.id,
        url: def.url,
        placement: 'above',
        use_local_time_zone: true,
        start_at: '2020-01-01T00:00:00',
        end_at: '2099-12-31T23:59:59'
    });
}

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

    var cameraConfig = lgBuildCameraConfig();
    entries.camera_filter_config = JSON.stringify(cameraConfig);
    entries.celebrity_filter_config = JSON.stringify({
        celebrityUid: 'locket_admin_custom',
        cameraFilterConfig: cameraConfig
    });

    var widget = lgBuildWidgetEntry();
    if (widget) entries.widget_frame_event = widget;

    entries.camera_frame_config = lgBuildCameraFrameConfig();
    var photoFrame = lgBuildPhotoFrameEvent();
    if (photoFrame) {
        entries.camera_frame_event = photoFrame;
        entries.photo_frame_event = photoFrame;
    }

    if (LG_DATA.captions && LG_DATA.captions.length) {
        entries.overlay_items = JSON.stringify(LG_DATA.captions);
    }

    entries.feature_discovery_popup_config = lgBuildPopup();

    return obj;
}
