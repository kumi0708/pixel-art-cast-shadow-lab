// =====================================================================
//  ドット絵スプライト生成（すべてプロシージャル）
//  どのスプライトも「足元の行が画像の最下段（縁取り行）」になるように描く。
//  これが記事の言う「接地線＝影の原点」を守るための前提条件。
// =====================================================================

import { PixelGrid, bayer, hash2, valueNoise } from './pixel.js';

// ---------------------------------------------------------------------
// 人物（4方向 × 歩行4フレーム + 待機1フレーム）
// ---------------------------------------------------------------------

export const PALETTES = {
  hero: {
    skin: '#f2c29b', skinS: '#d6956e', hair: '#6b3a2a', hairS: '#47231a', hairH: '#9a5c3b',
    eye: '#2a1d2e', blush: '#ee8a86', shirt: '#3f72b5', shirtS: '#2b4f86', shirtH: '#6a9ad6',
    pants: '#4b3d5e', pantsS: '#33293f', boots: '#6e4527', bootsS: '#4b2e19', bootsH: '#9a663b',
    belt: '#5a3a22', buckle: '#f2c94c', scarf: '#d94848', scarfS: '#9f2f3d',
    pack: '#8c6239', packS: '#644427', outline: '#1c1424', backpack: true,
  },
  farmer: {
    skin: '#e9b48a', skinS: '#c98a62', hair: '#d8b264', hairS: '#a9833f', hairH: '#f1d68e',
    eye: '#2a1d2e', blush: '#e88078', shirt: '#5f9c4c', shirtS: '#43733a', shirtH: '#86c06a',
    pants: '#6d5a3e', pantsS: '#4d3f2b', boots: '#5a3a22', bootsS: '#3d2716', bootsH: '#7e5434',
    belt: '#3f2b1a', buckle: '#c9a04a', scarf: null, scarfS: null,
    hat: '#e8c66a', hatS: '#bf9a45', hatBand: '#b5533c', outline: '#1f1812',
  },
  mage: {
    skin: '#f5d0b0', skinS: '#d9a684', hair: '#2e2b48', hairS: '#1c1a30', hairH: '#4c4876',
    eye: '#2a1d2e', blush: '#f09a9a', shirt: '#8e5bb5', shirtS: '#64408a', shirtH: '#b689d9',
    pants: '#3b2f55', pantsS: '#2a2140', boots: '#3a2b4a', bootsS: '#261c31', bootsH: '#574470',
    belt: '#d7a640', buckle: '#fff0a0', scarf: '#f0e6c8', scarfS: '#c9bb94', outline: '#170f22',
  },
};

function leg(g, x, lift, p, back) {
  g.rect(x, 18, 2, 3 - lift, p.pants);
  g.set(x + 1, 18, p.pantsS);
  const by = 21 - lift;
  g.rect(x, by, 2, 2, p.boots);
  if (!back) g.set(x < 8 ? x - 1 : x + 2, by + 1, p.boots);
  g.set(x, by, p.bootsH);
}

function hat(g, p, o, side) {
  if (!p.hat) return;
  if (side) {
    g.rect(5, 1 + o, 6, 2, p.hat);
    g.rect(3, 3 + o, 11, 1, p.hat);
    g.rect(5, 2 + o, 6, 1, p.hatBand);
    g.set(13, 3 + o, p.hatS);
  } else {
    g.rect(5, 0 + o, 6, 3, p.hat);
    g.rect(2, 3 + o, 12, 1, p.hat);
    g.rect(5, 2 + o, 6, 1, p.hatBand);
    g.rect(10, 3 + o, 4, 1, p.hatS);
    g.set(6, 0 + o, '#f6dc92');
  }
}

function drawFront(g, f, p, back) {
  const o = f === 1 || f === 3 || f === 4 ? 1 : 0; // 上下の揺れ
  const swing = f === 1 ? 1 : f === 3 ? -1 : 0;
  leg(g, 6, f === 1 ? 1 : 0, p, back);
  leg(g, 8, f === 3 ? 1 : 0, p, back);
  // 胴体
  g.rect(5, 11 + o, 6, 7, p.shirt);
  g.vline(10, 11 + o, 7, p.shirtS);
  g.set(5, 12 + o, p.shirtH);
  g.rect(5, 16 + o, 6, 1, p.belt);
  if (!back) g.rect(7, 16 + o, 2, 1, p.buckle);
  // 腕（逆位相で振る）
  g.rect(4, 12 + o + swing, 1, 4, p.shirtS);
  g.set(4, 16 + o + swing, p.skin);
  g.rect(11, 12 + o - swing, 1, 4, p.shirtS);
  g.set(11, 16 + o - swing, p.skinS);
  // リュック
  if (p.backpack) {
    if (back) {
      g.rect(5, 12 + o, 6, 5, p.pack);
      g.rect(5, 12 + o, 6, 1, p.packS);
      g.rect(6, 14 + o, 4, 1, p.packS);
      g.set(7, 15 + o, p.buckle);
    } else {
      g.vline(6, 12 + o, 2, p.pack);
      g.vline(9, 12 + o, 2, p.pack);
    }
  }
  // スカーフ
  if (p.scarf) {
    g.rect(5, 11 + o, 6, 1, p.scarf);
    if (back) g.rect(6, 12 + o, 1, 2, p.scarfS);
    else g.rect(8, 12 + o, 1, 3, p.scarfS);
  }
  // 頭
  if (!back) {
    g.rect(5, 4 + o, 6, 6, p.skin);
    g.rect(6, 10 + o, 4, 1, p.skin);
    g.vline(10, 5 + o, 5, p.skinS);
    g.rect(5, 1 + o, 6, 1, p.hair);
    g.rect(4, 2 + o, 8, 3, p.hair);
    for (const x of [4, 5, 7, 10, 11]) g.set(x, 5 + o, p.hair);
    g.set(4, 6 + o, p.hair);
    g.set(11, 6 + o, p.hairS);
    g.set(4, 7 + o, p.hairS);
    g.set(11, 7 + o, p.hairS);
    g.set(6, 2 + o, p.hairH);
    g.set(7, 2 + o, p.hairH);
    g.set(5, 3 + o, p.hairH);
    g.set(6, 7 + o, p.eye);
    g.set(9, 7 + o, p.eye);
    g.set(6, 6 + o, '#ffffff');
    g.set(5, 8 + o, p.blush);
    g.set(10, 8 + o, p.blush);
  } else {
    g.rect(5, 1 + o, 6, 1, p.hair);
    g.rect(4, 2 + o, 8, 7, p.hair);
    g.vline(11, 4 + o, 5, p.hairS);
    g.rect(5, 9 + o, 6, 1, p.hairS);
    g.rect(6, 10 + o, 4, 1, p.skinS);
    g.set(6, 2 + o, p.hairH);
    g.set(7, 3 + o, p.hairH);
    g.set(5, 4 + o, p.hairH);
  }
  hat(g, p, o, false);
}

function drawSide(g, f, p) {
  const o = f === 1 || f === 3 || f === 4 ? 1 : 0;
  const legs = [
    [6, 8],
    [5, 9],
    [7, 7],
    [9, 5],
    [6, 8],
  ][f]; // [奥の脚, 手前の脚] の x
  const swing = f === 1 ? -1 : f === 3 ? 1 : 0;
  // 奥の脚（暗め）→ 手前の脚
  for (const [x, pc, bc] of [
    [legs[0], p.pantsS, p.bootsS],
    [legs[1], p.pants, p.boots],
  ]) {
    g.rect(x, 18, 2, 3, pc);
    g.rect(x, 21, 3, 2, bc);
  }
  g.set(legs[1], 21, p.bootsH);
  if (p.backpack) {
    g.rect(3, 12 + o, 3, 5, p.pack);
    g.rect(3, 12 + o, 3, 1, p.packS);
    g.set(4, 14 + o, p.buckle);
  }
  g.rect(6, 11 + o, 4, 7, p.shirt);
  g.vline(6, 11 + o, 7, p.shirtS);
  g.set(9, 12 + o, p.shirtH);
  g.rect(6, 16 + o, 4, 1, p.belt);
  if (p.scarf) {
    g.rect(6, 11 + o, 5, 1, p.scarf);
    const t = f % 2;
    g.set(5, 11 + o, p.scarf);
    g.set(4, 11 + o + t, p.scarfS);
    g.set(3, 12 + o - t, p.scarfS);
  }
  // 腕（前後に振る）
  g.rect(7, 12 + o, 2, 2, p.shirtS);
  g.rect(7 + swing, 14 + o, 2, 2, p.shirtS);
  g.rect(7 + swing, 16 + o, 2, 1, p.skin);
  // 頭
  g.rect(5, 4 + o, 6, 6, p.skin);
  g.rect(7, 10 + o, 3, 1, p.skin);
  g.set(11, 7 + o, p.skin);
  g.rect(5, 1 + o, 6, 1, p.hair);
  g.rect(4, 2 + o, 8, 3, p.hair);
  g.rect(4, 5 + o, 3, 4, p.hair);
  g.set(7, 5 + o, p.hair);
  g.set(11, 5 + o, p.hair);
  g.set(4, 8 + o, p.hairS);
  g.set(5, 8 + o, p.hairS);
  g.set(7, 2 + o, p.hairH);
  g.set(8, 2 + o, p.hairH);
  g.set(7, 7 + o, p.skinS);
  g.set(9, 7 + o, p.eye);
  g.set(9, 6 + o, '#ffffff');
  g.set(10, 8 + o, p.blush);
  hat(g, p, o, true);
}

/** 人物スプライト: {down, up, side} それぞれ [歩行0..3, 待機] の 5 フレーム */
export function makeHuman(p) {
  const out = { down: [], up: [], side: [] };
  for (const dir of ['down', 'up', 'side']) {
    for (let f = 0; f < 5; f++) {
      const g = new PixelGrid(16, 24);
      if (dir === 'side') drawSide(g, f, p);
      else drawFront(g, f, p, dir === 'up');
      g.outline(p.outline);
      out[dir].push(g.toCanvas(8, 24));
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// スライム（跳ねる → 影は地面に残る、のデモ用）
// ---------------------------------------------------------------------

export const SLIME_COLORS = [
  { body: '#6fd26a', dark: '#3a9a52', hi: '#d4ffc2', eye: '#16301f', outline: '#173322' },
  { body: '#6ab8f0', dark: '#3a72bf', hi: '#e2f4ff', eye: '#152338', outline: '#14223a' },
  { body: '#f28fb8', dark: '#c25686', hi: '#ffe3ef', eye: '#3a1426', outline: '#36122a' },
];

export function makeSlime(c) {
  // [通常, 潰れ(踏み切り/着地), 伸び(空中)]
  const shapes = [
    [8.5, 6, 4.5],
    [9.5, 7.5, 3.5],
    [7, 5, 6],
  ];
  return shapes.map(([cy, rx, ry]) => {
    const g = new PixelGrid(18, 14);
    const cx = 9;
    g.ellipse(cx, cy, rx, ry, (x, y, dx, dy) => {
      if (dy > 0.45 || dx > 0.75) return c.dark;
      if (dy < -0.35 && dx < -0.1) return c.hi;
      return c.body;
    });
    g.set(cx - 3, Math.floor(cy - ry * 0.45), '#ffffff');
    g.set(cx - 2, Math.floor(cy - ry * 0.6), '#ffffff');
    const ey = Math.floor(cy);
    g.rect(cx - 2, ey - 1, 1, 2, c.eye);
    g.rect(cx + 1, ey - 1, 1, 2, c.eye);
    g.outline(c.outline);
    return g.toCanvas(9, 14);
  });
}

// ---------------------------------------------------------------------
// 植物（樹冠の陰影は「左上から光が来る」想定で塗り分け＋ディザ）
// ---------------------------------------------------------------------

function foliage(g, blobs, pal, seed, opts = {}) {
  const H = g.h;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      let best = null;
      let bestD = -1;
      for (const [bx, by, r] of blobs) {
        const dx = (x + 0.5 - bx) / r;
        const dy = (y + 0.5 - by) / r;
        const d = 1 - Math.sqrt(dx * dx + dy * dy);
        if (d >= 0 && d > bestD) {
          bestD = d;
          best = [dx, dy];
        }
      }
      if (!best) continue;
      // 法線を球とみなして左上(-0.6, -0.8)の光と内積
      let l = -(best[0] * 0.6 + best[1] * 0.8);
      l += (valueNoise(x / 2.6, y / 2.6, seed) - 0.5) * 0.9;
      l -= (y / H) * (opts.vertical ?? 0.35);
      l += (bayer(x, y) - 0.5) * 0.35;
      const idx = l > 0.55 ? 4 : l > 0.18 ? 3 : l > -0.2 ? 2 : l > -0.6 ? 1 : 0;
      g.set(x, y, pal[idx]);
      if (opts.berries && idx >= 2 && hash2(x, y, seed + 9) < opts.berries) g.set(x, y, opts.berryColor);
    }
  }
}

const LEAF = ['#1d4a2a', '#2b6636', '#3c843d', '#58a447', '#8bcd5d'];
const LEAF_AUTUMN = ['#5a2a1e', '#8a3b22', '#c0612b', '#e08d36', '#f6c25a'];
const PINE = ['#14362c', '#1d4f3e', '#2a684d', '#3c875c', '#62aa72'];
const BARK = ['#3a2416', '#5a3a22', '#7a5233', '#986a43'];

function trunk(g, cx, top, bottom, flare = 2) {
  for (let y = top; y <= bottom; y++) {
    const hw = 3 + (y > bottom - flare ? y - (bottom - flare) : 0);
    for (let x = cx - hw; x < cx + hw; x++) {
      const rel = (x - (cx - hw)) / (hw * 2);
      let c = rel < 0.3 ? BARK[2] : rel < 0.75 ? BARK[1] : BARK[0];
      if (hash2(x, Math.floor(y / 3), 5) < 0.18) c = BARK[0];
      if (rel < 0.2 && hash2(x, y, 3) < 0.4) c = BARK[3];
      g.set(x, y, c);
    }
  }
}

export function makeOak(seed = 1, autumn = false) {
  const g = new PixelGrid(46, 56);
  const cx = 23;
  trunk(g, cx, 36, 54, 3);
  const blobs = [
    [23, 21, 15],
    [11, 28, 9],
    [35, 28, 9],
    [23, 32, 11],
    [14, 13, 9],
    [32, 13, 9],
    [23, 8, 8],
  ];
  foliage(g, blobs, autumn ? LEAF_AUTUMN : LEAF, seed, {
    berries: autumn ? 0 : 0.012,
    berryColor: '#e2493c',
  });
  // 樹冠の真下は幹も暗い
  for (let y = 42; y < 46; y++) for (let x = cx - 3; x < cx + 3; x++) if (g.get(x, y)) g.set(x, y, BARK[0]);
  g.outline(autumn ? '#2b120c' : '#11241a');
  return g.toCanvas(cx, 56);
}

export function makePine(seed = 2) {
  const g = new PixelGrid(28, 50);
  const cx = 14;
  trunk(g, cx, 36, 48, 2);
  for (let i = 0; i < 4; i++) {
    const top = 1 + i * 8;
    const height = 13;
    const maxHW = 3.5 + i * 2.3;
    for (let y = top; y <= top + height; y++) {
      const t = (y - top) / height;
      const hw = 0.8 + t * maxHW;
      for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw - 1); x++) {
        // 下端はギザギザに欠く
        if (y >= top + height - 1 && hash2(x, y, seed) < 0.45) continue;
        const side = (x + 0.5 - cx) / (hw + 0.01);
        let l = -side * 0.75 + (1 - t) * 0.25 - (t > 0.82 ? 0.55 : 0);
        l += (valueNoise(x / 2, y / 2, seed + i) - 0.5) * 0.7 + (bayer(x, y) - 0.5) * 0.3;
        const idx = l > 0.5 ? 4 : l > 0.15 ? 3 : l > -0.2 ? 2 : l > -0.6 ? 1 : 0;
        g.set(x, y, PINE[idx]);
      }
    }
  }
  g.outline('#0c1f19');
  return g.toCanvas(cx, 50);
}

export function makeBush(seed = 3, berries = true) {
  const g = new PixelGrid(22, 15);
  foliage(g, [
    [11, 8, 6.5],
    [5.5, 10, 4.5],
    [16.5, 10, 4.5],
  ], LEAF, seed, { berries: berries ? 0.07 : 0, berryColor: '#d8466a', vertical: 0.5 });
  g.outline('#11241a');
  return g.toCanvas(11, 15);
}

export function makeTuft(frame) {
  const g = new PixelGrid(9, 9);
  const blades = [
    [2, 4, '#3f8a3f'],
    [4, 6, '#5aa84a'],
    [6, 5, '#4a9142'],
    [3, 3, '#76ba57'],
  ];
  for (const [x, h, c] of blades) {
    for (let i = 0; i < h; i++) {
      const sway = i >= h - 2 ? frame - 1 : 0;
      g.set(x + sway, 7 - i, c);
    }
  }
  g.outline('#1d4a2a');
  return g.toCanvas(4, 9);
}

export function makeMushroom(seed) {
  const g = new PixelGrid(9, 9);
  const red = hash2(seed, 1) < 0.6;
  g.rect(3, 4, 3, 3, '#efe2c8');
  g.set(5, 4, '#cdbb98');
  g.ellipse(4.5, 3, 3.5, 2.4, (x, y, dx, dy) => (dy > 0.3 ? (red ? '#a62f2f' : '#9a6a3a') : red ? '#e04a3a' : '#c48c4c'));
  g.set(3, 2, '#ffffff');
  g.set(5, 1, '#ffffff');
  g.outline('#2a1414');
  return g.toCanvas(4, 9);
}

export function makeRock(seed = 4) {
  const g = new PixelGrid(16, 11);
  const pal = ['#3e4352', '#5a6072', '#7c8394', '#a6adba', '#cfd4dc'];
  g.ellipse(8, 6, 6.5, 4.6, (x, y, dx, dy) => {
    let l = -(dx * 0.6 + dy * 0.8) + (valueNoise(x / 2, y / 2, seed) - 0.5) * 0.6 + (bayer(x, y) - 0.5) * 0.3;
    if (dy < -0.4 && hash2(x, y, seed) < 0.35) return '#5f9a4a'; // 苔
    return pal[l > 0.6 ? 4 : l > 0.2 ? 3 : l > -0.2 ? 2 : l > -0.6 ? 1 : 0];
  });
  g.outline('#1a1c24');
  return g.toCanvas(8, 11);
}

// ---------------------------------------------------------------------
// 建物・小物
// ---------------------------------------------------------------------

const WOOD = ['#3b2414', '#5a3a22', '#7c5433', '#9c6d43', '#bd8f5e'];

/** 街灯。night=true でランタンが点灯した版 */
export function makeLamp(night) {
  const g = new PixelGrid(11, 32);
  g.rect(3, 28, 5, 2, '#3a3f4f');
  g.rect(4, 27, 3, 1, '#4a5163');
  g.vline(5, 9, 19, '#2e3240');
  g.vline(4, 10, 17, '#4a5163');
  g.rect(2, 1, 7, 1, '#2e3240');
  g.rect(3, 0, 5, 1, '#4a5163');
  g.rect(3, 2, 5, 6, '#2e3240');
  g.rect(4, 3, 3, 4, night ? '#ffe68a' : '#8fa3b5');
  g.set(4, 3, night ? '#fffbe0' : '#c7d6e2');
  g.rect(3, 8, 5, 1, '#4a5163');
  g.outline('#151722');
  return g.toCanvas(5, 32);
}

export function makeFence() {
  const g = new PixelGrid(16, 13);
  for (const x of [1, 12]) {
    g.rect(x, 2, 3, 9, WOOD[3]);
    g.vline(x + 2, 2, 9, WOOD[1]);
    g.set(x, 2, WOOD[4]);
  }
  for (const y of [4, 8]) {
    g.rect(0, y, 16, 2, WOOD[2]);
    g.hline(0, y, 16, WOOD[3]);
  }
  for (const x of [1, 12]) g.rect(x, 4, 3, 1, WOOD[4]);
  g.outline('#231509');
  return g.toCanvas(8, 13);
}

export function makeSign() {
  const g = new PixelGrid(16, 19);
  g.rect(7, 8, 2, 9, WOOD[2]);
  g.vline(8, 8, 9, WOOD[1]);
  g.rect(1, 1, 14, 7, WOOD[3]);
  g.hline(1, 1, 14, WOOD[4]);
  g.hline(1, 7, 14, WOOD[1]);
  // 「→ 池」みたいな文字っぽいストローク
  for (const [x, y] of [
    [3, 3], [4, 3], [5, 3], [6, 3], [5, 2], [5, 4], [9, 3], [10, 3], [11, 3], [9, 5], [10, 5], [12, 5], [3, 5], [4, 5],
  ]) g.set(x, y, WOOD[0]);
  g.outline('#231509');
  return g.toCanvas(8, 19);
}

export function makeBarrel() {
  const g = new PixelGrid(13, 15);
  g.ellipse(6.5, 7.5, 5.2, 6.5, (x, y, dx) => (dx < -0.45 ? WOOD[3] : dx > 0.5 ? WOOD[1] : WOOD[2]));
  for (const y of [3, 11]) for (let x = 1; x < 12; x++) if (g.get(x, y)) g.set(x, y, '#3a3f4f');
  g.ellipse(6.5, 2.2, 4.2, 1.5, WOOD[4]);
  g.hline(4, 2, 5, WOOD[3]);
  g.outline('#1d120a');
  return g.toCanvas(6, 15);
}

export function makeCrate() {
  const g = new PixelGrid(14, 14);
  g.rect(1, 1, 12, 11, WOOD[3]);
  g.rect(1, 1, 12, 3, WOOD[4]);
  g.rect(1, 4, 12, 1, WOOD[1]);
  for (let i = 0; i < 7; i++) {
    g.set(2 + i * 1.5, 5 + i, WOOD[1]);
    g.set(11 - i * 1.5, 5 + i, WOOD[1]);
  }
  g.vline(1, 4, 8, WOOD[2]);
  g.vline(12, 4, 8, WOOD[1]);
  g.outline('#231509');
  return g.toCanvas(7, 14);
}

export function makeWell() {
  const g = new PixelGrid(26, 28);
  // 石積みの円筒
  for (let y = 15; y <= 26; y++) {
    for (let x = 3; x <= 22; x++) {
      const row = Math.floor((y - 15) / 3);
      const brick = Math.floor((x + (row % 2) * 2) / 4);
      const edge = (y - 15) % 3 === 2 || (x + (row % 2) * 2) % 4 === 0;
      const side = x < 7 ? 3 : x > 18 ? 1 : 2;
      const pal = ['#4b4f5c', '#666b79', '#868b98', '#a7acb8'];
      g.set(x, y, edge ? pal[0] : pal[Math.min(3, side + (hash2(brick, row, 7) < 0.3 ? 1 : 0))]);
    }
  }
  g.ellipse(12.5, 15, 10.5, 3.6, '#b9bec9');
  g.ellipse(12.5, 15, 7.5, 2.2, '#1f4766');
  g.hline(9, 14, 5, '#3f7fa8');
  // 柱と屋根
  for (const x of [3, 21]) {
    g.rect(x, 4, 2, 11, WOOD[2]);
    g.vline(x + 1, 4, 11, WOOD[1]);
  }
  g.hline(5, 7, 16, WOOD[3]);
  g.vline(12, 8, 6, '#c9b68a');
  g.rect(11, 12, 3, 2, WOOD[2]);
  const roof = ['#7a2e2a', '#a33e34', '#c4553f', '#df7a55'];
  for (let y = 0; y < 6; y++) {
    const hw = 5 + y * 2.2;
    for (let x = Math.floor(13 - hw); x < Math.ceil(13 + hw); x++) {
      const c = y === 5 ? roof[0] : (x + y) % 4 === 0 ? roof[1] : x < 13 ? roof[3] : roof[2];
      g.set(x, y, c);
    }
  }
  g.outline('#1a1420');
  return g.toCanvas(13, 28);
}

/** コテージ。day/night の 2 枚（夜は窓に灯り）と、窓の位置を返す */
export function makeCottage() {
  const W = 66;
  const H = 64;
  const build = (night) => {
    const g = new PixelGrid(W, H);
    const plaster = ['#cdbd9b', '#e3d6b8', '#f1e8d2'];
    // 壁
    for (let y = 38; y <= 62; y++) {
      for (let x = 6; x <= 59; x++) {
        const n = valueNoise(x / 3, y / 3, 21) + (bayer(x, y) - 0.5) * 0.4;
        g.set(x, y, plaster[n > 0.62 ? 2 : n > 0.3 ? 1 : 0]);
      }
    }
    // 木組み
    for (const x of [6, 20, 44, 58]) g.rect(x, 38, 2, 20, WOOD[1]);
    g.rect(6, 44, 54, 2, WOOD[1]);
    g.rect(6, 38, 54, 1, WOOD[0]);
    // 軒下の影
    for (let x = 6; x <= 59; x++) {
      g.set(x, 39, '#a8977a');
      if (x % 2 === 0) g.set(x, 40, '#bcae90');
    }
    // 石の基礎
    for (let y = 56; y <= 62; y++) {
      for (let x = 6; x <= 59; x++) {
        const row = Math.floor((y - 56) / 3);
        const edge = (y - 56) % 3 === 2 || (x + row * 3) % 6 === 0;
        g.set(x, y, edge ? '#545866' : hash2(Math.floor((x + row * 3) / 6), row, 3) < 0.4 ? '#9aa0ad' : '#7d8392');
      }
    }
    // 窓
    for (const wx of [10, 48]) {
      g.rect(wx - 1, 46, 10, 8, WOOD[1]);
      for (let y = 47; y <= 52; y++) {
        for (let x = wx; x <= wx + 7; x++) {
          let c = night ? (bayer(x, y) > 0.55 ? '#ffb84a' : '#ffd86b') : '#7fb8d4';
          if (!night && x - wx - (y - 47) === 1) c = '#d6f0fa';
          if (!night && x - wx - (y - 47) === 2) c = '#b2dcee';
          g.set(x, y, c);
        }
      }
      g.vline(wx + 3, 47, 6, WOOD[1]);
      g.vline(wx + 4, 47, 6, WOOD[2]);
      g.hline(wx, 49, 8, WOOD[2]);
      // プランターと花
      g.rect(wx - 1, 54, 10, 2, WOOD[2]);
      g.hline(wx - 1, 54, 10, WOOD[3]);
      for (let i = 0; i < 5; i++) {
        g.set(wx + i * 2, 53, i % 2 ? '#f26d8f' : '#ffd34d');
        g.set(wx + i * 2 + 1, 53, '#4a9142');
      }
    }
    // 扉
    for (let y = 46; y <= 62; y++) {
      for (let x = 28; x <= 37; x++) {
        if (y === 46 && (x === 28 || x === 37)) continue;
        g.set(x, y, (x - 28) % 3 === 2 ? WOOD[1] : x < 31 ? WOOD[3] : WOOD[2]);
      }
    }
    g.hline(29, 45, 8, WOOD[1]);
    g.set(35, 54, '#f2c94c');
    g.hline(26, 62, 14, '#a8adb8');
    // 屋根
    const roof = ['#5e1f22', '#7e2c2c', '#a33d36', '#c25542', '#d97353'];
    for (let y = 6; y <= 41; y++) {
      for (let x = 1; x <= 64; x++) {
        const row = Math.floor((y - 6) / 4);
        const off = (y - 6) % 4;
        const sx = x + (row % 2) * 3;
        let idx = 3 - Math.floor(row / 3);
        if (hash2(Math.floor(sx / 6), row, 8) < 0.25) idx -= 1;
        if (off === 3 || sx % 6 === 0) idx = 0;
        if (off === 0 && sx % 6 === 1) idx = Math.min(4, idx + 2);
        g.set(x, y, roof[Math.max(0, Math.min(4, idx))]);
      }
    }
    g.rect(3, 4, 60, 3, roof[0]);
    g.hline(3, 4, 60, roof[2]);
    for (const x of [1, 2, 63, 64]) g.vline(x, 6, 36, WOOD[1]);
    // 煙突
    for (let y = 0; y <= 13; y++) {
      for (let x = 46; x <= 53; x++) {
        const edge = y % 3 === 2 || (x + Math.floor(y / 3) * 2) % 4 === 0;
        g.set(x, y, y < 2 ? '#3f434f' : edge ? '#545866' : x < 49 ? '#a2a8b5' : '#7d8392');
      }
    }
    g.outline('#1a1218');
    return g.toCanvas(33, H);
  };
  return {
    day: build(false),
    night: build(true),
    // 窓（スプライト内座標）: 夜の発光とライティング用
    windows: [
      [10, 47, 8, 6],
      [48, 47, 8, 6],
    ],
    chimney: [49.5, 0],
  };
}

/** 全アセットをまとめて生成 */
export function buildArt() {
  return {
    hero: makeHuman(PALETTES.hero),
    farmer: makeHuman(PALETTES.farmer),
    mage: makeHuman(PALETTES.mage),
    slimes: SLIME_COLORS.map(makeSlime),
    oaks: [makeOak(11), makeOak(23), makeOak(37, true)],
    pines: [makePine(5), makePine(9)],
    bushes: [makeBush(3, true), makeBush(8, false)],
    tufts: [makeTuft(0), makeTuft(1), makeTuft(2)],
    mushrooms: [makeMushroom(1), makeMushroom(4)],
    rocks: [makeRock(4), makeRock(12)],
    lampDay: makeLamp(false),
    lampNight: makeLamp(true),
    fence: makeFence(),
    sign: makeSign(),
    barrel: makeBarrel(),
    crate: makeCrate(),
    well: makeWell(),
    cottage: makeCottage(),
  };
}
