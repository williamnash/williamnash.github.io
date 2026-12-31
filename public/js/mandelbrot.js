/* Mandelbrot explorer. It started from the GPU shader in mandelflow (github.com/williamnash/mandelflow).
   Every pixel is computed in a WebGL2 fragment shader. Two kernels, picked by zoom depth:
     low:  plain 32-bit floats, down to SWITCH_WIDTH
     high: each number is a pair of 32-bit floats (df64), down to MIN_WIDTH
   While the view moves it draws at reduced resolution. Once it settles, a sharp frame is built
   off screen, then averaged with more frames sampled at other spots inside each pixel, which
   smooths out the grain. Sharp frames are drawn in strips, starting small and growing only as
   fast as the card allows, so the page stays responsive on slow ones. */
(() => {
"use strict";
const root = document.getElementById("mandelbrot");
if (!root) return;
const canvas = root.querySelector("canvas"), readout = root.querySelector("output"), spoken = root.querySelector("[role=status]");
const paletteSelect = root.querySelector("select");
const fail = () => root.classList.add("unsupported");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true });
if (!gl) { fail(); return; }

const SEAHORSE = { re: -0.743643887037151, im: 0.131825904205330, width: 2e-5 };   // a small whole copy of the set
const SWITCH_WIDTH = 1e-3;     // below this, use pairs
const LOW_LIMIT = 1e-4;        // 32-bit floats show blocks past here, if pairs are unavailable
const MIN_WIDTH = 1e-9;        // pairs start to drift from exact math past here

const VERT = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;
const PALETTE_GLSL = `
const vec3 DUSK[6]  = vec3[6](
  vec3(0.0431,0.1451,0.2706), vec3(0.0745,0.6667,0.6078), vec3(0.9922,0.9647,0.8902),
  vec3(0.9098,0.6392,0.2392), vec3(0.3608,0.1647,0.3020), vec3(0.0431,0.1451,0.2706));
const vec3 UF[6]    = vec3[6](
  vec3(0.0000,0.0275,0.1804), vec3(0.1176,0.4824,0.8392), vec3(0.9294,1.0000,1.0000),
  vec3(1.0000,0.6667,0.0000), vec3(0.2275,0.1137,0.0000), vec3(0.0000,0.0275,0.1804));
const vec3 EMBER[6] = vec3[6](
  vec3(0.0392,0.0000,0.0000), vec3(0.6392,0.1373,0.1020), vec3(1.0000,0.4784,0.0941),
  vec3(1.0000,0.9020,0.6275), vec3(0.2314,0.0392,0.0000), vec3(0.0392,0.0000,0.0000));

vec3 ramp(vec3 s[6], float t) {
  float x = clamp(t, 0.0, 1.0) * 5.0;   // 6 evenly-spaced stops => 5 segments
  int i = int(floor(x));
  if (i > 4) i = 4;
  return mix(s[i], s[i + 1], x - float(i));
}
vec3 palette(int p, float t) {
  if (p == 0) return ramp(DUSK, t);
  if (p == 1) return ramp(UF, t);
  return ramp(EMBER, t);
}
float colourIndex(float count, float freq) { return fract(sqrt(max(count, 0.0)) * freq); }
`;
const DS_GLSL = `
// Compilers may assume (a + b) - a is b, which deletes the rounding error these steps exist to keep.
// Flipping bits by a uniform that is always zero hides each result from them.
uniform uint u_zero;
float keep(float x) { return uintBitsToFloat(floatBitsToUint(x) ^ u_zero); }

vec2 ds_set(float a) { return vec2(a, 0.0); }
vec2 ds_add(vec2 a, vec2 b) {            // Knuth two-sum
  float s = keep(a.x + b.x);
  float e = keep(s - a.x);
  float t = keep(keep(b.x - e) + keep(a.x - keep(s - e))) + (a.y + b.y);
  float hi = keep(s + t);
  return vec2(hi, t - keep(hi - s));
}
vec2 ds_sub(vec2 a, vec2 b) { return ds_add(a, vec2(-b.x, -b.y)); }
vec2 ds_mul(vec2 a, vec2 b) {            // Dekker two-product, Veltkamp split
  const float split = 4097.0;
  float ca = keep(split * a.x), cb = keep(split * b.x);
  float a1 = keep(ca - keep(ca - a.x)), a2 = keep(a.x - a1);
  float b1 = keep(cb - keep(cb - b.x)), b2 = keep(b.x - b1);
  float p = keep(a.x * b.x);
  float err = keep(keep(keep(keep(a1 * b1) - p) + keep(a1 * b2)) + keep(a2 * b1)) + a2 * b2;
  float t = err + (a.x * b.y + a.y * b.x);
  float hi = keep(p + t);
  return vec2(hi, t - keep(hi - p));
}
vec2 ds_x2(vec2 a) { return vec2(2.0 * a.x, 2.0 * a.y); }
`;
const FRAG_LOW = `#version 300 es
precision highp float;
precision highp int;
out vec4 frag;
uniform vec2 u_center;       // complex coordinate at canvas centre
uniform float u_width;       // complex-plane width spanned by canvas WIDTH
uniform vec2 u_res;
uniform int u_maxiter;
uniform float u_freq;
uniform int u_palette;
uniform bool u_smooth;
uniform vec2 u_jitter;       // where in the pixel to sample, from its middle
uniform float u_gamma;       // 2.2 to average in linear light, 1 to draw straight to the screen
${PALETTE_GLSL}
void main() {
  float scale = u_width / u_res.x;       // square pixels; +y up = imaginary up
  vec2 c = u_center + (gl_FragCoord.xy + u_jitter - 0.5 * u_res) * scale;
  const float BAILOUT = 256.0;
  float cr = c.x, ci = c.y;
  float zr = 0.0, zi = 0.0, zr2 = 0.0, zi2 = 0.0;
  int k = 0; bool escaped = false;
  for (int n = 0; n < u_maxiter; n++) {
    zi = 2.0 * zr * zi + ci;
    zr = zr2 - zi2 + cr;
    zr2 = zr * zr;
    zi2 = zi * zi;
    if (zr2 + zi2 > BAILOUT) { k = n; escaped = true; break; }
  }
  if (!escaped) { frag = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float count = float(k);
  if (u_smooth) count = count + 1.0 - log2(0.5 * log(zr2 + zi2));
  frag = vec4(pow(palette(u_palette, colourIndex(count, u_freq)), vec3(u_gamma)), 1.0);
}`;
const FRAG_HIGH = `#version 300 es
precision highp float;
precision highp int;
out vec4 frag;
uniform vec2 u_cx;           // centre real  (df64)
uniform vec2 u_cy;           // centre imag  (df64)
uniform vec2 u_step;         // complex units per buffer pixel (df64)
uniform vec2 u_res;
uniform int u_maxiter;
uniform float u_freq;
uniform int u_palette;
uniform bool u_smooth;
uniform vec2 u_jitter;       // where in the pixel to sample, from its middle
uniform float u_gamma;       // 2.2 to average in linear light, 1 to draw straight to the screen
${PALETTE_GLSL}
${DS_GLSL}
void main() {
  float px = gl_FragCoord.x + u_jitter.x - 0.5 * u_res.x;
  float py = gl_FragCoord.y + u_jitter.y - 0.5 * u_res.y;
  vec2 cr = ds_add(u_cx, ds_mul(ds_set(px), u_step));
  vec2 ci = ds_add(u_cy, ds_mul(ds_set(py), u_step));
  const float BAILOUT = 256.0;
  vec2 zr = ds_set(0.0), zi = ds_set(0.0), zr2 = ds_set(0.0), zi2 = ds_set(0.0);
  int k = 0; bool escaped = false;
  for (int n = 0; n < u_maxiter; n++) {
    zi = ds_add(ds_x2(ds_mul(zr, zi)), ci);
    zr = ds_add(ds_sub(zr2, zi2), cr);
    zr2 = ds_mul(zr, zr);
    zi2 = ds_mul(zi, zi);
    if (ds_add(zr2, zi2).x > BAILOUT) { k = n; escaped = true; break; }
  }
  if (!escaped) { frag = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float count = float(k);
  if (u_smooth) count = count + 1.0 - log2(0.5 * log(ds_add(zr2, zi2).x));
  frag = vec4(pow(palette(u_palette, colourIndex(count, u_freq)), vec3(u_gamma)), 1.0);
}`;
const FRAG_SHOW = `#version 300 es
precision highp float;
out vec4 frag;
uniform sampler2D u_picture;
uniform float u_gamma;
void main() { frag = vec4(pow(texelFetch(u_picture, ivec2(gl_FragCoord.xy), 0).rgb, vec3(1.0 / u_gamma)), 1.0); }`;
// Make sure the pairs survive on this graphics card: two sums whose low half must come out exact.
const FRAG_CHECK = `#version 300 es
precision highp float;
out vec4 frag;
uniform vec4 u_v;
${DS_GLSL}
void main() {
  bool sum = ds_add(vec2(u_v.x, 0.0), vec2(u_v.y, 0.0)).y == u_v.y;
  bool product = ds_mul(vec2(u_v.z, 0.0), vec2(u_v.z, 0.0)).y == u_v.w;
  frag = vec4(sum ? 1.0 : 0.0, product ? 1.0 : 0.0, 0.0, 1.0);
}`;

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}
function program(fragment, names) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment));
  gl.bindAttribLocation(p, 0, "a_pos");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return { p, u: Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)])) };
}

let low, high, show, pairsWork, canAverage, target, targetTexture;
function setup() {
  const common = ["u_res", "u_maxiter", "u_freq", "u_palette", "u_smooth", "u_jitter", "u_gamma"];
  low = program(FRAG_LOW, ["u_center", "u_width", ...common]);
  high = program(FRAG_HIGH, ["u_cx", "u_cy", "u_step", ...common]);
  show = program(FRAG_SHOW, ["u_picture", "u_gamma"]);
  canAverage = Boolean(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  target = gl.createFramebuffer();
  targetTexture = null;

  const check = program(FRAG_CHECK, ["u_v"]);
  gl.useProgram(check.p);
  gl.uniform4f(check.u.u_v, 1, 2 ** -30, 1 + 2 ** -12, 2 ** -24);
  gl.viewport(0, 0, 1, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  pairsWork = px[0] === 255 && px[1] === 255;
}
try { setup(); } catch (error) { console.error(error); fail(); return; }

// View. Width is the span of the complex plane across the canvas.
const view = { re: -0.65, im: 0, width: 3.5 };
let start = 3.5;               // the width that counts as 1x
const minWidth = () => pairsWork ? MIN_WIDTH : LOW_LIMIT;
const size = () => ({ w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) });
const homeWidth = () => { const { w, h } = size(); return Math.max(3.1, 2.5 * w / h); };
const maxWidth = () => 1.3 * homeWidth();
const clampWidth = width => Math.min(maxWidth(), Math.max(minWidth(), width));
function clampCentre() {
  view.re = Math.min(1.5, Math.max(-2.5, view.re));
  view.im = Math.min(1.5, Math.max(-1.5, view.im));
}
function offsetAt(x, y) {
  const { w, h } = size(), s = view.width / w;
  return { re: (x - w / 2) * s, im: (h / 2 - y) * s };
}
function zoomAt(x, y, factor) {        // keeps the point under (x, y) still
  const before = offsetAt(x, y);
  view.width = clampWidth(view.width * factor);
  const after = offsetAt(x, y);
  view.re += before.re - after.re;
  view.im += before.im - after.im;
  clampCentre();
}

// Drawing
const maxIterations = () => Math.min(4000, Math.max(200, Math.round(256 + 190 * Math.max(0, Math.log2(3.5 / view.width)))));
const split = x => { const hi = Math.fround(x); return [hi, x - hi]; };
function draw(w, h, jitter = [0, 0], gamma = 1) {
  const deep = pairsWork && view.width < SWITCH_WIDTH, { p, u } = deep ? high : low;
  gl.useProgram(p);
  if (deep) {
    gl.uniform2f(u.u_cx, ...split(view.re));
    gl.uniform2f(u.u_cy, ...split(view.im));
    gl.uniform2f(u.u_step, ...split(view.width / w));
  } else {
    gl.uniform2f(u.u_center, view.re, view.im);
    gl.uniform1f(u.u_width, view.width);
  }
  gl.uniform2f(u.u_res, w, h);
  gl.uniform1i(u.u_maxiter, maxIterations());
  gl.uniform1f(u.u_freq, 0.1);
  gl.uniform1i(u.u_palette, +paletteSelect.value);
  gl.uniform1i(u.u_smooth, 1);
  gl.uniform2f(u.u_jitter, ...jitter);
  gl.uniform1f(u.u_gamma, gamma);
  gl.viewport(0, 0, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
const wait = new Uint8Array(4);
const waitFloat = new Float32Array(4);
const finish = float => gl.readPixels(0, 0, 1, 1, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, float ? waitFloat : wait);   // returns once the card is done
function resize(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }

const FIRST_STRIP = 32;        // rows; the last view may have been far cheaper to draw than this one
let scale = 0.5, strip = FIRST_STRIP, sharp = null, lastMove = -1e9, moved = true, frame = 0, flight = null;
const pixels = s => { const { w, h } = size(), d = Math.min(2, window.devicePixelRatio || 1) * s; return [Math.max(1, Math.round(w * d)), Math.max(1, Math.round(h * d))]; };

function drawMoving() {
  const [w, h] = pixels(scale), start = performance.now();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  resize(w, h);
  draw(w, h);
  finish();
  const ms = performance.now() - start;
  if (ms > 28) scale = Math.max(0.12, scale * 0.8); else if (ms < 9) scale = Math.min(1, scale * 1.1);
}
let samples = 16;
// Evenly spread spots inside a pixel; the first is its middle.
const spot = k => [(0.5 + k * 0.7548776662) % 1 - 0.5, (0.5 + k * 0.5698402910) % 1 - 0.5];
function drawSharp() {                 // one strip per frame; true when the picture is done
  const gamma = canAverage ? 2.2 : 1;
  if (!sharp) {
    const [w, h] = pixels(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.deleteTexture(targetTexture);
    targetTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, targetTexture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, canAverage ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, targetTexture, 0);
    sharp = { w, h, y: h, k: 0 };
    strip = Math.min(strip, FIRST_STRIP);
  }
  const { w, h, k } = sharp, rows = Math.min(sharp.y, Math.max(4, Math.round(strip))), began = performance.now();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, sharp.y - rows, w, rows);
  if (k) {                             // fold this sample into the running average
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, 1 / (k + 1));
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  }
  draw(w, h, spot(k), gamma);
  finish(canAverage);
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);
  strip = Math.min(h, Math.max(4, strip * Math.min(2, Math.max(0.3, 14 / Math.max(1, performance.now() - began)))));
  sharp.y -= rows;
  if (sharp.y > 0) return false;

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  resize(w, h);
  gl.useProgram(show.p);
  gl.uniform1f(show.u.u_gamma, gamma);
  gl.viewport(0, 0, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  sharp.y = h;
  sharp.k += 1;
  if (sharp.k < (canAverage ? samples : 1)) return false;
  sharp = null;
  return true;
}
function describe() {
  const zoom = start / view.width, round = zoom < 10 ? zoom.toFixed(1) : Number(zoom.toPrecision(3)).toLocaleString("en-US");
  readout.textContent = `${round}×` + (view.width <= minWidth() * 1.001 ? ", as deep as it goes" : "");
}
let announced = "";            // screen readers hear the zoom once the view settles, not on every frame
function announce() {
  if (announced && announced !== readout.textContent) spoken.textContent = `Zoom ${readout.textContent}`;
  announced = readout.textContent;
}
function tick(now) {
  frame = 0;
  if (flight) fly(now);
  if (moved) { moved = false; sharp = null; drawMoving(); describe(); request(); return; }
  if (now - lastMove < 140) { request(); return; }
  if (!sharp) announce();
  if (!drawSharp()) request(); else root.dataset.ready = "true";
}
function request() { if (!frame) frame = requestAnimationFrame(tick); }
function change() { moved = true; lastMove = performance.now(); delete root.dataset.ready; request(); }

// A flight into Seahorse Valley. Any touch, key or scroll stops it.
function fly(now) {
  const t = Math.min(1, (now - flight.start) / flight.ms), e = t * t * (3 - 2 * t);
  const width = flight.from.width * (flight.to.width / flight.from.width) ** e;
  // Share of the sideways distance still to go, tied to the zoom so the target stays in frame.
  const left = (width - flight.to.width) / (flight.from.width - flight.to.width);
  view.width = width;
  view.re = flight.to.re + (flight.from.re - flight.to.re) * left;
  view.im = flight.to.im + (flight.from.im - flight.to.im) * left;
  if (t >= 1) flight = null;
  change();
}
function goHome() { flight = null; start = view.width = homeWidth(); view.re = -0.65; view.im = 0; change(); }
function goSeahorse() {
  const to = { ...SEAHORSE, width: clampWidth(SEAHORSE.width) };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { flight = null; scale = 0.25; Object.assign(view, to); change(); return; }
  goHome();
  flight = { start: performance.now(), ms: 12000, from: { ...view }, to };
}

// Mouse, touch and trackpad
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  flight = null;
  const lines = e.deltaMode === 1 ? 16 : 1;
  zoomAt(e.offsetX, e.offsetY, Math.exp(Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0015)));
  change();
}, { passive: false });

const fingers = new Map();
function grip() {                      // middle of the fingers, and how far apart they are
  const p = [...fingers.values()], x = p.reduce((s, q) => s + q.x, 0) / p.length, y = p.reduce((s, q) => s + q.y, 0) / p.length;
  return { x, y, spread: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
}
const place = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function letGo(e) {
  fingers.delete(e.pointerId);
  if (!fingers.size) canvas.classList.remove("dragging");
}
canvas.addEventListener("pointerdown", e => {
  if (e.button) return;                // left button, finger or pen only
  flight = null;
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, place(e));
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove", e => {
  if (!fingers.has(e.pointerId)) return;
  if (!e.buttons) { letGo(e); return; }   // the button came up somewhere we could not see
  const before = grip();
  fingers.set(e.pointerId, place(e));
  const after = grip(), s = view.width / size().w;
  view.re -= (after.x - before.x) * s;
  view.im += (after.y - before.y) * s;
  if (before.spread > 0 && after.spread > 0) zoomAt(after.x, after.y, before.spread / after.spread);
  clampCentre();
  change();
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(type, letGo);

// Keys and buttons
const middle = factor => { flight = null; const { w, h } = size(); zoomAt(w / 2, h / 2, factor); change(); };
canvas.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const step = view.width * 0.12;
  const keys = {
    ArrowLeft: () => view.re -= step, ArrowRight: () => view.re += step, ArrowUp: () => view.im += step, ArrowDown: () => view.im -= step,
    "+": () => middle(1 / 1.5), "=": () => middle(1 / 1.5), "-": () => middle(1.5), 0: goHome,
  };
  if (!keys[e.key]) return;
  e.preventDefault();
  flight = null;
  keys[e.key]();
  clampCentre();
  change();
});
const actions = { in: () => middle(1 / 2), out: () => middle(2), reset: goHome, seahorse: goSeahorse };
for (const button of root.querySelectorAll("button[data-do]")) button.addEventListener("click", () => actions[button.dataset.do]());
paletteSelect.addEventListener("change", change);

canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; });
canvas.addEventListener("webglcontextrestored", () => { sharp = null; try { setup(); change(); } catch { fail(); } });
new ResizeObserver(change).observe(canvas);
goHome();
root.explorer = { view, change, get pairsWork() { return pairsWork; }, get samples() { return samples; }, set samples(n) { samples = n; }, maxIterations };   // for tests
})();
