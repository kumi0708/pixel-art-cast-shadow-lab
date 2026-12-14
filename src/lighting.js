// =====================================================================
//  ライティング: 時刻ごとの環境光 + 雲の影 + 街灯の光だまり
//  ネイティブ解像度(320x180)で 1 ピクセルずつ計算し、
//  ベイヤーディザで段階化してドット絵らしい光の輪にする。
//  結果は画面全体に「乗算」で掛ける。
// =====================================================================

import { makeCanvas, bayer, fbm } from './pixel.js';

// 時刻 → 環境光（乗算色）
const AMBIENT_KEYS = [
  [0, [0.3, 0.34, 0.6]],
  [4.8, [0.34, 0.37, 0.64]],
  [6.2, [0.95, 0.66, 0.6]],
  [8.0, [1.0, 0.93, 0.85]],
  [12, [1, 1, 1]],
  [16, [1.0, 0.96, 0.88]],
  [17.8, [1.0, 0.68, 0.5]],
  [19.2, [0.5, 0.42, 0.68]],
  [20.5, [0.32, 0.35, 0.62]],
  [24, [0.3, 0.34, 0.6]],
];

export function ambientAt(t) {
  for (let i = 0; i < AMBIENT_KEYS.length - 1; i++) {
    const [t0, c0] = AMBIENT_KEYS[i];
    const [t1, c1] = AMBIENT_KEYS[i + 1];
    if (t >= t0 && t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return c0.map((v, j) => v + (c1[j] - v) * k);
    }
  }
  return AMBIENT_KEYS[0][1];
}

/** 夜らしさ 0..1（街灯の点灯具合） */
export function nightFactor(t) {
  const s = (a, b, x) => Math.max(0, Math.min(1, (x - a) / (b - a)));
  return Math.max(s(17.6, 19.4, t), 1 - s(4.8, 6.4, t));
}

// タイル可能な雲マスク（256x256）
const CLOUD = 256;
const cloudMask = (() => {
  const m = new Float32Array(CLOUD * CLOUD);
  for (let y = 0; y < CLOUD; y++)
    for (let x = 0; x < CLOUD; x++) {
      const n = fbm(x / 64, y / 64, 5, 4, 4);
      m[y * CLOUD + x] = Math.max(0, Math.min(1, (n - 0.5) / 0.12));
    }
  return m;
})();

export class Lighting {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.canvas = makeCanvas(w, h);
    this.ctx = this.canvas.getContext('2d');
    this.img = this.ctx.createImageData(w, h);
  }

  /**
   * @param ambient [r,g,b] 環境光
   * @param lights  [{x, y, r, color:[r,g,b], k}] ワールド座標の光だまり
   * @param cloud   {amount, ox, oy} 雲の濃さとスクロール量
   */
  update(camX, camY, ambient, lights, cloud) {
    const d = this.img.data;
    const { w, h } = this;
    const active = lights.filter((L) => L.k > 0.01 && L.x + L.r > camX && L.x - L.r < camX + w && L.y + L.r > camY && L.y - L.r < camY + h);
    for (let y = 0; y < h; y++) {
      const wy = y + camY;
      for (let x = 0; x < w; x++) {
        const wx = x + camX;
        let r = ambient[0];
        let g = ambient[1];
        let b = ambient[2];
        const bz = bayer(x + camX, y + camY);
        if (cloud.amount > 0) {
          const cx = (wx + cloud.ox) & (CLOUD - 1);
          const cy = (wy + cloud.oy) & (CLOUD - 1);
          let c = cloudMask[cy * CLOUD + cx];
          c = Math.floor(c * 3 + bz) / 3; // 3 段階 + ディザ
          const k = 1 - cloud.amount * c;
          r *= k;
          g *= k;
          b *= k * 1.03;
        }
        for (const L of active) {
          const dx = wx - L.x;
          const dy = (wy - L.y) * 1.35; // 斜め見下ろしなので縦に潰れた楕円
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist >= L.r) continue;
          let f = 1 - dist / L.r;
          f = Math.floor((f * f * 1.4 + 0.05) * 4 + bz) / 4; // 4 段階に量子化
          f = Math.min(1, f) * L.k;
          r += (L.color[0] - r) * f;
          g += (L.color[1] - g) * f;
          b += (L.color[2] - b) * f;
        }
        const i = (y * w + x) * 4;
        d[i] = r > 1 ? 255 : r * 255;
        d[i + 1] = g > 1 ? 255 : g * 255;
        d[i + 2] = b > 1 ? 255 : b * 255;
        d[i + 3] = 255;
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}
