/* The notebook: pages, flipping, pictures, notes, drawing, saving.
   The stickman lives in stickman.js and talks to this file through `world`. */
(() => {
'use strict';
const PW = 560, PH = 760, MAX_LEAF = 100, STRIPS = 9;
const $ = id => document.getElementById(id);
const book = $('book'), pgL = $('pgL'), pgR = $('pgR'), leafEl = $('leaf'), cast = $('cast');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let doc = { title: 'Notebook', owner: '', manName: '', pages: {}, spread: 0, sound: true };
let spread = 0, side = 'R', single = false, S = 1, camX = 840, originY = 0;
let flip = null, sel = null, editing = null, penMode = null, act = null;
const urls = new Map(), blobs = new Map(), undoStack = [];
const pageData = i => doc.pages[i] || (doc.pages[i] = { items: [], ink: [] });

/* ---------- saving (this browser only, IndexedDB) ---------- */
let db = null, saveTimer = 0;
const openDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('notebook', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('img'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = (name, mode) => db.transaction(name, mode).objectStore(name);
async function flush() {
  clearTimeout(saveTimer); saveTimer = 0;
  if (!db) return;
  doc.spread = spread; if (doc.mind) doc.mind.last = Date.now();
  try {
    const tx = db.transaction('kv', 'readwrite');
    tx.oncomplete = () => { $('save-warning').hidden = true; };
    tx.onabort = () => { $('save-warning').hidden = false; };
    tx.objectStore('kv').put(JSON.stringify(doc), 'doc');
  } catch { $('save-warning').hidden = false; }
}
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 300); };
let leftAt = 0;
addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = Date.now(); flush(); }
  else if (leftAt) world.back((Date.now() - leftAt) / 1000);
});
addEventListener('pagehide', flush);

let toastTimer;
function toast(msg) {
  $('toast').textContent = msg; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3200);
}

const keepImage = (id, blob) => { blobs.set(id, blob); urls.set(id, URL.createObjectURL(blob)); };

/* ---------- undo ---------- */
function remember() { undoStack.push(JSON.stringify(doc.pages)); if (undoStack.length > 40) undoStack.shift(); tools(); }
function undo() {
  stopEditing();
  if (flip || !undoStack.length) return;
  doc.pages = JSON.parse(undoStack.pop());
  select(null); renderSpread(); flush(); tools();
}

/* ---------- sound ---------- */
let ac;
function audio() {
  if (!doc.sound) return null;
  try { ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume(); return ac; } catch { return null; }
}
function rustle(strength = 1) {
  const a = audio(); if (!a) return;
  const n = a.sampleRate * .42, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < .3 ? 1 : .45);
  const src = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
  src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = .7;
  bp.frequency.setValueAtTime(1300, t); bp.frequency.exponentialRampToValueAtTime(4600, t + .2); bp.frequency.exponentialRampToValueAtTime(900, t + .42);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.11 * strength, t + .13); g.gain.exponentialRampToValueAtTime(.0001, t + .42);
  src.connect(bp).connect(g).connect(a.destination); src.start();
}
function tap(freq = 150, vol = .16) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * .5, t + .09);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + .12);
  o.connect(g).connect(a.destination); o.start(); o.stop(t + .13);
}

/* ---------- rendering pages ---------- */
/* Page 0 is the cover, 1 the endpaper, 2+ are paper. Spread s shows 2s-1 and 2s. */
const pathOf = window.JoyPaper.pathOf;
const NS = 'http://www.w3.org/2000/svg';
function strokeEl(st) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('class', 'p-' + st.pen); p.setAttribute('d', pathOf(st.pts)); return p;
}
function div(cls, text) { const e = document.createElement('div'); e.className = cls; if (text) e.textContent = text; return e; }
function field(key, ph, cls = '') {
  const e = div('field ' + cls, doc[key]);
  e.contentEditable = 'plaintext-only'; e.dataset.key = key; e.dataset.ph = ph;
  e.setAttribute('role', 'textbox'); e.setAttribute('aria-label', ph); return e;
}
function place(el, it) {
  el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = it.w + 'px';
  el.style.transform = `translate(-50%,-50%) rotate(${it.rot}deg)`;
  if (it.type === 'note') el.firstChild.style.fontSize = it.fs + 'px';
}
function itemEl(it) {
  const el = div('item ' + it.type + (it.card ? ' card' : '')); el.dataset.id = it.id; el.tabIndex = 0;
  const body = div(it.type === 'note' ? 'body txt' : 'body');
  if (it.type === 'photo') {
    const im = new Image(); im.alt = 'Your picture'; im.draggable = false;
    im.style.aspectRatio = 1 / it.ar; im.src = urls.get(it.img) || ''; body.append(im);
    el.setAttribute('aria-label', 'Picture');
  } else body.textContent = it.text;
  if (window.JoyLife.CARDS[it.card]) { const pic = div('pic'); pic.innerHTML = `<svg viewBox="-46 -30 92 54"><path d="${window.JoyLife.CARDS[it.card][1]}"/></svg>`; el.append(pic); }
  const del = document.createElement('button'), turn = document.createElement('button');
  del.className = 'ctl del'; del.setAttribute('aria-label', 'Remove');
  del.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13"/></svg>';
  turn.className = 'ctl turn'; turn.tabIndex = -1; turn.setAttribute('aria-label', 'Drag to resize and turn');
  turn.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3 3l10 10M13 7v6H7M3 9V3h6"/></svg>';
  el.append(body, del, turn); place(el, it); return el;
}
/* Joy's plants, lights and other belongings are part of the paper, underneath your things, so they turn with the page */
function decorEl(idx) {
  const e = document.createElementNS(NS, 'svg'); e.setAttribute('class', 'decor'); e.setAttribute('aria-hidden', 'true');
  e.innerHTML = mind.life.scene(idx, i => doc.pages[i]); return e; /* only drawings and numbers, never your words */
}
function redecorate() {
  if (flip) return;
  for (const el of [pgL, pgR]) { const old = el.querySelector('.decor'); if (old) old.replaceWith(decorEl(+el.dataset.idx)); }
  $('diary-mark')?.classList.toggle('new', mind.life.unread());
  $('joy').classList.toggle('unread', mind.life.unread());
}
function diaryButton() {
  const b = document.createElement('button'); b.id = 'diary-mark'; b.className = 'diary-mark' + (mind.life.unread() ? ' new' : ''); b.setAttribute('aria-label', `Read ${doc.manName || 'the stickman'}’s diary`);
  b.innerHTML = `<svg viewBox="-13 -25 26 34">${window.JoyLife.ART.diary.map(([d, f, w = 1.6, c = '#2a3f9d']) => `<path d="${d}" fill="${f || 'none'}" stroke="${c}" stroke-width="${w}"/>`).join('')}</svg>`; return b;
}
function invitation() {
  const b = document.createElement('button');
  b.className = 'invite';
  b.textContent = calm ? 'Draw with me' : 'Draw me a path';
  const arrow = document.createElementNS(NS, 'svg');
  arrow.setAttribute('viewBox', '0 0 46 24');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.innerHTML = '<path d="M2 10Q18 17 42 10M32 2L43 10 33 21"/>';
  b.append(arrow);
  return b;
}
const newBook = () => !doc.mind?.drawings && !doc.mind?.notes && !doc.mind?.photos &&
  !Object.values(doc.pages).some(p => p.items.length || p.ink.length);
function renderPage(el, idx) {
  el.textContent = ''; el.dataset.idx = idx;
  el.classList.remove('cover', 'endpaper', 'dots');
  if (idx < 0) return el;
  if (idx === 0) {
    el.classList.add('cover'); el.append(field('title', 'Give it a title', 'label'));
    if (newBook()) el.append(invitation());
    return el;
  }
  if (idx === 1) {
    el.classList.add('endpaper');
    const own = div('own'); own.append(
      Object.assign(document.createElement('p'), { textContent: 'This notebook belongs to' }), field('owner', 'your name'),
      Object.assign(document.createElement('p'), { textContent: 'Also living in here' }), field('manName', 'name your stickman'));
    el.append(decorEl(idx), own, diaryButton()); return el;
  }
  el.classList.add('dots'); el.append(decorEl(idx));
  const pg = doc.pages[idx] || { items: [], ink: [] };
  for (const it of pg.items) el.append(itemEl(it));
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ink');
  for (const st of pg.ink) svg.append(strokeEl(st));
  el.append(svg);
  if (doc.private?.[idx]) el.append(div('lock', 'private'));
  if (idx === 2 && newBook()) {
    const hint = div('hint');
    hint.append(invitation(), div('trace', calm ? 'Try tracing the dashed line.' : 'Trace the line and I’ll walk along it.'));
    el.append(hint);
  }
  return el;
}
function measure() {
  for (const el of book.querySelectorAll('#pgL .item, #pgR .item')) { const f = find(el.dataset.id); if (f) f.it.h = el.offsetHeight; }
}
function renderSpread() {
  renderPage(pgL, 2 * spread - 1); renderPage(pgR, 2 * spread);
  book.classList.toggle('closed', spread === 0);
  measure(); if (sel) elOf(sel)?.classList.add('sel');
  $('joy').classList.toggle('unread', mind.life.unread());
  tools(); joy.panel();
}
function find(id) {
  for (const i of [2 * spread - 1, 2 * spread]) {
    const it = doc.pages[i]?.items.find(o => o.id === id); if (it) return { it, page: i };
  }
}
const elOf = id => book.querySelector(`#pgL [data-id="${id}"], #pgR [data-id="${id}"]`);

function tools() {
  $('prev').disabled = !spread && !flip;
  $('photo').disabled = $('write').disabled = $('draw').disabled = false;
  $('undo').disabled = $('undo2').disabled = !undoStack.length;
  $('main-tools').hidden = !!penMode; $('pen-tools').hidden = !penMode;
  $('sound').setAttribute('aria-pressed', doc.sound);
  document.body.classList.toggle('drawing', !!penMode);
  document.body.classList.toggle('tracing', penMode === 'ink' || penMode === 'red');
  document.querySelectorAll('.pen').forEach(b => b.setAttribute('aria-pressed', b.dataset.pen === penMode));
}

/* ---------- layout ---------- */
function layout() {
  const vw = innerWidth, vh = innerHeight;
  single = vw < 760 && vh > vw * .9;
  const top = single ? 72 : Math.min(112, vh * .105), bottom = 82;
  S = Math.min((vw - (single ? 22 : 44)) / (single ? PW + 14 : 2 * PW + 14), (vh - top - bottom) / (PH + 14));
  originY = top + Math.max(0, (vh - top - bottom - PH * S) / 2);
  book.style.setProperty('--s', S); camX = camTarget(); world.resize(S);
}
function camTarget() {
  if (penMode && single && flip?.L === 0 && flip.dir > 0) return 840;
  const open = single ? (side === 'L' ? 280 : 840) : 560;
  if (flip && flip.L === 0) return lerp(840, single ? 280 : 560, clamp(flip.p, 0, 1));
  return spread === 0 && !flip ? 840 : open;
}
function positionBook(x) {
  camX = x;
  book.style.transform = `translate(${(innerWidth / 2 - camX * S).toFixed(2)}px,${originY.toFixed(2)}px) scale(${S})`;
}
const toBook = e => { const r = book.getBoundingClientRect(); return { x: (e.clientX - r.left) / S, y: (e.clientY - r.top) / S }; };

/* ---------- the turning leaf ----------
   Leaf L carries page 2L on its front and 2L+1 on its back. p runs 0 (lying right) to 1 (lying left). */
function beginFlip(dir) {
  const L = dir > 0 ? spread : spread - 1;
  if (L < 0 || L >= MAX_LEAF) return false;
  stopEditing(); select(null);
  const hard = L === 0, n = hard ? 1 : STRIPS, w = PW / n;
  const front = renderPage(div('page right'), 2 * L), back = renderPage(div('page left'), 2 * L + 1);
  leafEl.textContent = '';
  const strips = []; let parent = leafEl;
  for (let i = 0; i < n; i++) {
    const s = div('strip' + (hard ? ' hard' : '')); s.style.width = w + 'px'; s.style.left = (i ? w : PW) + 'px';
    const mk = (pg, cls, off) => {
      const f = div('face ' + cls), c = pg.cloneNode(true), sh = div('shade');
      c.style.left = off + 'px'; f.append(c, sh); s.append(f); return sh;
    };
    const a = mk(front, 'front', -i * w), b = mk(back, 'back', hard ? 7 : 1.5 - (PW - (i + 1) * w));
    parent.append(s); parent = s; strips.push({ s, a, b });
  }
  flip = { L, dir, hard, strips, p: dir > 0 ? 0 : 1, v: 0, goal: null, drag: false, committed: false };
  flip.goal = flip.p; flip.home = flip.p;
  renderPage(pgL, 2 * L - 1); renderPage(pgR, 2 * L + 2);
  book.classList.remove('closed');
  $('boardL').style.visibility = $('stackL').style.visibility = pgL.style.visibility = L === 0 ? 'hidden' : '';
  poseLeaf(); return true;
}
function poseLeaf() {
  const p = clamp(flip.p, 0, 1), base = 180 * p, bend = flip.hard ? 0 : 84 * Math.sin(2 * Math.PI * p), n = flip.strips.length;
  let prev = 0;
  const angAt = i => base + (n > 1 ? bend * Math.pow(clamp(i, 0, n - 1) / (n - 1), 1.25) : 0);
  const front = g => .24 * (1 - Math.max(0, Math.cos(g * Math.PI / 180))), back = g => .2 * (1 - Math.max(0, -Math.cos(g * Math.PI / 180)));
  const ramp = (d, a, b) => `linear-gradient(${d}deg,rgba(34,48,79,${a.toFixed(3)}),rgba(34,48,79,${b.toFixed(3)}))`;
  flip.strips.forEach(({ s, a, b }, i) => {
    const ang = angAt(i), a0 = angAt(i - .5), a1 = angAt(i + .5);
    s.style.transform = `rotateY(${prev - ang}deg)`; prev = ang;
    a.style.background = ramp(90, front(a0), front(a1)); b.style.background = ramp(270, back(a0), back(a1));
  });
  const k = Math.sin(Math.PI * p);
  cast.style.opacity = k * .5;
  const x = 50 + 50 * Math.cos(Math.PI * p);
  cast.style.background = p < .5
    ? `linear-gradient(90deg,transparent 50%,rgba(30,42,72,.55) 50%,transparent ${Math.min(100, x + 6)}%)`
    : `linear-gradient(270deg,transparent 50%,rgba(30,42,72,.5) 50%,transparent ${Math.min(100, 106 - x)}%)`;
  if (flip.L === 0 && p < .5) cast.style.opacity = 0;
}
function commitFlip() {
  flip.goal = flip.home ? 0 : 1; flip.drag = flip.peek = false;
  if (flip.committed) return;
  flip.committed = true; rustle(flip.hard ? .6 : 1);
  if (flip.hard) setTimeout(() => tap(90, .2), 520);
  if (single) side = flip.dir > 0 && !(penMode && flip.L === 0) ? 'L' : 'R';
  world.flipStart(flip.dir, flip.dir > 0 ? flip.L + 1 : flip.L);
}
function endFlip() {
  const f = flip; flip = null;
  const done = f.goal !== f.home; if (done) spread = f.goal ? f.L + 1 : f.L;
  leafEl.textContent = ''; cast.style.opacity = 0;
  for (const e of [$('boardL'), $('stackL'), pgL]) e.style.visibility = '';
  renderSpread();
  if (done) { world.flipEnd(); save(); }
}
function turn(dir) {
  if (act?.kind === 'ink' || act?.kind === 'erase') return;
  if (flip && (flip.committed || flip.dir !== dir)) { flip.p = flip.goal; endFlip(); }
  if (penMode && dir < 0 && spread === 1) { penMode = null; tools(); }
  if (single && !flip && spread > 0) {
    if (dir > 0 && side === 'L') { side = 'R'; stopEditing(); return; }
    if (dir < 0 && side === 'R') { side = 'L'; stopEditing(); return; }
  }
  if (!flip && !beginFlip(dir)) { if (dir > 0) toast('That was the last page.'); return; }
  commitFlip();
}
function stepFlip(dt) {
  if (!flip) return;
  const k = flip.drag ? 260 : flip.committed ? 34 : 90, c = 2 * Math.sqrt(k) * (flip.committed ? .92 : 1);
  if (calm && !flip.drag) { flip.p = flip.goal; flip.v = 0; }
  else { flip.v += ((flip.goal - flip.p) * k - flip.v * c) * dt; flip.p += flip.v * dt; }
  poseLeaf();
  if (!flip.drag && !flip.peek && Math.abs(flip.goal - flip.p) < .004 && Math.abs(flip.v) < .06) endFlip();
  else if (!flip.drag && flip.committed && (flip.goal ? flip.p >= 1 : flip.p <= 0)) endFlip();
}

/* ---------- selecting and editing ---------- */
function select(id) {
  if (sel === id) return;
  if (sel) elOf(sel)?.classList.remove('sel');
  sel = id; if (id) elOf(id)?.classList.add('sel');
}
function startEditing(id) {
  const el = elOf(id), f = find(id); if (!el || f.it.type !== 'note') return;
  stopEditing(); select(id); editing = id; el.classList.add('editing');
  const t = el.firstChild; t.contentEditable = 'plaintext-only'; t.focus();
  const r = document.createRange(); r.selectNodeContents(t); r.collapse(false);
  getSelection().removeAllRanges(); getSelection().addRange(r);
}
function stopEditing() {
  if (document.activeElement?.classList.contains('field')) document.activeElement.blur();
  if (!editing) return;
  const id = editing, f = find(id), el = elOf(id); editing = null;
  if (!f) return;
  if (el) { el.classList.remove('editing'); el.firstChild.contentEditable = 'false'; el.firstChild.blur(); }
  if (!f.it.text.trim()) remove(id, false); else world.wroteNote(worldX(f.page, f.it.x), f.it);
  save();
}
function remove(id, undoable = true) {
  const f = find(id); if (!f) return;
  if (undoable) remember();
  const list = doc.pages[f.page].items; list.splice(list.indexOf(f.it), 1);
  if (undoable) world.removed(f.it);
  if (sel === id) sel = null;
  if (editing === id) editing = null;
  elOf(id)?.remove(); flush(); redecorate();
}
const worldX = (page, x) => page % 2 ? x : x + PW;
function add(it, page) {
  pageData(page).items.push(it);
  const host = page % 2 ? pgL : pgR; host.querySelector('.hint')?.remove();
  const el = itemEl(it); host.insertBefore(el, host.querySelector('.ink')); it.h = el.offsetHeight;
  flush(); return el;
}
/* The page to put something on: under the pointer if given, else the one in view. */
function targetPage(pt) {
  if (spread === 0) return null;
  if (pt) { const i = pt.x < PW ? 2 * spread - 1 : 2 * spread; return i < 2 ? 2 : i; }
  if (single) return side === 'L' && spread > 1 ? 2 * spread - 1 : 2 * spread;
  if (spread === 1) return 2;
  const l = pageData(2 * spread - 1), r = pageData(2 * spread);
  return r.items.length < l.items.length ? 2 * spread : 2 * spread - 1;
}
/* From the cover, open the book first, then do the thing. */
function whenOpen(fn) {
  if (flip) { flip.p = flip.goal; endFlip(); }
  if (spread === 0) { turn(1); const wait = () => flip ? requestAnimationFrame(wait) : (single && (side = 'R'), fn()); wait(); }
  else { if (single && spread === 1) side = 'R'; fn(); }
}
function startDrawing() {
  stopEditing(); select(null);
  if (flip) endFlip();
  penMode = 'ink';
  if (!spread) turn(1);
  else if (single && spread === 1) side = 'R';
  // A stroke must use the same page coordinates from pointerdown to pointerup.
  positionBook(camTarget());
  tools();
}
function write(pt) {
  whenOpen(() => {
    const page = targetPage(pt), local = pt ? { x: pt.x % PW, y: pt.y } : { x: PW / 2, y: 110 };
    /* the Write button looks for empty paper, top to bottom */
    if (!pt) while (local.y < 620 && pageData(page).items.some(i => Math.abs(i.x - local.x) < i.w / 2 + 120 && Math.abs(i.y - local.y) < (i.h || 40) / 2 + 34)) local.y += 18;
    remember();
    const w = 270, it = { id: uid(), type: 'note', x: clamp(pt ? local.x + w / 2 - 10 : local.x, w / 2 + 8, PW - w / 2 - 8), y: clamp(local.y, 30, PH - 60), w, rot: 0, fs: 25, text: '' };
    add(it, page); startEditing(it.id);
  });
}
/* the overall colour of a picture, so the stickman has something to say about it */
function toneOf(src) {
  const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, 12, 12);
  const d = g.getImageData(0, 0, 12, 12).data; let r = 0, gr = 0, b = 0, k = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; r += d[i] * a; gr += d[i + 1] * a; b += d[i + 2] * a; k += a; }
  if (!k) return ''; r /= k; gr /= k; b /= k; const hi = Math.max(r, gr, b), lo = Math.min(r, gr, b), sat = (hi - lo) / (hi || 1);
  if (hi < 62) return 'dark'; if (sat < .13) return lo > 190 ? 'light' : 'grey';
  let h = hi === r ? (gr - b) / (hi - lo) : hi === gr ? 2 + (b - r) / (hi - lo) : 4 + (r - gr) / (hi - lo); h = (h * 60 + 360) % 360;
  return h < 14 || h > 345 ? 'red' : h < 68 ? 'warm' : h < 165 ? 'green' : h < 262 ? 'blue' : 'pink';
}
async function addFiles(files, pt) {
  const pics = [...files].filter(f => f.type.startsWith('image/'));
  if (!pics.length) { if (files.length) toast('Only pictures can go in the notebook.'); return; }
  const ready = [];
  for (const f of pics) {
    try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const tone = toneOf(c);
      const blob = await new Promise(r => c.toBlob(r, /png|webp|gif/.test(f.type) ? 'image/webp' : 'image/jpeg', .86));
      const id = uid(); keepImage(id, blob);
      if (db) await req(store('img', 'readwrite').put(blob, id));
      ready.push({ id, ar: c.height / c.width, tone });
    } catch { toast(`Couldn’t open ${f.name}. Try a JPG or PNG.`); }
  }
  if (!ready.length) return;
  whenOpen(() => {
    remember();
    ready.forEach(({ id, ar, tone }, i) => {
      const page = targetPage(pt && { x: pt.x, y: pt.y }), w = ar > 1.1 ? 230 : 300, h = w * ar;
      const it = { id: uid(), type: 'photo', img: id, ar, tone, w, rot: +(Math.random() * 8 - 4).toFixed(1),
        x: clamp(pt ? pt.x % PW + i * 26 : 160 + Math.random() * 240, w / 2 + 14, PW - w / 2 - 14),
        y: clamp(pt ? pt.y + i * 26 : 230 + Math.random() * 260, h / 2 + 24, PH - h / 2 - 50) };
      const el = add(it, page);
      if (!calm) el.firstChild.animate([{ transform: 'scale(1.25)', opacity: 0 }, { transform: 'scale(.97)', opacity: 1, offset: .7 }, { transform: 'none' }], { duration: 340, delay: i * 90, easing: 'ease-out', fill: 'backwards' });
      setTimeout(() => tap(), 230 + i * 90);
      if (i === ready.length - 1) world.newPhoto(it, worldX(page, it.x), ready.length);
    });
    tools();
  });
}

/* ---------- pointer: one handler decides what you grabbed ---------- */
let lastTap = { t: 0, x: 0, y: 0 };
const pointer = { x: -999, y: -999 };
const onBook = pt => pt.x > (spread ? 0 : PW) && pt.x < 2 * PW && pt.y > 0 && pt.y < PH;

function eraseAt(pt) {
  const page = pt.x < PW ? 2 * spread - 1 : 2 * spread, pg = doc.pages[page]; if (!pg) return;
  const x = pt.x % PW, before = pg.ink.length;
  const near = st => { for (let i = 0; i < st.pts.length; i += 2) if (Math.hypot(st.pts[i] - x, st.pts[i + 1] - pt.y) < 13) return true; };
  if (!pg.ink.some(near)) return;
  if (!act.saved) { remember(); act.saved = true; }
  if (pg.ink.some(st => st.by === 'man' && near(st))) world.erased();
  pg.ink = pg.ink.filter(st => !near(st));
  if (pg.ink.length !== before) { const svg = (page % 2 ? pgL : pgR).querySelector('.ink'); svg.textContent = ''; pg.ink.forEach(s => svg.append(strokeEl(s))); save(); }
}
book.addEventListener('pointerdown', e => {
  if (e.button || act) return;
  if (e.target.closest('.invite')) return;
  if (penMode) {
    if (flip) endFlip();
    positionBook(camTarget());
  }
  const pt = toBook(e), t = e.target;
  audio();
  if (!penMode && t.closest('.diary-mark')) { stopEditing(); return; }
  if (!penMode && t.closest('.field')) { if (editing) stopEditing(); return; }
  if (editing && t.closest('.editing') && !t.closest('.ctl')) return;
  if (flip && flip.committed) return;
  const keep = () => { try { book.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); };
  if (!penMode && world.hit(pt, e.pointerType === 'touch')) { stopEditing(); act = { kind: 'man', x: pt.x, y: pt.y }; world.grab(pt); keep(); return; }
  if (penMode && spread > 0) {
    const page = pt.x < PW ? 2 * spread - 1 : 2 * spread; if (page < 2 || !onBook(pt)) return;
    keep();
    if (penMode === 'erase') { act = { kind: 'erase' }; eraseAt(pt); return; }
    remember();
    const st = { pen: penMode, pts: [Math.round(pt.x % PW), Math.round(pt.y)] }, host = page % 2 ? pgL : pgR, path = strokeEl(st);
    host.querySelector('.ink').append(path); pageData(page).ink.push(st);
    act = { kind: 'ink', st, path, off: page % 2 ? 0 : PW, page }; world.drawing(pt); return;
  }
  const el = t.closest('.item');
  if (el) {
    const id = el.dataset.id, f = find(id); if (!f) return;
    if (editing) stopEditing();
    if (t.closest('.del')) { e.preventDefault(); remove(id); tap(220, .1); return; }
    const was = sel === id; select(id); keep(); el.focus({ preventScroll: true });
    const cx = worldX(f.page, f.it.x), start = { ...f.it };
    if (t.closest('.turn')) act = { kind: 'turn', id, cx, cy: f.it.y, d0: Math.hypot(pt.x - cx, pt.y - f.it.y), a0: Math.atan2(pt.y - f.it.y, pt.x - cx), start };
    else act = { kind: 'move', id, dx: cx - pt.x, dy: f.it.y - pt.y, x0: pt.x, y0: pt.y, was };
    return;
  }
  const busy = !!editing || !!sel; stopEditing(); select(null);
  if (document.activeElement !== document.body) document.activeElement?.blur?.();
  if (!onBook(pt)) return;
  keep(); act = { kind: 'paper', x0: e.clientX, y0: e.clientY, pt, busy, dir: 0 };
});
addEventListener('pointermove', e => {
  const pt = toBook(e); pointer.x = pt.x; pointer.y = pt.y;
  if (!act) {
    /* hovering the outer edge lifts the corner a little */
    if (e.pointerType !== 'mouse' || penMode || editing) return;
    const bare = e.target.closest?.('#book') && !e.target.closest('.item,.field,.diary-mark') && onBook(pt) && !world.hit(pt);
    const want = bare ? (pt.x > 2 * PW - 46 ? 1 : spread > 0 && pt.x < 46 ? -1 : 0) : 0;
    if (!flip && want && beginFlip(want)) { flip.peek = true; flip.goal = want > 0 ? .055 : .945; if (flip.hard) flip.goal = want > 0 ? .04 : .96; }
    else if (flip?.peek && want !== flip.dir) { flip.peek = false; flip.goal = flip.home; }
    else if (flip && !flip.peek && !flip.committed && want === flip.dir) { flip.peek = true; flip.goal = want > 0 ? .055 : .945; }
    book.style.cursor = want ? 'pointer' : '';
    return;
  }
  if (act.kind === 'man') { if (Math.hypot(pt.x - act.x, pt.y - act.y) > 5) act.moved = true; world.drag(pt); }
  else if (act.kind === 'erase') eraseAt(pt);
  else if (act.kind === 'ink') {
    const fine = e.getCoalescedEvents?.() || [];
    for (const ev of fine.length ? fine : [e]) {
      const q = toBook(ev), P = act.st.pts, x = clamp(Math.round((q.x - act.off) * 10) / 10, 0, PW), y = clamp(Math.round(q.y * 10) / 10, 0, PH);
      if (Math.hypot(x - P[P.length - 2], y - P[P.length - 1]) > 2.5) P.push(x, y);
    }
    act.path.setAttribute('d', pathOf(act.st.pts)); world.drawing(pt);
  }
  else if (act.kind === 'move') {
    if (!act.moved) {
      if (Math.hypot(pt.x - act.x0, pt.y - act.y0) < 4) return;
      act.moved = true; remember(); book.classList.add('lifting');
      const f = find(act.id), list = doc.pages[f.page].items; list.push(list.splice(list.indexOf(f.it), 1)[0]);
    }
    const f = find(act.id); let el = elOf(act.id); if (!f || !el) return;
    let wx = clamp(pt.x + act.dx, spread === 1 ? PW + 30 : 30, 2 * PW - 30);
    const page = wx < PW ? 2 * spread - 1 : 2 * spread;
    if (page !== f.page) {
      const from = doc.pages[f.page].items; from.splice(from.indexOf(f.it), 1); pageData(page).items.push(f.it);
      const host = page % 2 ? pgL : pgR; host.insertBefore(el, host.querySelector('.ink'));
    }
    pgL.classList.toggle('from', page % 2 === 1); pgR.classList.toggle('from', page % 2 === 0);
    f.it.x = wx - (page % 2 ? 0 : PW); f.it.y = clamp(pt.y + act.dy, 20, PH - 20);
    el.classList.add('held'); place(el, f.it);
  }
  else if (act.kind === 'turn') {
    if (!act.moved) { act.moved = true; remember(); }
    const f = find(act.id), el = elOf(act.id); if (!f || !el) return;
    const k = clamp(Math.hypot(pt.x - act.cx, pt.y - act.cy) / act.d0, 70 / act.start.w, 540 / act.start.w);
    let rot = act.start.rot + (Math.atan2(pt.y - act.cy, pt.x - act.cx) - act.a0) * 180 / Math.PI;
    rot = ((rot + 540) % 360) - 180; if (Math.abs(rot) < 2.5) rot = 0;
    f.it.w = act.start.w * k; f.it.rot = rot; if (f.it.fs) f.it.fs = act.start.fs * k;
    place(el, f.it); f.it.h = el.offsetHeight;
  }
  else if (act.kind === 'paper') {
    const dx = e.clientX - act.x0;
    if (!act.dir) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(e.clientY - act.y0)) return;
      act.dir = dx < 0 ? 1 : -1;
      if (single && spread > 0 && (act.dir > 0) === (side === 'L')) { act.pan = true; return; }
      if (flip && flip.dir !== act.dir) { flip.p = flip.home; flip.goal = flip.home; endFlip(); }
      if (!flip && !beginFlip(act.dir)) { act.pan = true; act.dir = 0; act.x0 = Infinity; return; }
      flip.peek = false; flip.drag = true;
    }
    if (act.pan || !flip) return;
    const q = clamp(-dx * act.dir / (PW * S * (single ? 1.1 : 1.7)), 0, 1);
    flip.goal = act.dir > 0 ? q : 1 - q; act.v = e.movementX;
  }
});
function release(e) {
  if (!act) return;
  const a = act; act = null;
  if (a.kind === 'man') world.drop(a.moved);
  else if (a.kind === 'ink') {
    const hint = (a.page % 2 ? pgL : pgR).querySelector('.hint');
    hint?.remove();
    world.drew(a.st, a.page);
    if (hint && mind.life.write()) redecorate();
    flush();
  }
  else if (a.kind === 'turn') { flush(); redecorate(); }
  else if (a.kind === 'move') {
    book.classList.remove('lifting'); pgL.classList.remove('from'); pgR.classList.remove('from');
    const el = elOf(a.id); el?.classList.remove('held');
    if (a.moved) { tap(); flush(); redecorate(); } else if (a.was) startEditing(a.id);
  }
  else if (a.kind === 'paper') {
    if (a.pan) { if (a.dir) turn(a.dir); return; }
    if (a.dir && flip) {
      const q = Math.abs(flip.goal - flip.home), flick = -(a.v || 0) * a.dir;
      if (e.type !== 'pointercancel' && (q > .4 || flick > 3 || (q > .12 && flick > 0))) commitFlip();
      else { flip.drag = false; flip.goal = flip.home; }
      return;
    }
    if (e.type === 'pointercancel') return;
    if (a.pt.x > 2 * PW - 46) return turn(1);
    if (spread > 0 && a.pt.x < 46) return turn(-1);
    if (spread === 0) return turn(1);
    const now = performance.now();
    if (now - lastTap.t < 380 && Math.hypot(a.x0 - lastTap.x, a.y0 - lastTap.y) < 24) { lastTap.t = 0; if (!(spread === 1 && a.pt.x < PW)) write(a.pt); }
    else { lastTap = { t: now, x: a.x0, y: a.y0 }; if (!a.busy) world.tapPaper(a.pt); }
  }
}
addEventListener('pointerup', release); addEventListener('pointercancel', release);

book.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.key) doc[t.dataset.key] = t.innerText.replace(/\n/g, ' ').trim();
  else if (editing) { const f = find(editing); f.it.text = t.innerText; f.it.h = t.offsetHeight; world.typing(worldX(f.page, f.it.x), f.it); }
  save();
});
/* keep an emptied field truly empty, so its placeholder shows */
book.addEventListener('focusout', e => { if (e.target.dataset?.key && !doc[e.target.dataset.key]) e.target.textContent = '';
  if (e.target.dataset?.key === 'manName' && doc.manName && doc.manName !== knownName) { knownName = doc.manName; world.named(); joy.panel(); } });
let knownName = '';
addEventListener('keydown', e => {
  const typing = document.activeElement?.isContentEditable;
  if (typing) {
    if (e.key === 'Escape' || (e.key === 'Enter' && document.activeElement.classList.contains('field'))) { e.preventDefault(); stopEditing(); }
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowRight') turn(1);
  else if (e.key === 'ArrowLeft') turn(-1);
  else if (e.key === 'Escape' && !$('backup-box').hidden) { showBackup(false); $('backup').focus(); }
  else if (e.key === 'Escape') { penMode = null; select(null); tools(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(sel); }
  else if (e.key === 'Enter' && document.activeElement.classList.contains('item')) { e.preventDefault(); select(document.activeElement.dataset.id); startEditing(sel); }
});
book.addEventListener('focusin', e => { if (e.target.classList.contains('item')) select(e.target.dataset.id); });
book.addEventListener('click', e => { if (e.detail === 0 && e.target.closest('.del')) remove(e.target.closest('.item').dataset.id); });

$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1);
$('photo').onclick = () => { stopEditing(); $('file').click(); };
$('file').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('write').onclick = () => { stopEditing(); write(); };
$('draw').onclick = startDrawing;
book.addEventListener('click', e => { if (e.target.closest('.invite')) startDrawing(); });
$('done').onclick = () => { penMode = null; tools(); };
$('undo').onclick = $('undo2').onclick = undo;
$('sound').onclick = () => { doc.sound = !doc.sound; tools(); save(); tap(); };
document.querySelectorAll('.pen').forEach(b => b.onclick = () => { penMode = b.dataset.pen; tools(); });

addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => {
  e.preventDefault(); document.body.classList.remove('over');
  const copy = [...e.dataTransfer.files].find(f => /\.json$/i.test(f.name)); if (copy) { readBackup(copy); return; }
  const pt = toBook(e); addFiles(e.dataTransfer.files, spread > 0 && onBook(pt) ? pt : null);
});
addEventListener('paste', e => {
  const files = [...e.clipboardData.files]; if (files.length) { e.preventDefault(); stopEditing(); addFiles(files); }
});

/* ---------- backup: the whole notebook as one file ---------- */
let incoming = null;
function showBackup(on) {
  $('backup-info').textContent = $('save-warning').hidden
    ? 'This notebook saves in this browser only. Save a copy before switching devices or clearing browser data.'
    : 'Changes aren’t saving in this browser. Download a backup before closing the notebook.';
  $('backup-box').hidden = !on; $('backup').setAttribute('aria-expanded', on);
  $('backup-main').hidden = false; $('backup-ask').hidden = true; incoming = null;
}
const toDataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const usedImages = d => new Set(Object.values(d.pages).flatMap(p => p.items.map(i => i.img).filter(Boolean)));
async function saveBackup() {
  stopEditing(); $('backup-save').disabled = true;
  try {
    const book = JSON.parse(JSON.stringify(doc)), images = {}; let missing = 0;
    for (const id of usedImages(book)) blobs.has(id) ? images[id] = await toDataUrl(blobs.get(id)) : missing++;
    const now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    const name = (book.title || 'Notebook').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Notebook';
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'notebook-backup', version: 1, saved: now.toISOString(), doc: book, images })], { type: 'application/json' }));
    a.href = url; a.download = `${name} ${day}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    showBackup(false); toast(missing ? `Backup saved, but ${missing} picture${missing > 1 ? 's were' : ' was'} missing.` : 'Backup saved to your downloads.');
  } catch { toast('Couldn’t make the backup. Try again.'); }
  $('backup-save').disabled = false;
}
/* Rebuild everything from known fields, so a damaged or odd file can't break the notebook. */
function cleanBackup(raw) {
  if (raw?.kind !== 'notebook-backup' || raw.version !== 1 || typeof raw.doc?.pages !== 'object' || !raw.doc.pages) throw 0;
  const num = (v, d, a, b) => Number.isFinite(v) ? clamp(v, a, b) : d, str = v => typeof v === 'string' ? v : '';
  const images = new Map();
  for (const [id, url] of Object.entries(raw.images || {})) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(url); if (!m) throw 0;
    images.set(id, new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }));
  }
  const pages = {}, ids = new Map(), itemIds = new Map(); /* fresh picture ids, so nothing already here is overwritten */
  for (const id of images.keys()) ids.set(id, uid());
  for (const [k, p] of Object.entries(raw.doc.pages)) {
    if (!/^\d+$/.test(k) || +k < 2 || +k > 2 * MAX_LEAF) continue;
    const items = [], ink = [];
    for (const i of Array.isArray(p?.items) ? p.items : []) {
      const it = { id: uid(), type: i.type, x: num(i.x, 280, 0, PW), y: num(i.y, 380, 0, PH), w: num(i.w, 230, 20, 900), rot: num(i.rot, 0, -180, 180), h: num(i.h, 40, 1, 4000), ...(i.by === 'man' && { by: 'man' }) };
      if (typeof i.id === 'string') itemIds.set(i.id, it.id);
      if (i.type === 'photo' && ids.has(i.img)) items.push({ ...it, img: ids.get(i.img), ar: num(i.ar, 1, .02, 50), tone: str(i.tone).slice(0, 8) });
      else if (i.type === 'note') items.push({ ...it, fs: num(i.fs, 25, 4, 200), text: str(i.text), ...(Object.hasOwn(window.JoyLife.CARDS, i.card) && { card: i.card }) });
    }
    for (const s of Array.isArray(p?.ink) ? p.ink : []) {
      if (!['ink', 'red', 'hi'].includes(s?.pen) || !Array.isArray(s.pts) || s.pts.length < 2 || s.pts.length % 2 || !s.pts.every(Number.isFinite)) continue;
      ink.push({ pen: s.pen, pts: s.pts, ...(s.by === 'man' && { by: 'man' }), ...(s.first && { first: 1 }), ...(s.re && { re: 1 }), ...(s.wip && { wip: 1 }) });
    }
    pages[k] = { items, ink };
  }
  let mindData; const o = raw.doc.mind;
  if (o && typeof o === 'object') {
    mindData = { fav: itemIds.get(o.fav) || '', heard: {} };
    for (const k of ['met', 'last', 'visits', 'photos', 'notes', 'drawings', 'pokes', 'throws', 'walked']) mindData[k] = num(o[k], k === 'met' ? Date.now() : 0, 0, 1e14);
    for (const k of ['energy', 'mood', 'lonely']) mindData[k] = num(o[k], .6, 0, 1);
    for (const [k, v] of Object.entries(o.heard || {})) if (/^[a-z]{2,10}$/.test(k)) mindData.heard[k] = num(v, 0, 0, 1e6);
    /* what the AI mind remembers, with the pages it came from */
    const lines = l => (Array.isArray(l) ? l : []).filter(e => typeof e?.t === 'string' && Array.isArray(e.s)).slice(-40).map(e => ({ t: e.t.slice(0, 160), s: e.s.filter(Number.isInteger) }));
    const life = window.JoyLife.clean(o.life, itemIds); if (life) mindData.life = life;
    if (o.ai) mindData.ai = { memory: lines(o.ai.memory), said: lines(o.ai.said).slice(-6) };
  }
  const hidden = {}; for (const k in raw.doc.private || {}) if (/^\d+$/.test(k) && raw.doc.private[k]) hidden[k] = 1;
  return { doc: { ...(mindData && { mind: mindData }), title: str(raw.doc.title), owner: str(raw.doc.owner), manName: str(raw.doc.manName), pages, private: hidden, spread: 0, sound: raw.doc.sound !== false }, images: [...images].map(([id, b]) => [ids.get(id), b]) };
}
async function readBackup(file) {
  let b; try { b = cleanBackup(JSON.parse(await file.text())); } catch { toast('That file isn’t a notebook backup.'); return; }
  stopEditing();
  const empty = !doc.owner && !doc.manName && !Object.values(doc.pages).some(p => p.items.length || p.ink.some(s => s.by !== 'man'));
  if (empty) { restore(b); return; }
  showBackup(true); incoming = b; $('backup-main').hidden = true; $('backup-ask').hidden = false;
  $('backup-what').textContent = `Replace this notebook with “${b.doc.title || 'Notebook'}”? What’s in here now will be gone unless you’ve saved a backup of it.`;
  $('backup-keep').focus();
}
async function restore(b) {
  if (db) {
    /* one transaction: either all of it lands or none of it does */
    clearTimeout(saveTimer);
    try {
      await new Promise((ok, no) => {
        const t = db.transaction(['kv', 'img'], 'readwrite'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
        for (const [id, blob] of b.images) t.objectStore('img').put(blob, id);
        t.objectStore('kv').put(JSON.stringify(b.doc), 'doc');
      });
    } catch { showBackup(false); save(); toast('Couldn’t open the backup. Your browser storage may be full. Nothing was changed.'); return; }
  }
  if (flip) { flip.p = flip.goal; endFlip(); }
  clearTimeout(saveTimer);
  for (const [id, blob] of b.images) keepImage(id, blob);
  doc = b.doc; spread = 0; side = 'R'; penMode = null; undoStack.length = 0;
  mind.life.wake(); select(null); renderSpread(); showBackup(false); toast('Backup opened.');
}
$('backup').onclick = () => { stopEditing(); showBackup($('backup-box').hidden); };
$('backup-save').onclick = saveBackup;
$('backup-open').onclick = () => $('backup-file').click();
$('backup-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readBackup(f); };
$('backup-replace').onclick = () => { if (incoming) restore(incoming); };
$('backup-keep').onclick = () => showBackup(false);
addEventListener('pointerdown', e => { if (!$('backup-box').hidden && !e.target.closest('#backup-box, #backup')) showBackup(false); }, true);

/* ---------- his diary ---------- */
let leafNo = 0;
function showDiary(on) {
  const was = !$('diary').hidden; if (on === was) return; $('diary').hidden = !on;
  if (!on) { (spread === 1 && !flip ? $('diary-mark') : $('joy'))?.focus(); return; }
  stopEditing(); select(null);
  if (!mind.life.it.diary.length) mind.life.write();
  const l = mind.life.it, unread = l.diary.findIndex(e => e.d > l.read); leafNo = unread >= 0 && l.read ? unread : Math.max(0, l.diary.length - 1);
  world.caughtReading(); $('diary-name').textContent = `${doc.manName || 'My'}${doc.manName ? '’s' : ''} diary`; diaryPage(); $('diary-close').focus();
}
function diaryPage() {
  const l = mind.life.it, e = l.diary[leafNo], d = e && window.JoyLife.dateOf(e.d);
  $('diary-date').textContent = e ? d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';
  $('diary-text').textContent = e ? e.t : 'nothing here yet. i’ve only just found my pen.';
  $('diary-back').disabled = !leafNo; $('diary-on').disabled = leafNo >= l.diary.length - 1;
  if (e && e.d > l.read) { l.read = e.d; save(); } redecorate();
}
const leafTo = by => { const n = clamp(leafNo + by, 0, Math.max(0, mind.life.it.diary.length - 1)); if (n !== leafNo) { leafNo = n; rustle(.35); diaryPage(); } };
$('diary-back').onclick = () => leafTo(-1); $('diary-on').onclick = () => leafTo(1); $('diary-close').onclick = () => showDiary(false);
$('diary').addEventListener('pointerdown', e => { if (e.target === $('diary')) showDiary(false); });
$('joy-diary').onclick = () => { $('joy').click(); showDiary(true); };
book.addEventListener('click', e => { if (e.target.closest('.diary-mark')) showDiary(true); });
addEventListener('keydown', e => {
  if ($('diary').hidden) return; e.stopImmediatePropagation();
  if (e.key === 'Escape') showDiary(false); else if (e.key === 'ArrowLeft') leafTo(-1); else if (e.key === 'ArrowRight') leafTo(1);
  else if (e.key === 'Tab') { e.preventDefault(); const b = ['diary-back', 'diary-on', 'diary-close'].map($).filter(x => !x.disabled), i = b.indexOf(document.activeElement); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); }
}, true);

/* ---------- what the stickman can see ---------- */
const mind = window.Mind({ doc: () => doc, save });
const joy = window.Joy({ doc: () => doc, mind, save, open: () => spread, flipping: () => !!flip, blob: id => blobs.get(id), changed: () => { stopEditing(); if (!flip) renderSpread(); } });
const world = window.Stickman({
  mind, joy,
  canvas: $('man'), calm, pointer, PW, PH, tap,
  name: () => doc.manName,
  night: () => { const h = new Date().getHours(); return h >= 23 || h < 6; },
  spread: () => flip?.committed ? (flip.goal ? flip.L + 1 : flip.L) : spread,
  flipping: () => !!flip?.committed,
  shaking: () => flip && !flip.committed && !flip.peek && flip.drag ? Math.abs(flip.p - flip.home) : 0,
  /* horizontal range he should stay in: the part of the book on screen */
  view: s => s === 0 ? [PW + 20, 2 * PW - 20] : single ? (side === 'L' ? [20, PW - 20] : [PW + 20, 2 * PW - 20]) : [20, 2 * PW - 20],
  page: i => doc.pages[i], redecorate, reading: () => !$('diary').hidden,
  /* a postcard: a note of his you can move, resize or throw away */
  card(page, kind) {
    const host = page % 2 ? pgL : pgR; if (+host.dataset.idx !== page || flip || page < 2) return null;
    const pg = pageData(page), w = 250, h = 150; let at = null;
    for (let y = 110; y < 640 && !at; y += 30) for (const x of [150, 280, 410]) if (!pg.items.some(i => Math.abs(i.x - x) < (i.w + w) / 2 && Math.abs(i.y - y) < ((i.h || i.w * (i.ar || .3)) + h) / 2) && !pg.ink.some(s => { for (let i = 0; i < s.pts.length; i += 2) if (Math.abs(s.pts[i] - x) < w / 2 && Math.abs(s.pts[i + 1] - y) < h / 2) return true; })) { at = [x, y]; break; }
    if (!at) return null;
    const it = { id: uid(), type: 'note', by: 'man', card: kind, x: at[0], y: at[1], w, rot: +(Math.random() * 8 - 4).toFixed(1), fs: 16, text: window.JoyLife.CARDS[kind][0] + (doc.manName ? `\n– ${doc.manName}` : '') };
    add(it, page); tap(); return it;
  },
  /* a note he writes himself; you can edit, move or remove it like any other */
  letter(page, x, y, w) {
    const host = page % 2 ? pgL : pgR; if (+host.dataset.idx !== page || flip) return null;
    const it = { id: uid(), type: 'note', by: 'man', x, y, w, rot: +(Math.random() * 4 - 2).toFixed(1), fs: 17, text: '' }, el = add(it, page), top = y - 36;
    return {
      grow(ch) { if (!pageData(page).items.includes(it) || editing === it.id) return false; it.text += ch; el.firstChild.textContent = it.text; it.h = el.offsetHeight; it.y = top + it.h / 2; place(el, it); return true; },
      done: save, undo() { const l = pageData(page).items, i = l.indexOf(it); if (i >= 0) l.splice(i, 1); el.remove(); save(); }
    };
  },
  /* he may leave a couple of small doodles per page */
  doodle(page, strokes, meta) {
    const pg = pageData(page), host = page % 2 ? pgL : pgR, svg = host.querySelector('.ink');
    if (!svg || +host.dataset.idx !== page) return null;
    const st = { pen: 'ink', by: 'man', ...meta, pts: strokes }; pg.ink.push(st);
    const path = strokeEl(st); svg.append(path);
    return { grow(x, y) { st.pts.push(+x.toFixed(1), +y.toFixed(1)); path.setAttribute('d', pathOf(st.pts)); }, done: save,
      undo() { const l = doc.pages[page]?.ink, i = l ? l.indexOf(st) : -1; if (i >= 0) l.splice(i, 1); path.remove(); save(); } };
  }
});

/* ---------- go ---------- */
let last = 0;
function frame(t) {
  const total = clamp((t - last) / 1000 || 0, 0, .25); last = t;
  advance(total); requestAnimationFrame(frame);
}
let clock = 0;
function advance(total) {
  /* small fixed-ish steps, so slow frames don't turn into slow motion */
  const n = Math.max(1, Math.ceil(total / .034)), dt = total / n;
  for (let i = 0; i < n; i++) { clock += dt; step(dt, i === n - 1); }
}
function step(dt, paint) {
  stepFlip(dt);
  const target = camTarget();
  positionBook(flip?.L === 0 || calm || penMode ? target : lerp(camX, target, 1 - Math.exp(-dt * 9)));
  world.tick(dt, clock, paint);
}
if (location.hash === '#debug') window.nb = { world, turn, advance, mind, addFiles, doc: () => doc, state: () => [spread, side, flip && [flip.L, +flip.p.toFixed(2), flip.goal, flip.committed, !!flip.peek]] };
addEventListener('resize', layout);
(async () => {
  try {
    db = await openDb();
    const raw = await req(store('kv').get('doc')); if (raw) doc = { ...doc, ...JSON.parse(raw) };
    const used = new Set(Object.values(doc.pages).flatMap(p => p.items.map(i => i.img).filter(Boolean)));
    for (const k of await req(store('img').getAllKeys())) {
      if (used.has(k)) keepImage(k, await req(store('img').get(k)));
      else await req(store('img', 'readwrite').delete(k));
    }
    navigator.storage?.persist?.();
  } catch { db = null; $('save-warning').hidden = false; }
  knownName = doc.manName;
  spread = 0; /* always greet you with the cover */
  layout(); renderSpread(); joy.refresh(); world.start(); redecorate(); joy.panel(); requestAnimationFrame(frame);
  document.fonts?.ready.then(measure);
})();
})();
