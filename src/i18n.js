// 画面の文言（日本語がデフォルト、英語に切り替え可能）

const DICT = {
  ja: {
    subtitle: 'スプライトの今のフレームを「せん断＋圧縮」して地面に乗算する、ドット絵のキャストシャドウ実験室',
    controls: '操作: WASD / 矢印キーで移動 ・ 画面クリック（タップ）でその場所へ歩く',
    grpTime: '時刻と太陽',
    time: '時刻',
    play: '再生',
    pause: '一時停止',
    speed: '速さ',
    linkSun: '時刻に連動（set_sun）',
    linkSunHint: 'オフにすると lean を手動で動かせます（影の強さは常に最大）',
    lean: 'lean（傾き）',
    squash: 'squash（潰れ）',
    autoSquash: 'squash = 0.12 + 0.24·|lean| で自動計算',
    presets: 'プリセット',
    morning: '朝 7:00',
    noon: '正午',
    evening: '夕方 17:00',
    night: '夜 22:00',
    grpLook: '影の見た目',
    shade: '影色（乗算色）',
    blend: '合成方法',
    blendMul: '乗算（推奨）',
    blendBlack: '黒50%を上に重ねる（NG例）',
    res: '影の解像度',
    resNative: 'ネイティブ 320×180（推奨）',
    resScreen: '画面解像度（NG例）',
    merge: '重なった影を統合（二重に暗くしない）',
    grpExt: '応用・NG例',
    lampShadows: '夜は街灯を点光源として影を落とす（拡張）',
    clouds: '雲の影を流す',
    jumpBug: 'ジャンプ中に影も一緒に浮かせる（NG例）',
    grpDebug: 'デバッグ',
    guides: '接地線（ピンク）と影の変換枠（水色）を表示',
    hideSprites: 'スプライトを隠して影だけ見る',
    readLight: '光源',
    lightSun: '太陽',
    lightMoon: '月',
    lightManual: '手動',
    strength: '強さ',
    formula: "x' = x + h·lean ・ y' = h·squash （h = 足元からの高さ）",
    footer: '手法の出典:',
    howto: 'しくみの解説は README を参照',
  },
  en: {
    subtitle: 'A pixel art cast shadow lab: take the sprite’s current frame, shear + squash it onto the ground, and multiply it in',
    controls: 'Controls: WASD / arrow keys to walk · click (tap) the scene to walk there',
    grpTime: 'Time & sun',
    time: 'Time',
    play: 'Play',
    pause: 'Pause',
    speed: 'Speed',
    linkSun: 'Follow the clock (set_sun)',
    linkSunHint: 'Turn off to drive lean by hand (shadow strength stays at max)',
    lean: 'lean',
    squash: 'squash',
    autoSquash: 'Auto: squash = 0.12 + 0.24·|lean|',
    presets: 'Presets',
    morning: 'Morning 7:00',
    noon: 'Noon',
    evening: 'Evening 17:00',
    night: 'Night 22:00',
    grpLook: 'Shadow look',
    shade: 'Shade (multiply color)',
    blend: 'Blend',
    blendMul: 'Multiply (recommended)',
    blendBlack: 'Black at 50% on top (bad)',
    res: 'Shadow resolution',
    resNative: 'Native 320×180 (recommended)',
    resScreen: 'Screen resolution (bad)',
    merge: 'Merge overlapping shadows (no double darkening)',
    grpExt: 'Extensions & pitfalls',
    lampShadows: 'At night, street lamps cast shadows as point lights (extension)',
    clouds: 'Drifting cloud shadows',
    jumpBug: 'Lift the shadow with the jump (bad)',
    grpDebug: 'Debug',
    guides: 'Show ground lines (pink) and the shadow transform (cyan)',
    hideSprites: 'Hide sprites, show shadows only',
    readLight: 'Light',
    lightSun: 'Sun',
    lightMoon: 'Moon',
    lightManual: 'Manual',
    strength: 'strength',
    formula: "x' = x + h·lean · y' = h·squash (h = height above the feet)",
    footer: 'Technique from:',
    howto: 'See the README for how it works',
  },
};

let lang = 'ja';

export function initLang() {
  const q = new URLSearchParams(location.search).get('lang');
  const saved = localStorage.getItem('pacsl-lang');
  lang = q === 'en' || q === 'ja' ? q : saved === 'en' ? 'en' : 'ja';
  applyLang();
}

export function setLang(l) {
  lang = l;
  localStorage.setItem('pacsl-lang', l);
  applyLang();
}

export function getLang() {
  return lang;
}

export function t(key) {
  return DICT[lang][key] ?? DICT.ja[key] ?? key;
}

function applyLang() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('active', b.dataset.lang === lang);
  document.dispatchEvent(new CustomEvent('langchange'));
}
