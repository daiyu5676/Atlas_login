# ERIS sign-in

The sign-in page for **ERIS** (Exim Routes Intelligence System). It is a standalone static site: plain HTML, CSS and JavaScript, with no build step, no framework and no npm packages. Everything it needs, fonts included, is in this folder, so it works offline.

- **Background:** animated star trails circling a point in the sky.
- **Card:** one dark glass card split into two equal halves.
- **Left half:** a dot-matrix Earth that spins, tilts toward the cursor and can be dragged. The ERIS logo sits on a silver plate in the top-left corner.
- **Right half:** the sign-in form (email, password, remember me, Google and Microsoft buttons).

## Requirements

| What | Version | Why |
|---|---|---|
| Node.js | 18 or newer (`.nvmrc` pins 20) | Runs the small local server in `serve.mjs`. No packages to install. |
| Browser with WebGL2 | Current Chrome, Edge, Firefox or Safari | Draws the sky and the globe. Without WebGL2 the page still works but shows plain backgrounds. |
| Python 3 + Pillow | Optional | Only needed to rebuild the globe's land map (see below). |

## Run it

```bash
npm start            # or: node serve.mjs
```

Then open http://localhost:5173. To use another port, run `node serve.mjs 8080` or set `PORT=8080`.

The page must be served over http, not opened by double-clicking `index.html`. The globe reads `assets/land-mask.png` into a canvas, and browsers block that for `file://` pages.

## Deploy

Upload the folder to any static host (Netlify, Vercel, S3, nginx and so on). You don't need `serve.mjs` in production. Upload:

```
index.html  styles.css  main.js  lib/  assets/
```

## Project structure

```
atlas_login/
├── index.html                 Page markup: sky canvas, card, globe stage, sign-in form
├── styles.css                 All styling; self-hosted @font-face at the top
├── main.js                    Sky shader, globe shader, cursor/drag control, form logic
├── lib/
│   └── shapes.js              Reads the land mask into a texture
├── assets/
│   ├── Primary Logo Black.png Logo shown on the silver plate (cropped to "ERIS")
│   ├── Primary Logo White.png Spare white version (not used by the page)
│   ├── land-mask.png          720×360 world land map for the globe's dots
│   └── fonts/                 Plus Jakarta Sans (variable 300–700) + OFL licence
├── tools/
│   └── build_land_mask.py     Rebuilds land-mask.png from Natural Earth data
├── serve.mjs                  Zero-dependency local static server
├── package.json               npm start script, Node version
└── .nvmrc / .gitignore
```

## How it works

### Background sky (`#sky` in `main.js`)
A fragment shader draws concentric rings of short arcs around a pole set right of centre, then rotates them slowly. It renders at 30 fps because the motion is slow. Change the pole position with `uPole` in `startSky()`. Density and trail length are set in `SKY_FRAG`.

### Globe (`#globe` in `main.js`)
A raymarched sphere with a grid of small raised dots, about 2.8° apart. A dot appears only where `land-mask.png` says there is land.
- **Idle spin:** `BASE_SPIN` (radians per second).
- **Cursor:** tilts the globe up to about 0.35 rad toward the pointer, anywhere on the page.
- **Drag** on the left pane: spins it, then it eases back to the idle speed.
- **Sign in:** pressing the button gives it an extra turn (`window.__eris.boost()`).

The dot size, height and colours are in `GLOBE_FRAG`, in `map()` and `main()`.

### Logo plate (`.brand-plate` in `styles.css`)
The black logo, cropped to the letters with `object-fit`, sits on a silver plate. A highlight travels round the plate's rim (an animated `conic-gradient` on `--shine-angle`), and a sheen sweeps across it every 7 seconds.

### Reduced motion
When the visitor's system asks for reduced motion, the sky stops, the globe doesn't idle-spin and the plate doesn't shine. Cursor tilt and dragging still work. On `localhost` motion is always on, so the page can be reviewed on machines with animations turned off.
- `?motion=on` forces motion on.
- `?motion=off` forces it off.

## Connecting real sign-in

The form only checks its fields in the browser for now. In `main.js`, find the `TODO: replace with the real auth call.` in the form's `submit` handler and replace the timeout with your request. For example:

```js
const res = await fetch("/api/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  credentials: "include",
  body: JSON.stringify({ email: email.value, password: password.value, remember: form.remember.checked }),
});
if (res.ok) location.assign("/app");
else { status.classList.add("is-error"); status.textContent = "That email and password don't match. Try again or reset your password."; }
```

The Google and Microsoft buttons, "Forgot password?" and "Request access" are placeholders, so point them at your own routes.

## Rebuilding the land map

`assets/land-mask.png` is already included. To regenerate it, for example at a different resolution:

```bash
pip install pillow
curl -o tools/ne_110m_land.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson
python tools/build_land_mask.py tools/ne_110m_land.geojson assets/land-mask.png
```

## Colours

Dark glass and blue only, with no yellow.

| Token | Value | Used for |
|---|---|---|
| `--space` | `#020306` | Page background |
| `--ink` / `--raised` | `#0b0d12` / `#15181f` | Card and controls |
| `--blue` | `#2f6bff` | Glows, focus rings, checkbox |
| `--blue-text` | `#6f9bff` | Links and icons (about 6.6:1 on the card) |
| `--muted` | `#9aa1ae` | Secondary text (about 7:1) |

## Credits and licences

- **Plus Jakarta Sans:** © The Plus Jakarta Sans Project Authors. SIL Open Font License 1.1 (`assets/fonts/OFL.txt`).
- **Land data:** Natural Earth, public domain.
- **ERIS logo:** © Exim Routes.
