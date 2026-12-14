// =====================================================================
//  キャストシャドウ（投影影）の核心部分
//
//  スプライトの「今のアニメーションフレーム」をもう一度地面に描く。
//  ・足元（接地線）を原点に、高さ h のテクセルを
//        x' = x + h * lean
//        y' = h * squash        （+y は画面下＝カメラ側）
//    へ移す。h = 0 の足元の行は動かない。
//  ・色は捨ててアルファだけ使い、影色 shade で「乗算」合成する。
//        result = dst * (1 - a + a * shade)
//  ・ゲームのネイティブ解像度に描いてから整数倍で拡大するので、
//    斜めの縁も元のドット絵と同じ粒度に揃う（ピクセルスナップ）。
// =====================================================================

import { makeCanvas } from './pixel.js';

/** 記事の set_sun(lean) と同じ: squash = 0.12 + 0.24 * |lean| */
export function squashFromLean(lean) {
  return 0.12 + 0.24 * Math.abs(lean);
}

const PAD = 1; // 斜め変換の縁のアンチエイリアスが不透明部に掛からないよう 1px 余白を足す
const silCache = new WeakMap();

/**
 * スプライトのアルファだけを残して単色にした「シルエット」を返す。
 * GPU シェーダーでの mix(white, shade, a) と同じことを、
 * Canvas 2D では「単色シルエット＋乗算合成」で再現する。
 */
export function silhouette(img, color) {
  let byColor = silCache.get(img);
  if (!byColor) {
    byColor = new Map();
    silCache.set(img, byColor);
  }
  let c = byColor.get(color);
  if (c) return c;
  c = makeCanvas(img.width + PAD * 2, img.height + PAD * 2);
  const g = c.getContext('2d');
  g.drawImage(img, PAD, PAD);
  g.globalCompositeOperation = 'source-in'; // アルファはそのまま、色だけ差し替える
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  byColor.set(color, c);
  return c;
}

/**
 * 1 体ぶんの影を描く。
 * Canvas の setTransform(a, b, c, d, e, f) は x' = a·x + c·y + e, y' = b·x + d·y + f。
 * フレーム内の座標 p（足元原点・y 下向き、地面より上は p.y < 0）に対して
 * h = -p.y なので x' = p.x - lean·p.y, y' = -squash·p.y。
 * つまり x 軸は (1, 0)、y 軸は (-lean, -squash) ── Godot 版の Transform2D と同じ。
 */
export function castShadow(ctx, sil, frame, gx, gy, lean, squash, scale) {
  const sx = frame.flip ? -scale : scale; // 左右反転は足元の x を軸に鏡映
  ctx.setTransform(sx, 0, -lean * scale, -squash * scale, gx * scale, gy * scale);
  ctx.drawImage(sil, -frame.img.ax - PAD, -frame.img.ay - PAD);
}

/**
 * 影の 1 パス（太陽・月・街灯それぞれ 1 パス）を描く。
 * pass.paramsFor(caster) が {lean, squash, strength} を返す。
 * opts.merge = true なら、一度マスクに全員ぶん描いてから 1 回だけ乗算する
 * （影同士が重なっても二重に暗くならない）。
 */
export function drawShadowPass(ctx, scale, casters, pass, opts) {
  const black = opts.blend === 'black';
  const color = black ? '#000000' : opts.shade;
  const merge = opts.merge && pass.uniform;
  const target = merge ? opts.mask : ctx.canvas;
  const tctx = merge ? opts.mask.getContext('2d') : ctx;
  const viewW = ctx.canvas.width / scale;
  const viewH = ctx.canvas.height / scale;

  tctx.imageSmoothingEnabled = false; // 最近傍サンプリング＝ドットを崩さない
  if (merge) {
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = 1;
    tctx.clearRect(0, 0, target.width, target.height);
  } else {
    // 推奨: 乗算。NG例: 黒の半透明を普通に重ねる
    ctx.globalCompositeOperation = black ? 'source-over' : 'multiply';
  }

  let strength = 0;
  for (const c of casters) {
    const p = pass.paramsFor(c);
    if (!p || p.strength <= 0.004) continue;
    const gx = Math.round(c.x) - opts.camX;
    // 正しくは常に地面の位置。jumpBug のときだけ本体と一緒に浮かせる（NG例）
    const gy = Math.round(c.y - (opts.jumpBug ? c.z || 0 : 0)) - opts.camY;
    if (gx < -90 || gx > viewW + 90 || gy < -90 || gy > viewH + 120) continue;
    const frame = c.frame;
    const sil = silhouette(frame.img, color);
    if (!merge) tctx.globalAlpha = black ? 0.5 * p.strength : p.strength;
    strength = p.strength;
    castShadow(tctx, sil, frame, gx, gy, p.lean, p.squash, scale);
  }
  tctx.setTransform(1, 0, 0, 1, 0, 0);

  if (merge && strength > 0) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = black ? 'source-over' : 'multiply';
    ctx.globalAlpha = black ? 0.5 * strength : strength;
    ctx.drawImage(target, 0, 0);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** デバッグ用: 接地線と、影の変換後の四角形（せん断＋圧縮された枠）を描く */
export function drawShadowGuide(ctx, caster, lean, squash, camX, camY, scale) {
  const f = caster.frame;
  const w = f.img.width;
  const h = f.img.ay;
  const ax = f.flip ? w - f.img.ax : f.img.ax;
  const gx = Math.round(caster.x) - camX;
  const gy = Math.round(caster.y) - camY;
  const tr = (px, py) => [(gx + px - lean * py) * scale, (gy - squash * py) * scale];
  const pts = [tr(-ax, 0), tr(w - ax, 0), tr(w - ax, -h), tr(-ax, -h)];
  ctx.save();
  ctx.lineWidth = Math.max(1, scale / 3);
  ctx.strokeStyle = 'rgba(80, 230, 255, 0.85)';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.stroke();
  // 接地線（ここが影の原点）
  ctx.strokeStyle = 'rgba(255, 60, 200, 0.95)';
  ctx.lineWidth = Math.max(2, scale / 2);
  ctx.beginPath();
  ctx.moveTo((gx - ax) * scale, gy * scale);
  ctx.lineTo((gx - ax + w) * scale, gy * scale);
  ctx.stroke();
  ctx.restore();
}
