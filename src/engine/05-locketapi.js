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
