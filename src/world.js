// =====================================================================
//  ワールド: 地面テクスチャ生成とオブジェクト配置
// =====================================================================

import { makeCanvas, bayer, hash2, fbm, valueNoise, rng } from './pixel.js';

export const WORLD_W = 640;
export const WORLD_H = 400;

// 小道（折れ線）。家の玄関から南東へ伸び、途中で南へ分岐する。
const PATHS = [
  [[150, 122], [158, 160], [205, 200], [270, 214], [330, 222], [400, 212], [470, 226], [560, 230], [645, 222]],
  [[330, 222], [338, 270], [320, 330], [300, 405]],
  [[150, 122], [120, 168], [60, 190], [-5, 186]],
];

export const POND = { x: 478, y: 308, rx: 62, ry: 34 };

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  const x = ax + dx * t - px;
  const y = ay + dy * t - py;
  return Math.sqrt(x * x + y * y);
}

export function pathDist(x, y) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, distToSeg(x, y, ...p[i], ...p[i + 1]));
  return d;
}

export function pondE(x, y) {
  const dx = (x - POND.x) / POND.rx;
  const dy = (y - POND.y) / POND.ry;
  return dx * dx + dy * dy + (valueNoise(x / 9, y / 9, 77) - 0.5) * 0.22;
}

function pick(pal, v) {
  return pal[Math.max(0, Math.min(pal.length - 1, Math.floor(v * pal.length)))];
}

const GRASS = ['#2c6432', '#367537', '#428741', '#52984a', '#66ab55'];
const DIRT = ['#8a5e38', '#a2734a', '#b78956', '#c99d68'];
const WATER = ['#1f5f8e', '#2a74a6', '#3a8dbf', '#57a9d4'];
const SAND = ['#a8925e', '#c2aa72', '#d4be88'];

/** 地面テクスチャ（草・土の道・池・石畳・花）を 1 枚の canvas に焼く */
export function buildGround() {
  const c = makeCanvas(WORLD_W, WORLD_H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(WORLD_W, WORLD_H);
  const put = (i, hex) => {
    const n = parseInt(hex.slice(1), 16);
    img.data[i] = n >> 16;
    img.data[i + 1] = (n >> 8) & 255;
    img.data[i + 2] = n & 255;
    img.data[i + 3] = 255;
  };
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const i = (y * WORLD_W + x) * 4;
      const b = bayer(x, y) - 0.5;
      const e = pondE(x, y);
      if (e < 1) {
        // 水: 岸からの距離で深さを表現
        const depth = 1 - e;
        let col = pick(WATER, 1 - Math.min(1, depth * 1.6 + b * 0.25));
        if (e > 0.9 && b > -0.1) col = '#8fd0e6';
        if (hash2(x >> 2, y, 31) < 0.03 && depth > 0.2) col = WATER[3];
        put(i, col);
        continue;
      }
      if (e < 1.17) {
        put(i, pick(SAND, valueNoise(x / 3, y / 3, 41) * 0.8 + b * 0.5 + 0.1));
        continue;
      }
      // 玄関前の石畳
      if (x >= 134 && x <= 166 && y >= 121 && y <= 134) {
        const row = Math.floor((y - 121) / 4);
        const sx = x + (row % 2) * 3;
        const edge = (y - 121) % 4 === 3 || sx % 7 === 0;
        put(i, edge ? '#6d6a66' : hash2(Math.floor(sx / 7), row, 12) < 0.5 ? '#b3ada3' : '#9e978c');
        continue;
      }
      const pd = pathDist(x, y);
      const pw = 7.5 + (valueNoise(x / 14, y / 14, 13) - 0.5) * 5;
      if (pd < pw) {
        const n = fbm(x / 10, y / 10, 3, 3);
        let col = pick(DIRT, n * 0.9 + b * 0.35 + 0.1);
        if (pd > pw - 1.6 && b > -0.2) col = DIRT[0];
        if (hash2(x, y, 9) < 0.012) col = '#d8c3a0'; // 小石
        put(i, col);
        continue;
      }
      // 草地: 大小 2 つのノイズ + ベイヤーディザで 5 段階に量子化
      let n = fbm(x / 48, y / 48, 1, 3) * 0.75 + fbm(x / 7, y / 7, 2, 2) * 0.35 - 0.12;
      if (pd < pw + 4) n -= 0.12 * (1 - (pd - pw) / 4); // 道の縁は少し暗く
      let col = pick(GRASS, n + b * 0.22);
      const h = hash2(x, y, 5);
      if (h < 0.018) col = '#86c766';
      else if (h < 0.03) col = '#245a2c';
      put(i, col);
    }
  }
  ctx.putImageData(img, 0, 0);

  // 花畑
  const r = rng(42);
  const FLOWERS = ['#ffd34d', '#ffffff', '#f26d8f', '#b48cff', '#ff8a4c'];
  for (let k = 0; k < 70; k++) {
    const cx = r() * WORLD_W;
    const cy = r() * WORLD_H;
    if (pathDist(cx, cy) < 14 || pondE(cx, cy) < 1.4) continue;
    const col = FLOWERS[Math.floor(r() * FLOWERS.length)];
    const n = 3 + Math.floor(r() * 6);
    for (let j = 0; j < n; j++) {
      const fx = Math.round(cx + (r() - 0.5) * 14);
      const fy = Math.round(cy + (r() - 0.5) * 9);
      ctx.fillStyle = '#2c6432';
      ctx.fillRect(fx, fy + 1, 1, 1);
      ctx.fillStyle = col;
      ctx.fillRect(fx, fy, 1, 1);
      if (r() < 0.4) ctx.fillRect(fx + 1, fy, 1, 1);
    }
  }
  // 睡蓮
  for (const [lx, ly] of [[450, 300], [505, 318], [488, 290], [462, 325], [520, 296]]) {
    ctx.fillStyle = '#2f7a3c';
    ctx.fillRect(lx - 3, ly - 1, 7, 3);
    ctx.fillRect(lx - 2, ly - 2, 5, 5);
    ctx.fillStyle = '#4fa04e';
    ctx.fillRect(lx - 2, ly - 1, 3, 2);
    ctx.fillStyle = '#1f5f8e';
    ctx.fillRect(lx + 1, ly, 2, 1);
    if (lx % 2 === 0) {
      ctx.fillStyle = '#ffd0e0';
      ctx.fillRect(lx - 1, ly - 2, 2, 1);
      ctx.fillStyle = '#f26d8f';
      ctx.fillRect(lx - 1, ly - 1, 1, 1);
    }
  }
  return c;
}

/** 水面のきらめき用サンプル点 */
export function buildSparkles() {
  const r = rng(7);
  const pts = [];
  while (pts.length < 60) {
    const x = POND.x + (r() - 0.5) * POND.rx * 2;
    const y = POND.y + (r() - 0.5) * POND.ry * 2;
    if (pondE(x, y) < 0.8) pts.push({ x: Math.round(x), y: Math.round(y), ph: r() * Math.PI * 2, sp: 1 + r() * 2 });
  }
  return pts;
}

/**
 * 小物・木・建物の配置。各要素は
 *   { kind, x, y (接地点), img or imgs, block: [w, h] }
 */
export function buildProps(art) {
  const props = [];
  const add = (kind, x, y, img, block, extra = {}) => props.push({ kind, x, y, img, block, castShadow: true, ...extra });

  add('cottage', 150, 120, art.cottage.day, [62, 18], { night: art.cottage.night });
  add('well', 252, 166, art.well, [20, 8]);

  // 木（外周を中心に）
  const oaks = [
    [62, 96, 0], [258, 98, 1], [92, 300, 1], [566, 118, 0], [404, 112, 2], [176, 268, 0], [612, 300, 2], [250, 382, 1],
  ];
  for (const [x, y, k] of oaks) add('tree', x, y, art.oaks[k], [8, 4]);
  const pines = [
    [24, 206, 0], [606, 52, 1], [624, 178, 0], [212, 340, 1], [560, 378, 0], [22, 360, 1], [392, 378, 0], [18, 60, 1],
    [328, 56, 0], [460, 50, 1], [520, 78, 0], [120, 36, 1], [204, 42, 0], [40, 128, 0], [430, 388, 1], [616, 390, 0],
    [610, 116, 1], [140, 392, 0],
  ];
  for (const [x, y, k] of pines) add('tree', x, y, art.pines[k], [6, 4]);

  // 街灯（夜の点光源）
  const lamps = [[214, 194], [338, 238], [430, 198], [306, 320], [108, 176]];
  for (const [x, y] of lamps) add('lamp', x, y, art.lampDay, [4, 3], { night: art.lampNight, light: true });

  // 柵
  for (let x = 72; x <= 116; x += 15) add('fence', x, 142, art.fence, [15, 3]);
  for (let x = 184; x <= 230; x += 15) add('fence', x, 142, art.fence, [15, 3]);

  add('sign', 356, 206, art.sign, [4, 3]);
  add('barrel', 192, 118, art.barrel, [10, 4]);
  add('barrel', 203, 122, art.barrel, [10, 4]);
  add('crate', 106, 120, art.crate, [12, 4]);
  add('crate', 197, 133, art.crate, [12, 4]);

  for (const [x, y, k] of [[120, 214, 0], [372, 164, 1], [478, 254, 0], [236, 252, 1], [548, 160, 0], [60, 250, 1], [292, 120, 0]])
    add('bush', x, y, art.bushes[k], [16, 4]);
  for (const [x, y, k] of [[398, 302, 0], [552, 344, 1], [84, 252, 1], [272, 276, 0], [404, 160, 1]])
    add('rock', x, y, art.rocks[k], [12, 4]);
  for (const [x, y, k] of [[70, 108, 0], [76, 110, 1], [262, 108, 1], [580, 128, 0], [100, 312, 0], [106, 309, 1], [256, 392, 0]])
    add('mushroom', x, y, art.mushrooms[k], null);

  // 揺れる草むら
  const r = rng(99);
  let n = 0;
  while (n < 150) {
    const x = Math.round(16 + r() * (WORLD_W - 32));
    const y = Math.round(16 + r() * (WORLD_H - 32));
    if (pathDist(x, y) < 13 || pondE(x, y) < 1.35) continue;
    if (x > 110 && x < 200 && y > 50 && y < 140) continue;
    add('tuft', x, y, art.tufts[0], null, { phase: r() * 6.28, frames: art.tufts });
    n++;
  }
  return props;
}

/** 当たり判定の矩形を作る（接地点を下端中央とする） */
export function buildBlockers(props) {
  return props
    .filter((p) => p.block)
    .map((p) => ({ x: p.x - p.block[0] / 2, y: p.y - p.block[1], w: p.block[0], h: p.block[1] }));
}

export function isBlocked(blockers, x, y, r = 3) {
  if (x < 6 || y < 14 || x > WORLD_W - 6 || y > WORLD_H - 4) return true;
  if (pondE(x, y) < 1.05) return true;
  for (const b of blockers) {
    if (x + r > b.x && x - r < b.x + b.w && y > b.y && y - 2 < b.y + b.h) return true;
  }
  return false;
}
