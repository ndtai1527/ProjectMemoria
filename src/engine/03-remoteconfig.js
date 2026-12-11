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
 * camera_filter_config — dạng ĐANG CHẠY ĐƯỢC (đối chiếu B1sTeam + Xwuan + HexDen):
 *
 *   - 5 boolean gửi CẢ camelCase lẫn snake_case;
 *   - pickerFilters + picker_filters (mảng id phẳng);
 *   - filterGroups / filter_groups / sheetFilters / sheet_filters: mỗi nhóm
 *     {id, title {en,vi,vn}, filterIds, filter_ids};
 *   - remoteFilters / remote_filters / filters: ĐỊNH NGHĨA ĐẦY ĐỦ từng khung
 *     (uid/id/name/prompt/overlay/imageUrl/overlayImageUrl/icon/...). App đọc
 *     danh sách từ đây nên id tự chế vẫn hiện trong bảng chọn.
 *
 * Vì không biết bản Locket trên máy đọc tên key nào (B1sTeam chỉ gửi camelCase,
 * Xwuan gửi cả hai), bản này gửi HỢP của hai bên — thừa key không hại, thiếu thì
 * app rơi về 3 filter mặc định.
 *
 * Thêm bộ key của HexDen (`is_subscriber`, `all_filters_free`,
 * `can_use_all_filters`, `free_filters: ["all"]`, `allow_saving_all`,
 * `holiday_filters_*`): HexDen không gửi `remoteFilters` mà vẫn mở được bảng
 * chọn, nên đây là phần quyết định trạng thái "đã mua" của từng khung.
 *
 * Ngoài ra phải ghi thêm `celebrity_filter_config` = {celebrityUid,
 * cameraFilterConfig: <cùng object>} — cả B1sTeam và Xwuan đều làm vậy; thiếu
 * key này app không mở bảng chọn khung.
 *
 * Phần ghép ảnh do Worker làm (app App Store không tự vẽ overlay PNG tải từ URL ngoài).
 */
function lgBuildFilterEntries() {
    if (LG_FILTER_CACHE) return LG_FILTER_CACHE;
    var src = (LG_DATA.filters && LG_DATA.filters.filters) || [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
        var f = src[i];
        var url = lgAssetUrl(f.asset);
        var isPb = f.category === 'photobooth';
        var symbol = isPb ? 'square.grid.2x2' : 'heart.fill';
        out.push({
            uid: f.id,
            id: f.id,
            name: f.name || f.id,
            category: isPb ? 'Photobooth' : 'Frames',
            /* prompt = chính id; giữ đúng như bản đang chạy (không phải prompt AI) */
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
            icon: {
                url: url,
                iconUrl: url,
                remoteImage: url,
                sfSymbol: symbol,
                symbol: symbol,
                emoji: f.emoji || ''
            },
            outputUrl: null,
            productUrl: null,
            textColor: '#FFFFFF',
            referenceImages: [],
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

function lgBuildFilterGroups() {
    var src = (LG_DATA.filters && LG_DATA.filters.groups) || [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
        var g = src[i];
        var t = g.title || {};
        /* HexDen dùng `vn`, B1sTeam dùng `vi` -> gửi cả hai. */
        var title = { en: t.en || g.id, vi: t.vi || t.en || g.id, vn: t.vi || t.en || g.id };
        out.push({
            id: g.id,
            title: title,
            filterIds: g.filterIds.slice(),
            filter_ids: g.filterIds.slice(),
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
    var entries = lgBuildFilterEntries();
    var groups = lgBuildFilterGroups();
    var picker = [];
    for (var i = 0; i < groups.length; i++) picker = picker.concat(groups[i].filter_ids);

    /*
     * Bộ key lấy từ 3 bản đang chạy được:
     *   - HexDen: các key "đã mua" (is_subscriber / all_filters_free /
     *     can_use_all_filters / free_filters / allow_saving_all) — thiếu chúng
     *     bảng chọn coi mọi khung là khoá và chỉ hiện vài filter mặc định.
     *   - B1sTeam: camelCase + remoteFilters (định nghĩa từng khung).
     *   - Xwuan: gửi thêm snake_case (filter_groups / sheet_filters / …) cho
     *     bản app đọc tên snake_case.
     */
    return {
        showFilterButton: true,
        show_filter_button: true,
        allowsCustomFilters: true,
        allows_custom_filters: true,
        referenceImageAttachmentEnabled: true,
        reference_image_attachment_enabled: true,
        sheetEnabled: true,
        sheet_enabled: true,
        openSheetImmediately: false,
        open_sheet_immediately: false,
        can_use_all_filters: true,
        all_filters_free: true,
        is_subscriber: true,
        unlocked: true,
        allow_saving_all: true,
        free_filters: ['all'],
        holiday_filters_enabled: true,
        holiday_filters_free: true,
        pickerFilters: picker,
        picker_filters: picker,
        filterGroups: groups,
        filter_groups: groups,
        sheetFilters: groups,
        sheet_filters: groups,
        remoteFilters: entries,
        remote_filters: entries,
        filters: entries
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
     * Chỉ ghi camera_filter_config (+ celebrity_filter_config bọc cùng config).
     * KHÔNG ghi camera_frame_config / camera_frame_event / photo_frame_event:
     *   - bản cấu hình đang chạy được không có các key này;
     *   - photo_frame_event/camera_frame_event là sự kiện khung ảnh của Locket
     *     (ngữ nghĩa khác), thêm sai schema dễ bị app biến thành caption chữ.
     *
     * celebrity_filter_config là phần B1sTeam/Xwuan đều dùng: app đọc config
     * filter qua nhánh "celebrity" (celebrityUid + cameraFilterConfig). Thiếu nó
     * thì bảng chọn khung không hiện dù camera_filter_config đúng.
     */
    var cameraConfig = lgBuildCameraConfig();
    entries.camera_filter_config = JSON.stringify(cameraConfig);
    entries.celebrity_filter_config = JSON.stringify({
        celebrityUid: 'locket_admin_custom',
        cameraFilterConfig: cameraConfig
    });

    var widget = lgBuildWidgetEntry();
    if (widget) entries.widget_frame_event = widget;

    if (LG_DATA.captions && LG_DATA.captions.length) {
        entries.overlay_items = JSON.stringify(LG_DATA.captions);
    }

    entries.feature_discovery_popup_config = lgBuildPopup();

    return obj;
}
