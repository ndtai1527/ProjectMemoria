/**
 * Phần mở rộng tổng hợp cho Shadowrocket — nguồn: config "All In One" (duyvinh09).
 * Chỉ tham chiếu script từ xa, KHÔNG sao chép mã nguồn.
 *
 * KHÔNG gồm Locket + RevenueCat: ProjectMemoria tự xử lý 2 phần đó.
 * VSCO cũng bị loại vì script của nó chạy trên api.revenuecat.com — sẽ tranh
 * chấp với hook Gold của Locket (cùng host, cùng path receipts/subscribers).
 *
 * Dùng String.raw để giữ nguyên regex (không phải escape `\`).
 */
const raw = String.raw;

export const EXTRA = {
  rules: [
    '# Chặn quảng cáo YouTube (UDP)',,
    'AND,((DOMAIN-SUFFIX,googlevideo.com),(PROTOCOL,UDP)),REJECT',
    'AND,((DOMAIN,youtubei.googleapis.com),(PROTOCOL,UDP)),REJECT'
  ],

  urlRewrite: [
    '# Chặn quảng cáo Google Video',
    raw`^https?:\/\/[\w-]+\.googlevideo\.com\/(?!(dclk_video_ads|videoplayback\?)).+&oad _ reject-200`,
    '# YouTube Ads',
    raw`^https?:\/\/(www|s)\.youtube\.com\/api\/stats\/ads _ reject-200`,
    raw`^https?:\/\/(www|s)\.youtube\.com\/(pagead|ptracking) _ reject-200`,
    raw`^https?:\/\/s\.youtube\.com\/api\/stats\/qoe\?adcontext _ reject-200`,
    '# General Video Ad request',
    raw`(^https?:\/\/[\w-]+\.googlevideo\.com\/(?!dclk_video_ads).+?)&ctier=L(&.+?),ctier,(.+) $1$2$3 302`
  ],

  mapLocal: [
    raw`^https?:\/\/[\w-]+\.googlevideo\.com\/initplayback.+&oad data-type=text data="" status-code=200`
  ],

  /*
   * Tên script không dấu cách để tools/check.mjs đọc được.
   * Các script dùng RevenueCat (VSCO, RevenueCatVip) đã bỏ — xem đầu file.
   */
  scripts: [
    '# --- Sub-Store ---',
    raw`Sub-Store-Core = type=http-request,pattern=^https?:\/\/sub\.store\/((download)|api\/(preview|sync|(utils\/node-info))),script-path=https://github.com/sub-store-org/Sub-Store/releases/latest/download/sub-store-1.min.js,requires-body=true,timeout=120`,
    raw`Sub-Store-Simple = type=http-request,pattern=^https?:\/\/sub\.store,script-path=https://github.com/sub-store-org/Sub-Store/releases/latest/download/sub-store-0.min.js,requires-body=true`,
    raw`Sub-Store-Sync = type=cron,cronexp=0 0 * * *,wake-system=1,timeout=120,script-path=https://github.com/sub-store-org/Sub-Store/releases/latest/download/cron-sync-artifacts.min.js`,

    '# --- YouTube Premium (quảng cáo, PiP, nền) ---',
    raw`YouTube_Request = type=http-request,pattern=^https:\/\/youtubei\.googleapis\.com\/youtubei\/v1\/(browse|next|player|reel\/reel_watch_sequence|get_watch),script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/youtube.response.js,requires-body=1,max-size=-1,binary-body-mode=1,engine=jsc`,
    raw`YouTube_Response = type=http-response,pattern=^https:\/\/youtubei\.googleapis\.com\/(youtubei\/v1\/(browse|next|player|search|reel\/reel_watch_sequence|guide|account\/get_setting|get_watch))(\?(.*))?$,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/youtube.response.js,requires-body=1,max-size=-1,binary-body-mode=1,engine=jsc,argument='{"lyricLang":"vi","captionLang":"vi","blockUpload":true,"blockImmersive":true,"debug":false}'`,

    '# --- Spotify Premium ---',
    raw`Spotify_JSON = type=http-request,pattern=^https:\/\/spclient\.wg\.spotify\.com\/(artistview\/v1\/artist|album-entity-view\/v2\/album)\/,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/spotify-json.js,requires-body=0`,
    raw`Spotify_Proto = type=http-response,pattern=^https:\/\/spclient\.wg\.spotify\.com\/(bootstrap\/v1\/bootstrap|user-customization-service\/v1\/customize)$,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/spotify-proto.js,requires-body=1,binary-body-mode=1,max-size=0,script-update-interval=0`,

    '# --- SoundCloud Go+ ---',
    raw`SoundCloudGoPlus = type=http-response,pattern=https://api-mobile.soundcloud.com/configuration/ios,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/SoundCloudGoPlus.js,requires-body=1`,

    '# --- AlightMotion ---',
    raw`AlightMotion = type=http-response,pattern=^https:\/\/us-central1-alight-creative\.cloudfunctions\.net\/getAccountStatusAndLicenses,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/AlightMotion.js,max-size=131072,requires-body=true,timeout=10,enable=true`,

    '# --- PicsArt ---',
    raw`PicsArt = type=http-request,pattern=^https:\/\/api\.picsart\.com\/gw-v2\/shop\/subscription\/apple\/purchases,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/PicsArt.js,requires-body=true,timeout=60`,
    raw`PicsArtStorages = type=http-request,pattern=^https:\/\/api\.picsart\.com\/gw-v2\/cloud-storage\/v1\/me\/storages,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/PicsArtStorages.js,requires-body=true,timeout=60`,

    '# --- Wink ---',
    raw`Wink = type=http-response,pattern=^https:\/\/api-sub\.meitu\.com\/v2\/user\/vip_info_by_group\.json,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/WinkVipCrack.js,requires-body=1`,

    '# --- Truecaller ---',
    raw`Truecaller = type=http-response,pattern=^https:\/\/premium-[^.]+\.truecaller\.com\/v\d+\/(subscriptions\/status|products\/apple)(\?.*)?$,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/TrueCaller.js,requires-body=1,max-size=0`,

    '# --- Lightroom ---',
    raw`Lightroom = type=http-response,pattern=^https:\/\/photos\.adobe\.io\/v\d\/accounts,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/lightroom.js,requires-body=1,max-size=0,script-update-interval=-1`,

    '# --- KineMaster ---',
    raw`Kinemaster = type=http-response,pattern=^https:\/\/api-account\.kinemasters\.com\/v\d\/user\/subscribe$,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/Kinemaster.js,requires-body=1,max-size=0`,

    '# --- CamScanner ---',
    raw`Camscanner = type=http-response,pattern=https:\/\/(api|api-cs.*)\.intsig\.net\/purchase\/cs\/query_property\?,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/camScanner.js,requires-body=1`,

    '# --- BeautyPlus ---',
    raw`BeautyPlus = type=http-response,pattern=https:\/\/(api\.mr\.pixocial\.com\/v1\/manual_unlock|newbeee-api\.beautyplus\.com\/api\/v1\/asset\/balance),script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/BeautyPlus.js,requires-body=true,max-size=-1,timeout=60`,

    '# --- iTunes ---',
    raw`iTunes = type=http-response,pattern=^https?:\/\/buy\.itunes\.apple\.com\/verifyReceipt$,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/iTunes.js,requires-body=true,max-size=-1,timeout=60`,

    '# --- Snow ---',
    raw`Snow = type=http-response,pattern=^https?:\/\/user-snow-api\.snow\.me\/v\d\/purchase\/subscription\/subscriber\/status,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/Snow.js,requires-body=true,max-size=-1,timeout=60`,

    '# --- Meitu ---',
    raw`Meitu = type=http-response,pattern=^https?:\/\/(h5|api)\.xiuxiu\.meitu\.com\/v\d\/(h\d\/vip|vip|user)\/,script-path=https://gitlab.com/ndtai1527/ios-module/-/raw/main/js/MeiTuXiuXiu.js,requires-body=1`
  ],

  /* Host cần MITM cho các script trên (Locket/RevenueCat đã có sẵn trong config). */
  mitmHosts: [
    '*.googlevideo.com',
    'youtubei.googleapis.com',
    'www.youtube.com',
    's.youtube.com',
    '-redirector*.googlevideo.com',
    'premium*.truecaller.com',
    'sub.store',
    'buy.itunes.apple.com',
    'spclient.wg.spotify.com',
    'api-mobile.soundcloud.com',
    'api.picsart.com',
    'us-central1-alight-creative.cloudfunctions.net',
    'api-sub.meitu.com',
    'photos.adobe.io',
    'ap*.intsig.net',
    'api-account.kinemasters.com',
    'api.mr.pixocial.com',
    'newbeee-api.beautyplus.com',
    'user-snow-api.snow.me',
    'h5.xiuxiu.meitu.com',
    'api.xiuxiu.meitu.com',
    'gs-loc.apple.com',
    'gs-loc-cn.apple.com',
    'bluedot.is.autonavi.com',
    'bluedot.is.autonavi.com.gds.alibabadns.com'
  ]
};
