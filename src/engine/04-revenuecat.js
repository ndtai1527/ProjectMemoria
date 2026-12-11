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
