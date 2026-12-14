# Pixel Art Cast Shadow Lab

[日本語](README.md) | **English**

A browser lab for making a pixel art cast shadow out of a sprite's *current animation frame*.
Walk the character around, then change the time of day, the sun's lean, the shade color and the blend mode to see how the shadow responds.

▶ **Play in your browser: https://kumi0708.github.io/pixel-art-cast-shadow-lab/**

Technique: [SpriteCook — How to make a pixel art cast shadow from your sprite, in Godot and Unity](https://www.spritecook.ai/blog/pixel-art-cast-shadow-from-sprite-godot-unity).
The article explains it with Godot and Unity shaders. This repository is a from-scratch re-implementation in Canvas 2D and plain JavaScript. No code or art is taken from the article.

| Morning 8:00 (shadows fall long to the west/left) | Afternoon 16:48 (shadows fall to the east/right) |
|---|---|
| ![Morning](docs/day.png) | ![Afternoon](docs/evening.png) |
| **Night 21:30 (faint moon shadow + street lamp pools)** | **Debug view (pink = ground line, cyan = shadow transform)** |
| ![Night](docs/night.png) | ![Debug](docs/guides.png) |

---

## How to play

| Input | Action |
|---|---|
| WASD / arrow keys | Walk the hero |
| Click / tap the scene | Walk to that spot (works on phones) |
| Right panel | Time, lean / squash, shade color, blend, resolution, extensions, debug view |
| 日本語 / EN buttons | Switch the UI language (Japanese by default) |

URL parameters set the initial state, for example:
`?t=17` (start at 17:00) · `?guides=1` (show transform guides) · `?blend=black` (bad blend) · `?res=screen` (bad resolution) · `?hideSprites=1` (shadows only) · `?lang=en` (English UI)

---

## How it works

### 0. Rendering pipeline

Each frame is built from several layers at the native resolution of **320×180**:

```
┌───────────────────────────── 320×180 (native) ─────────────────────────────┐
│ ① Ground     ground texture → water sparkles → [multiply the cast shadows] │
│ ② Sprites    trees, house, people… sorted by the y of their feet           │
│ ③ Lighting   ambient × cloud shadows + street lamp pools (per pixel)       │
│ ④ Glow       lanterns, windows, fireflies (additive)                       │
└────────────────────────────────────────────────────────────────────────────┘
        ↓ upscaled by an integer factor with nearest-neighbour sampling
  draw ① → draw ② → multiply ③ → add ④ ('lighter')
```

The shadow sits **above the ground and below the sprites** (the article: above the ground, below walls, props and characters). Because it is multiplied inside the ground layer, it can never darken a character or the house.

### 1. Shadow shape: shear + squash around the feet ([`src/shadow.js`](src/shadow.js))

The shadow is the sprite's **currently displayed frame**, drawn a second time. Walk cycles and the slime's squash-and-stretch show up in the shadow for free.

For every texel, let `p` be its position relative to the ground line (y down) and `h = -p.y` its height above the ground:

```
x' = p.x + h · lean
y' = h · squash        (+y is down the screen, toward the camera)
```

- The feet row (`h = 0`) does not move, so the shadow always stays attached to the feet.
- `lean` is the sideways tilt (sun left/right). `squash` is the depth of the shadow.
- For a 40 px character with the defaults (lean −0.45, squash 0.23) the shadow is about 9 px deep and the head's shadow sits 0.45 × height to the left.

This is an affine transform with the feet as origin, so it is a single Canvas 2D `setTransform(a, b, c, d, e, f)` (`x' = a·x + c·y + e`, `y' = b·x + d·y + f`):

```js
// x axis = (1, 0), y axis = (-lean, -squash): the same Transform2D as the Godot version
ctx.setTransform(scale * (flip ? -1 : 1), 0, -lean * scale, -squash * scale, gx * scale, gy * scale);
ctx.drawImage(silhouette, -anchorX, -anchorY);
```

- `d = -squash` is negative, so the image is flipped vertically and falls forward from the feet.
- Facing left (`flip`) is just `a = -1`. The mirror axis is the feet's x, so the sprite flip and the shadow flip always match.

### 2. Sun position → lean / squash (`set_sun`)

As in the article, the sun is a single number:

```
squash = 0.12 + 0.24 · |lean|      (lean: -0.75 = low morning sun on the right, 0 = noon, +0.75 = low evening sun on the left)
```

The app derives lean from the clock (`sunLight()` in [`src/main.js`](src/main.js)):

```js
const ang = Math.PI * (time - 6) / 12;  // 6:00 = 0, 12:00 = π/2, 18:00 = π
lean = -0.75 * Math.cos(ang);           // morning -0.75 (shadow left), evening +0.75 (shadow right)
strength = smoothstep(-0.04, 0.16, Math.sin(ang)); // fade at sunrise / sunset
```

At night the same formula, shifted by 12 hours, drives a **moon** at 0.4 strength. Untick "Follow the clock" to drive lean / squash with the sliders.

### 3. Every sprite shares the same ground line (anchor) ([`src/art.js`](src/art.js))

The shadow's origin is the bottom edge of the row the feet stand on. The article's main pitfall is **empty rows below the feet make the shadow float**. Every sprite here is generated so that

- the feet (tree roots, house foundation) are on the **bottom row of the image**, and
- each canvas carries `ax` (feet x) and `ay = image height` (ground line).

This is the same thing as "Pivot = Bottom" in Unity.

### 4. Alpha only, multiply blend

The shadow ignores the sprite's colors and uses **alpha only**. The GPU shader is

```glsl
// Godot: render_mode blend_mul;  Unity: Blend DstColor Zero
COLOR = vec4(mix(vec3(1.0), shade, a), 1.0);
```

Canvas 2D gets the same result in two steps:

1. **Silhouette**: fill the shade color over the sprite with `globalCompositeOperation = 'source-in'`. Alpha is kept, color becomes `shade` (cached per color).
2. **Multiply**: draw onto the ground with `globalCompositeOperation = 'multiply'`. With alpha, Canvas multiply gives
   `result = dst · (1 − a) + dst · shade · a = dst · (1 − a + a · shade)`,
   which is exactly the shader's `mix(white, shade, a)` multiplied in.

The default shade is the article's **(0.40, 0.44, 0.60) = `#667099`**, a cool blue-grey. Because it multiplies, bright grass stays brighter than dark dirt inside the shadow, and the ground texture shows through.

The **bad option "Black at 50% on top"** turns grass and dirt into the same muddy grey and wipes out the ground texture.

| Multiply (recommended) | Black at 50% (bad) |
|---|---|
| ![Multiply](docs/zoom_multiply.png) | ![Black](docs/zoom_black.png) |

### 5. Pixel snapping: draw at native resolution, then scale by an integer

A sheared edge drawn at screen resolution gets **stair steps finer than the art pixels**.
Everything here is drawn into a 320×180 canvas and then upscaled by an **integer** factor with `imageSmoothingEnabled = false` (the factor comes from the window size and `devicePixelRatio`).
The shadow itself is also drawn with `imageSmoothingEnabled = false` (nearest-neighbour), so each output pixel picks exactly one texel of the source frame and the shadow matches the art's grid.

Each silhouette gets a 1 px transparent border so that edge anti-aliasing from the skew never touches opaque texels.

The **bad option "Screen resolution"** draws only the shadows straight into the big upscaled canvas. Their slanted edges become finer than the art and look pasted on (compare the street lamp's shadow edge below).

| Native (recommended) | Screen resolution (bad) |
|---|---|
| ![Native](docs/zoom_multiply.png) | ![Screen resolution](docs/zoom_screenres.png) |

### 6. Jumps keep the shadow on the ground

Slimes lift their body by `z` when they hop, but the shadow's origin is always the **ground `y`**. Tick "Lift the shadow with the jump (bad)" to reproduce the mistake the article warns about: the shadow rises with the body.

### 7. Overlapping shadows (extension)

Multiplies stack, so a person standing in a tree's shadow gets darker twice (the article calls this expected).
"Merge overlapping shadows" draws every silhouette into an offscreen mask first (same opaque color, so overlaps don't change anything), then multiplies that mask **once**.

### 8. Street lamps as point lights (extension, not in the article)

The article covers one sun. The same transform also approximates point lights. Each lamp is treated as a light `LH = 22 px` high, and per caster:

```
dx, dy = caster feet − lamp base
lean   = dx / LH                 (fall away from the light)
squash = 0.8 · dy / LH           (negative when the caster is behind the lamp → shadow goes up the screen)
power  = night × 0.85 × (1 − distance / 66)^0.7
```

Each lamp gets its own shadow pass. Walk around a lamp and your shadow swings around you.

### 9. Lighting ([`src/lighting.js`](src/lighting.js))

- **Ambient**: a multiply color interpolated from keyframes (night blue → dawn → white noon → sunset → night).
- **Cloud shadows**: a 256×256 tileable fractal noise that scrolls, quantized to 3 steps and multiplied.
- **Lamp and window pools**: distance falloff computed for each of the 320×180 pixels and quantized to 4 steps with a **4×4 Bayer dither**, so you get pixel-art light rings instead of smooth gradients. The pools are ellipses squashed vertically to match the top-down 3/4 view.
- **Glow**: lanterns, windows and fireflies are added last with `lighter`.

### 10. All the pixel art is generated in code ([`src/pixel.js`](src/pixel.js), [`src/art.js`](src/art.js), [`src/world.js`](src/world.js))

There are no image files.

- **`PixelGrid`**: a grid you place colors on one pixel at a time. Shapes come from `rect` / `ellipse`; `outline()` adds a 1 px outline around the opaque pixels before the grid becomes a canvas.
- **People**: 3 characters (hero, farmer, mage) × 3 directions (down, up, side) × 4 walk frames + 1 idle frame, with leg lift, arm swing, body bob and a fluttering scarf. Facing left is the side view mirrored.
- **Trees and bushes**: canopies built from several circles, shaded in 5 tones from "sphere normal · light from the top-left" + value noise + Bayer dither. Broadleaf, autumn and pine.
- **Buildings and props**: a timber-framed cottage (day, and night with lit windows), well, street lamps, fences, sign, barrels, crates, rocks, mushrooms, swaying grass tufts.
- **Ground**: the 640×400 world is generated pixel by pixel: two fractal noises for the grass, distance to polylines for the dirt paths, a noise-edged ellipse for the pond (colored by depth), cobblestones at the door, flowers and water lilies. Seeds are fixed, so the village is always the same.
- **Life**: villagers wander around their homes, slimes hop (squash → stretch in the air → squash on landing), and there is chimney smoke, water sparkle, butterflies and fireflies at night.

### 11. Mapping to the article (Godot / Unity)

| Article | This repository |
|---|---|
| `mix(white, shade, a)` in `cast_shadow.gdshader` / `CastShadow2D.shader` | `silhouette()` (single color via `source-in`) |
| `blend_mul` / `Blend DstColor Zero` | `globalCompositeOperation = 'multiply'` |
| Transform2D in `_draw()`, shear in the Unity vertex shader | `setTransform(±1, 0, -lean, -squash, gx, gy)` in `castShadow()` |
| `set_sun(lean)` | `sunLight()` and `squashFromLean()` |
| Godot Stretch Mode = viewport / Unity Pixel Perfect Camera | draw into a 320×180 canvas, integer nearest-neighbour upscale |
| Unity Pivot = Bottom / Godot node position = ground line | `ax` / `ay` on each sprite canvas |
| z_index / Sorting Layer puts the shadow under characters | shadow multiplied inside the ground layer, sprites drawn after |

---

## Files

```
index.html        page and control panel
style.css         styles
src/main.js       game loop, input, characters, lights → shadow passes, compositing, UI
src/shadow.js     the cast shadow itself (transform, silhouette, multiply, merge, debug guides)
src/lighting.js   ambient, clouds, lamp pools (dithered)
src/art.js        procedural sprite generation
src/world.js      ground texture, prop layout, collisions
src/pixel.js      PixelGrid, noise, Bayer matrix, RNG
src/i18n.js       Japanese / English strings
docs/             screenshots for the README
```

## Run locally

The page uses ES modules, so it will not run from `file://`. Serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/. There is no build step and no dependencies.

## License

MIT License. The technique comes from the SpriteCook article linked above.
