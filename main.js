// ERIS sign-in.
//  • #sky   : star trails circling the celestial pole (page background)
//  • #globe : raymarched dot-matrix Earth that spins and follows the cursor (drag to spin it)
// Plain WebGL2, no dependencies.

import { readLandMask } from "./lib/shapes.js";

const LAND_SRC = "assets/land-mask.png";
const BASE_SPIN = 0.32;                  // rad/s when nobody is touching it

// The user's OS reports reduced motion; on localhost (or ?motion=on) we animate anyway so the
// page can be reviewed. Elsewhere reduced motion stops the sky and the globe's idle spin.
const params = new URLSearchParams(location.search);
const forceMotion = params.get("motion") === "on" ||
  (params.get("motion") !== "off" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
const reduceMotion = !forceMotion && matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.toggle("motion-ok", !reduceMotion);

const t0 = performance.now();

/* ------------------------------------------------------------------ GL helpers */

const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

function createProgram(gl, frag){
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
  gl.bindAttribLocation(prog, 0, "aPos");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const cache = {};
  return (name) => (cache[name] ??= gl.getUniformLocation(prog, name));
}

function texture(gl, unit, internal, format, type, w, h, data, filter){
  gl.activeTexture(gl.TEXTURE0 + unit);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

/* ------------------------------------------------------------------ sky */

const SKY_FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes;
uniform vec2 uPole;     // buffer px
uniform float uBand;    // buffer px per trail ring
uniform float uTime;

#define TAU 6.2831853
float h11(float n){ return fract(sin(n * 127.1 + 311.7) * 43758.5453); }

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 d = frag - uPole;
  float r = length(d);
  float a = atan(d.y, d.x);
  vec3 col = vec3(0.0);

  // three interleaved layers of concentric rings; each ring holds a few arcs (trails)
  for (int L = 0; L < 3; L++){
    float fl = float(L);
    float rr = r / uBand + fl * 0.37;
    float ring = floor(rr);
    float f = fract(rr);
    float seed = ring * 1.618 + fl * 57.0;
    if (h11(seed) < 0.62) continue;                      // most rings are empty

    float segs = 2.0 + floor(h11(seed + 1.0) * 4.0);     // arcs per ring
    float ang = a + uTime * 0.008 + h11(seed + 2.0) * TAU;
    float pos = ang / TAU * segs;
    float cell = mod(floor(pos), segs);
    float u = fract(pos);
    if (h11(seed + cell * 7.3) < 0.3) continue;

    float arc = 0.06 + 0.24 * h11(seed + 3.0);           // trail length in radians
    float len = min(arc / (TAU / segs), 0.95);
    float trail = smoothstep(0.0, 0.015, u) * (1.0 - smoothstep(len - 0.015, len, u));
    float head = mix(0.4, 1.0, clamp(u / len, 0.0, 1.0));
    float line = 1.0 - smoothstep(0.08, 0.34, abs(f - 0.5));
    float bright = 0.05 + 0.85 * pow(h11(seed + 4.0), 4.0);
    vec3 tint = mix(vec3(0.78, 0.86, 1.0), vec3(1.0), h11(seed + 5.0));
    col += tint * trail * head * line * bright;
  }

  // fade trails toward the pole, faint navy haze from the lower left
  col *= smoothstep(0.0, 80.0 * uBand / 2.6, r) * 0.85 + 0.15;
  vec2 uv = frag / uRes;
  col += vec3(0.01, 0.03, 0.09) * smoothstep(1.1, 0.0, length(uv - vec2(0.0, 0.0)));
  col += vec3(0.004, 0.01, 0.03);

  float n = fract(sin(dot(frag, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}`;

function startSky(canvas){
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) return;
  const U = createProgram(gl, SKY_FRAG);

  function resize(){
    const s = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * s);
    canvas.height = Math.round(innerHeight * s);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U("uRes"), canvas.width, canvas.height);
    // pole sits right of centre, a little low, like a long exposure aimed north
    gl.uniform2f(U("uPole"), canvas.width * 0.74, canvas.height * 0.36);
    gl.uniform1f(U("uBand"), 2.6 * s);
  }
  resize();
  addEventListener("resize", resize);

  let frameNo = 0;
  function frame(now){
    requestAnimationFrame(frame);
    if (reduceMotion && frameNo > 0) return;
    if (frameNo++ % 2) return;                     // slow motion: 30 fps is plenty
    gl.uniform1f(U("uTime"), reduceMotion ? 0 : (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ globe */

const GLOBE_FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  uCenter;    // globe centre, buffer px
uniform float uPPU;       // buffer px per scene unit at z = 0
uniform float uSpin;      // accumulated spin angle
uniform vec2  uTilt;      // cursor tilt (yaw, pitch), radians
uniform sampler2D uLand;  // equirectangular land mask (north at v = 0)

#define PI 3.14159265
const float CAMZ = 6.0;
const float R = 1.05;
const float ROWS = 64.0;  // ≈2.8° between dot rows

float gDot = 0.0;         // 1 on a land dot
float gLand = 0.0;        // continent mask at the point

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec3 toGlobe(vec3 p){
  p.xz *= rot(uTilt.x);
  p.yz *= rot(uTilt.y);
  p.xz *= rot(uSpin);
  p.yz *= rot(0.38);      // axial tilt
  return p;
}

// Dark sphere; small dots set into it wherever there is land.
float map(vec3 p){
  vec3 q = toGlobe(p);
  float l = length(q);
  vec3 n = q / max(l, 1e-4);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lon = atan(-n.z, n.x);

  float row = clamp(floor((PI * 0.5 - lat) / (PI / ROWS)), 0.0, ROWS - 1.0);
  float latc = PI * 0.5 - (row + 0.5) * (PI / ROWS);
  float count = max(floor(2.0 * ROWS * cos(latc)), 1.0);
  float stepL = 2.0 * PI / count;
  float lonc = (floor((lon + PI) / stepL) + 0.5) * stepL - PI;
  vec3 c = vec3(cos(latc) * cos(lonc), sin(latc), -cos(latc) * sin(lonc));
  float dist = length(n - c) * R;           // chord ≈ arc here; acos is imprecise near 1

  float land = smoothstep(0.4, 0.6, texture(uLand, vec2((lonc + PI) / (2.0 * PI), (PI * 0.5 - latc) / PI)).r);
  gLand = smoothstep(0.3, 0.7, texture(uLand, vec2((lon + PI) / (2.0 * PI), (PI * 0.5 - lat) / PI)).r);
  float rd = 0.0145;
  float dome = sqrt(max(0.0, 1.0 - (dist * dist) / (rd * rd)));
  gDot = land * smoothstep(0.0, 0.35, dome);
  return l - R - land * 0.006 * dome - gLand * 0.004;
}

vec3 calcNormal(vec3 p){
  const vec2 k = vec2(1.0, -1.0);
  const float h = 0.001;
  return normalize(k.xyy * map(p + k.xyy * h) + k.yyx * map(p + k.yyx * h) +
                   k.yxy * map(p + k.yxy * h) + k.xxx * map(p + k.xxx * h));
}

// Dark studio in blues.
vec3 env(vec3 r){
  float y = r.y;
  vec3 col = mix(vec3(0.0, 0.004, 0.02), vec3(0.01, 0.05, 0.24), smoothstep(-0.7, 0.05, y));
  col = mix(col, vec3(0.32, 0.42, 0.7), smoothstep(0.1, 0.9, y) * 0.6);
  col += vec3(0.3, 0.5, 1.0) * exp(-abs(y - 0.02) * 26.0) * 0.8;
  col += vec3(1.0) * smoothstep(0.90, 0.93, dot(r, normalize(vec3(-0.55, 0.65, 0.55)))) * 2.6;
  col += vec3(0.75, 0.86, 1.0) * smoothstep(0.95, 0.97, dot(r, normalize(vec3(0.85, 0.25, 0.45)))) * 2.0;
  col += vec3(0.1, 0.3, 1.0) * smoothstep(0.6, 1.0, dot(r, normalize(vec3(0.2, -0.8, 0.6)))) * 0.9;
  return col;
}

vec3 background(vec2 frag){
  vec2 q = (frag - uCenter) / uPPU;
  float r = length(q * vec2(0.85, 1.0));
  vec3 col = mix(vec3(0.035, 0.08, 0.24), vec3(0.006, 0.012, 0.035), smoothstep(0.0, 3.2, r));
  col += vec3(0.04, 0.1, 0.35) * exp(-pow(length((q - vec2(0.0, -1.5)) * vec2(0.6, 2.8)), 2.0)) * 0.5;
  // faint atmosphere halo
  col += vec3(0.08, 0.22, 0.75) * exp(-max(length(q) - R, 0.0) * 9.0) * step(R * 0.98, length(q)) * 0.35;
  return col;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec3 col = background(frag);

  vec2 q = (frag - uCenter) / uPPU;
  vec3 ro = vec3(0.0, 0.0, CAMZ);
  vec3 rd = normalize(vec3(q, -CAMZ));

  const float BR = R + 0.03;
  float b = dot(ro, rd);
  float h = b * b - (dot(ro, ro) - BR * BR);
  if (h > 0.0){
    h = sqrt(h);
    float t = max(-b - h, 0.0), tmax = -b + h;
    float px = 1.0 / (uPPU * CAMZ);
    float bestPix = 1e5, bestT = t;
    bool hit = false;
    for (int i = 0; i < 64; i++){
      vec3 p = ro + rd * t;
      float d = map(p);
      float pix = d / (t * px);
      if (pix < bestPix){ bestPix = pix; bestT = t; }
      if (d < 0.0006 * t){ hit = true; break; }
      t += d * 0.8;
      if (t > tmax) break;
    }
    float cover = hit ? 1.0 : clamp(1.0 - bestPix, 0.0, 1.0);
    if (cover > 0.0){
      vec3 p = ro + rd * (hit ? t : bestT);
      vec3 n = calcNormal(p);
      map(p);
      float ndv = max(dot(n, -rd), 0.0);
      vec3 spec = env(reflect(rd, n)) * mix(vec3(0.34, 0.5, 1.0), vec3(1.0), pow(1.0 - ndv, 5.0));
      float lam = max(dot(n, normalize(vec3(-0.4, 0.5, 0.8))), 0.0);
      float rim = pow(1.0 - ndv, 2.5);
      vec3 ocean = vec3(0.006, 0.02, 0.075) + spec * 0.1 + vec3(0.1, 0.3, 1.0) * rim * 0.35;
      vec3 landBase = vec3(0.025, 0.07, 0.22) * (0.5 + 0.7 * lam) + spec * 0.12;
      vec3 dots = vec3(0.62, 0.76, 1.0) * (0.8 + 0.5 * lam) + spec * 0.2;
      vec3 g = mix(mix(ocean, landBase, gLand), dots, gDot);
      g = 1.0 - exp(-g * 1.35);
      col = mix(col, pow(g, vec3(0.92)), cover);
    }
  }

  float n = fract(sin(dot(frag, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}`;

async function startGlobe(canvas){
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("WebGL2 unavailable");
  const U = createProgram(gl, GLOBE_FRAG);

  const landImg = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = LAND_SRC; });
  const land = readLandMask(landImg);
  texture(gl, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, land.w, land.h, land.data, gl.LINEAR);
  gl.uniform1i(U("uLand"), 0);

  function resize(){
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = dpr * (rect.width * rect.height * dpr * dpr > 1.2e6 ? 0.75 : 0.9);
    canvas.width = Math.max(1, Math.round(rect.width * scale));
    canvas.height = Math.max(1, Math.round(rect.height * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    const cx = rect.width / 2, cy = rect.height * 0.46;   // clear of the logo plate and headline
    const ppu = Math.min(rect.width / 3.0, rect.height / 3.3);
    gl.uniform2f(U("uCenter"), cx * scale, (rect.height - cy) * scale);
    gl.uniform1f(U("uPPU"), ppu * scale);
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  // Cursor anywhere on the page tilts the globe toward it; dragging on the stage spins it.
  const stage = canvas.parentElement;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let spin = 0.6, vel = reduceMotion ? 0 : BASE_SPIN;
  let drag = null;

  addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    const nx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2));
    const ny = ((e.clientY - (r.top + r.height * 0.46)) / (r.height / 2));
    tilt.tx = Math.max(-1, Math.min(1, nx)) * 0.35;
    tilt.ty = Math.max(-1, Math.min(1, ny)) * 0.3;
    if (drag){
      const dx = e.clientX - drag.x;
      const dt = Math.max(1, e.timeStamp - drag.t) / 1000;
      const dAng = dx / (r.width * 0.45) * 1.6;
      spin += dAng;
      vel = dAng / dt;
      drag.x = e.clientX; drag.t = e.timeStamp;
    }
  });
  stage.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, t: e.timeStamp };
    stage.setPointerCapture(e.pointerId);
    stage.classList.add("is-dragging");
  });
  const endDrag = () => { drag = null; stage.classList.remove("is-dragging"); };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  // a quick extra turn, used when the form is submitted
  window.__eris = { boost: () => { vel += 3.5; } };

  let last = performance.now();
  function frame(now){
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!drag){
      const target = reduceMotion ? 0 : BASE_SPIN;
      vel += (target - vel) * Math.min(1, dt * 1.2);     // ease back to the idle spin
      spin += vel * dt;
    }
    tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 4);
    tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 4);
    gl.uniform1f(U("uSpin"), spin);
    gl.uniform2f(U("uTilt"), tilt.x, tilt.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  requestAnimationFrame(frame);
}

try { startSky(document.getElementById("sky")); } catch (err) { console.warn("[eris] sky disabled:", err); }
startGlobe(document.getElementById("globe")).catch((err) => {
  console.warn("[eris] globe disabled:", err);
  document.body.classList.add("no-gl");
});

/* ------------------------------------------------------------------ form */

const form = document.getElementById("signin");
const email = document.getElementById("email");
const password = document.getElementById("password");
const reveal = document.getElementById("reveal");
const submit = document.getElementById("submit");
const status = document.getElementById("form-status");

reveal.addEventListener("click", () => {
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  reveal.setAttribute("aria-pressed", String(show));
  reveal.setAttribute("aria-label", show ? "Hide password" : "Show password");
  password.focus();
});

function setError(input, msg){
  const el = document.getElementById(`${input.id}-error`);
  el.textContent = msg;
  input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (msg) input.setAttribute("aria-describedby", el.id); else input.removeAttribute("aria-describedby");
}
email.addEventListener("input", () => setError(email, ""));
password.addEventListener("input", () => setError(password, ""));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  status.textContent = "";
  status.classList.remove("is-error");

  let firstBad = null;
  if (!email.value.trim()) { setError(email, "Enter your work email."); firstBad ??= email; }
  else if (!email.validity.valid) { setError(email, "Enter an email like name@company.com."); firstBad ??= email; }
  if (!password.value) { setError(password, "Enter your password."); firstBad ??= password; }
  else if (password.value.length < 8) { setError(password, "Passwords are at least 8 characters."); firstBad ??= password; }
  if (firstBad) { firstBad.focus(); return; }

  const label = submit.querySelector(".btn-label");
  submit.setAttribute("aria-busy", "true");
  submit.disabled = true;
  label.textContent = "Signing in";
  window.__eris?.boost();

  // TODO: replace with the real auth call.
  await new Promise((r) => setTimeout(r, 1400));

  submit.removeAttribute("aria-busy");
  submit.disabled = false;
  label.textContent = "Sign in";
  status.classList.add("is-error");
  status.textContent = "Sign-in isn't connected to a server yet. Add the auth call in main.js.";
});
