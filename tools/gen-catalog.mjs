/**
 * Sinh src/data/filters.json + src/data/widget.json từ assets/ thật.
 * Chạy: node tools/gen-catalog.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const FRAME_DIR = 'assets/frames';
const files = fs
  .readdirSync(FRAME_DIR)
  .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
  .filter((f) => f !== 'gold_scam_notice.jpg');

/** Metadata hiển thị. id = tên file không đuôi. */
const META = {
  // ---- Photobooth 4 ô ----
  pb_cortis_4cut: { name: 'Cortis 4 ô', emoji: '📸', color: '#F5E6D3' },
  pb_holo_4cut: { name: 'Holo 4 ô', emoji: '✨', color: '#C8B6FF' },
  pb_meo_dang_yeu_4cut: { name: 'Mèo Đáng Yêu', emoji: '🐱', color: '#FFD6E0' },
  pb_ripped_paper_4cut: { name: 'Giấy Rách', emoji: '📷', color: '#E8DCC8' },
  pb_scrapbook_ripped_4cut: { name: 'Scrapbook', emoji: '📒', color: '#E5D4BC' },
  pb_shinchan_4cut: { name: 'Shin-chan', emoji: '🎬', color: '#FFE082' },
  pb_supperman_4cut: { name: 'Supperman', emoji: '🦸', color: '#FFCDD2' },
  pb_denim_ripped_2x2: { name: 'Denim Ripped', emoji: '👖', color: '#90CAF9' },
  pb_photobooth_hello_kitty: { name: 'Hello Kitty', emoji: '🎀', color: '#FFC1D9' },
  pb_vien_hello_kitty: { name: 'Viền Hello Kitty', emoji: '🎀', color: '#FFC1D9' },
  pb_strawberry: { name: 'Dâu Tây', emoji: '🍓', color: '#FF9AA2' },
  pb_vintage: { name: 'Vintage', emoji: '🎞️', color: '#D7C4A3' },
  pb_galaxy: { name: 'Galaxy', emoji: '🌌', color: '#5C6BC0' },
  pb_ech_xanh: { name: 'Ếch Xanh', emoji: '🐸', color: '#A5D6A7' },
  pb_trung_bac_thao: { name: 'Trứng Bắc Thảo', emoji: '🥚', color: '#CFD8DC' },
  pb_single_denim_ripped: { name: 'Denim (đơn)', emoji: '👖', color: '#90CAF9' },
  pb_single_film_nostalgia: { name: 'Film Nostalgia (đơn)', emoji: '🎞️', color: '#D7C4A3' },
  pb_single_y2k_silver_holo: { name: 'Y2K Silver (đơn)', emoji: '💿', color: '#CFD8DC' },
  photobooth_4cut: { name: 'Photobooth 4 ô', emoji: '📸', color: '#FFD6E0' },
  photobooth_cute: { name: 'Photobooth Cute', emoji: '🥰', color: '#FFE4EC' },
  photoboot: { name: 'Photobooth Classic', emoji: '📷', color: '#D7CCC8' },

  // ---- Khung viền ----
  frame_ba_khi: { name: 'Ba Khỉ', emoji: '🐵', color: '#FFE0B2' },
  khung_anh_o_kitty_v_sao: { name: 'Hello Kitty & Sao', emoji: '⭐', color: '#780C23' },
  khung_doraemon_shinchan_kitty: { name: 'Doraemon & Shin-chan', emoji: '🔵', color: '#90CAF9' },
  khung_hello_kitty_h_ng_pastel: { name: 'Hello Kitty Hồng Pastel', emoji: '🎀', color: '#F8BBD0' },
  khung_hello_kitty_pastel_ng_t_ng_o: { name: 'Hello Kitty Ngọt Ngào', emoji: '🍬', color: '#F48FB1' },
  khung_kh_ng_gian_xanh_pastel: { name: 'Không Gian Xanh', emoji: '🌿', color: '#B2DFDB' },
  khung_nh_hoa_pastel_vi_n_xanh_m_nh: { name: 'Nhành Hoa Pastel', emoji: '🌸', color: '#C8E6C9' },
  khung_nh_n_pastel_vi_n_ren: { name: 'Pastel Viền Ren', emoji: '🤍', color: '#E1BEE7' },
  khung_nh_pastel_vi_n_s_h_i_c_u: { name: 'Pastel Sỏi Cầu', emoji: '🪷', color: '#B3E5FC' },
  khung_nh_shin_chan_vi_n_m_nh: { name: 'Shin-chan Viền Mềm', emoji: '💛', color: '#FFE082' },
  khung_nh_vu_ng_m_ng_nh_n_b_c: { name: 'Vườn Mộng Nhẹ Nhàng', emoji: '🌷', color: '#F8BBD0' },
  khung_vu_ng_ng_i_sao_h_ng_pastel: { name: 'Ngôi Sao Hồng', emoji: '🌟', color: '#F48FB1' },
  khung_xanh_v_tay_sao_v_ng: { name: 'Xanh Vệt Sao Vàng', emoji: '💫', color: '#FFF59D' },
  sinh_nh_t_hello_kitty_ho_i_c: { name: 'Sinh Nhật Hello Kitty', emoji: '🎂', color: '#F8BBD0' },
  sticker_b_nh_lu_n_minh_tu: { name: 'Bánh Luân Minh Tú', emoji: '🖼️', color: '#FFE0B2' },
  cmt_locket: { name: 'Comment Locket', emoji: '💬', color: '#BBDEFB' },

  // ---- Vui ----
  hom_nay_an_gi: { name: 'Hôm Nay Ăn Gì?', emoji: '🍚', color: '#FFCC80' },
};

const isPhotobooth = (id) => /^(pb_|photobooth)/.test(id) && !/^pb_single_/.test(id);
const isFrame = (id) => /^(khung_|frame_|sinh_nh_|sticker_|cmt_)/.test(id);
const isFun = (id) => /^hom_nay/.test(id);

const groupOf = (id) => (isPhotobooth(id) ? 'photobooth' : isFrame(id) ? 'frames' : isFun(id) ? 'fun' : 'frames');

const filters = files
  .map((file) => {
    const id = file.replace(/\.(png|jpe?g|webp)$/i, '');
    const m = META[id] || {};
    return {
      id,
      name: m.name || id.replace(/_/g, ' '),
      category: groupOf(id),
      asset: 'frames/' + file,
      emoji: m.emoji || '🖼️',
      color: m.color || '#FFD6E0',
    };
  })
  .sort((a, b) => a.id.localeCompare(b.id));

const order = ['photobooth', 'frames', 'fun'];
const TITLES = {
  photobooth: { en: 'Photobooth 📸', vi: 'Photobooth 📸' },
  frames: { en: 'Khung viền 🖼️', vi: 'Khung viền 🖼️' },
  fun: { en: 'Vui nhộn 🍚', vi: 'Vui nhộn 🍚' },
};

const groups = order
  .map((g) => ({
    id: 'group_' + g,
    title: TITLES[g],
    filterIds: filters.filter((f) => f.category === g).map((f) => f.id),
  }))
  .filter((g) => g.filterIds.length);

const picker = groups.flatMap((g) => g.filterIds);

const out = { version: 1, filters, groups, picker };
fs.writeFileSync('src/data/filters.json', JSON.stringify(out, null, 2) + '\n');

// ---------------- widget frames ----------------
const widget = {
  default: 'royal_gold',
  placement: 'below',
  frames: {
    royal_gold: { uid: 'royal_gold_2026', asset: 'widget/frame_royal_gold.png' },
    kitty_shin: { uid: 'kitty_shin_2026', asset: 'widget/frame_kitty_shinchan.png' },
    lowg: { uid: 'lowg_l2k_2026', asset: 'widget/frame_lowg_l2k.png' },
    citopia: { uid: 'citopia_y2k_2026', asset: 'widget/frame_citopia_y2k.png' },
  },
  daily: {
    1: { uid: 'frame_mon_galaxy_cat', asset: 'widget/daily/frame-mon-640.png' },
    2: { uid: 'frame_tue_mecha_dragon', asset: 'widget/daily/frame-tue-640.png' },
    3: { uid: 'frame_wed_bamboo_rabbit', asset: 'widget/daily/frame-wed-640.png' },
    4: { uid: 'frame_thu_baby_bear', asset: 'widget/daily/frame-thu-640.png' },
    5: { uid: 'frame_fri_astro_boy', asset: 'widget/daily/frame-fri-640.png' },
    6: { uid: 'frame_sat_shin_chan', asset: 'widget/daily/Shin-chan-1.png' },
    0: { uid: 'frame_sun_robot_gamer', asset: 'widget/daily/frame-sun-640.png' },
  },
  popup: {
    title: 'Đã kích hoạt Locket Gold ✨',
    body: 'Video 60s • Photobooth • Khung viền • Caption VIP',
    asset: 'widget/locket_gold.jpg',
  },
};
fs.writeFileSync('src/data/widget.json', JSON.stringify(widget, null, 2) + '\n');

console.log('filters:', filters.length, '| groups:', groups.map((g) => g.id + '=' + g.filterIds.length).join(', '));
console.log('picker:', picker.length);
