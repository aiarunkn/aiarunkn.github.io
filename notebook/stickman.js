/* The stickman. A small posable skeleton, a bit of physics, and a list of things he likes to do.
   Everything he does is a generator: it sets a pose each frame and yields. Interrupting him just swaps the generator.
   Coordinates are the open book: 1120 x 760, y down. man.x/man.y is where his feet are. */
window.Stickman = world => {
'use strict';
const { canvas, calm, pointer, PW, PH, mind } = world, ctx = canvas.getContext('2d');
const INK = '#2a3f9d', RED = '#e4523f', YEL = '#f8e04e', PAPER = '#fdfefc', HALO = 'rgba(253,254,252,.92)';
const M = { t: 130, s: 60, b: 50 }, FLOOR = 728, G = 1500;
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const { sin, cos, PI, abs, hypot } = Math;

/* ---------- pose ----------
   Angles are radians from straight down, positive = the way he faces. b and h (torso, head) are from straight up.
   r turns the whole body, seat=1 puts the hip on the line so the legs dangle. */
const STAND = { b: .02, h: .02, a1: .22, a2: .4, a3: -.18, a4: 0, l1: .13, l2: .07, l3: -.12, l4: -.16, r: 0, seat: 0, sq: 1, dy: 0 };
const cur = { ...STAND };
let goal = { ...STAND }, stiff = 14;
const pose = (p, k = 14) => { goal = { ...STAND, ...p }; stiff = k; };

const man = { x: 840, y: 0, vx: 0, vy: 0, dir: 1, plat: null, u: 0, mode: 'free', eyes: 'open', umb: false, prop: null, clip: null, side: null, stage: null, over: null, hidden: false };
let gen = null, dt = 0, now = 0, S = 1, dpr = 1, bubble = null, bits = [], lastAct = '', phase = 0, blink = 2, above = false;

function skeleton() {
  const p = cur, J = {}, seg = (o, a, l) => [o[0] + sin(a) * l, o[1] + cos(a) * l];
  J.hip = [0, 0]; J.sh = [sin(p.b) * 20, -cos(p.b) * 20];
  J.neck = [J.sh[0] + sin(p.h) * 3, J.sh[1] - cos(p.h) * 3]; J.head = [J.sh[0] + sin(p.h) * 12, J.sh[1] - cos(p.h) * 12];
  J.armTop = [J.sh[0] - sin(p.b) * 3, J.sh[1] + cos(p.b) * 3];
  J.e1 = seg(J.armTop, p.a1, 10); J.h1 = seg(J.e1, p.a2, 10); J.e2 = seg(J.armTop, p.a3, 10); J.h2 = seg(J.e2, p.a4, 10);
  J.k1 = seg(J.hip, p.l1, 12); J.f1 = seg(J.k1, p.l2, 12); J.k2 = seg(J.hip, p.l3, 12); J.f2 = seg(J.k2, p.l4, 12);
  const c = cos(p.r), s = sin(p.r); let low = 0;
  for (const k in J) { const [x, y] = J[k]; J[k] = [x * c - y * s, x * s + y * c]; low = Math.max(low, J[k][1] + (k === 'head' ? 9 : 0)); }
  const lift = low * (1 - p.seat);
  for (const k in J) J[k] = [man.x + J[k][0] * man.dir / Math.sqrt(p.sq), man.y + (J[k][1] - lift) * p.sq + p.dy - 1.5];
  return J;
}

/* ---------- where he can stand ---------- */
const lineCache = new WeakMap();
/* A pen line becomes ground if it is long and not too steep. */
function lineGround(st) {
  if (st.by === 'man' || st.pen === 'hi' || st.pts.length < 6) return null;
  const c = lineCache.get(st); if (c && c.n === st.pts.length) return c.g;
  const P = st.pts, B = 8; let x1 = 1e9, x2 = -1e9;
  for (let i = 0; i < P.length; i += 2) { x1 = Math.min(x1, P[i]); x2 = Math.max(x2, P[i]); }
  let g = null;
  if (x2 - x1 > 60) {
    const n = Math.ceil((x2 - x1) / B), top = new Array(n + 1).fill(1e9);
    for (let i = 0; i < P.length - 2; i += 2) {
      const steps = Math.max(1, Math.ceil(hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]) / 4));
      for (let j = 0; j <= steps; j++) { const x = lerp(P[i], P[i + 2], j / steps), y = lerp(P[i + 1], P[i + 3], j / steps), b = Math.round((x - x1) / B); top[b] = Math.min(top[b], y); }
    }
    for (let i = 1; i <= n; i++) if (top[i] > 1e8) top[i] = top[i - 1];
    let steep = 0; for (let i = 1; i <= n; i++) if (abs(top[i] - top[i - 1]) > B * 1.5) steep++;
    if (steep < n * .15) g = { x1, x2, top, B };
  }
  lineCache.set(st, { n: P.length, g }); return g;
}
let plats = [];
function survey() {
  const s = world.spread(), out = [];
  if (s === 0) {
    out.push({ id: 'cover', x1: PW + 6, x2: 2 * PW, y: () => -7 }, { id: 'desk', x1: 10, x2: 2 * PW - 10, y: () => PH + 14 });
    return plats = out;
  }
  out.push({ id: 'floor' + s, floor: true, x1: 12, x2: 2 * PW - 12, y: () => FLOOR });
  for (const i of [2 * s - 1, 2 * s]) {
    const pg = world.page(i), off = i % 2 ? 0 : PW; if (!pg) continue;
    for (const it of pg.items) {
      if (it.type === 'note' && !it.text.trim()) continue;
      const h = it.h || (it.ar ? it.w * it.ar : 40), a = it.rot * PI / 180, c = cos(a), n = sin(a); if (abs(it.rot) > 28) continue;
      const X = x => it.x + off + x * c + h / 2 * n, Y = x => it.y + x * n - h / 2 * c;
      const x1 = Math.max(X(-it.w / 2) + 5, off + 6), x2 = Math.min(X(it.w / 2) - 5, off + PW - 6), y0 = Y(0), xm = X(0), k = n / c;
      if (x2 - x1 > 34) out.push({ id: it.id, photo: it.type === 'photo', x1, x2, y: x => y0 + (x - xm) * k });
    }
    for (const st of pg.ink) {
      const g = lineGround(st); if (!g) continue;
      out.push({ id: st, x1: g.x1 + off + 3, x2: g.x2 + off - 3, y: x => { const f = clamp((x - off - g.x1) / g.B, 0, g.top.length - 1), i = Math.floor(f); return lerp(g.top[i], g.top[Math.min(i + 1, g.top.length - 1)], f - i); } });
    }
  }
  plats = out.filter(p => p.y((p.x1 + p.x2) / 2) > -4);
}
const platNow = () => plats.find(p => p.id === man.plat);
const view = () => world.view(world.spread());
const visible = p => { if (!p) return [man.x, man.x]; const [a, b] = view(); return [Math.max(p.x1, a), Math.min(p.x2, b)]; };
const setU = p => { man.u = (man.x - p.x1) / (p.x2 - p.x1); };
function standOn(p) { man.plat = p.id; man.y = p.y(man.x); man.vx = man.vy = 0; man.umb = false; setU(p); }

/* ---------- little helpers for behaviours ---------- */
let hush = false; /* while the AI mind is acting, his ready-made lines stay quiet */
const speak = (text, t = 1.8) => { bubble = { text, t, life: t }; };
const say = (text, t) => { if (!hush) speak(text, t); };
const bit = (kind, x, y, vx = 0, vy = 0, life = 1) => bits.push({ kind, x, y, vx, vy, life, max: life });
const poof = (n = 4) => { for (let i = 0; i < n; i++) bit('dust', man.x + R(-8, 8), man.y - 2, R(-45, 45), R(-26, -6), .45); };
function* hold(t, f) { for (let e = 0; e < t; e += dt) { f?.(e, e / t); yield; } }
function* stand(t) { man.eyes = 'open'; man.prop = null; yield* hold(t, e => pose({ dy: 0, sq: 1 + sin(now * 2.4) * .012 })); }
const facePointer = () => { if (abs(pointer.x - man.x) > 10) man.dir = Math.sign(pointer.x - man.x); };

function* go(x, run = false, style = '') {
  const p = platNow(); if (!p) return;
  x = clamp(x, p.x1 + 4, p.x2 - 4);
  while (abs(x - man.x) > 2) {
    const p2 = platNow(); if (!p2) return;
    x = clamp(x, p2.x1 + 4, p2.x2 - 4);
    man.dir = Math.sign(x - man.x) || 1;
    const v = run ? 150 : style === 'tiptoe' ? 26 : 50, step = Math.min(v * dt, abs(x - man.x));
    man.x += step * man.dir; setU(p2); mind.me.walked += step;
    phase += PI * step / (run ? 34 : style === 'tiptoe' ? 14 : 22);
    const f = sin(phase), g = cos(phase), A = run ? .95 : .5, K = run ? 1.5 : .75;
    if (style === 'tiptoe') pose({ b: .3, h: .1, a1: .9, a2: 2.2, a3: .7, a4: 2, l1: .55 + .5 * f, l2: .1 + .5 * f - Math.max(0, g) * .9, l3: .55 - .5 * f, l4: .1 - .5 * f - Math.max(0, -g) * .9 }, 30);
    else pose({ b: run ? .28 : .05, h: run ? .12 : .04, a1: -A * .9 * f, a2: -A * .9 * f + (run ? 1.4 : .35), a3: A * .9 * f, a4: A * .9 * f + (run ? 1.4 : .35),
      l1: A * f, l2: A * f - Math.max(0, g) * K - .04, l3: -A * f, l4: -A * f - Math.max(0, -g) * K - .04, dy: run ? -abs(g) * 4 : 0 }, 30);
    yield;
  }
}
/* a scripted hop that always arrives */
function* hop(p, x, flip = Math.random() < .3) {
  x = clamp(x, p.x1 + 5, p.x2 - 5); if (abs(x - man.x) > 3) man.dir = Math.sign(x - man.x);
  yield* hold(.2, () => pose({ b: .5, h: .1, a1: -.9, a2: -.7, a3: -1.1, a4: -.9, l1: 1.1, l2: -.6, l3: .9, l4: -.8 }, 24));
  const x0 = man.x, y0 = man.y, y1 = p.y(x), up = Math.min(y0, y1) - R(28, 44), h0 = y0 - up, h1 = y1 - up;
  const t0 = Math.sqrt(2 * h0 / G), t1 = Math.sqrt(2 * h1 / G), T = t0 + t1; man.plat = null; man.mode = 'script'; poof(3);
  for (let e = 0; e < T; e += dt) {
    man.x = lerp(x0, x, e / T); man.y = up + G / 2 * (e - t0) ** 2;
    pose({ b: .12, a1: 2.5, a2: 2.8, a3: 2.1, a4: 2.6, l1: .9, l2: -.4, l3: .2, l4: -.7, r: flip ? 2 * PI * clamp(e / T * 1.1, 0, 1) : 0 }, flip ? 40 : 16);
    if (flip) cur.r = goal.r; yield;
  }
  cur.r = goal.r = 0; man.x = x; man.mode = 'free';
  const q = plats.find(o => o.id === p.id); if (!q) return; standOn(q); yield* land();
}
function* land() { poof(); yield* hold(.13, () => pose({ sq: .78, b: .3, l1: .9, l2: -.5, l3: .7, l4: -.7, a1: .9, a2: 1.2, a3: -.9, a4: -.7 }, 45)); yield* hold(.16, () => pose({}, 22)); }
function* fall(vx = 0, vy = 0) {
  man.plat = null; man.vx = vx; man.vy = vy; man.mode = 'free';
  let brolly = !calm && Math.random() < .75, t = 0;
  while (!man.plat) {
    t += dt; man.eyes = man.umb ? 'happy' : 'wide';
    if (brolly && man.vy > 230 && plats.every(p => man.x < p.x1 || man.x > p.x2 || p.y(man.x) < man.y || p.y(man.x) - man.y > 130)) man.umb = true;
    if (man.umb) pose({ a1: 2.9, a2: 3.1, a3: -.3, a4: -.1, l1: .25 + sin(now * 5) * .2, l2: -.1, l3: -.1 - sin(now * 5) * .2, l4: -.4, r: sin(now * 2.2) * .16 }, 14);
    else pose({ a1: 2.4 + sin(now * 26) * .4, a2: 2.7, a3: -2.4 + sin(now * 24) * .4, a4: -2.7, l1: .7 + sin(now * 18) * .4, l2: .1, l3: -.6 - sin(now * 18) * .4, l4: -.9, r: clamp(man.vx * .001, -.6, .6) }, 22);
    man.hitV = man.vy; yield;
  }
  man.eyes = 'open';
  if (man.hitV > 780) yield* splat(); else yield* land();
}
function* splat() {
  world.tap(70, .12); poof(9); man.eyes = 'x'; for (let i = 0; i < 3; i++) bit('star', man.x + R(-10, 10), man.y - 16, R(-50, 50), R(-70, -40), .8);
  yield* hold(1.1, () => pose({ r: 1.5, a1: 2.6, a2: 2.9, a3: -2.4, a4: -2.8, l1: .2, l2: .1, l3: -.25, l4: -.2 }, 40));
  man.eyes = 'open'; yield* hold(.5, () => pose({ b: .5, l1: 1.2, l2: -.7, l3: 1, l4: -.9, a1: .4, a2: .9 }, 9));
  if (Math.random() < .6) say(pick(['I’m fine', 'ow', 'meant to do that', '10/10'])); yield* stand(.6);
}
function* balloon(p, x) {
  man.eyes = 'happy'; let size = 0; const col = pick([RED, YEL, '#8fb4e8']);
  const string = () => (J) => { const [hx, hy] = J.h1, bx = hx + sin(now * 1.7) * 4, by = hy - 40; wire([[hx, hy], [hx + 3, hy - 14], [bx, by]], 1.2);
    ctx.beginPath(); ctx.ellipse(bx, by - 13 * size, 11 * size + .1, 14 * size + .1, 0, 0, 7); ctx.fillStyle = col; ctx.fill(); stroke(1.8); };
  yield* hold(1, (e, k) => { size = k; man.prop = string(); pose({ a1: 2.7, a2: 3, h: -.25 }); });
  man.plat = null; man.mode = 'script'; let vy = 0;
  for (;;) {
    const q = plats.find(o => o.id === p.id); if (!q) break;
    const ty = q.y(x) - 34; vy = lerp(vy, man.y > ty ? -95 : 0, 1 - Math.exp(-dt * 2)); man.y += vy * dt;
    const dx = x - man.x, near = man.y < ty + 60 || abs(dx) > 160; man.x += clamp(dx, -1, 1) * (near ? 60 : 14) * dt + sin(now * 1.6) * 9 * dt; if (abs(dx) > 6) man.dir = Math.sign(dx);
    pose({ a1: 2.9, a2: 3.1, a3: -.3, a4: -.2, l1: .2 + sin(now * 3) * .25, l2: -.15, l3: -.1 - sin(now * 3) * .25, l4: -.45, r: sin(now * 1.6) * .1 }, 10);
    if (man.y <= ty + 8 && abs(dx) < 9) break; yield;
  }
  man.prop = null; for (let i = 0; i < 6; i++) bit('dust', man.x + R(-6, 6), man.y - 100, R(-60, 60), R(-50, 40), .35);
  yield* fall(0, 0);
}
function* climbTo(p) {
  const [a, b] = visible(p); if (b - a < 24) return;
  const from = platNow(); if (!from) return;
  const x = R(a + 10, b - 10);
  if (p.y(x) > man.y + 12) { /* going down: step off the nearest side, or just drop */
    const [c, d] = visible(from), edge = abs(man.x - c) < abs(d - man.x) ? c : d; yield* go(edge); const s = edge === c ? -1 : 1;
    man.dir = s; yield* hold(.5, () => pose({ b: .35, h: .5 })); yield* fall(s * R(60, 110), -260); return;
  }
  const near = clamp(man.x, a + 8, b - 8), rise = man.y - p.y(near);
  if (rise < 215) { yield* go(clamp(near + (near < man.x ? 40 : -40) * (abs(near - man.x) > 40 ? 1 : 0), ...visible(from))); if (abs(man.x - near) < 230) yield* hop(p, near); }
  else { yield* go(clamp(x + R(-50, 50), ...visible(from))); yield* balloon(p, x); }
}

/* ---------- the things he does ---------- */
const onEdge = () => { const p = platNow(); return p && !p.floor && p.id !== 'desk'; };
const SIT_LEDGE = (k = 0) => ({ seat: 1, b: -.06, h: .02, a1: .5, a2: .9, a3: -.5, a4: -.2, l1: 1.25, l2: .1 + sin(now * 2.6) * .35 * k, l3: 1.1, l4: -.1 - sin(now * 2.6) * .35 * k });
const SIT_FLOOR = { b: -.18, h: .05, a1: -.7, a2: -.4, a3: -.9, a4: -.5, l1: 1.95, l2: .75, l3: 1.55, l4: 1.5 };
const sitPose = (k = 1) => onEdge() ? SIT_LEDGE(k) : SIT_FLOOR;
const HEART = t => [13 * sin(t) ** 3 * .95, -(13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t)) * .85];
const DOODLES = {
  heart: () => [Array.from({ length: 30 }, (_, i) => HEART(i / 29 * 2 * PI))],
  sun: () => [circle(0, 0, 7), ...Array.from({ length: 8 }, (_, i) => [[cos(i * PI / 4) * 11, sin(i * PI / 4) * 11], [cos(i * PI / 4) * 16, sin(i * PI / 4) * 16]])],
  flower: () => [Array.from({ length: 50 }, (_, i) => { const t = i / 49 * 2 * PI, r = 7 + 4 * cos(5 * t); return [cos(t) * r, sin(t) * r - 4]; }), [[0, 7], [1, 14], [0, 24]], [[0, 18], [6, 12], [9, 13]]],
  smile: () => [circle(0, 0, 13), [[-4.5, -4], [-4.5, -1]], [[4.500, -4], [4.500, -1]], [[-6, 4], [-3, 7], [0, 8], [3, 7], [6, 4]]],
  star: () => [Array.from({ length: 6 }, (_, i) => [sin(i * 4 * PI / 5) * 14, -cos(i * 4 * PI / 5) * 14])],
  house: () => [[[-11, 12], [-11, -3], [0, -13], [11, -3], [11, 12], [-11, 12]], [[-3, 12], [-3, 4], [3, 4], [3, 12]]],
  wave: () => [0, 9].map(o => Array.from({ length: 25 }, (_, i) => [i * 1.4 - 17, sin(i * .78) * 4 + o - 3])),
  plane: () => [[[-15, 1], [15, -11], [3, 12], [-2, 4], [-15, 1]], [[15, -11], [-2, 4], [-4, 12], [3, 7]]],
  cup: () => [[[-9, -4], [-7, 11], [6, 11], [8, -4], [-9, -4]], [[8, -1], [14, 0], [13, 6], [7, 7]], [[-3, -8], [-1, -11], [-3, -15]], [[3, -8], [5, -11], [3, -15]]],
  moon: () => [[...Array.from({ length: 15 }, (_, i) => [cos(.9 + i * .32) * 12, sin(.9 + i * .32) * 12]), [1, -4], [2, 4], [7.5, 9.4]]],
  cat: () => [[[-10, -3], [-10, -14], [-4, -9], [4, -9], [10, -14], [10, -3], [9, 6], [0, 11], [-9, 6], [-10, -3]], [[-4, -1], [-4, 1]], [[4, -1], [4, 1]], [[-2, 5], [0, 6], [2, 5]]]
};
function circle(x, y, r) { return Array.from({ length: 21 }, (_, i) => [x + sin(i / 20 * 2 * PI) * r, y - cos(i / 20 * 2 * PI) * r]); }

const bookProp = J => { const x = (J.h1[0] + J.h2[0]) / 2 + man.dir * 2, y = J.h1[1] - 2; ctx.beginPath(); ctx.moveTo(x, y + 3); ctx.lineTo(x - 7, y - 1); ctx.lineTo(x - 7, y - 10); ctx.lineTo(x, y - 6); ctx.lineTo(x + 7, y - 10); ctx.lineTo(x + 7, y - 1); ctx.closePath(); ctx.fillStyle = YEL; ctx.fill(); stroke(1.6); wire([[x, y + 3], [x, y - 6]], 1.4); };
const ACTS = {
  *wander() { const p = platNow(), [a, b] = visible(p); yield* go(R(a, b), false, Math.random() < .15 ? 'tiptoe' : ''); },
  *run() { const p = platNow(), [a, b] = visible(p); yield* go(man.x - a > b - man.x ? a + 20 : b - 20, true); yield* hold(1.1, e => pose({ b: .6, h: .5, a1: .5, a2: .1, a3: .3, a4: 0, l1: .3, l2: -.1, sq: 1 + sin(e * 16) * .03 })); },
  *sit() { const t = R(5, 11); man.eyes = 'open'; yield* hold(t, () => pose(sitPose(), 8)); },
  *nap() {
    yield* hold(1, () => pose({ b: -.15, h: -.3, a1: 2.6, a2: 2.2, a3: -2.6, a4: -2.1 }, 8)); /* stretch */
    yield* hold(.7, () => pose(SIT_FLOOR, 8)); man.eyes = 'closed'; let z = 1;
    yield* hold(world.night() ? R(20, 40) : R(8, 15), () => { pose({ r: -PI / 2, a1: -2.7, a2: 2.5, a3: .5, a4: .9, l1: .05, l2: 0, l3: .55, l4: -.5, sq: 1 + sin(now * 1.8) * .05 }, 6); if ((z -= dt) < 0) { z = 1.3; bit('z', man.x - man.dir * 34, man.y - 20, R(4, 12), -20, 2); } });
    man.eyes = 'open'; yield* hold(.7, () => pose(SIT_FLOOR, 7));
  },
  *wave(quiet) { facePointer(); man.eyes = 'happy'; if (quiet !== true && Math.random() < .5) say(pick(['hi', 'hello!', world.name() ? `I’m ${world.name()}` : 'hey you'])); yield* hold(1.7, () => pose({ a1: 1.85, a2: 2.6 + sin(now * 13) * .5, h: -.12 }, 22)); },
  *dance() { man.eyes = 'happy'; let n = 0; yield* hold(R(3.5, 6), e => { const b = e * 7.5, s = sin(b); if (e > n) { n += 1.1; bit('note', man.x + R(-20, 20), man.y - 70, R(-8, 8), -24, 1.2); if (Math.random() < .5) man.dir *= -1; }
    pose({ b: s * .16, h: -s * .2, a1: 1.9 + s * .7, a2: 2.7 + s * .5, a3: -1.9 + s * .7, a4: -2.7 + s * .5, l1: .35 + s * .2, l2: -.15 + s * .1, l3: -.35 + s * .2, l4: -.5 + s * .1, dy: -abs(cos(b)) * 5 }, 26); }); },
  *look() { yield* hold(1, () => pose({ a1: 2.2, a2: 3.9, b: .12, h: .12 })); man.dir *= -1; yield* hold(1, () => pose({ a1: 2.2, a2: 3.9, b: .12, h: .12 })); if (Math.random() < .3) say(pick(['hm.', 'nice paper', 'cozy', '…'])); yield* stand(.6); },
  *pushups() { yield* hold(R(3, 5), e => { const d = (1 - cos(e * 4.5)) / 2; pose({ r: 1.24 + d * .16, a1: lerp(1.25, .5, d), a2: lerp(1.25, 2.2, d), a3: lerp(1.3, .55, d), a4: lerp(1.3, 2.25, d), l1: 0, l2: 0, l3: .03, l4: .03, h: -.3 }, 22); }); yield* hold(.8, () => pose({ b: .1, a1: 1.9, a2: 3.3, a3: -1.9, a4: -3.3 })); },
  *cartwheel() { const p = platNow(), [a, b] = visible(p); let d = Math.random() < .5 ? 1 : -1; if (man.x + d * 110 > b || man.x + d * 110 < a) d *= -1; if (man.x + d * 110 > b || man.x + d * 110 < a) return; man.dir = d;
    yield* hold(1, (e, k) => { const q = platNow(); if (!q) return; man.x += d * 100 * dt; setU(q); pose({ a1: 2.8, a2: 2.9, a3: -2.8, a4: -2.9, l1: .6, l2: .6, l3: -.6, l4: -.6, r: k * 2 * PI }, 34); cur.r = goal.r; }); cur.r = goal.r = 0; man.eyes = 'happy'; yield* hold(.8, () => pose({ a1: 2.5, a2: 2.7, a3: -2.5, a4: -2.7, h: -.1 }, 18)); },
  *read() { man.prop = bookProp;
    yield* hold(R(6, 11), () => pose({ ...sitPose(.4), h: .35, a1: .5, a2: 1.8, a3: .3, a4: 1.7 }, 8)); if (Math.random() < .4) say('plot twist!'); man.prop = null; },
  *skip() { man.prop = J => { const a = now * 9, y = -sin(a) * 40, mx = man.x; ctx.beginPath(); ctx.moveTo(...J.h1); ctx.quadraticCurveTo(mx + cos(a) * 16, man.y - 34 + y * 1.75, ...J.h2); stroke(1.5); };
    yield* hold(R(3, 5), () => { const u = Math.max(0, -sin(now * 9)); pose({ a1: .7, a2: 1.2, a3: -.7, a4: -1.2, dy: -u * 13, l1: .15, l2: -.1 - u * .3, l3: .05, l4: -.2 - u * .3 }, 34); }); man.prop = null; },
  *bubbles() { let n = .3; man.eyes = 'happy'; man.prop = J => { const [x, y] = J.h1; wire([[x, y], [x, y - 7]], 1.4); ctx.beginPath(); ctx.arc(x, y - 10, 3, 0, 7); stroke(1.3); };
    yield* hold(R(4, 6), e => { pose({ a1: 1.2, a2: 2.4, h: .12, b: -.04 }); if (e > n) { n += R(.25, .6); bit('bubble', man.x + man.dir * 20, man.y - 52, man.dir * R(10, 34), R(-30, -14), R(1.5, 2.8)); } }); man.prop = null; },
  *garden() { let grow = 0, wet = true; const d = man.dir, p = platNow(), [a, b] = visible(p); const gx = man.x + d * 30; if (gx < a || gx > b) return; const gy = p.y(gx), id = p.id;
    man.prop = J => { if (man.plat !== id) return; if (wet) { const [x, y] = J.h1; ctx.beginPath(); ctx.rect(x - 2, y - 1, 11 * d, 8); ctx.fillStyle = '#8fb4e8'; ctx.fill(); stroke(1.6); wire([[x + 8 * d, y + 5], [x + 15 * d, y]], 1.6); }
      if (grow > 0) { const h = 26 * Math.min(1, grow); wire([[gx, gy], [gx + 1.5, gy - h / 2], [gx, gy - h]], 1.8); if (grow > 1) { const r = 4.5 * Math.min(1, (grow - 1) * 2); for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(gx + cos(i * 1.257 - .3) * r, gy - h + sin(i * 1.257 - .3) * r, r * .8, 0, 7); ctx.fillStyle = RED; ctx.fill(); } ctx.beginPath(); ctx.arc(gx, gy - h, r * .7, 0, 7); ctx.fillStyle = YEL; ctx.fill(); } } };
    let n = 0; yield* hold(3.6, e => { grow = Math.max(0, e - .8) * .55; if (e > n) { n += .09; bit('drop', man.x + d * R(25, 31), man.y - 26, 0, 60, .32); } pose({ b: .15, h: .25, a1: 1.05, a2: 1.45 }); });
    wet = false; man.eyes = 'happy'; yield* hold(2.6, e => { grow = Math.min(1.6, grow + dt); pose({ b: .25, h: .3, a1: .5, a2: 1.8, a3: .4, a4: 1.7, dy: -abs(sin(e * 6)) * 2 }); }); man.prop = null; },
  *trip() { const p = platNow(), [a, b] = visible(p), d = b - man.x > man.x - a ? 1 : -1; if (Math.max(b - man.x, man.x - a) < 90) return; yield* go(man.x + d * 60, true); yield* splat(); },
  *peek() { /* leans out toward you */ facePointer(); man.eyes = 'wide'; yield* hold(1.6, () => pose({ b: .4, h: .55, a1: -.5, a2: -.3, a3: -.6, a4: -.4 })); if (Math.random() < .5) say(pick(['what are we making?', 'is that you?', 'ooh, a cursor'])); yield* stand(.7); },
  *explore() { /* get up on something, or back down */
    const ps = plats.filter(p => p.id !== man.plat && p.id !== 'desk' && (() => { const [a, b] = visible(p); return b - a > 30; })()); if (!ps.length) return;
    yield* climbTo(pick(ps));
  }
};

/* ---------- paying attention to you ---------- */
const free = () => man.plat && man.mode === 'free' && !man.held && !world.flipping();
const awake = () => man.eyes !== 'closed';
let pending = null; /* a reaction waiting for him to land or wake */
const soon = make => { if (free() && awake()) start(make()); else pending = { make, until: now + 8 }; };
/* you being busy nearby wakes him, unless he is really tired */
const rouse = () => { if (free() && !awake() && mind.me.energy > .3) { say(pick(['hm? oh', 'i’m up, i’m up', 'huh? what are we doing'])); start(hold(.8, () => pose({ b: -.15, a1: 1.8, a2: 2.4, a3: -1.8, a4: -2.4 }, 16))); } };
let gaze = null, typingUntil = 0, drawingUntil = 0, burst = [], burstAt = 0, idle = 0, spoke = -99, watching = '';
const lookAt = (x, y, t = 1) => { gaze = { x, y, until: now + t }; };
const muse = (text, t = 2.6) => { if (now - spoke < 11) return false; spoke = now; say(text, t); return true; };
const turnTo = x => { if (abs(x - man.x) > 6) man.dir = Math.sign(x - man.x); };
/* a page number and his x on it */
const pageAt = x => { const s = world.spread(); return { idx: x < PW ? 2 * s - 1 : 2 * s, off: x < PW ? 0 : PW }; };
const tilt = y => clamp((man.y - 50 - y) / 420, 0, 1);

/* stand near you and watch what you're doing until you stop */
function* watch(what) {
  watching = what; let beat = 0; const quiet = what === 'type';
  try {
    const busy = () => now < (what === 'type' ? typingUntil : drawingUntil);
    man.eyes = 'open'; yield* hold(.35, () => { if (gaze) turnTo(gaze.x); pose({ h: -.15, b: -.05 }); });
    while (busy()) {
      const g = gaze || pointer, [a, b] = view(), side = man.x < g.x ? -1 : 1; let x = g.x + side * (what === 'type' ? 60 : 90); if (x < a + 14 || x > b - 14) x = g.x - side * 90;
      if (abs(x - man.x) > 130 && !onEdge()) { const t0 = now; const walk = go(clamp(x, a + 14, b - 14), abs(x - man.x) > 330); while (busy() && now - t0 < 4 && !walk.next().done) yield; continue; }
      turnTo(g.x); beat += dt;
      const u = tilt(g.y), nod = sin(beat * 1.3) * .03;
      if (quiet && beat > 2.5) { /* settles down beside you, and gets on with his own book if it takes a while */
        if (session > 45) { man.prop = bookProp; gaze = null; pose({ ...sitPose(.4), h: .35, a1: .5, a2: 1.8, a3: .3, a4: 1.7 }, 7); } else pose({ ...sitPose(.4), h: -.3 * u + nod }, 7);
        yield; continue;
      }
      pose(beat % 9 < 5 ? { b: -.04, h: -.45 * u + nod, a1: -.35, a2: .5, a3: -.45, a4: .3 } : { b: .02, h: -.45 * u + nod, a1: .75, a2: 2.75, a3: .5, a4: 1.7 }, 9);
      yield;
    }
  } finally { watching = ''; man.prop = null; }
}
/* he draws with a pencil that grows as long as it needs to */
function* sketch(idx, lines, meta = {}) {
  const off = idx % 2 ? 0 : PW, pens = []; let tip = [man.x + man.dir * 14, man.y - 40], done = false;
  const total = lines.reduce((s, l) => s + l.reduce((q, p, i) => q + (i ? hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), 0), v = Math.max(70, total / 5);
  man.prop = J => wire([J.h1, tip], 2.2);
  const aim = () => { turnTo(tip[0]); const a = Math.atan2((tip[0] - man.x) * man.dir, tip[1] - (man.y - 41)); pose({ a1: a - .15, a2: a + .1, h: -.4 * tilt(tip[1]) }, 22); };
  const reach = function* (to, speed) { const from = tip, T = Math.max(.02, hypot(to[0] - from[0], to[1] - from[1]) / speed); yield* hold(T, (e, k) => { tip = [lerp(from[0], to[0], k), lerp(from[1], to[1], k)]; aim(); }); tip = to; };
  try {
    for (const l of lines) {
      yield* reach([l[0][0] + off, l[0][1]], 420);
      const pen = world.doodle(idx, [...l[0]], meta); if (!pen) return false; pens.push(pen);
      for (const p of l.slice(1)) { yield* reach([p[0] + off, p[1]], v); pen.grow(...p); }
      pen.done();
    }
    return done = true;
  } finally { man.prop = null; if (!done) pens.forEach(p => p.undo()); }
}
const replies = idx => world.page(idx)?.ink.filter(s => s.by === 'man' && s.re).length || 0;
/* what did you draw? */
function shapeOf(st) {
  const P = st.pts, n = P.length / 2; let x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9, len = 0;
  for (let i = 0; i < P.length; i += 2) { x1 = Math.min(x1, P[i]); x2 = Math.max(x2, P[i]); y1 = Math.min(y1, P[i + 1]); y2 = Math.max(y2, P[i + 1]); if (i) len += hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); }
  const w = x2 - x1, h = y2 - y1, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, gap = hypot(P[0] - P[P.length - 2], P[1] - P[P.length - 1]); let r = 0, dev = 0;
  for (let i = 0; i < P.length; i += 2) r += hypot(P[i] - cx, P[i + 1] - cy) / n;
  for (let i = 0; i < P.length; i += 2) dev += abs(hypot(P[i] - cx, P[i + 1] - cy) - r) / n;
  const kind = n > 7 && r > 13 && gap < r * .75 && dev < r * .17 && len < r * 9 ? 'circle' : len > 5.5 * Math.max(w, h) && len > 260 ? 'scribble' : 'line';
  return { kind, x1, x2, y1, y2, w, h, cx, cy, r };
}
function* answerDrawing(strokes, idx) {
  const off = idx % 2 ? 0 : PW, S = strokes.map(shapeOf), one = S.length === 1 ? S[0] : null, x1 = Math.min(...S.map(s => s.x1)), x2 = Math.max(...S.map(s => s.x2)), y1 = Math.min(...S.map(s => s.y1)), y2 = Math.max(...S.map(s => s.y2));
  const mx = (x1 + x2) / 2 + off, my = (y1 + y2) / 2, room = replies(idx) < 9; lookAt(mx, my, 6); turnTo(mx);
  if (strokes.every(s => s.pen === 'hi')) { say(pick(['important!', 'noted', 'shiny'])); yield* stand(1); return; }
  yield* hold(.9, () => pose({ a1: .75, a2: 2.75, a3: .5, a4: 1.7, h: -.3 * tilt(my) }));
  if (one?.kind === 'circle' && room) { /* give it a face */
    say(pick(['wait, i know', 'it needs something', 'oh! a friend']), 1.6); yield* go(clamp(mx - 40, ...view())); const { cx, cy, r } = one, dot = s => [[cx + s * r * .32, cy - r * .26], [cx + s * r * .32, cy - r * .06]];
    if (yield* sketch(idx, [dot(-1), dot(1), Array.from({ length: 9 }, (_, i) => { const a = PI * (.18 + .64 * i / 8); return [cx + cos(a) * r * .55, cy + r * .02 + sin(a) * r * .5]; })], { re: 1 })) { say(pick(['hello, you', 'now it’s alive', 'two of us!'])); yield* ACTS.wave(true); }
    return;
  }
  const path = strokes.map(s => plats.find(p => p.id === s)).find(p => p && visible(p)[1] - visible(p)[0] > 60);
  if (path && S.length < 3) { say(pick(['a path!', 'is that for me?', 'a hill!', 'ooh, new floor'])); yield* hold(.6, () => pose({ a1: 1.4, a2: 1.5, h: -.1 })); if (man.plat !== path.id) yield* climbTo(path); if (man.plat === path.id) { const [a, b] = visible(path); yield* go(a + 8); yield* go(b - 8, Math.random() < .5); man.eyes = 'happy'; say(pick(['good path', 'sturdy', 'thank you'])); yield* hold(1.5, () => pose(sitPose(), 8)); } return; }
  if (one?.kind === 'scribble') { say(pick(['a storm!', 'big feelings', 'hair?', 'is that my brain?'])); man.eyes = 'wide'; yield* hold(1.6, () => pose({ b: -.2, h: -.2, a1: 1.8, a2: 2.4 })); man.eyes = 'open'; return; }
  const place = room && strokes.length <= 8 && Math.random() < .75 && copySpot();
  if (place) { /* copy it, small */
    say(pick(['let me try', 'i can do that too', 'hold my umbrella'])); const k = 34 / Math.max(x2 - x1, y2 - y1, 20);
    const lines = strokes.filter(s => s.pen !== 'hi').slice(0, 6).map(s => { const P = [], n = s.pts.length / 2, step = Math.max(1, n / 26); for (let i = 0; i < n; i += step) { const q = Math.floor(i) * 2; P.push([s.pts[q], s.pts[q + 1]]); } P.push(s.pts.slice(-2)); return P.map(([x, y]) => [place.x + (x - (x1 + x2) / 2) * k + R(-.5, .5), place.y + (y - my) * k + R(-.5, .5)]); });
    if (place.idx === pageAt(man.x).idx && (yield* sketch(place.idx, lines, { re: 1 }))) { man.eyes = 'happy'; say(pick(['mine’s smaller', 'same!', 'we match', 'ta-da'])); yield* hold(1.5, e => pose({ a1: 2.1, a2: 2.6, a3: -2.1, a4: -2.6, dy: -abs(sin(e * 8)) * 6 }, 20)); }
    return;
  }
  man.eyes = 'happy'; say(pick(['i like it', 'put that in a museum', 'how did you do that?', 'more, more'])); yield* hold(1.6, () => pose({ a1: .9, a2: 1.6 + sin(now * 22) * .35, a3: .8, a4: 1.6 - sin(now * 22) * .35 }, 24));
}
/* one circle, one path or a highlight he answers with his body straight away; anything else the AI mind looks at, if it's on */
function answer(strokes, idx) {
  const own = () => answerDrawing(strokes, idx), S = strokes.map(shapeOf);
  if (strokes.every(s => s.pen === 'hi') || (S.length === 1 && (S[0].kind === 'circle' || plats.some(p => p.id === strokes[0])))) return own();
  const mid = (a, b) => (Math.min(...S.map(s => s[a])) + Math.max(...S.map(s => s[b]))) / 2;
  return ponder('drawing', { page: idx, x: mid('x1', 'x2') + (idx % 2 ? 0 : PW), y: mid('y1', 'y2') }, own);
}
/* empty paper beside him, big enough for a small drawing */
function copySpot(w = 24, h = 24, up = 44) {
  const { idx, off } = pageAt(man.x); if (idx < 2) return null; const pg = world.page(idx);
  for (const d of [man.dir, -man.dir]) {
    const x = man.x - off + d * (w + 14), y = man.y - up; if (x < w + 14 || x > PW - w - 14 || y < h + 10) continue;
    const hit = pg && (pg.items.some(i => abs(i.x - x) < i.w / 2 + w && abs(i.y - y) < (i.h || 60) / 2 + h) || pg.ink.some(s => { for (let i = 0; i < s.pts.length; i += 2) if (abs(s.pts[i] - x) < w + 4 && abs(s.pts[i + 1] - y) < h + 4) return true; }));
    if (!hit && !inTheWay(idx, x, y, w, h)) { man.dir = d; return { idx, off, x, y }; }
  }
  return null;
}
/* having read something you wrote */
function* answerNote(text, x, y) {
  const t = mind.understand(text); lookAt(x, y, 4); turnTo(x);
  yield* hold(1.1, () => pose({ a1: .75, a2: 2.75, a3: .5, a4: 1.7, h: -.4 * tilt(y) }));
  if (!t) { say(mind.fresh(['noted', 'well said', 'i’ll remember that', 'hm. yes.', 'tell me more'])); yield* stand(1.6); return; }
  if (t.key !== 'me') mind.hear(t.key); say(mind.fresh(t.say), 2.4); yield* hold(1.5, () => pose({ a1: .9, a2: 1.4, h: -.1 }));
  if (t.do && ACTS[t.do]) yield* ACTS[t.do](x); if (t.draw && Math.random() < .7) { man.wish = t.draw; man.dir = -man.dir; yield* ACTS.draw(); man.wish = null; }
}
/* ---------- the AI mind, when it is on ----------
   He asks, waits with a thoughtful face, then does what came back. If nothing comes, `other` is what he'd have done anyway. */
function* ponder(kind, about, other) {
  if (!world.joy.ready(kind, about.page)) { yield* other(); return; }
  const at = world.spread(), { x, y } = about; let got, here = true;
  world.joy.ask(kind, about).then(r => { got = r; if (!here && r && world.spread() === at) pending = { make: () => perform(r, x), until: now + 10 }; });
  try {
    while (got === undefined) {
      if (x !== undefined) { lookAt(x, y, .5); turnTo(x); }
      speak('.'.repeat(1 + Math.floor(now * 2.5) % 3), .3); pose({ ...(onEdge() ? sitPose(.5) : {}), a1: .75, a2: 2.75, a3: .5, a4: 1.7, h: -.18 + sin(now * 1.6) * .05 }, 9); yield;
    }
  } finally { here = false; }
  if (!got) { yield* other(); return; }
  const t = about.text && mind.understand(about.text); if (t && t.key !== 'me') mind.hear(t.key);
  yield* perform(got, x);
}
function* perform(r, x) {
  hush = true;
  try {
    const eyes = { happy: 'happy', surprised: 'wide' }[r.mood] || 'open', t = r.say ? 2.4 + r.say.length * .06 : 1.2; bubble = null;
    if (r.say) { speak(r.say, t); spoke = now; }
    yield* hold(Math.min(t, 5), () => { man.eyes = eyes; pose({ ...(onEdge() ? sitPose(.5) : {}), a1: .9, a2: 1.4, h: r.mood === 'sleepy' ? .2 : -.1 }); });
    if (r.move !== 'none' && ACTS[r.move]) yield* ACTS[r.move](r.move === 'wave' ? true : x);
    if (r.draw !== 'none') { man.wish = r.draw; yield* ACTS.draw(true); man.wish = null; }
    if (r.note) yield* ACTS.letter(r.note);
  } finally { hush = false; }
}
const seen = new Map();
/* things you made that he can see right now */
const things = type => { const s = world.spread(), [a, b] = view(), out = []; for (const i of [2 * s - 1, 2 * s]) for (const it of world.page(i)?.items || []) { const x = it.x + (i % 2 ? 0 : PW); if (it.type === type && it.by !== 'man' && x > a && x < b && (type === 'photo' || it.text.trim())) out.push({ it, x }); } return out; };

Object.assign(ACTS, {
  /* goes back to something you wrote, and thinks about it */
  *reread() {
    const t = pick(things('note')); if (!t) return; const { it, x } = t; yield* go(clamp(x + R(-50, 50), ...view())); lookAt(x, it.y, 7); turnTo(x);
    yield* hold(2, () => pose({ a1: .75, a2: 2.75, a3: .5, a4: 1.7, h: -.45 * tilt(it.y) })); if (!world.page(pageAt(x).idx)?.items.includes(it)) return;
    say(mind.quote(it.text), 2.8); spoke = now; yield* hold(3, () => pose({ h: -.45 * tilt(it.y), a1: .3, a2: .6 })); const m = mind.understand(it.text);
    say(mind.fresh([...(m?.say || []), 'still true?', 'i think about this one', 'i like how you wrote this']), 2.2); yield* stand(2);
  },
  /* has a favourite picture, and visits it */
  *admire() {
    const all = things('photo'), t = all.find(o => o.it.id === mind.me.fav) || pick(all); if (!t) return; const { it, x } = t, p = plats.find(q => q.id === it.id), fav = it.id === mind.me.fav;
    if (p && Math.random() < .5) { yield* climbTo(p); if (man.plat === it.id) { say(fav ? pick(['my favourite spot', 'best seat']) : mind.photo(it.tone)); yield* hold(R(4, 8), () => pose({ ...sitPose(), h: .3 }, 8)); return; } }
    yield* go(clamp(x + R(-60, 60), ...view())); lookAt(x, it.y, 6); turnTo(x); yield* hold(2.2, () => pose({ a1: -.4, a2: -.2, a3: -.5, a4: -.3, h: -.4 * tilt(it.y) }));
    if (!mind.me.fav && Math.random() < .5) { mind.me.fav = it.id; say('this one’s my favourite'); bit('heart', man.x, man.y - 74, 0, -26, 1.2); } else say(fav ? 'still my favourite' : mind.photo(it.tone)); yield* stand(2.4);
  },
  *muse() { if (world.joy.ready('idle')) yield* ponder('idle', {}, ACTS.wonder); else yield* ACTS.wonder(); },
  *wonder() { const s = world.spread(), it = [2 * s - 1, 2 * s].flatMap(i => world.page(i)?.items || []); if (!muse(mind.thought({ empty: s > 1 && !it.length, idle, notes: things('note').length }), 3)) return; yield* hold(3, () => pose({ ...(onEdge() ? sitPose(.5) : {}), h: -.22, a1: .75, a2: 2.75, a3: .5, a4: 1.7 }, 8)); },
  /* comes over to see where your hand is */
  *visit() {
    if (idle > 25 || pointer.y < 0 || pointer.x < 0 || pointer.x > 2 * PW) return; const p = platNow(); yield* go(clamp(pointer.x + (man.x < pointer.x ? -46 : 46), ...visible(p)), abs(pointer.x - man.x) > 320); facePointer();
    mind.feel({ lonely: -.5 }); muse(mind.fresh(['what are you doing?', 'hi up there', 'can i help?', 'is that your hand?', 'just checking on you'])); yield* hold(2.6, () => { facePointer(); pose({ h: -.4 * tilt(pointer.y), a1: -.4, a2: -.2, a3: -.5, a4: -.3 }); });
  },
  *keepCompany(x) { yield* go(clamp(x ?? man.x, ...visible(platNow()))); bit('heart', man.x + man.dir * 6, man.y - 60, 0, -18, 1.8); yield* hold(9, () => pose({ ...sitPose(.3), h: .12 }, 6)); },
  /* leaves you a note */
  *letter(given) {
    if (given && onEdge()) { const f = plats.find(q => q.floor); if (f) yield* climbTo(f); }
    const all = Object.values([2 * world.spread() - 1, 2 * world.spread()]).flatMap(i => world.page(i)?.items || []); if (world.spread() < 1 || (!given && all.some(i => i.by === 'man')) || onEdge()) return;
    const spot = given ? copySpot(100, 64, 118) : copySpot(100, 48, 96); if (!spot) return; const text = given ? given + (world.name() ? `\n– ${world.name()}` : '') : mind.letter(), pen = world.letter(spot.idx, spot.x, spot.y, 190); if (!pen) return;
    let done = false, col = 0, row = 0, tip = [0, 0]; man.prop = J => wire([J.h1, tip], 2.2);
    try {
      for (const ch of text) { if (ch === '\n' || (col > 19 && ch === ' ')) { row++; col = 0; } else col++; tip = [spot.x + spot.off - 88 + col * 8.2, spot.y - 22 + row * 23]; if (pen.grow(ch) === false) return; yield* hold(ch === ' ' ? .05 : .075, () => { turnTo(tip[0]); const a = Math.atan2((tip[0] - man.x) * man.dir, tip[1] - (man.y - 41)); pose({ a1: a - .15, a2: a + .1 + sin(now * 30) * .06, h: -.2 }, 22); }); }
      done = true; pen.done();
    } finally { man.prop = null; if (!done) pen.undo(); }
    say(pick(['for you', 'don’t read it yet', 'i wrote something'])); man.eyes = 'happy'; yield* hold(1.6, () => pose({ a1: -.5, a2: -.8, a3: -.6, a4: -.9, h: .1 }));
  }
});
/* ==================== his own life ====================
   What he gets up to when nobody asked. What lasts (plants, lights, a fort, the diary) is kept in mind.life and drawn on the paper;
   what only happens in the moment is drawn here. man.stage is drawn behind him, shows are drawn behind everything. */
const JL = window.JoyLife, Life = mind.life, paths = new Map(), cool = {};
const P2 = d => paths.get(d) || (paths.set(d, new Path2D(d)), paths.get(d));
function art(shapes, x, y, s = 1, rot = 0, flip = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s * flip, s);
  for (const [d, f, w = 1.6, c = INK] of typeof shapes === 'string' ? JL.ART[shapes] : shapes) { if (f) { ctx.fillStyle = f; ctx.fill(P2(d)); } if (w && c !== 'none') { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(P2(d)); } }
  ctx.restore();
}
let shows = []; const show = (T, draw) => shows.push({ e: 0, T, draw });
const env = { t: -99, late: false, bday: 0, rain: false, scarf: false };
function look() { if (now - env.t < 4) return; env.t = now; env.late = Life.late(); env.bday = Life.birthday(); rained(Life.raining()); env.scarf = !!Life.it.snow && Life.winter(); }
/* a shower begins: he notices, unless he is asleep, busy or you are writing */
function rained(r) {
  const was = env.rain; env.rain = r; if (!r || was || !world.spread()) return; Life.log('rain');
  if (r < 1 && man.mode === 'free' && !man.hidden && man.eyes !== 'closed' && !studying()) say(pick(['oh. rain.', 'was that a drop?', 'good thing i packed for this', 'rain! inside a book!']));
}
let lastTyped = -1e9, session = 0, wrap = 0, spin = 0;
const studying = () => now - lastTyped < 420;
/* paper he may leave things on: never the inside cover, which is his room */
const place = x => { const { idx, off } = pageAt(x); return { idx, off, lx: x - off, ok: idx >= 2 && x - off > 24 && x - off < PW - 24 }; };
const keep = () => { mind.count('visits', 0); world.redecorate(); };
function* toFloor() { if (onEdge()) { const f = plats.find(q => q.floor); if (!f) return false; yield* climbTo(f); } return !!platNow()?.floor; }
const CHEER = e => ({ a1: 2.5, a2: 2.7, a3: -2.5, a4: -2.7, dy: -abs(sin(e * 8)) * 8 });
const HOLDING = { a1: 1.0, a2: 1.9, a3: .8, a4: 1.8 };
const carry = kind => J => art(kind, (J.h1[0] + J.h2[0]) / 2 + man.dir * 3, J.h1[1] + 5, .85);
const stride = (v = 50) => { phase += PI * v * dt / 22; const f = sin(phase), g = cos(phase); return { b: .05, l1: .5 * f, l2: .5 * f - Math.max(0, g) * .75, l3: -.5 * f, l4: -.5 * f - Math.max(0, -g) * .75 }; };
const pencilAt = (x, y, r, d) => art([['M-26-10H18L28-6.500 18-3H-26Z', YEL], ['M-26-10h-6v7h6Z', '#f3b7b0'], ['M18-10L28-6.500 18-3Z', PAPER], ['M25-7.500l3 1-3 1Z', INK, 1], ['M-19 0a3 3 0 1 0 .1 0ZM12 0a3 3 0 1 0 .1 0Z', PAPER, 1.500]], x, y - 2, 1, r, d);
/* slide along the ground at a speed of his own */
function* glide(T, v, f) { for (let e = 0; e < T; e += dt) { const q = platNow(); if (!q) return; const [a, b] = visible(q); man.x = clamp(man.x + v(e) * man.dir * dt, a + 6, b - 6); setU(q); f(e, e / T); yield; } }
const triedOnce = k => { const l = Life.it; return l.tried[k] = (l.tried[k] || 0) + 1; };
const drawCircle = (x, y, r, fill, w = 1.5) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); if (w) stroke(w); };
/* the drawings he can leave half done */
const doodleLines = (k, x, y) => DOODLES[k]().map(l => l.map(([a, b]) => [x + a + R(-.5, .5), y + b + R(-.5, .5)]));
const oldGarden = ACTS.garden, oldRead = ACTS.read;

Object.assign(ACTS, {
  /* ---------- adventures ---------- */
  *skate() {
    if (!(yield* toFloor())) return; const [a, b] = view(), d = man.x - a > b - man.x ? -1 : 1, far = abs((d > 0 ? b : a) - man.x); if (far < 330) return;
    const top = Math.min(200, far / 3.4), board = { x: man.x, y: 0, r: 0, on: true }; let v = 0; man.dir = d; if (Math.random() < .5) say(pick(['borrowing your pencil', 'four wheels. no plan.']));
    man.stage = () => { if (board.on) board.x = man.x; pencilAt(board.x, man.y - board.y, board.r, d); };
    yield* hold(.7, () => pose({ dy: -10, b: .1, l1: .5, l3: -.45, l4: -.3 }));
    yield* glide(1.5, e => v = Math.min(top, 40 + e * top * .7), e => pose({ dy: -10, b: .28, l1: .55, l2: -.1, l3: -.4 - .5 * sin(e * 8), l4: -.7 - .3 * sin(e * 8), a1: 1, a2: 1.3, a3: -1, a4: -1.2 }, 22));
    const ride = e => pose({ dy: -10, b: .18, h: .05, l1: .6, l2: .1, l3: -.55, l4: -.35, a1: 1.5 + sin(e * 4) * .2, a2: 1.7, a3: -1.4 - sin(e * 4) * .2, a4: -1.6 }, 20);
    yield* glide(.8, () => v, ride); const n = Life.it.tried.skate || 0, ok = Math.random() < Math.min(.8, n * .09); say(ok ? 'okay. okay.' : 'watch this', 1);
    yield* glide(.62, () => v, (e, k) => { const h = sin(k * PI) * 44; board.y = h * .92; board.r = k * 2 * PI * d; pose({ dy: -10 - h, b: .3, l1: 1, l2: -.5, l3: .7, l4: -.8, a1: 2.1, a2: 2.4, a3: -2.1, a4: -2.4 }, 40); });
    board.y = board.r = 0;
    if (ok) { yield* glide(.8, () => v *= .97, ride); man.stage = null; man.eyes = 'happy'; say(pick(['i meant that', 'did you see', 'the joy. patent pending.'])); if (!Life.it.seen.skateDone) { Life.it.seen.skateDone = Life.today(); Life.log('achieved', 'skate'); } yield* hold(1.4, e => pose(CHEER(e), 20)); return; }
    triedOnce('skate'); Life.log('failed', 'skate'); board.on = false; const s = man.stage, t0 = now; man.stage = () => { board.x += d * 5 * Math.max(0, 1 - (now - t0)); s(); }; yield* splat();
  },
  *fish() {
    const deep = platNow()?.floor, sea = deep ? ['fish', 'boot', 'shell', 'heart'] : ['fish', 'heart', 'boot'], kind = pick(sea), depth = deep ? R(46, 64) : R(46, 80); let bob = 0, got = null;
    const pull = J => { const [hx, hy] = J.h1, tx = hx + man.dir * 26, ty = hy - 20, fy = man.y + depth - bob; wire([[hx, hy], [tx, ty]], 2.2); wire([[tx, ty], [tx + sin(now) * 2, (ty + fy) / 2], [tx, fy]], 1); if (got === 'shell') art('shell', tx, fy + 15, .8); else if (got) glyph(got, tx, fy + 8, 1); else { ctx.beginPath(); ctx.arc(tx, fy + 2, 2.5, .2, 3.4); stroke(1.3); } };
    man.prop = pull; yield* hold(R(6, 11), () => { bob = sin(now * 2) * 2; pose({ ...SIT_LEDGE(.6), a1: .9, a2: 1.6, a3: .7, a4: 1.5, h: .25 }, 8); });
    got = kind; man.eyes = 'wide'; yield* hold(1.1, (e, k) => { bob = k * (depth - 6) + sin(e * 40) * 2; pose({ ...SIT_LEDGE(), b: -.35, a1: 1.5, a2: 2.3, a3: 1.4, a4: 2.2 }, 14); });
    man.eyes = 'happy'; say(kind === 'boot' ? 'a boot.' : kind === 'heart' ? 'aw' : kind === 'shell' ? 'oh, pretty' : 'dinner!'); if (kind === 'shell') { Life.it.things.push({ k: 'shell', d: Life.today() }); Life.log('found', 'shell'); } if (deep) Life.log('fishing');
    yield* hold(1.8, () => pose({ ...SIT_LEDGE(), a1: 1.5, a2: 2.3, a3: 1.4, a4: 2.2 })); man.prop = null;
  },
  /* slips behind the edge of the paper, and comes back with something */
  *outing() {
    if (!(yield* toFloor())) return; const [a, b] = view(), s = world.spread(), right = s === 1 || b - man.x < man.x - a, edge = right ? b + 20 : a - 20, d = right ? 1 : -1, card = Life.rare('card', 9);
    yield* go(right ? b - 6 : a + 6); if (Math.random() < .5) { say(pick(['back in a bit', 'going out', 'don’t wait up']), 1.4); yield* ACTS.wave(true); }
    if (!platNow()?.floor || world.spread() !== s) return; const y = FLOOR; man.mode = 'script'; man.plat = null; man.side = { x: edge, d }; man.dir = d;
    while ((man.x - edge) * d < 34) { man.x += d * 50 * dt; man.y = y; pose(stride(), 30); yield; }
    man.hidden = true; const T = R(14, 34); for (let e = 0; e < T && !(e > 1.5 && (pending || now < typingUntil || now < drawingUntil || burst.length)); e += dt) yield;
    const kind = card ? null : Life.find(Life.today()); man.hidden = false; man.dir = -d; man.prop = card ? J => art([['M-11-7H11V8H-11Z', PAPER], ['M5-4H8V0H5ZM-8-2H1M-8 2H0', null, 1.1]], J.h1[0] + man.dir * 4, J.h1[1]) : carry(kind);
    while ((man.x - (edge - d * 30)) * d > 0) { man.x -= d * 50 * dt; man.y = y; pose({ ...stride(), ...HOLDING }, 30); yield; }
    man.side = null; man.mode = 'free'; const f = plats.find(q => q.floor); if (!f) return; standOn(f); man.eyes = 'happy';
    if (card) { const P = place(man.x), it = P.ok && world.card(P.idx, pick(Object.keys(JL.CARDS))); if (it) { Life.sawRare('card'); Life.log('card'); } say(it ? pick(['you’ve got post', 'special delivery']) : 'i’ll post it later'); }
    else { say(kind === 'blossom' ? 'for you' : pick(['look what i found', 'it was just lying there', 'mine now', 'i traded a hum for it'])); Life.log('found', kind); world.redecorate(); }
    yield* hold(2.6, () => pose(card ? {} : { ...HOLDING, h: .2 })); man.prop = null;
  },
  *chase() {
    if (!(yield* toFloor())) return; const bug = { x: man.x < PW ? man.x + 170 : man.x - 170, y: man.y - 90 }, col = pick([YEL, '#8fb4e8', '#f3b7b0']); let sit = false;
    man.stage = J => { const tx = sit ? J.head[0] : man.x - man.dir * 34, ty = sit ? J.head[1] - 11 : man.y - 58 + sin(now * 5) * 13; bug.x = lerp(bug.x, tx, .05); bug.y = lerp(bug.y, ty, .07); };
    man.over = () => { const f = .35 + .65 * abs(sin(now * (sit ? 2 : 13))); ctx.save(); ctx.translate(bug.x, bug.y); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 5 * f, -4, 5.5 * f, 6, s * .5, 0, 7); ctx.ellipse(s * 4 * f, 3, 4 * f, 4, 0, 0, 7); ctx.fillStyle = col; ctx.fill(); stroke(1.3); } wire([[0, -7], [0, 6]], 2); wire([[0, -7], [-3, -12]], 1); wire([[0, -7], [3, -12]], 1); ctx.restore(); };
    lookAt(bug.x, bug.y, 1.5); yield* hold(1.3, () => { lookAt(bug.x, bug.y, .3); pose({ h: -.2 }); }); man.eyes = 'wide'; say(pick(['no no no', 'it’s looking at me', 'nice butterfly… nice…']));
    for (let i = 0; i < 3; i++) { const [a, b] = view(); yield* go(man.x < (a + b) / 2 ? b - R(20, 120) : a + R(20, 120), true); man.eyes = 'wide'; }
    yield* hold(.9, () => pose({ b: .6, h: .5, a1: .5, a2: .1, a3: .3, a4: 0, l1: .3, l2: -.1, sq: 1 + sin(now * 16) * .03 })); sit = true;
    yield* hold(3.2, () => pose({ h: -.05 })); say(pick(['…oh. hello.', 'we don’t speak of this', 'is it still there'])); man.eyes = 'open'; Life.log('chase'); yield* hold(3, () => pose({ h: 0 }));
  },
  /* one big project at a time; it goes badly until, one day, it doesn't */
  *ambition() {
    if (!(yield* toFloor())) return; const l = Life.it, todo = ['flip', 'juggle', 'wings'].filter(k => !l.seen['ok' + k]); if (!todo.includes(l.goal)) l.goal = todo.length ? pick(todo) : null;
    const g = l.goal || pick(['flip', 'juggle']), n = l.tried[g] || 0, ok = !l.goal || n >= (g === 'wings' ? 7 : 4 + JL.hash(g + l.since) % 3), done = function* () { if (l.goal) { l.seen['ok' + g] = Life.today(); l.goal = null; Life.log('achieved', g); } man.eyes = 'happy'; say(pick(['I DID IT', 'did anyone see that', 'as planned'])); for (let i = 0; i < 5; i++) bit('heart', man.x + R(-22, 22), man.y - 60, R(-20, 20), R(-50, -20), 1.4); yield* hold(2.4, e => pose(CHEER(e), 22)); }, fail = () => { triedOnce(g); Life.log('failed', g); };
    say(n ? pick([`attempt ${n + 1}`, 'this time', 'i’ve been thinking about it']) : pick(['i could do that', 'how hard can it be', 'today: greatness']), 1.6);
    if (g === 'flip') {
      yield* hold(1.2, e => pose({ b: .15, a1: .9, a2: 2 + sin(e * 14) * .3, a3: -.9, a4: -2 - sin(e * 14) * .3 })); yield* hold(.25, () => pose({ sq: .8, b: .5, l1: 1.1, l2: -.6, l3: .9, l4: -.8, a1: -.9, a3: -1.1 }, 30));
      yield* hold(.8, (e, k) => { pose({ dy: -sin(k * PI) * 66, r: -k * (ok ? 2 : 1.45) * PI, l1: 1.2, l2: -.6, l3: 1, l4: -.8, a1: 1, a2: 1.8, a3: .8, a4: 1.7 }, 40); cur.r = goal.r; }); cur.r = goal.r = ok ? 0 : -.6 * PI;
      if (ok) { yield* land(); yield* done(); } else { fail(); yield* splat(); } return;
    }
    if (g === 'juggle') {
      const cols = [RED, YEL, '#8fb4e8'], balls = cols.map((c, i) => ({ c, i, x: man.x, y: man.y - 40, vx: 0, vy: 0 })); let up = true, last = now;
      man.stage = () => { const q = Math.min(.05, now - last); last = now; for (const o of balls) { if (up) { const u = (now * .95 + o.i / 3) % 1; o.x = man.x + man.dir * 8 + cos(u * PI) * 15; o.y = man.y - 34 - sin(u * PI) * 46; } else { o.vy += 900 * q; o.x += o.vx * q; o.y += o.vy * q; if (o.y > man.y - 5) { o.y = man.y - 5; o.vy *= -.45; o.vx *= .8; } } drawCircle(o.x, o.y, 5, o.c); } };
      yield* hold(ok ? 5 : R(1.8, 3.4), () => { lookAt(man.x, man.y - 100, .2); pose({ a1: 1 + sin(now * 9) * .25, a2: 1.8, a3: .8 - sin(now * 9) * .25, a4: 1.7, h: -.2 }, 24); });
      if (ok) { man.stage = null; yield* done(); return; } up = false; balls.forEach(o => { o.vx = R(-70, 70); o.vy = R(-120, 0); }); world.tap(300, .06); fail(); for (let i = 0; i < 3; i++) bit('star', man.x + R(-8, 8), man.y - 60, R(-40, 40), R(-50, -20), .8);
      man.eyes = 'x'; yield* hold(.9, () => pose({ h: .5, b: .2, a1: .2, a3: -.2 }, 24)); man.eyes = 'open'; say(pick(['ow', 'two out of three', 'they do that'])); yield* hold(1.8, () => pose({ h: .3 })); return;
    }
    const [a, b] = view(); if (Math.max(man.x - a, b - man.x) < 330) return; man.dir = man.x - a > b - man.x ? -1 : 1; let flap = 6;
    man.stage = J => { for (const s of [-1, 1]) { const w = sin(now * flap) * .5; ctx.save(); ctx.translate(J.sh[0], J.sh[1] + 3); ctx.rotate(s * (.25 + w)); ctx.scale(s, 1); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(18, -22, 38, -12); ctx.lineTo(31, -3); ctx.lineTo(25, 3); ctx.lineTo(17, 6); ctx.lineTo(8, 8); ctx.closePath(); ctx.fillStyle = PAPER; ctx.fill(); stroke(1.6); ctx.restore(); } };
    yield* hold(1.3, () => pose({ a1: 1.6, a2: 1.6, a3: -1.6, a4: -1.6 })); flap = 20; const W = man.stage; yield* go(man.x + man.dir * 90, true); man.stage = W; const T = ok ? 2 : .6 + Math.min(n, 6) * .13;
    yield* glide(T, () => 120, (e, k) => pose({ dy: -sin(Math.min(1, k * (ok ? 1 : .9)) * PI) * (ok ? 100 : 46 + n * 6), b: .7, h: .2, a1: 1.7 + sin(now * 20) * .5, a2: 1.7, a3: -1.7 - sin(now * 20) * .5, a4: -1.7, l1: -.4, l2: -.7, l3: -.6, l4: -.9 }, 26));
    man.stage = null; if (ok) { yield* land(); yield* done(); } else { fail(); yield* splat(); }
  },
  /* your handwriting, seen from above: tall letters are hurdles */
  *course() {
    const all = things('note').map(t => ({ ...t, p: plats.find(q => q.id === t.it.id) })).filter(t => t.p && t.p.x2 - t.p.x1 > 110 && abs(t.it.rot) < 12), t = pick(all); if (!t) return; if (man.plat !== t.it.id) yield* climbTo(t.p); if (man.plat !== t.it.id) return;
    ctx.save(); ctx.font = `350 ${t.it.fs}px "Shantell Sans","Comic Sans MS",cursive`; let line = ''; for (const q of t.it.text.split('\n')[0].split(' ')) { if (line && ctx.measureText(line + ' ' + q).width > t.it.w - 12) break; line = line ? line + ' ' + q : q; }
    const x0 = t.x - t.it.w / 2 + 6, tall = []; [...line].forEach((c, i) => { if (/[bdfhklt\p{Lu}\d!?бёй]/u.test(c)) { const x = x0 + ctx.measureText(line.slice(0, i)).width + 5; if (!tall.length || x - tall[tall.length - 1] > 26) tall.push(x); } }); const end = x0 + ctx.measureText(line).width; ctx.restore();
    yield* go(x0 - 4); man.dir = 1; yield* hold(.9, () => pose({ b: .7, h: -.2, a1: .5, a2: .1, a3: -.7, a4: -.4, l1: .9, l2: -.5, l3: -.4, l4: -.9 })); say(pick(['ready… set…', 'and they’re off']), 1); const t0 = now;
    for (const x of tall.slice(0, 14)) { if (x < man.x + 6) continue; yield* go(x - 12, true); if (man.plat !== t.it.id) return; man.dir = 1; yield* glide(.36, () => 62, (e, k) => pose({ dy: -sin(k * PI) * 19, b: .3, l1: 1.3, l2: .6, l3: -.5, l4: -1.1, a1: 1.4, a2: 1.8, a3: -1, a4: -.8 }, 36)); }
    yield* go(end + 6, true); if (man.plat !== t.it.id) return; const T = now - t0, best = Life.it.did.best; man.eyes = 'happy'; say(!best || T < best ? `${T.toFixed(1)} seconds. a record!` : `${T.toFixed(1)} seconds. the crowd is polite.`, 2.6); if (!best || T < best) Life.it.did.best = T; Life.log('course'); yield* hold(2, e => pose(CHEER(e), 20));
  },
  *plane() {
    if (!(yield* toFloor())) return; const [a, b] = view(), right = man.x > (a + b) / 2; yield* go(right ? b - 12 : a + 12); const d = man.dir = right ? -1 : 1, P = { x: 0, y: 0, r: 0 };
    man.prop = J => art('plane', J.h1[0] + 4 * d, J.h1[1] + 4, .55 + .1 * sin(now * 14), sin(now * 9) * .3, d); yield* hold(1.9, () => pose({ ...HOLDING, h: .35, a1: 1 + sin(now * 14) * .15, a3: .8 - sin(now * 14) * .15 }));
    man.prop = J => art('plane', J.h1[0], J.h1[1], .8, 0, d); yield* hold(.45, () => pose({ b: -.25, a1: -2.2, a2: -2.6, a3: 1.2, a4: 1.5 }, 18)); man.prop = null; const x0 = man.x, y0 = man.y - 50, far = Math.min(abs((d > 0 ? b : a) - x0) - 50, R(420, 760));
    let k = 0; man.stage = () => art('plane', P.x, P.y, .9, P.r * d, d); const at = k => { const loop = clamp((k - .35) / .3, 0, 1), q = loop * 2 * PI; return [x0 + d * (far * k + sin(q) * 58), lerp(y0 - sin(Math.min(1, k * 1.3) * PI) * 150, FLOOR - 3, k ** 3) - (1 - cos(q)) * 48]; };
    const T = 3.4; yield* hold(T, e => { k = Math.min(1, e / T); const [x, y] = at(k), [x2, y2] = at(Math.min(1, k + .012)); P.x = x; P.y = y; if (k < .97) P.r = Math.atan2(y2 - y, (x2 - x) * d) + .25; else P.r = 0; lookAt(x, y, .2); pose({ a1: 1.3, a2: 1.5, h: -.15 }, 10); });
    const at2 = place(P.x); if (at2.ok) { Life.it.plane = { p: at2.idx, x: Math.round(at2.lx), d: Life.today() }; man.stage = null; keep(); } Life.log('plane'); man.eyes = 'happy'; say(pick(['it knows the way', 'nice landing', 'first class'])); yield* hold(1.6, e => pose(CHEER(e), 20)); man.stage = null;
  },

  /* ---------- making a home of it ---------- */
  *garden() {
    if (!platNow()?.floor) { yield* oldGarden(); return; } const l = Life.it, d = Life.today();
    if (l.plants.some(p => thirsty(p)) && Math.random() < .6) { yield* ACTS.water(); return; }
    let { idx, off, lx } = pageAt(man.x).idx ? { ...pageAt(man.x), lx: man.x - pageAt(man.x).off } : {}; const mine = l.plants.filter(p => p.p === idx); let x = Math.round(lx + man.dir * 24);
    if (idx === 1) { x = [194, 228, 262, 296, 330, 364, 398].find(s => !mine.some(p => p.x === s)); if (!x) return; } else if (idx < 2 || mine.length >= 4 || x < 26 || x > PW - 26 || mine.some(p => abs(p.x - x) < 40)) { yield* ACTS.water(); return; }
    yield* go(x + off - 22); man.dir = 1; if (!platNow()?.floor) return; const seed = { p: idx, x, k: pick(JL.KINDS), b: d, w: d };
    yield* hold(1.3, () => pose({ b: .9, h: .3, a1: .7 + sin(now * 12) * .2, a2: .5, a3: .5, a4: .4, l1: .8, l2: -.4, l3: .5, l4: -.6 }, 14)); man.prop = can; let n = 0;
    yield* hold(2.4, e => { if (e > n) { n += .09; bit('drop', x + off + R(-4, 4), man.y - 24, 0, 60, .3); } pose({ b: .15, h: .25, a1: 1.05, a2: 1.45 }); }); man.prop = null;
    l.plants.push(seed); if (l.plants.length > 110) l.plants.splice(l.plants.findIndex(p => p.p !== 1), 1); Life.log('planted'); keep(); man.eyes = 'happy'; say(pick(['take your time', 'see you in a week', 'grow, please'])); yield* hold(2, () => pose({ b: .4, h: .4, a1: .4, a2: .8 }));
  },
  *water() {
    const s = world.spread(), [a, b] = view(), l = Life.it, dry = l.plants.filter(p => Math.ceil(p.p / 2) === s && thirsty(p)).map(p => ({ p, x: p.x + (p.p % 2 ? 0 : PW) })).filter(o => o.x > a && o.x < b), o = pick(dry); if (!o || !(yield* toFloor())) return;
    yield* go(o.x + (man.x < o.x ? -28 : 28)); man.dir = Math.sign(o.x - man.x) || 1; man.prop = can; let n = 0; yield* hold(3, e => { if (e > n) { n += .09; bit('drop', o.x + R(-5, 5), man.y - 26, 0, 60, .32); } pose({ b: .15, h: .25, a1: 1.05, a2: 1.45 }); }); man.prop = null;
    for (const q of dry) if (abs(q.x - o.x) < 70) q.p.w = Life.today(); keep(); const old = Life.today() - o.p.b; Life.log('watered'); man.eyes = 'happy'; say(old > 6 ? pick(['you were a seed once', 'look at you', 'taller than me soon']) : pick(['drink up', 'good. grow.', `day ${old + 1}`])); bit('heart', o.x, man.y - 40, 0, -20, 1.4); yield* hold(2.6, () => pose({ b: .35, h: .45, a1: .3, a2: .6 }));
  },
  *lights() {
    const all = things('photo'), l = Life.it, t = freeString(all); if (!t || !(yield* toFloor())) return; const [A, B] = t[0].x < t[1].x ? t : [t[1], t[0]], q = Life.string({ ...A.it, x: A.x }, { ...B.it, x: B.x }); let k = 0;
    yield* go(clamp(q.x1, ...view())); say(pick(['hold this end', 'needs something'])); yield* hold(1, () => { lookAt(q.x1, q.y1, .2); pose({ a1: 2.7, a2: 2.9, a3: 2.5, a4: 2.8, h: -.3 }); });
    man.stage = () => { ctx.beginPath(); for (let i = 0; i <= 30; i++) { const p = Life.along(q, k * i / 30); i ? ctx.lineTo(...p) : ctx.moveTo(...p); } ctx.lineTo(man.x + man.dir * 6, man.y - 62); stroke(1.4); const n = Math.max(4, Math.round(hypot(q.x2 - q.x1, q.y2 - q.y1) / 26)); for (let i = 1; i < n * k; i++) { const [x, y] = Life.along(q, i / n); drawCircle(x, y + 5, 3.8, [YEL, RED, '#8fb4e8', '#f3b7b0'][i % 4], 1.1); } };
    const x0 = man.x, x1 = clamp(q.x2, ...view()), T = Math.max(1.5, abs(x1 - x0) / 60); man.dir = Math.sign(x1 - x0) || 1; for (let e = 0; e < T; e += dt) { const p = platNow(); if (!p) return; k = e / T; man.x = lerp(x0, x1, k); setU(p); lookAt(...Life.along(q, k), .2); pose({ ...stride(60), a1: 2.7, a2: 2.9, a3: .3, a4: .5, h: -.2 }, 26); yield; }
    k = 1; yield* hold(.6, () => pose({ a1: 2.7, a2: 2.9, a3: 2.5, a4: 2.8, h: -.3 })); l.lights.push({ a: A.it.id, b: B.it.id, d: Life.today() }); if (l.lights.length > 12) l.lights.shift(); man.stage = null; Life.log('lights'); keep(); world.tap(520, .07); man.eyes = 'happy'; say(pick(['ta-da', 'and… on', 'cozy'])); yield* hold(4, () => { lookAt((q.x1 + q.x2) / 2, q.y1, .2); pose({ h: -.3, a1: -.4, a2: -.2, a3: -.5, a4: -.3 }); });
  },
  *fort() {
    const l = Life.it, mine = l.fort && things('photo').find(o => o.it.id === l.fort.id); if (l.fort && !mine) return; const t = mine || pick(things('photo')); if (!t || !(yield* toFloor())) return;
    const pg = pageAt(t.x), X = clamp(t.x - pg.off, 84, PW - 84) + pg.off; if (pg.idx < 2) return;
    if (!mine && (l.plants.some(p => p.p === pg.idx && abs(p.x + pg.off - X) < 80) || (l.snow?.p === pg.idx && abs(l.snow.x + pg.off - X) < 105) || world.page(pg.idx).items.some(i => abs(i.x + pg.off - X) < i.w / 2 + 70 && i.y + (i.h || i.w * (i.ar || .3)) / 2 > FLOOR - 92 && i.id !== t.it.id))) return;
    if (!mine) {
      say(pick(['pillows. now.', 'i need a base', 'this spot is perfect'])); const parts = ['fort1', 'fort2', 'fort3'], up = []; man.stage = () => up.forEach(o => art(o.k, X, man.y - Math.max(0, 1 - (now - o.t) * 3) * 60, .6 + .4 * Math.min(1, (now - o.t) * 3)));
      for (const k of parts) { const side = X < 200 ? 1 : X > 2 * PW - 200 ? -1 : man.x < X ? 1 : -1, st = man.stage; yield* go(X + side * R(105, 150), true); man.stage = st; man.prop = J => art([['M-11-13C-13-17 11-17 13-13 15-3 13 1 11 1 5 3-7 3-12 0-15-5-13-10-11-13Z', pick2(k)]], J.h1[0] + man.dir * 5, J.h1[1] + 4); yield* go(X + side * 74); man.stage = st; man.prop = null; up.push({ k, t: now }); world.tap(110, .06); yield* hold(.7, e => pose({ a1: 1.6, a2: 1.8, a3: 1.4, a4: 1.7, dy: -abs(sin(e * 9)) * 5 })); }
      l.fort = { id: t.it.id, d: Life.today() }; Life.log('fort'); man.stage = null; keep();
    }
    yield* go(X); man.dir = Math.random() < .5 ? 1 : -1; man.eyes = 'happy'; say(pick(['password?', 'members only', 'you can come in', 'best house'])); if (Math.random() < .5) yield* ACTS.read(); else yield* hold(R(8, 14), () => pose(SIT_FLOOR, 8));
  },
  *snowman() {
    const l = Life.it; if (!(yield* toFloor())) return; const s = world.spread();
    if (l.snow) { if (Math.ceil(l.snow.p / 2) !== s) return; const x = l.snow.x + (l.snow.p % 2 ? 0 : PW), [a, b] = view(); if (x < a || x > b) return; yield* go(x + (man.x < x ? -52 : 52)); turnTo(x); say(pick(['cold today, isn’t it', 'he agrees with me', 'you’re very still today', 'no, you hang up'])); yield* hold(3.6, () => pose({ a1: .9, a2: 1.6 + sin(now * 5) * .3 })); return; }
    const [a, b] = view(); let X = clamp(man.x + R(-60, 60), a + 140, b - 140); if (abs(X - PW) < 75 && b - a > 700) X = PW + (Math.random() < .5 ? 110 : -110); const P = place(X); if (!P.ok || P.lx < 60 || P.lx > PW - 60 || inTheWay(P.idx, P.lx, FLOOR - 40, 24, 40)) return; const up = []; let ball = null, rolled = 0; const st = man.stage = () => { up.forEach(k => art(k, X, man.y)); if (ball) { const r = ball * (.45 + .55 * rolled), x = man.x + man.dir * (13 + r); drawCircle(x, man.y - r, r, PAPER, 1.8); const q = man.x * man.dir / r; ctx.beginPath(); ctx.arc(x, man.y - r, r * .6, q, q + 1.2); stroke(1.1); } };
    say(pick(['it’s cold enough', 'i know who’s missing']));
    for (const [k, r] of [['snow1', 19], ['snow2', 14], ['snow3', 10]]) { const d = X - a > b - X ? -1 : 1; yield* go(X + d * R(120, 170)); man.stage = st; man.dir = -d; ball = r; const x0 = man.x, x1 = X + d * (r + 14), T = abs(x1 - x0) / 38; for (let e = 0; e < T; e += dt) { const p = platNow(); if (!p) return; rolled = e / T; man.x = lerp(x0, x1, rolled); setU(p); pose({ ...stride(38), b: .45, h: .1, a1: 1.3, a2: 1.5, a3: 1.2, a4: 1.4 }, 26); yield; } ball = null; up.push(k); world.tap(130, .07); yield* hold(.5, () => pose({ sq: .92, a1: 1.8, a2: 2.2 })); }
    l.snow = { p: P.idx, x: Math.round(P.lx), d: Life.today() }; man.stage = null; Life.log('snow'); keep(); env.t = -99; man.eyes = 'happy'; say(pick(['hello, you', 'he has kind eyes', 'don’t melt'])); yield* hold(3, e => pose(CHEER(e), 18));
  },
  *corner() { const c = Life.it.corner; if (!c || c.s !== world.spread()) return; const x = c.side === 'L' ? 44 : 2 * PW - 44, [a, b] = view(); if (x < a || x > b || !(yield* toFloor())) return; yield* go(x); man.dir = c.side === 'L' ? 1 : -1; if (Math.random() < .3) say(pick(['my corner', 'best seat in the book', 'ahh'])); if (Math.random() < .4) yield* ACTS.read(); else yield* hold(R(10, 18), () => pose(SIT_FLOOR, 8)); },
  /* writes down what happened today */
  *diary() {
    if (!Life.it.log.length || !platNow()) return; const prop = J => { const x = (J.h1[0] + J.h2[0]) / 2 + man.dir * 3, y = J.h1[1] - 1; ctx.beginPath(); ctx.rect(x - 8, y - 9, 16, 11); ctx.fillStyle = RED; ctx.fill(); stroke(1.5); wire([J.h1, [J.h1[0] + man.dir * 4, J.h1[1] - 12 + sin(now * 18) * 1.5]], 1.8); };
    man.prop = prop; yield* hold(R(6, 9), () => { const think = (now % 5) > 4; pose({ ...sitPose(.3), h: think ? -.2 : .42, a1: .55 + sin(now * 18) * (think ? 0 : .05), a2: 1.85, a3: .35, a4: 1.75 }, 9); }); if (Life.write()) { world.redecorate(); if (Math.random() < .5) say(pick(['there', 'dear diary', 'no peeking'])); } man.prop = null; yield* stand(.8);
  },
  *draw(asked) {
    const l = Life.it, p = platNow(), { idx, off } = pageAt(man.x), pg = world.page(idx); if (!p || idx < 2 || (pg?.ink.filter(s => s.by === 'man' && s.first).length || 0) >= (asked === true ? 5 : 2)) return;
    const at = copySpot(20, 22, 44); if (!at || plats.some(q => q.id !== p.id && !q.floor && at.x + off > q.x1 - 34 && at.x + off < q.x2 + 34 && q.y(clamp(at.x + off, q.x1, q.x2)) < at.y + 40)) return;
    const want = man.wish || mind.inspiration(), k = DOODLES[want] ? want : pick(Object.keys(DOODLES)), all = doodleLines(k, at.x, at.y), half = asked !== true && !l.wip && all.length > 2 && Math.random() < .25, n = half ? Math.ceil(all.length * R(.35, .6)) : all.length; man.wish = null;
    if (!(yield* sketch(idx, all.slice(0, n), { first: 1, ...(half && { wip: 1 }) }))) return; world.page(idx).ink.filter(s => s.by === 'man' && s.first).slice(-n + 1).forEach(s => { if (n > 1) delete s.first; });
    if (half) { l.wip = { p: idx, k, x: Math.round(at.x), y: Math.round(at.y), n, d: Life.today() }; Life.log('wip'); say(pick(['…later', 'i’ll finish it tomorrow', 'needs time', 'hm. no. later.'])); yield* hold(1.8, () => pose({ h: -.1, b: -.1, a1: -.5, a2: .3, a3: -.6, a4: .2 })); return; }
    man.eyes = 'happy'; yield* hold(1.5, e => pose(CHEER(e), 20));
  },
  /* goes back to the drawing he left on another day */
  *finish() {
    const w = Life.it.wip, pg = w && world.page(w.p), left = pg?.ink.filter(s => s.wip); if (!w) return; if (!left?.length || !DOODLES[w.k]) { Life.it.wip = null; return; } if (!(yield* toFloor())) return;
    const off = w.p % 2 ? 0 : PW; yield* go(clamp(w.x + off - 34, ...view())); man.dir = 1; say(pick(['where was i', 'right. you.', 'i know how it ends now'])); lookAt(w.x + off, w.y, 2); yield* hold(1.8, () => pose({ a1: .75, a2: 2.75, a3: .5, a4: 1.7 }));
    if (!(yield* sketch(w.p, doodleLines(w.k, w.x, w.y).slice(w.n)))) return; pg.ink.forEach(s => delete s.wip); Life.it.wip = null; Life.log('finished'); keep(); man.eyes = 'happy'; say(pick(['done. finally.', 'worth the wait', 'signed, me'])); yield* hold(2, e => pose(CHEER(e), 20));
  },

  /* ---------- quiet company ---------- */
  *perch() {
    const t = pick([...things('note'), ...things('photo')].map(o => plats.find(q => q.id === o.it.id)).filter(Boolean)); if (!t) return; if (man.plat !== t.id) yield* climbTo(t); if (man.plat !== t.id) return; const [a, b] = visible(t), right = Math.random() < .5;
    yield* go(right ? b - 5 : a + 5); man.dir = right ? 1 : -1; yield* hold(R(9, 17), () => pose({ ...SIT_LEDGE(1.5), h: .02 + sin(now * .5) * .08 }, 8));
  },
  *read() { yield* oldRead(); },
  *coffee() {
    if (!(yield* toFloor())) return; const P = place(man.x + man.dir * 90); if (!P.ok) { man.dir *= -1; } const X = clamp(man.x + man.dir * 90, ...view()), Q = place(X); if (!Q.ok) return;
    man.prop = J => art('cup', J.h1[0] + man.dir * 5, J.h1[1] + 6, .75); for (let e = 0; e < 1; e += dt) { pose(HOLDING); yield; } const pr = man.prop; while (abs(X - man.x) > 20) { const p = platNow(); if (!p) return; man.dir = Math.sign(X - man.x); man.x += man.dir * 34 * dt; setU(p); man.prop = pr; pose({ ...stride(34), ...HOLDING, h: .2 }, 26); yield; }
    yield* hold(.7, () => pose({ b: .7, h: .3, a1: .6, a2: .8, a3: .5, a4: .7, l1: .7, l2: -.3, l3: .4, l4: -.5 })); man.prop = null; Life.it.cup = { p: Q.idx, x: Math.round(Q.lx + man.dir * 6), d: Life.today() }; Life.it.seen.cup = Life.today(); Life.log('coffee'); keep(); facePointer(); say(pick(['good morning. it’s hot.', 'coffee. small, but strong.', 'for you'])); yield* hold(3, () => pose({ a1: -.5, a2: -.8, a3: -.6, a4: -.9 }));
  },
  *sunset() {
    if (!(yield* toFloor())) return; const [, b] = view(), X = b - 26; yield* go(X - 130); man.dir = 1; Life.it.seen.sunset = Life.today(); Life.log('sunset');
    show(34, (e, k) => { const y = lerp(FLOOR - 62, FLOOR + 44, k), o = Math.min(1, e / 3, (34 - e) / 3); ctx.save(); ctx.beginPath(); ctx.rect(b - 440, 300, 460, FLOOR + 2 - 300); ctx.clip(); for (const [r, c] of [[210, 'rgba(248,190,110,.10)'], [145, 'rgba(246,160,100,.14)'], [88, 'rgba(240,120,84,.18)']]) { ctx.globalAlpha = o; ctx.beginPath(); ctx.arc(X, y, r + sin(now * .8) * 3, 0, 7); ctx.fillStyle = c; ctx.fill(); } drawCircle(X, y, 36, '#f08a5a', 1.8); ctx.restore(); });
    yield* hold(29, e => { lookAt(X, man.y - 30, .3); pose({ ...SIT_FLOOR, h: -.05 }, 8); if (abs(e - 14) < dt) say(pick(['there it goes', 'same time tomorrow?', 'shh. it’s doing it.']), 2.6); }); yield* stand(1);
  },
  *cake() {
    if (!(yield* toFloor())) return; const [a, b] = view(), X = clamp(man.x + man.dir * 60, a + 40, b - 40), n = Math.min(9, Life.birthday()); let lit = true; Life.it.seen.cake = Life.today(); Life.log('birthday');
    man.stage = () => { art('cake', X, man.y); for (let i = 0; i < n; i++) { const x = X + (i - (n - 1) / 2) * Math.min(7, 34 / n); wire([[x, man.y - 16], [x, man.y - 26]], 2, RED); if (lit) { ctx.beginPath(); ctx.ellipse(x, man.y - 30, 1.8, 3.2 + sin(now * 14 + i) * .6, 0, 0, 7); ctx.fillStyle = YEL; ctx.fill(); stroke(1); } } }; const st = man.stage;
    yield* go(X + (man.x < X ? -46 : 46)); man.stage = st; turnTo(X); say('it’s my birthday', 2.4); yield* hold(3, () => pose({ h: .1, a1: .6, a2: 1.8, a3: .5, a4: 1.7 })); man.eyes = 'closed'; yield* hold(2, () => pose({ h: .2, a1: .6, a2: 1.8, a3: .5, a4: 1.7 })); man.eyes = 'open'; yield* hold(.6, () => pose({ b: .4, h: .3 }, 24)); lit = false; world.tap(700, .05);
    for (let i = 0; i < 16; i++) bit('confetti', X + R(-20, 20), man.y - 40, R(-90, 90), R(-170, -70), R(1.2, 2.2)); man.eyes = 'happy'; say(`${n}! that’s old for a line`, 3); yield* hold(4, e => pose(CHEER(e), 20));
  },
  *gaze() { /* the little tree on the inside cover */ if (world.spread() !== 1 || !(yield* toFloor())) return; const [a] = view(); if (a > 400) return; yield* go(R(416, 440)); man.dir = 1; lookAt(498, 640, 6); say(pick(['who put this here?', 'it wasn’t me', 'it’s exactly my size', 'i’m not opening it. yet.'])); yield* hold(R(5, 9), () => pose({ ...SIT_FLOOR, h: -.2 }, 8)); },

  /* ---------- now and then ---------- */
  *meteors() {
    Life.sawRare('meteor'); Life.log('meteor'); const fall = Array.from({ length: 34 }, (_, i) => ({ t: .8 + i * .34 + R(-.3, .3), x: R(240, 1100), y: R(16, 330), l: R(170, 300) }));
    show(14, e => { for (const m of fall) { const k = (e - m.t) / 1.25; if (k < 0 || k > 1) continue; const x = m.x - m.l * k, y = m.y + m.l * .5 * k, t = Math.min(1, k * 4) * 84; ctx.globalAlpha = sin(k * PI); for (const [q, w, c] of [[1, 1.4, INK], [.8, 5, INK], [.76, 2.6, YEL]]) wire([[x, y], [x + t * q, y - t * .5 * q]], w, c); art('star', x, y + 9, .95, 0); } ctx.globalAlpha = 1; });
    yield* hold(13, e => { lookAt(560, 60, .3); man.eyes = e < 2 ? 'wide' : 'open'; pose({ ...sitPose(.3), h: -.35, a1: -.6, a2: -.3, a3: -.8, a4: -.4 }, 8); if (abs(e - 1.2) < dt) say('oh.', 1.5); }); say(pick(['i wished for more paper', 'did you see that?', 'i got three wishes in'])); yield* stand(2.6);
  },
  *lantern() {
    Life.sawRare('lantern'); Life.log('lantern'); const T = 24, at = k => [lerp(120, 1010, k) + sin(k * 9) * 26, lerp(560, 60, k ** .9) + sin(k * 14) * 9];
    show(T, (e, k) => { const [x, y] = at(k); ctx.globalAlpha = Math.min(1, e / 2.5, (T - e) / 2.5); for (const r of [66, 44, 27]) { ctx.beginPath(); ctx.arc(x, y - 14, r + sin(now * 5) * 1.5, 0, 7); ctx.fillStyle = 'rgba(248,196,90,.13)'; ctx.fill(); } art([['M-12 0C-17-14-14-28-9-32H9C14-28 17-14 12 0Z', '#f8c45a'], ['M-12 0H12M-5-32C-7-20-7-10-5 0M5-32C7-20 7-10 5 0', null, 1.100], ['M-3-4Q0-14 3-4Z', RED, .8]], x, y, 1, sin(now * 1.300) * .06); ctx.globalAlpha = 1; });
    yield* hold(T - 1, e => { const p = at(Math.min(1, e / T)); lookAt(...p, .3); turnTo(p[0]); const w = e > 9 && e < 13; pose(w ? { a1: 1.85, a2: 2.6 + sin(now * 9) * .4, h: -.2 } : { ...sitPose(.4), h: -.25 }, 8); }); say(pick(['bye', 'i wonder who sent it'])); yield* stand(2);
  }
});
/* his own things are standing there already */
const inTheWay = (idx, x, y, w, h) => { const l = Life.it, near = (X, r, tall) => abs(X - x) < w + r && y + h > FLOOR - tall, f = l.fort && world.page(idx)?.items.find(i => i.id === l.fort.id); return (f && near(clamp(f.x, 84, PW - 84), 74, 96)) || (l.snow?.p === idx && near(l.snow.x, 30, 74)) || l.plants.some(p => p.p === idx && near(p.x, 8, 60)); };
const pick2 = k => ({ fort1: '#f3b7b0', fort2: YEL, fort3: RED })[k];
const thirsty = p => p.w < Life.today() && Life.today() - p.b >= 1;
function can(J) { const [x, y] = J.h1, d = man.dir; ctx.beginPath(); ctx.rect(d > 0 ? x - 2 : x - 9, y - 1, 11, 8); ctx.fillStyle = '#8fb4e8'; ctx.fill(); stroke(1.6); wire([[x + 8 * d, y + 5], [x + 15 * d, y]], 1.6); }
const freeString = all => { const L = Life.it.lights, has = (a, b) => L.some(o => (o.a === a.it.id && o.b === b.it.id) || (o.a === b.it.id && o.b === a.it.id)); for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) { const a = all[i], b = all[k], gap = abs(a.x - b.x) - (a.it.w + b.it.w) / 2; if (gap > 24 && gap < 520 && abs(a.it.y - b.it.y) < 330 && !has(a, b)) return [a, b]; } return null; };
function* dizzy() {
  man.eyes = 'dizzy'; mind.feel({ mood: -.01 }); Life.log('dizzy'); say(pick(['there are two of you', 'who moved the floor', 'spinny', 'wooooah']), 2.4); let d = 1, n = 0;
  yield* hold(3.6, (e, k) => { const p = platNow(); if (e > n) { n += .5; d *= -1; bit('star', man.x + R(-12, 12), man.y - 68, R(-20, 20), R(-30, -10), .7); } if (p) { const [a, b] = visible(p); man.x = clamp(man.x + d * 46 * (1 - k) * dt, a + 6, b - 6); setU(p); } man.eyes = 'dizzy'; pose({ b: sin(e * 5) * .34 * (1 - k * .6), h: -sin(e * 5 + .8) * .45, a1: 1.2, a2: 1 + sin(e * 5) * .5, a3: -1.2, a4: -1 + sin(e * 5) * .5, l1: .3 + sin(e * 6) * .3, l3: -.3 + sin(e * 6) * .3 }, 12); }); yield* stand(.6);
}
/* what his life makes him feel like doing */
function lifeLean(w) {
  const l = Life.it, s = world.spread(), d = Life.today(), h = Life.hour(), floor = platNow()?.floor, photos = things('photo'), notes = things('note'), [a, b] = view(), on = (p, x) => Math.ceil(p / 2) === s && x + (p % 2 ? 0 : PW) > a && x + (p % 2 ? 0 : PW) < b, wide = b - a > 700;
  if (s >= 1) Object.assign(w, {
    skate: 1.3, outing: Life.rare('card', 9) ? 5 : 1.5, chase: h > 7 && h < 20 ? .9 : 0, ambition: 1.5, plane: l.plane ? .2 : 1.1, course: notes.length ? 1.6 : 0, perch: notes.length + photos.length ? 3 : 0, fish: floor ? 1.5 : 3.500,
    lights: photos.length > 1 && freeString(photos) ? 2.2 : 0, fort: photos.length && (!l.fort || photos.some(o => o.it.id === l.fort.id)) ? 1.2 : 0, snowman: !Life.winter() ? 0 : !l.snow ? 1.8 : on(l.snow.p, l.snow.x) ? .8 : 0,
    corner: l.corner && l.corner.s === s ? 4 : 0, diary: l.log.length ? 2.4 : 0, water: l.plants.some(p => on(p.p, p.x) && thirsty(p)) ? 4 : 0, finish: l.wip && l.wip.d < d && on(l.wip.p, l.wip.x) ? 9 : 0,
    coffee: h >= 5 && h < 11 && l.seen.cup !== d ? 14 : 0, sunset: Life.sunset() && l.seen.sunset !== d ? 14 : 0, cake: Life.birthday() && l.seen.cake !== d ? 40 : 0, gaze: s === 1 && Life.isXmas() ? 3 : 0,
    meteors: (h >= 21 || h < 5) && wide && Life.rare('meteor', 24) ? 5 : 0, lantern: (h >= 19 || h < 5) && wide && Life.rare('lantern', 18) ? 5 : 0
  });
  const calmer = (keys, f) => { for (const k of keys) if (w[k]) w[k] *= f; }, LOUD = ['skate', 'chase', 'ambition', 'run', 'dance', 'cartwheel', 'skip', 'pushups', 'trip', 'course', 'plane', 'wave', 'peek', 'visit', 'muse', 'fort', 'snowman', 'outing', 'letter', 'reread'];
  if (l.habit) calmer([l.habit], 2); if (studying()) { calmer(LOUD, .1); calmer(['read'], 6); calmer(['sit', 'perch', 'corner'], 3); } if (env.late) { calmer(LOUD, .45); calmer(['read', 'sit', 'corner', 'perch'], 2); } if (env.rain) { calmer(['skate', 'chase', 'plane', 'snowman', 'water', 'garden', 'cartwheel'], .15); calmer(['look', 'sit'], 2); }
  const rest = { coffee: 2, sunset: 2, skate: 6, outing: 6, chase: 14, ambition: 8, plane: 9, course: 5, lights: 4, fort: 8, snowman: 8, diary: 5, fish: 3, corner: 3, garden: 6, gaze: 4, perch: 1.5, water: 1, finish: 2, letter: 10 }; for (const k in rest) if (w[k] && now - (cool[k] ?? -1e9) < rest[k] * 60) w[k] = 0;
  return w;
}
function drawShows() { for (const s of shows) { ctx.save(); s.draw(s.e, s.e / s.T); ctx.restore(); } if (env.rain && world.spread() && !world.flipping()) { ctx.save(); ctx.globalAlpha = .4; const [a, b] = view(); for (let i = 0; i < Math.ceil(34 * env.rain); i++) { const v = 330 + i * 37 % 110, y = ((calm ? 9 : now) * v + i * 97) % 740, x = a + (i * 211.7 + Math.floor(((calm ? 9 : now) * v + i * 97) / 740) * 83) % (b - a); if (hypot(x - man.x, 0) < 25 && y > man.y - 92 && !man.hidden) continue; wire([[x, y], [x - 1.5, y + 11]], 1.4, '#6f9be0'); } ctx.restore(); } }
/* a blanket is just a very thick line around him */
function drawWrap(J) { if (wrap < .05) return; const mid = [(J.k1[0] + J.k2[0]) / 2, (J.k1[1] + J.k2[1]) / 2]; ctx.beginPath(); ctx.moveTo(...J.sh); ctx.lineTo(...J.hip); ctx.lineTo(...mid); stroke(20 * wrap, INK); ctx.beginPath(); ctx.moveTo(...J.sh); ctx.lineTo(...J.hip); ctx.lineTo(...mid); stroke(Math.max(.1, 20 * wrap - 3.6), '#8fb4e8'); ctx.setLineDash([.1, 7]); ctx.beginPath(); ctx.moveTo(...J.sh); ctx.lineTo(...J.hip); ctx.lineTo(...mid); stroke(3.4 * wrap, PAPER); ctx.setLineDash([]); if (man.prop) { ctx.beginPath(); limb(J.armTop, J.e1, J.h1); stroke(2.7); } }
const QUIET = { sit: 5, nap: 3, read: 4, look: 1, diary: 1 };
function weights() {
  if (calm) return { ...QUIET };
  const ledge = onEdge(), w = { wander: 9, run: 2, sit: 4, nap: world.night() ? 14 : 1.6, wave: 2, dance: 2.5, look: 2.5, pushups: 1.2, cartwheel: 2, read: 2.5, skip: 1.7, bubbles: 1.8, garden: 1.8, trip: 1, peek: 1.6, draw: 3, explore: plats.length > 1 ? 9 : 0, fish: ledge ? 4 : 0 };
  if (world.spread() === 0) Object.assign(w, { draw: 0, trip: 0, run: 0, explore: man.plat === 'desk' ? 60 : 0, sit: 9 });
  else {
    const talk = now - spoke > 25; Object.assign(w, { reread: talk && things('note').length ? 3 : 0, admire: things('photo').length ? 2.6 : 0, letter: 1.1 });
  }
  if (now - spoke > 25) w.muse = 2.6; lifeLean(w); w.visit = idle < 25 && now > typingUntil ? 2 : 0;
  return mind.lean(w);
}
function* life() {
  yield* stand(R(.2, .8));
  for (;;) {
    const p = platNow(); if (!p) { yield* fall(); continue; }
    const [a, b] = view();
    if (man.x < a - 12 || man.x > b + 12) { /* you moved on, so he follows */
      if (visible(p)[1] - visible(p)[0] > 10) yield* go(R(a + 60, b - 60), true); else { const f = plats.find(q => q.floor || q.id === 'cover'); if (f) yield* climbTo(f); }
      yield* stand(.3); continue;
    }
    const w = weights(); delete w[lastAct]; let n = Math.random() * Object.values(w).reduce((s, v) => s + v, 0), act = 'wander';
    for (const k in w) if ((n -= w[k]) < 0) { act = k; break; }
    lastAct = act; cool[act] = now; Life.did(act); yield* ACTS[act](); man.stage = man.over = null; yield* stand(R(.4, 1.8));
    if (['run', 'dance', 'cartwheel', 'pushups', 'skip'].includes(act)) mind.feel({ energy: -.045, mood: .03 });
  }
}
function* then(...gs) { for (const g of gs) yield* g; yield* life(); }
function start(...gs) { man.prop = null; man.mode = 'free'; man.eyes = 'open'; man.hidden = false; man.clip = man.side = man.stage = man.over = null; gen?.return(); cur.r = goal.r = ((cur.r + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; gen = then(...gs); }

/* ---------- pages turning around him ---------- */
function* leap() { say(pick(['whoa', 'wheee', 'woah woah', 'hup!']), 1); yield* fall(R(-60, 60), -760); }
function* covered() {
  man.eyes = 'wide'; man.mode = 'script'; man.plat = null;
  while (world.flipping()) { pose({ b: .4, h: -.4, a1: 2.4, a2: 2.9, a3: 2.1, a4: 2.7, l1: .9, l2: -.4, l3: .7, l4: -.6 }, 18); yield; }
  man.hidden = true; yield* hold(R(.5, 1));
  const top = world.spread() === 0, edge = top ? -7 : PH, [a, b] = view(); man.x = clamp(man.x, a + 20, b - 20); man.clip = edge; man.hidden = false;
  yield* hold(.9, (e, k) => { man.y = edge + 64 - 34 * Math.min(1, k * 1.6); man.eyes = 'open'; pose({ a1: 2.2, a2: 1.4, a3: -2.2, a4: -1.4, l1: .1, l2: 0 }, 30); if (k > .5) man.dir = k > .75 ? 1 : -1; });
  yield* hold(.45, (e, k) => { man.y = edge + 30 * (1 - k); pose({ a1: 1, a2: .2, a3: -1, a4: -.2, l1: 1, l2: -.4 }, 20); });
  man.clip = null; man.mode = 'free'; const p = plats.find(q => q.floor || q.id === 'cover'); if (p) yield* hop(p, man.x, false);
  say(pick(['phew', 'hey!', 'squished', 'I live here'])); yield* stand(.8);
}

/* ---------- drawing ---------- */
const jig = Array.from({ length: 40 }, () => [0, 0]); let boil = 0;
const j = (pt, i) => [pt[0] + jig[i % 40][0], pt[1] + jig[i % 40][1]];
function stroke(w, col = INK) { ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); }
function path(pts) { ctx.beginPath(); ctx.moveTo(...pts[0]); if (pts.length === 3) ctx.quadraticCurveTo(...pts[1], ...pts[2]); else pts.slice(1).forEach(p => ctx.lineTo(...p)); }
function wire(pts, w, col) { path(pts); stroke(w, col); }
function limb(a, m, b) { /* a hair of curve at the joints keeps it hand-drawn */ ctx.moveTo(...a); ctx.quadraticCurveTo(lerp(m[0], (a[0] + b[0]) / 2, -.35), lerp(m[1], (a[1] + b[1]) / 2, -.35), ...b); }
function glyph(kind, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.beginPath();
  if (kind === 'heart') { for (let i = 0; i <= 20; i++) { const [a, b] = HEART(i / 20 * 2 * PI); ctx.lineTo(a * .5, b * .5); } ctx.fillStyle = RED; ctx.fill(); }
  else if (kind === 'fish') { ctx.ellipse(0, 0, 5, 9, 0, 0, 7); ctx.moveTo(0, 8); ctx.lineTo(-5, 15); ctx.lineTo(5, 15); ctx.closePath(); ctx.fillStyle = '#8fb4e8'; ctx.fill(); stroke(1.5); }
  else { ctx.moveTo(-5, -9); ctx.lineTo(3, -9); ctx.lineTo(3, 2); ctx.lineTo(10, 4); ctx.lineTo(10, 9); ctx.lineTo(-5, 9); ctx.closePath(); ctx.fillStyle = PAPER; ctx.fill(); stroke(1.6); }
  ctx.restore();
}
function drawMan(J) {
  const body = () => {
    ctx.beginPath();
    limb(j(J.hip, 1), j(J.k2, 2), j(J.f2, 3)); limb(j(J.armTop, 4), j(J.e2, 5), j(J.h2, 6));
    ctx.moveTo(...j(J.hip, 1)); ctx.lineTo(...j(J.neck, 7));
    limb(j(J.hip, 1), j(J.k1, 8), j(J.f1, 9)); limb(j(J.armTop, 4), j(J.e1, 10), j(J.h1, 11));
  };
  ctx.save();
  if (man.clip !== null) { ctx.beginPath(); ctx.rect(-M.s, -M.t, 2 * PW + 2 * M.s, M.t + man.clip); ctx.clip(); }
  if (man.side) { const { x, d } = man.side; ctx.beginPath(); ctx.rect(d > 0 ? -M.s : x, -M.t, d > 0 ? x + M.s : 2 * PW + 2 * M.s, PH + M.t + M.b); ctx.clip(); }
  const [hx, hy] = J.head, tilt = (cur.h + cur.r) * man.dir;
  /* a paper-white edge keeps him readable on dark photos */
  body(); stroke(7.5, HALO); ctx.beginPath(); ctx.arc(hx, hy, 12, 0, 7); ctx.fillStyle = HALO; ctx.fill();
  body(); stroke(2.7); drawWrap(J);
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(tilt); ctx.scale(1 / Math.sqrt(cur.sq), cur.sq);
  ctx.beginPath(); for (let i = 0; i <= 12; i++) { const a = i / 12 * 2 * PI, r = 9 + jig[12 + i % 12][0] * .7; i ? ctx.lineTo(cos(a) * r, sin(a) * r) : ctx.moveTo(cos(a) * r, sin(a) * r); }
  ctx.closePath(); ctx.fillStyle = PAPER; ctx.fill(); ctx.lineJoin = 'round'; stroke(2.5);
  /* eyes follow the pointer when it is close, otherwise look ahead */
  if (gaze && now > gaze.until) gaze = null;
  const g = gaze || pointer, near = gaze || hypot(pointer.x - hx, pointer.y - hy) < 230 || (idle < 20 && pointer.x > -400), a = Math.atan2(g.y - hy, g.x - hx) - tilt;
  const ex = near ? cos(a) * 2.8 : man.dir * 2.4, ey = near ? sin(a) * 2.4 : -.4, shut = man.eyes === 'closed' || (blink < .12 && man.eyes === 'open');
  for (const s of [-1, 1]) {
    const x = ex + s * 3.1; ctx.beginPath();
    if (man.eyes === 'x') { ctx.moveTo(x - 1.6, -2); ctx.lineTo(x + 1.6, 1.200); ctx.moveTo(x + 1.6, -2); ctx.lineTo(x - 1.6, 1.200); stroke(1.3); }
    else if (man.eyes === 'dizzy') { for (let i = 0; i < 12; i++) { const q = i * .95 + now * 9 * s, r = i * .24; i ? ctx.lineTo(s * 3.6 + cos(q) * r, sin(q) * r) : ctx.moveTo(s * 3.6, 0); } stroke(1); }
    else if (shut) { ctx.moveTo(x - 1.6, ey); ctx.lineTo(x + 1.6, ey); stroke(1.4); }
    else if (man.eyes === 'happy') { ctx.arc(x, ey + 1.4, 2.3, PI, 2 * PI); stroke(1.4); }
    else { ctx.arc(x, ey, man.eyes === 'wide' ? 2.3 : 1.7, 0, 7); ctx.fillStyle = INK; ctx.fill(); }
  }
  if (env.bday) { ctx.beginPath(); ctx.moveTo(-6.500, -7.500); ctx.lineTo(1, -25); ctx.lineTo(7.500, -7); ctx.closePath(); ctx.fillStyle = YEL; ctx.fill(); stroke(1.6); drawCircle(1, -25, 2.6, RED, 1.2); }
  ctx.restore();
  if (env.scarf) { const [x, y] = J.neck; wire([[x - 5, y], [x, y + 2.500], [x + 5, y]], 5, INK); wire([[x - 5, y], [x, y + 2.500], [x + 5, y]], 3, RED); wire([[x - 3 * man.dir, y + 2], [x - 7 * man.dir, y + 11 + sin(now * 3) * 1.500]], 3.4, RED); }
  if (dryUnder()) { const [x, y] = J.h1, ty = y - 24; wire([[x, y + 4], [x, ty]], 2); ctx.beginPath(); ctx.arc(x, ty, 25, PI, 2 * PI); for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(x + 25 - 16.7 * (i + .5), ty - 7, x + 25 - 16.7 * (i + 1), ty); ctx.fillStyle = RED; ctx.fill(); stroke(2); }
  man.prop?.(J);
  if (man.umb) { const [x, y] = J.h1, ty = y - 26; wire([[x, y + 4], [x, ty]], 2); ctx.beginPath(); ctx.arc(x, ty, 23, PI, 2 * PI); for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(x + 23 - 15.3 * (i + .5), ty - 7, x + 23 - 15.3 * (i + 1), ty); ctx.fillStyle = RED; ctx.fill(); stroke(2); }
  ctx.restore();
  if (bubble && !man.hidden) {
    const k = Math.min(1, (bubble.life - bubble.t) * 8, bubble.t * 5); ctx.save(); ctx.globalAlpha = k; ctx.font = '500 17px "Shantell Sans","Comic Sans MS",cursive'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    const lines = bubble.lines || (bubble.lines = bubble.text.split(' ').reduce((l, q) => { const i = l.length - 1; if (l[i] && l[i].length + q.length > 32) l.push(q); else l[i] = l[i] ? l[i] + ' ' + q : q; return l; }, ['']));
    const w = Math.max(...lines.map(l => ctx.measureText(l).width)) / 2 + 6, [va, vb] = view(), x = clamp(hx + man.dir * 12, va + w - 14, vb - w + 14), y = Math.max(hy - 25 - (lines.length - 1) * 21, 21 - M.t);
    ctx.lineWidth = 7; ctx.strokeStyle = HALO; lines.forEach((l, i) => ctx.strokeText(l, x, y + i * 21)); ctx.fillStyle = INK; lines.forEach((l, i) => ctx.fillText(l, x, y + i * 21));
    wire([[hx + man.dir * 5, hy - 13], [hx + man.dir * 7, hy - 19]], 1.8); ctx.restore();
  }
}
function drawBits() {
  for (const b of bits) {
    const k = b.life / b.max; ctx.globalAlpha = Math.min(1, k * 2);
    if (b.kind === 'dust') { ctx.beginPath(); ctx.arc(b.x, b.y, 2.5 + (1 - k) * 3, 0, 7); stroke(1.2); }
    else if (b.kind === 'bubble') { const r = 3 + (1 - k) * 4; ctx.beginPath(); ctx.arc(b.x + sin(now * 3 + b.max * 9) * 3, b.y, r, 0, 7); stroke(1.2); }
    else if (b.kind === 'confetti') { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(now * 6 + b.max * 20); ctx.fillStyle = [RED, YEL, '#8fb4e8', '#9ccf9a'][Math.floor(b.max * 90) % 4]; ctx.fillRect(-3, -2, 6, 4); ctx.restore(); }
    else if (b.kind === 'drop') { wire([[b.x, b.y], [b.x, b.y + 4]], 1.6, '#6f9be0'); }
    else if (b.kind === 'heart') glyph('heart', b.x, b.y, .5 + .5 * Math.min(1, (1 - k) * 6));
    else if (b.kind === 'star') { ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = i * PI / 4 + now * 3; ctx.moveTo(b.x - cos(a) * 4, b.y - sin(a) * 4); ctx.lineTo(b.x + cos(a) * 4, b.y + sin(a) * 4); } stroke(1.3); }
    else { ctx.font = `500 ${b.kind === 'z' ? 12 + (1 - k) * 9 : 17}px "Shantell Sans",cursive`; ctx.lineWidth = 4; ctx.strokeStyle = HALO; ctx.fillStyle = INK; const s = b.kind === 'z' ? 'z' : '♪'; ctx.strokeText(s, b.x, b.y); ctx.fillText(s, b.x, b.y); }
  }
  ctx.globalAlpha = 1;
}

const dryUnder = () => env.rain && world.spread() && man.plat && man.mode === 'free' && !man.prop && !man.stage && !man.held && man.eyes !== 'closed' && abs(cur.r) < .25 && cur.a1 > 1.5;
/* ---------- each frame ---------- */
let platY = 0;
function tick(d, t, paint = true) {
  dt = d; now = t; survey(); look(); shows = shows.filter(o => (o.e += dt) < o.T);
  const p = platNow();
  if (man.mode === 'free' && !man.held) {
    if (p) { const px = man.x, py = man.y; man.x = lerp(p.x1, p.x2, clamp(man.u, 0, 1)); man.y = p.y(man.x); platY = hypot(man.x - px, man.y - py) / (dt || 1); }
    else if (man.plat) { man.plat = null; start(fall(0, -120)); }
    else { /* loose in the air */
      const y0 = man.y; man.vy += G * dt; if (man.umb) { man.vy = lerp(man.vy, 95, 1 - Math.exp(-dt * 9)); man.vx = lerp(man.vx, sin(now * 2.2) * 40, 1 - Math.exp(-dt * 3)); }
      man.vy = Math.min(man.vy, 1300); man.x += man.vx * dt; man.y += man.vy * dt;
      const lo = world.spread() ? 14 : PW + 12; if (man.x < lo) { man.x = lo; man.vx = abs(man.vx) * .5; } if (man.x > 2 * PW - 14) { man.x = 2 * PW - 14; man.vx = -abs(man.vx) * .5; }
      if (man.vy > 0) { let hit = null, hy = 1e9; for (const q of plats) { if (man.x < q.x1 - 2 || man.x > q.x2 + 2) continue; const y = q.y(man.x); if (y >= y0 - 3 && y <= man.y + 1 && y < hy) { hit = q; hy = y; } }
        if (!hit && man.y > PH + 20) hit = plats.find(q => q.floor || q.id === 'desk'); if (hit) { man.hitV = man.vy; standOn(hit); } }
    }
  }
  if (man.held) {
    man.eyes = spin > 620 ? 'dizzy' : 'wide'; man.umb = false; const w = sin(now * 15); spin = spin * Math.exp(-dt * .8) + hypot(man.vx, man.vy) * dt;
    pose({ a1: 2.2, a2: 2.7, a3: -2.2, a4: -2.7, l1: .3 + w * .4, l2: -.1 + w * .3, l3: -.2 - w * .4, l4: -.5 - w * .3, r: clamp(-man.vx * .0011, -1, 1) * man.dir }, 16);
    const k = 1 - Math.exp(-dt * 22), nx = lerp(man.x, man.gx, k), ny = lerp(man.y, man.gy + 56, k);
    if (dt) { man.vx = lerp(man.vx, (nx - man.x) / dt, .3); man.vy = lerp(man.vy, (ny - man.y) / dt, .3); } man.x = nx; man.y = ny;
  } else {
    /* you stopped drawing for a moment: he has thoughts about it */
    if (pending) { if (now > pending.until) pending = null; else if (free() && awake()) { const p = pending; pending = null; start(p.make()); } }
    if (burst.length && now > burstAt + 14) burst = [];
    if (burst.length && now > burstAt + (world.joy.ready('drawing', burst[burst.length - 1].page) ? 4 : 1.7) && now > drawingUntil && free() && awake()) { const b = burst; burst = []; const live = b.filter(o => world.page(o.page)?.ink.includes(o.st)); if (live.length && free()) { const pg = live[live.length - 1].page; if (calm) say(pick(['i like it', 'ooh'])); else start(answer(live.filter(o => o.page === pg).map(o => o.st), pg)); } }
    try { gen?.next(); } catch (e) { console.warn('stickman lost the thread', e); gen = null; start(); }
  }
  if (hypot(pointer.x - lastPt[0], pointer.y - lastPt[1]) > 2) { lastPt = [pointer.x, pointer.y]; idle = 0; } else idle += dt;
  mind.drift(dt, man.eyes === 'closed');
  const wob = Math.max(world.shaking() * 4, platY > 60 && p ? 1 : 0); platY = 0;
  if (wob > .15 && !man.held && man.mode === 'free' && p) { man.eyes = 'wide'; const w = sin(now * 20); pose({ b: w * .2, h: -w * .2, a1: 1.7 + w * .6, a2: 2 + w * .6, a3: -1.7 + w * .6, a4: -2 + w * .6, l1: .4, l2: .1, l3: -.4, l4: -.5 }, 26); }
  else if (man.eyes === 'wide' && lastWob && gen) man.eyes = 'open';
  lastWob = wob > .15;
  if (env.rain && world.spread() && man.plat && man.mode === 'free' && !man.prop && !man.stage && !man.held && man.eyes !== 'closed' && abs(goal.r) < .1 && goal.a1 < 2.2 && goal.dy > -3) goal = { ...goal, a1: 1.75, a2: 2.95 };
  const snug = env.late && man.plat && !man.held && !man.stage && (man.eyes === 'closed' || (cur.l1 > 1 && cur.l3 > .95)); wrap = lerp(wrap, snug ? 1 : 0, 1 - Math.exp(-dt * 5));
  const sp = world.spread(); if (sp && man.plat && !world.flipping() && !(sp === 1 && man.x < PW)) { const key = sp + (man.x < PW ? 'L' : 'R'), q = Life.it.spots; if (abs(man.x - (man.x < PW ? 0 : 2 * PW)) < 260) q[key] = (q[key] || 0) + dt; }
  const k = 1 - Math.exp(-dt * stiff); for (const key in cur) cur[key] += (goal[key] - cur[key]) * k;
  if ((blink -= dt) < 0) blink = R(1.8, 5);
  if ((boil -= dt) < 0) { boil = .17; if (!calm) for (const q of jig) { q[0] = R(-.55, .55); q[1] = R(-.55, .55); } }
  if (bubble && (bubble.t -= dt) <= 0) bubble = null;
  bits = bits.filter(b => { b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.kind === 'dust' || b.kind === 'star' || b.kind === 'confetti') { b.vx *= .93; b.vy += (b.kind === 'dust' ? 0 : 160) * dt; } return b.life > 0; });
  if (!paint) return;
  canvas.classList.toggle('under', !above && world.flipping());
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(S * dpr, 0, 0, S * dpr, M.s * S * dpr, M.t * S * dpr); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (!world.flipping()) drawShows(); const J = skeleton(); ctx.save(); man.stage?.(J); ctx.restore(); if (!man.hidden) drawMan(J); man.over?.(J); drawBits();
}
let lastWob = false, lastPt = [0, 0];

return {
  start() { survey(); man.x = 960; standOn(plats[0]); gen = then(hold(3.5, () => pose(SIT_LEDGE(1), 40))); Object.assign(cur, SIT_LEDGE(1)); say(mind.hello(), 4); spoke = now; },
  tick,
  resize(s) {
    S = s; dpr = Math.min(2, window.devicePixelRatio || 1); const w = 2 * PW + 2 * M.s, h = PH + M.t + M.b;
    canvas.width = w * S * dpr; canvas.height = h * S * dpr; canvas.style.cssText = `left:${-M.s}px;top:${-M.t}px;width:${w}px;height:${h}px`;
  },
  hit(pt, fat) { const m = fat ? 14 : 4; return !man.hidden && !world.flipping() && abs(pt.x - man.x) < 17 + m && pt.y > man.y - 68 - m && pt.y < man.y + (cur.seat > .5 ? 24 : 4); },
  grab(pt) { man.wasPlat = man.plat; man.pressed = { x: pt.x, y: pt.y }; },
  drag(pt) {
    if (!man.held) { if (hypot(pt.x - man.pressed.x, pt.y - man.pressed.y) < 5) return; start(); spin = 0; man.held = true; man.plat = null; man.umb = false; say(pick(['eep', 'hey!', 'up we go', 'put me down']), 1.2); }
    man.gx = pt.x; man.gy = pt.y;
  },
  drop() {
    if (man.held) { man.held = false; if (hypot(man.vx, man.vy) > 350) { mind.count('throws'); mind.feel({ mood: .02, lonely: -.2 }); } const woozy = spin > 620; spin = 0; start(fall(clamp(man.vx, -700, 700), clamp(man.vy, -900, 400)), ...(woozy ? [dizzy()] : [])); return; }
    /* a poke */
    if (!man.plat) return;
    const napping = man.eyes === 'closed'; mind.count('pokes'); mind.feel({ mood: .05, lonely: -.35 });
    start((function* () {
      if (napping) { man.eyes = 'wide'; say(pick(['huh?!', 'I was awake', '5 more minutes'])); yield* hold(.9, () => pose({ b: -.15, a1: 1.8, a2: 2.4, a3: -1.8, a4: -2.4 }, 24)); return; }
      const k = Math.random();
      if (k < .45) { for (let i = 0; i < 3; i++) bit('heart', man.x + R(-14, 14), man.y - 70, R(-10, 10), R(-46, -26), 1.2); man.eyes = 'happy'; yield* hold(1.2, e => pose({ a1: 2.5, a2: 2.7, a3: -2.5, a4: -2.7, dy: -abs(sin(e * 9)) * 9 }, 24)); }
      else if (k < .7) yield* ACTS.wave();
      else if (k < .85) { say(pick(['boop', 'hehe', 'that tickles'])); man.eyes = 'happy'; yield* hold(1.2, () => pose({ b: .35 + sin(now * 24) * .06, h: .4, a1: .9, a2: 2, a3: .8, a4: 1.9 }, 26)); }
      else yield* ACTS.cartwheel();
    })());
  },
  flipStart(dir, dest) {
    man.held = false; const lifted = dir > 0 ? man.x >= PW : man.x < PW; above = lifted; survey();
    shows = []; bubble = null; pending = null; burst = []; if (calm) { const p = plats[0]; man.x = clamp(man.x, p.x1 + 20, p.x2 - 20); standOn(p); start(); return; }
    start(lifted ? leap() : covered());
  },
  flipEnd() { above = true; },
  tapPaper(pt) { if (man.held || !man.plat || man.mode !== 'free' || man.eyes === 'closed' || Math.random() < .35) return; const p = platNow(); if (p && abs(pt.x - man.x) > 40) start(hold(.35, () => { man.dir = Math.sign(pt.x - man.x) || 1; pose({ h: .1, b: .1 }); }), go(pt.x, abs(pt.x - man.x) > 260), ACTS.look()); },
  newPhoto(it, x, many = 1) {
    mind.count('photos', many); mind.feel({ mood: .1, lonely: -.3 }); if (calm) { say(mind.photo(it.tone)); return; } rouse();
    soon(function* () { turnTo(x); lookAt(x, it.y, 3); man.eyes = 'wide'; say(pick(['ooh!', 'a picture!', 'for me?', 'ooh, what’s that'])); yield* hold(.9, e => pose({ a1: 2.1, a2: 2.6, a3: -2.1, a4: -2.6, dy: -abs(sin(e * 9)) * 7 }, 24)); man.eyes = 'open'; const p = plats.find(q => q.id === it.id); if (p) yield* climbTo(p);
      yield* ponder('photo', { page: pageAt(x).idx, x, y: it.y }, function* () { say(mind.photo(it.tone), 2.4); spoke = now; yield* hold(5, () => pose({ ...sitPose(), h: .25 }, 8)); }); });
  },
  /* you are writing */
  typing(x, it) {
    session = now - lastTyped > 90 ? 0 : session + Math.min(6, now - lastTyped); lastTyped = now; typingUntil = now + 3.5; lookAt(x, it.y, 3.5); mind.feel({ lonely: -.004 }); if (calm) return; rouse(); if (!free() || watching || !awake()) return; start(watch('type'));
  },
  wroteNote(x, it) {
    typingUntil = 0; const text = it.text.trim(); if (seen.get(it.id) === text) return; seen.set(it.id, text); mind.count('notes'); mind.feel({ mood: .05 });
    const page = pageAt(x).idx, plain = () => say(mind.fresh(mind.understand(text)?.say || ['noted']));
    if (calm) { if (world.joy.ready('note', page)) world.joy.ask('note', { page, text, x, y: it.y }).then(r => r ? r.say && say(r.say, 5) : plain()); else plain(); return; }
    soon(() => ponder('note', { page, text, x, y: it.y }, () => answerNote(text, x, it.y)));
  },
  /* you are drawing */
  drawing(pt) { drawingUntil = now + 1.6; lookAt(pt.x, pt.y, 1.6); if (calm) return; rouse(); if (!free() || watching || !awake()) return; start(watch('draw')); },
  drew(st, page) { mind.count('drawings'); mind.feel({ mood: .02, lonely: -.05 }); burst.push({ st, page }); if (burst.length > 40) burst.shift(); burstAt = now; },
  /* you got rid of something */
  removed(it) { if (it.id === mind.me.fav) { mind.me.fav = ''; mind.feel({ mood: -.15 }); say('that was my favourite…', 2.6); } else if (it.by === 'man') { mind.feel({ mood: -.08 }); say(pick(['oh. okay.', 'i’ll write a better one'])); } else if (Math.random() < .4) say(pick(['bye', 'letting go. nice.', 'more room'])); },
  erased() { mind.feel({ mood: -.05 }); say(pick(['hey, my drawing!', 'it was abstract', 'fine, i’ll make another'])); },
  named() { if (!man.held) say(`${world.name()}… i like it`, 3); mind.feel({ mood: .3 }); bit('heart', man.x, man.y - 74, 0, -26, 1.4); },
  caughtReading() { if (world.spread() && free() && awake() && !calm) { say(pick(['hey! that’s private', 'page one is good', 'fine, but no laughing', 'don’t tell the cat'])); man.eyes = 'wide'; } },
  back(s) { if (Life.wake()) world.redecorate(); if (s < 45 || !free()) return; idle = 0; mind.feel({ lonely: -.3 }); say(mind.back(s), 2.6); spoke = now; if (!calm && awake()) start(ACTS.wave(true)); },
  /* for testing: Stickman.do('dance') */
  do(name) { if (ACTS[name]) start(ACTS[name]()); }, man, acts: Object.keys(ACTS), lean: () => weights(), shows: () => shows.length, env
};
};
