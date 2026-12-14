// =====================================================================
//  メインループ: 更新 → 影 → スプライト → ライティング → 合成
// =====================================================================

import { makeCanvas, rng } from './pixel.js';
import { buildArt } from './art.js';
import { WORLD_W, WORLD_H, buildGround, buildSparkles, buildProps, buildBlockers, isBlocked } from './world.js';
import { squashFromLean, drawShadowPass, drawShadowGuide } from './shadow.js';
import { Lighting, ambientAt, nightFactor } from './lighting.js';
import { initLang, setLang, t } from './i18n.js';

const VW = 320; // ゲームのネイティブ解像度
const VH = 180;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

// ---------------------------------------------------------------------
// 状態
// ---------------------------------------------------------------------
const state = {
  time: 8,
  playing: true,
  speed: 1,
  linkSun: true,
  lean: -0.45,
  squash: 0.228,
  autoSquash: true,
  shade: '#667099',
  blend: 'multiply',
  res: 'native',
  merge: false,
  lampShadows: true,
  clouds: true,
  jumpBug: false,
  guides: false,
  hideSprites: false,
};

// ---------------------------------------------------------------------
// アセットとワールド
// ---------------------------------------------------------------------
const art = buildArt();
const ground = buildGround();
const sparkles = buildSparkles();
const props = buildProps(art);
const blockers = buildBlockers(props);
for (const p of props) p.frame = { img: p.img, flip: false };
const lamps = props.filter((p) => p.kind === 'lamp');
const cottage = props.find((p) => p.kind === 'cottage');

// ---------------------------------------------------------------------
// キャラクター
// ---------------------------------------------------------------------
class Walker {
  constructor(set, x, y, speed) {
    this.set = set;
    this.x = x;
    this.y = y;
    this.z = 0;
    this.speed = speed;
    this.dir = 'down';
    this.dist = 0;
    this.moving = false;
    this.castShadow = true;
    this.frame = { img: set.down[4], flip: false };
  }
  /** 速度ベクトルで移動（軸ごとに当たり判定） */
  step(vx, vy, dt) {
    const len = Math.hypot(vx, vy);
    this.moving = len > 0.01;
    if (!this.moving) return false;
    const dx = (vx / len) * this.speed * dt;
    const dy = (vy / len) * this.speed * dt;
    const ox = this.x;
    const oy = this.y;
    if (!isBlocked(blockers, this.x + dx, this.y)) this.x += dx;
    if (!isBlocked(blockers, this.x, this.y + dy)) this.y += dy;
    const moved = Math.hypot(this.x - ox, this.y - oy);
    this.dist += moved;
    if (Math.abs(vx) > Math.abs(vy)) this.dir = vx < 0 ? 'left' : 'right';
    else this.dir = vy < 0 ? 'up' : 'down';
    return moved > 0.2 * this.speed * dt;
  }
  updateFrame(time) {
    const frames = this.set[this.dir === 'left' || this.dir === 'right' ? 'side' : this.dir];
    const idx = this.moving ? Math.floor(this.dist / 5) % 4 : Math.floor(time * 1.4 + this.x * 0.1) % 2 ? 4 : 0;
    this.frame.img = frames[idx];
    this.frame.flip = this.dir === 'left';
  }
}

class Villager extends Walker {
  constructor(set, x, y, seed) {
    super(set, x, y, 22);
    this.home = [x, y];
    this.r = rng(seed);
    this.target = null;
    this.wait = 1 + this.r() * 2;
    this.stuck = 0;
  }
  update(dt) {
    if (!this.target) {
      this.moving = false;
      this.wait -= dt;
      if (this.wait <= 0) {
        this.target = [this.home[0] + (this.r() - 0.5) * 150, this.home[1] + (this.r() - 0.5) * 90];
        this.stuck = 0;
      }
      return;
    }
    const dx = this.target[0] - this.x;
    const dy = this.target[1] - this.y;
    if (Math.hypot(dx, dy) < 2) return this.rest();
    if (!this.step(dx, dy, dt)) {
      this.stuck += dt;
      if (this.stuck > 0.4) this.rest();
    }
  }
  rest() {
    this.target = null;
    this.moving = false;
    this.wait = 1.5 + this.r() * 3;
  }
}

class Slime {
  constructor(frames, x, y, seed) {
    this.frames = frames;
    this.x = x;
    this.y = y;
    this.z = 0;
    this.r = rng(seed);
    this.castShadow = true;
    this.phase = 'wait';
    this.t = this.r() * 1.5;
    this.vx = 0;
    this.vy = 0;
    this.flip = false;
    this.frame = { img: frames[0], flip: false };
  }
  update(dt, time) {
    this.t -= dt;
    let fi = 0;
    if (this.phase === 'wait') {
      fi = Math.floor(time * 2 + this.x) % 2 ? 0 : 1;
      if (this.t <= 0) {
        this.phase = 'crouch';
        this.t = 0.16;
        const a = this.r() * Math.PI * 2;
        this.vx = Math.cos(a) * 36;
        this.vy = Math.sin(a) * 24;
        this.flip = this.vx < 0;
      }
    } else if (this.phase === 'crouch') {
      fi = 1;
      if (this.t <= 0) {
        this.phase = 'air';
        this.t = 0.5;
      }
    } else if (this.phase === 'air') {
      fi = 2;
      const p = 1 - this.t / 0.5;
      this.z = Math.sin(Math.PI * clamp(p, 0, 1)) * 14;
      const nx = this.x + this.vx * dt;
      const ny = this.y + this.vy * dt;
      if (!isBlocked(blockers, nx, this.y)) this.x = nx;
      if (!isBlocked(blockers, this.x, ny)) this.y = ny;
      if (this.t <= 0) {
        this.z = 0;
        this.phase = 'land';
        this.t = 0.12;
      }
    } else if (this.phase === 'land') {
      fi = 1;
      if (this.t <= 0) {
        this.phase = 'wait';
        this.t = 0.6 + this.r() * 1.6;
      }
    }
    this.frame.img = this.frames[fi];
    this.frame.flip = this.flip;
  }
}

const player = new Walker(art.hero, 162, 152, 52);
const villagers = [new Villager(art.farmer, 262, 232, 3), new Villager(art.mage, 420, 246, 8)];
const slimes = [
  new Slime(art.slimes[0], 380, 280, 1),
  new Slime(art.slimes[1], 130, 252, 2),
  new Slime(art.slimes[2], 520, 196, 3),
];
const entities = [player, ...villagers, ...slimes];

// 煙・ホタル・チョウ
const smoke = [];
let smokeTimer = 0;
const fr = rng(5);
const fireflies = Array.from({ length: 34 }, () => ({
  x: 30 + fr() * (WORLD_W - 60),
  y: 30 + fr() * (WORLD_H - 60),
  ph: fr() * 6.28,
  sp: 0.5 + fr(),
}));
const butterflies = Array.from({ length: 7 }, () => ({
  x: 40 + fr() * (WORLD_W - 80),
  y: 40 + fr() * (WORLD_H - 80),
  ph: fr() * 6.28,
  c: ['#ffffff', '#ffd34d', '#ff9ec2', '#9fd8ff'][Math.floor(fr() * 4)],
}));

// ---------------------------------------------------------------------
// キャンバス（レイヤー）
// ---------------------------------------------------------------------
const canvas = document.getElementById('game');
const dctx = canvas.getContext('2d');
const groundLayer = makeCanvas(VW, VH); // 地面 + （ネイティブ時は）影
const spriteLayer = makeCanvas(VW, VH); // Y ソートしたスプライト
const glowLayer = makeCanvas(VW, VH); // 加算する発光
const nativeMask = makeCanvas(VW, VH); // 影統合用マスク
let screenMask = makeCanvas(VW, VH);
const gctx = groundLayer.getContext('2d');
const sctx = spriteLayer.getContext('2d');
const lctx = glowLayer.getContext('2d');
const lighting = new Lighting(VW, VH);
let scale = 2;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const wrap = document.querySelector('.stage-wrap');
  const availW = (wrap.clientWidth - 6) * dpr;
  const availH = Math.max(240, window.innerHeight - 150) * dpr;
  // 整数倍でのみ拡大する（ドットが均一な大きさになる）
  scale = Math.max(1, Math.min(Math.floor(availW / VW), Math.floor(availH / VH)));
  canvas.width = VW * scale;
  canvas.height = VH * scale;
  canvas.style.width = `${(VW * scale) / dpr}px`;
  canvas.style.height = `${(VH * scale) / dpr}px`;
  screenMask = makeCanvas(canvas.width, canvas.height);
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------------
// 入力
// ---------------------------------------------------------------------
const keys = new Set();
let moveTarget = null;
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
    keys.add(k);
    moveTarget = null;
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

let camX = 0;
let camY = 0;
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  moveTarget = [((e.clientX - r.left) / r.width) * VW + camX, ((e.clientY - r.top) / r.height) * VH + camY];
});

// ---------------------------------------------------------------------
// 光源（太陽・月・街灯）→ 影パス
// ---------------------------------------------------------------------

/** 時刻から太陽/月の lean と強さを決める（記事の set_sun 相当） */
function sunLight() {
  if (!state.linkSun) {
    const lean = state.lean;
    return { kind: 'manual', lean, squash: state.autoSquash ? squashFromLean(lean) : state.squash, strength: 1 };
  }
  const ang = (Math.PI * (state.time - 6)) / 12; // 6時=0, 12時=π/2, 18時=π
  const alt = Math.sin(ang);
  let kind, lean, strength;
  if (alt > -0.04) {
    // 朝は太陽が右（東）→ 影は左へ（lean < 0）。夕方はその逆。
    kind = 'sun';
    lean = clamp(-0.75 * Math.cos(ang), -0.75, 0.75);
    strength = smooth(-0.04, 0.16, alt);
  } else {
    kind = 'moon';
    lean = clamp(-0.75 * Math.cos(ang - Math.PI), -0.75, 0.75);
    strength = 0.4 * smooth(0.04, 0.3, -alt);
  }
  const squash = state.autoSquash ? squashFromLean(lean) : state.squash;
  return { kind, lean, squash, strength };
}

function buildPasses(sun, night) {
  const passes = [
    {
      uniform: true,
      paramsFor: () => sun,
    },
  ];
  if (state.lampShadows && night > 0.02) {
    // 拡張: 街灯を「高さ LH の点光源」とみなし、キャスターごとに lean / squash を求める
    const R = 66;
    const LH = 22;
    for (const L of lamps) {
      passes.push({
        uniform: false,
        paramsFor: (c) => {
          if (c === L || c.kind === 'cottage') return null;
          const dx = c.x - L.x;
          const dy = c.y - L.y;
          const dist = Math.hypot(dx, dy * 1.35);
          if (dist > R || dist < 2) return null;
          let squash = clamp((dy / LH) * 0.8, -1, 1);
          if (Math.abs(squash) < 0.1) squash = dy < 0 ? -0.1 : 0.1;
          return {
            lean: clamp(dx / LH, -1.4, 1.4),
            squash,
            strength: night * 0.85 * Math.pow(1 - dist / R, 0.7),
          };
        },
      });
    }
  }
  return passes;
}

// ---------------------------------------------------------------------
// 更新と描画
// ---------------------------------------------------------------------
let last = performance.now();
let elapsed = 0;
let uiTimer = 0;

function update(dt) {
  if (state.playing) state.time = (state.time + (dt * state.speed) / 4) % 24; // ×1 で 1 時間 = 4 秒

  // プレイヤー
  let vx = 0;
  let vy = 0;
  if (keys.has('arrowleft') || keys.has('a')) vx -= 1;
  if (keys.has('arrowright') || keys.has('d')) vx += 1;
  if (keys.has('arrowup') || keys.has('w')) vy -= 1;
  if (keys.has('arrowdown') || keys.has('s')) vy += 1;
  if (!vx && !vy && moveTarget) {
    vx = moveTarget[0] - player.x;
    vy = moveTarget[1] - player.y;
    if (Math.hypot(vx, vy) < 2) {
      moveTarget = null;
      vx = vy = 0;
    }
  }
  const ok = player.step(vx, vy, dt);
  if (moveTarget && !ok && player.moving) moveTarget = null;
  player.updateFrame(elapsed);

  for (const v of villagers) {
    v.update(dt);
    v.updateFrame(elapsed);
  }
  for (const s of slimes) s.update(dt, elapsed);

  // 夜は灯り付きの絵に差し替え、草は風で揺らす
  const night = nightFactor(state.time);
  for (const p of props) {
    if (p.night) p.frame.img = night > 0.35 ? p.night : p.img;
    if (p.frames) {
      const s = Math.sin(elapsed * 2.2 + p.phase + p.x * 0.03);
      p.frame.img = p.frames[s > 0.45 ? 2 : s < -0.45 ? 0 : 1];
    }
  }

  // 煙突の煙
  smokeTimer -= dt;
  if (smokeTimer <= 0) {
    smokeTimer = 0.32;
    smoke.push({
      x: cottage.x - cottage.img.ax + art.cottage.chimney[0] + (Math.random() - 0.5) * 3,
      y: cottage.y - cottage.img.ay - 1,
      life: 0,
      vx: 4 + Math.random() * 3,
    });
  }
  for (const s of smoke) {
    s.life += dt;
    s.x += s.vx * dt;
    s.y -= 9 * dt;
  }
  while (smoke.length && smoke[0].life > 3.2) smoke.shift();

  camX = Math.round(clamp(player.x - VW / 2, 0, WORLD_W - VW));
  camY = Math.round(clamp(player.y - 12 - VH / 2, 0, WORLD_H - VH));
}

function drawSprite(ctx, d) {
  const f = d.frame;
  const gx = Math.round(d.x) - camX;
  const gy = Math.round(d.y - (d.z || 0)) - camY;
  if (gx < -80 || gx > VW + 80 || gy < -10 || gy > VH + 80) return;
  if (f.flip) {
    ctx.setTransform(-1, 0, 0, 1, gx, gy);
    ctx.drawImage(f.img, -f.img.ax, -f.img.ay);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    ctx.drawImage(f.img, gx - f.img.ax, gy - f.img.ay);
  }
}

function render() {
  const night = nightFactor(state.time);
  const sun = sunLight();
  const casters = [...props, ...entities];
  const passes = buildPasses(sun, night);
  const shadowOpts = {
    blend: state.blend,
    shade: state.shade,
    merge: state.merge,
    jumpBug: state.jumpBug,
    camX,
    camY,
  };

  // 1) 地面
  gctx.setTransform(1, 0, 0, 1, 0, 0);
  gctx.globalCompositeOperation = 'source-over';
  gctx.globalAlpha = 1;
  gctx.drawImage(ground, -camX, -camY);
  for (const s of sparkles) {
    const v = Math.sin(elapsed * s.sp + s.ph);
    if (v > 0.9) {
      gctx.fillStyle = v > 0.97 ? '#ffffff' : '#a8e2f5';
      gctx.fillRect(s.x - camX, s.y - camY, v > 0.97 ? 1 : 2, 1);
    }
  }
  if (moveTarget) {
    const tx = Math.round(moveTarget[0]) - camX;
    const ty = Math.round(moveTarget[1]) - camY;
    const r = 2 + (Math.floor(elapsed * 6) % 2);
    gctx.fillStyle = '#ffe680';
    for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r], [0, r]]) gctx.fillRect(tx + ox, ty + oy, 1, 1);
  }

  // 2) 影（ネイティブ解像度なら地面レイヤーに直接）
  if (state.res === 'native') {
    for (const pass of passes) drawShadowPass(gctx, 1, casters, pass, { ...shadowOpts, mask: nativeMask });
  }

  // 3) スプライト（足元の y でソート）
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, VW, VH);
  if (!state.hideSprites) {
    const drawables = [...props, ...entities].sort((a, b) => a.y - b.y || a.x - b.x);
    for (const d of drawables) drawSprite(sctx, d);
    // 蝶（昼のみ）
    if (night < 0.5) {
      for (const b of butterflies) {
        const bx = Math.round(b.x + Math.sin(elapsed * 0.7 + b.ph) * 30) - camX;
        const by = Math.round(b.y + Math.sin(elapsed * 1.3 + b.ph * 2) * 12 - 10) - camY;
        const flap = Math.floor(elapsed * 10 + b.ph) % 2;
        sctx.fillStyle = b.c;
        if (flap) {
          sctx.fillRect(bx - 1, by, 1, 1);
          sctx.fillRect(bx + 1, by, 1, 1);
        } else {
          sctx.fillRect(bx - 1, by - 1, 1, 1);
          sctx.fillRect(bx + 1, by - 1, 1, 1);
        }
        sctx.fillStyle = '#2a1d2e';
        sctx.fillRect(bx, by, 1, 1);
      }
    }
    // 煙
    for (const s of smoke) {
      const a = Math.max(0, 1 - s.life / 3.2);
      const size = 2 + Math.floor(s.life * 1.2);
      sctx.globalAlpha = a * 0.55;
      sctx.fillStyle = s.life < 1 ? '#d8d4dc' : '#b5b0bd';
      sctx.fillRect(Math.round(s.x) - camX, Math.round(s.y) - camY, size, size);
    }
    sctx.globalAlpha = 1;
  }

  // 4) ライティング（環境光・雲・街灯）
  const amb = ambientAt(state.time);
  const lights = [];
  for (const L of lamps) lights.push({ x: L.x, y: L.y - 3, r: 72, color: [1.0, 0.86, 0.6], k: night * 0.95 });
  for (const [wx, wy, ww] of art.cottage.windows) {
    lights.push({
      x: cottage.x - cottage.img.ax + wx + ww / 2,
      y: cottage.y + 8,
      r: 30,
      color: [1.0, 0.8, 0.5],
      k: night * 0.7,
    });
  }
  const sunUp = sun.kind === 'sun' || sun.kind === 'manual' ? 1 - night : 0;
  lighting.update(camX, camY, amb, lights, {
    amount: state.clouds ? 0.2 * sunUp : 0,
    ox: Math.floor(elapsed * 7),
    oy: Math.floor(elapsed * 3),
  });

  // 5) 発光（加算）
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.clearRect(0, 0, VW, VH);
  if (night > 0.02) {
    lctx.globalCompositeOperation = 'lighter';
    for (const L of lamps) {
      const x = L.x - camX;
      const y = L.y - 27 - camY;
      for (const [r, a] of [[9, 0.12], [6, 0.18], [3, 0.35]]) {
        lctx.fillStyle = `rgba(255, 196, 110, ${a * night})`;
        lctx.beginPath();
        lctx.arc(x, y, r, 0, Math.PI * 2);
        lctx.fill();
      }
    }
    for (const [wx, wy, ww, wh] of art.cottage.windows) {
      lctx.fillStyle = `rgba(255, 180, 80, ${0.35 * night})`;
      lctx.fillRect(cottage.x - cottage.img.ax + wx - camX, cottage.y - cottage.img.ay + wy - camY, ww, wh);
    }
    for (const f of fireflies) {
      const blink = Math.sin(elapsed * 2.5 * f.sp + f.ph);
      if (blink < 0.2) continue;
      const x = Math.round(f.x + Math.sin(elapsed * 0.6 * f.sp + f.ph) * 14) - camX;
      const y = Math.round(f.y + Math.cos(elapsed * 0.45 * f.sp + f.ph) * 9) - camY;
      lctx.fillStyle = `rgba(220, 255, 120, ${blink * night})`;
      lctx.fillRect(x, y, 1, 1);
      lctx.fillStyle = `rgba(160, 255, 90, ${0.25 * blink * night})`;
      lctx.fillRect(x - 1, y, 3, 1);
      lctx.fillRect(x, y - 1, 1, 3);
    }
    lctx.globalCompositeOperation = 'source-over';
  }

  // 6) 合成（整数倍の最近傍拡大）
  const W = canvas.width;
  const H = canvas.height;
  dctx.setTransform(1, 0, 0, 1, 0, 0);
  dctx.imageSmoothingEnabled = false;
  dctx.globalCompositeOperation = 'source-over';
  dctx.globalAlpha = 1;
  dctx.drawImage(groundLayer, 0, 0, W, H);
  if (state.res === 'screen') {
    // NG例: 拡大後の画面解像度で影を描く → 斜めの縁がドットより細かくなる
    for (const pass of passes) drawShadowPass(dctx, scale, casters, pass, { ...shadowOpts, mask: screenMask });
  }
  dctx.drawImage(spriteLayer, 0, 0, W, H);
  dctx.globalCompositeOperation = 'multiply';
  dctx.drawImage(lighting.canvas, 0, 0, W, H);
  dctx.globalCompositeOperation = 'lighter';
  dctx.drawImage(glowLayer, 0, 0, W, H);
  dctx.globalCompositeOperation = 'source-over';

  if (state.guides) {
    for (const c of casters) {
      if (!c.castShadow || c.kind === 'tuft' || c.kind === 'mushroom') continue;
      const gx = c.x - camX;
      const gy = c.y - camY;
      if (gx < -60 || gx > VW + 60 || gy < -20 || gy > VH + 60) continue;
      drawShadowGuide(dctx, c, sun.lean, sun.squash, camX, camY, scale);
    }
  }
  return sun;
}

// ---------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const ui = {
  time: $('time'),
  play: $('playBtn'),
  speed: $('speed'),
  linkSun: $('linkSun'),
  lean: $('lean'),
  squash: $('squash'),
  autoSquash: $('autoSquash'),
  leanVal: $('leanVal'),
  squashVal: $('squashVal'),
  clock: $('clock'),
  clockIcon: $('clockIcon'),
  readout: $('readout'),
};

function syncPlay() {
  ui.play.textContent = state.playing ? `❚❚ ${t('pause')}` : `▶ ${t('play')}`;
}
document.addEventListener('langchange', syncPlay);

ui.time.addEventListener('input', () => {
  state.time = parseFloat(ui.time.value);
});
ui.play.addEventListener('click', () => {
  state.playing = !state.playing;
  syncPlay();
});
ui.speed.addEventListener('change', () => (state.speed = parseFloat(ui.speed.value)));
for (const b of document.querySelectorAll('[data-time]')) {
  b.addEventListener('click', () => {
    state.time = parseFloat(b.dataset.time);
    state.linkSun = true;
    ui.linkSun.checked = true;
  });
}
ui.linkSun.addEventListener('change', () => (state.linkSun = ui.linkSun.checked));
ui.lean.addEventListener('input', () => {
  state.lean = parseFloat(ui.lean.value);
  state.linkSun = false; // 手で動かしたら連動を切る
  ui.linkSun.checked = false;
});
ui.squash.addEventListener('input', () => {
  state.squash = parseFloat(ui.squash.value);
  state.autoSquash = false;
  ui.autoSquash.checked = false;
});
ui.autoSquash.addEventListener('change', () => (state.autoSquash = ui.autoSquash.checked));
$('shade').addEventListener('input', (e) => (state.shade = e.target.value));
for (const r of document.querySelectorAll('input[name="blend"]')) r.addEventListener('change', () => (state.blend = r.value));
for (const r of document.querySelectorAll('input[name="res"]')) r.addEventListener('change', () => (state.res = r.value));
for (const id of ['merge', 'lampShadows', 'clouds', 'jumpBug', 'guides', 'hideSprites']) {
  $(id).addEventListener('change', (e) => (state[id] = e.target.checked));
}
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));

function updateUI(sun) {
  const hh = Math.floor(state.time);
  const mm = Math.floor((state.time - hh) * 60);
  ui.clock.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  ui.clockIcon.textContent = sun.kind === 'moon' ? '☾' : '☀';
  if (document.activeElement !== ui.time) ui.time.value = state.time;
  if (state.linkSun) ui.lean.value = sun.lean;
  if (state.autoSquash) ui.squash.value = sun.squash;
  ui.leanVal.textContent = sun.lean.toFixed(2);
  ui.squashVal.textContent = sun.squash.toFixed(3);
  const name = { sun: t('lightSun'), moon: t('lightMoon'), manual: t('lightManual') }[sun.kind];
  ui.readout.textContent = `${t('readLight')}: ${name}  lean ${sun.lean.toFixed(2)}  squash ${sun.squash.toFixed(3)}  ${t('strength')} ${sun.strength.toFixed(2)}`;
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dt;
  update(dt);
  const sun = render();
  uiTimer -= dt;
  if (uiTimer <= 0) {
    uiTimer = 0.1;
    updateUI(sun);
  }
  requestAnimationFrame(loop);
}

initLang();
syncPlay();
resize();
// URL パラメータで初期時刻を指定可能（例: ?t=18）
// その他の真偽値オプションも ?guides=1&merge=1 のように指定できる。?res=screen&blend=black も可
const params = new URLSearchParams(location.search);
const qt = parseFloat(params.get('t'));
if (!Number.isNaN(qt)) state.time = clamp(qt, 0, 23.99);
for (const [k, v] of params) {
  if (typeof state[k] === 'boolean') state[k] = v === '1' || v === 'true';
  if ((k === 'res' || k === 'blend') && typeof v === 'string') state[k] = v;
}
// UI にも反映
ui.linkSun.checked = state.linkSun;
for (const id of ['merge', 'lampShadows', 'clouds', 'jumpBug', 'guides', 'hideSprites']) $(id).checked = state[id];
for (const r of document.querySelectorAll('input[name="blend"]')) r.checked = r.value === state.blend;
for (const r of document.querySelectorAll('input[name="res"]')) r.checked = r.value === state.res;
syncPlay();
requestAnimationFrame(loop);

// デバッグ用にコンソールから触れるようにしておく
window.__lab = { state, groundLayer, spriteLayer, lighting, player };
