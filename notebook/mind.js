/* The stickman's mind: what he remembers, how he feels, and what he makes of what you do.
   All of it is plain rules running on this computer. Nothing you write is sent anywhere.
   It is saved with the notebook, as doc.mind. */
'use strict';
/* ==================== Joy's life ====================
   Days pass here even while the notebook is shut: things grow, get found, get written down.
   Saved with the notebook as doc.mind.life. Days are whole numbers, counted in local time. */
window.JoyLife = (() => {
const INK = '#2a3f9d', RED = '#e4523f', YEL = '#f8e04e', PAPER = '#fdfefc', BLUE = '#8fb4e8', PINK = '#f3b7b0', GREEN = '#9ccf9a', BROWN = '#c99b6d', GREY = '#dfe3ea';
const pick = a => a[Math.floor(Math.random() * a.length)], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const today = (t = Date.now()) => Math.floor((t - new Date(t).getTimezoneOffset() * 6e4) / 864e5);
const dateOf = d => new Date(d * 864e5); /* read it with the UTC getters */
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/* ---------- small drawings: [path, fill, line width, line colour, class], standing on 0,0 ---------- */
const ring = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const ART = {
  pebble: [['M-9 0C-11-6-5-10 1-9 8-9 11-3 9 0Z', GREY], ['M-4-5l4-1', null, 1.2]],
  shell: [['M0 0L-10-8C-9-18 9-18 10-8Z', PINK], ['M0-1L-5-13M0-1V-14M0-1L5-13', null, 1.1]],
  acorn: [['M-6-9C-6-3-2 0 0 1 2 0 6-3 6-9Z', YEL], ['M-8-9C-7-16 7-16 8-9ZM0-14V-18', BROWN]],
  feather: [['M-5 0C-9-11 0-22 8-22 10-13 5-4-5 0Z', BLUE], ['M-7 3L4-16M-1-7h5M-3-3h4', null, 1.1]],
  key: [[ring(0, -15, 5), YEL], ['M0-10V0M0-1H5M0-5H4', null, 2.2]],
  button: [[ring(0, -8, 8), RED], [ring(-2.500, -8, .8) + ring(2.500, -8, .8), PAPER, 1]],
  star: [['M0-19L3-12 10-11 5-6 6 1 0-3-6 1-5-6-10-11-3-12Z', YEL]],
  leaf: [['M-2 0C-11-6-7-17 4-20 10-11 7-3-2 0Z', GREEN], ['M-4 2L3-14', null, 1.1]],
  stamp: [['M-8 0V-18H8V0Z', PAPER], ['M-5-3V-15H5V-3Z', PINK, 1], ['M-4-6q2-3 4 0t4 0', null, 1]],
  marble: [[ring(0, -8, 8), BLUE], ['M-5-10C-2-14 2-4 5-7', null, 1.3, PAPER]],
  ticket: [['M-12-2L-10-13 12-10 10 1Z', YEL], ['M-3-11L-5-1M1-7l6 1M0-4l6 1', null, 1.1]],
  bell: [['M-7-3C-5-6-6-15 0-16 6-15 5-6 7-3Z', YEL], ['M-2-2a2 2 0 0 0 4 0M0-16V-18', null, 1.6]],
  blossom: [['M0 0C1-6-1-11 0-16', null, 1.8], [ring(-4, -19, 3.4) + ring(4, -19, 3.4) + ring(0, -23, 3.4) + ring(0, -15.500, 3.4), RED, 1], [ring(0, -19, 2.4), YEL, 1]],
  diary: [['M-10 0V-22H9V0Z', RED], ['M-6-22V0', null, 1.3], ['M-2-15H5M-2-11H4', null, 1.2, PAPER], ['M3 0V5l2-2 2 2V0', YEL, 1]],
  cup: [['M-8-12L-6 0H5L7-12Z', PAPER], ['M7-10C13-11 13-3 6-3', null, 1.6], ['M-7-9H6', null, 2.4, BROWN], ['M-3-16q-3-3 0-6t0-6M3-16q-3-3 0-6t0-6', null, 1.2, INK, 'steam']],
  plane: [['M-15-2L14-11 3 1Z', PAPER], ['M14-11L-3-1-4 4 0-.500', PAPER]],
  snow1: [['M-19 0C-25-14-14-30 0-30 14-30 25-14 19 0Z', PAPER]],
  snow2: [['M-13-28C-19-40-9-51 0-51 9-51 19-40 13-28 8-24-8-24-13-28Z', PAPER], [ring(0, -36, 1.2) + ring(0, -18, 1.2), INK, .5]],
  snow3: [['M-12-38L-27-47M-24-45l-1-6M12-38L27-49M24-47l5 1', null, 1.800], [ring(0, -59, 10.500), PAPER], [ring(-3.500, -61, 1) + ring(3.500, -61, 1), INK, .5], ['M0-59L11-57 0-56Z', YEL, 1.2], ['M-10-50C-4-46 4-46 10-50L11-46C4-42-4-42-11-46ZM6-45l2 11 5-1-2-11', RED, 1.3]],
  fort1: [['M-66 0C-72-14-60-20-42-18-28-20-26-4-30 0Z', PINK], ['M66 0C72-14 60-20 42-18 28-20 26-4 30 0Z', BLUE]],
  fort2: [['M-62-16C-68-30-54-36-40-34-28-34-26-22-32-17Z', YEL], ['M62-16C68-30 54-36 40-34 28-34 26-22 32-17Z', PINK]],
  fort3: [['M-60-28C-48-58-20-76 0-78 20-76 48-58 60-28 44-34 38-34 28-38 14-50-14-50-28-38-38-34-44-34-60-28Z', RED], ['M-38-46l5 7M-18-60l4 9M4-66l1 10M22-58l-3 8M40-46l-5 7', null, 1.600, PAPER], ['M0-78V-94', null, 1.800], ['M0-94L15-89 0-84Z', YEL, 1.300]],
  cushion: [['M-21-1C-26-5-24-10-19-11-8-13 8-13 19-11 24-10 26-5 21-1 9 1-9 1-21-1Z', PINK], ['M-3-6l6 1M0-9v6', null, 1.2]],
  pot: [['M-9-14H9L6 0H-6Z', RED]],
  mushroom: [['M-3 0C-2-4-3-7-3-9H3C3-7 2-4 3 0Z', PAPER, 1.3], ['M-9-8C-8-17 8-17 9-8Z', RED, 1.4], [ring(-3, -12, 1.2) + ring(3, -11, 1.300), PAPER, .1]],
  fence: [['M0 0V-16l3-4 3 4V0ZM14 0V-16l3-4 3 4V0ZM28 0V-16l3-4 3 4V0Z', PAPER, 1.3], ['M-4-12H38M-4-5H38', null, 1.300]],
  birdhouse: [['M0 0V-50', null, 2.4], ['M-11-48V-66L0-77 11-66V-48Z', YEL], [ring(0, -62, 3.4), INK, 1], ['M-14-64L0-79 14-64', null, 2.2]],
  xmas: [['M-10 0V-13H10V0Z', RED], ['M0-13V-20', null, 4, BROWN], ['M-40-20C-26-30-20-40-15-50H15C20-40 26-30 40-20 20-14-20-14-40-20Z', GREEN], ['M-31-48C-20-56-15-66-11-76H11C15-66 20-56 31-48 14-42-14-42-31-48Z', GREEN], ['M-21-74C-13-82-6-94 0-106 6-94 13-82 21-74 10-69-10-69-21-74Z', GREEN],
    ['M-30-25C-10-20 12-30 26-32M-22-52C-6-46 8-56 20-58M-13-78C-4-74 6-82 11-86', null, 1.2, PAPER],
    ...[[-22, -26, RED], [-4, -25, YEL], [15, -30, BLUE], [-13, -51, BLUE], [5, -53, RED], [18, -48, YEL], [-6, -78, YEL], [7, -82, PINK]].map(([x, y, c], i) => [ring(x, y, 3), c, 1, INK, 'bulb b' + i % 4]), ['M0-118L3-111 10-110 5-105 6-98 0-102-6-98-5-105-10-110-3-111Z', YEL, 1.300, INK, 'bulb b1']],
  gift: [['M-10 0V-14H10V0Z', BLUE], ['M0 0V-14M-10-8H10M0-14C-9-23-9-12 0-14 9-23 9-12 0-14', null, 1.300, RED]],
  cake: [['M-20 0V-16H20V0Z', PINK], ['M-20-11q5 6 10 0t10 0 10 0 10 0V-16H-20Z', PAPER, 1.300], ['M-26 1H26', null, 2.200]],
  crown: [[ring(0, -20, 19) + ring(-15, -8, 13) + ring(15, -8, 13), GREEN, .1], ['M-28-6C-31-22-20-30-14-32-8-44 12-42 16-31 30-26 31-10 25-3 14 4-16 5-28-6Z', GREEN], ['M-12-14q4 4 8 0M4-24q4 4 8 0', null, 1.100]]
};
const LOOT = ['pebble', 'shell', 'acorn', 'feather', 'key', 'button', 'star', 'leaf', 'stamp', 'marble', 'ticket', 'bell', 'blossom'];
const NAMES = { pebble: 'a good pebble', shell: 'a shell with the sea still in it', acorn: 'an acorn', feather: 'a blue feather', key: 'a key to something', button: 'a red button', star: 'a star, slightly used', leaf: 'a very green leaf', stamp: 'a stamp', marble: 'a marble', ticket: 'a ticket to somewhere', bell: 'a tiny bell', blossom: 'a flower, for you' };
const KINDS = ['tulip', 'daisy', 'poppy', 'bluebell', 'sunflower'], FLOOR = 728, PW = 560;
/* a plant is only its age: sprout, leaves, bud, flower */
function plant(k, age, seed) {
  const tall = (k === 'sunflower' ? 62 : 32) + seed % 14, h = Math.max(9, tall * Math.min(1, (age + 1) / 7)), l = seed % 9 - 4, t = `translate(${l} ${-h})`, out = [[`M0 0Q${-l} ${-h / 2} ${l} ${-h}`, null, 1.9]];
  if (age < 1) return [...out, [`M${l} ${-h}q-7-5-9 1 5 4 9-1q7-6 9 0-5 5-9 0Z`, GREEN, 1.2]];
  out.push([`M${-l * .4} ${-h * .3}c-9-9-14-3-13-1 4 4 9 4 13 1Z`, GREEN, 1.2]); if (age > 1) out.push([`M${-l * .3} ${-h * .5}c9-9 14-3 13-1-4 4-9 4-13 1Z`, GREEN, 1.2]);
  const at = (d, f, w = 1.3) => out.push([d, f, w, INK, '', t]), col = { tulip: pick2(seed, [RED, PINK, YEL]), daisy: PAPER, poppy: RED, bluebell: BLUE, sunflower: YEL }[k];
  if (age < 3) return out; if (age < 5) { at('M-3 1C-5-5-1-9 0-10 1-9 5-5 3 1Z', col); return out; }
  if (k === 'tulip') at('M-7-1C-9-8-8-13-7-15L-3-10 0-16 3-10 7-15C8-13 9-8 7-1 3 2-3 2-7-1Z', col);
  else if (k === 'bluebell') { at('M-6 3C-7-6-4-9 0-9 4-9 7-6 6 3L3 0 0 3-3 0Z', col); at('M-13 14c-1-7 2-9 5-8 4 0 5 4 4 9l-3-2-3 3Z', col); }
  else { const n = k === 'poppy' ? 5 : 8, r = k === 'sunflower' ? 9 : 6, q = k === 'poppy' ? 4.4 : 3.1; for (let i = 0; i < n; i++) at(ring(+(Math.cos(i / n * 6.283) * r).toFixed(1), +(Math.sin(i / n * 6.283) * r).toFixed(1), q), col, 1.1); at(ring(0, 0, k === 'sunflower' ? 5.5 : 3.400), k === 'sunflower' ? BROWN : YEL, 1.200); }
  return out;
}
const pick2 = (seed, a) => a[seed % a.length];
const svg = (shapes, x, y, s = 1) => `<g transform="translate(${+x.toFixed(1)} ${+y.toFixed(1)}) scale(${s})">` + shapes.map(([d, f, w = 1.6, c = INK, cls = '', t]) => `<path d="${d}" fill="${f || 'none'}" stroke="${c}" stroke-width="${w}"${cls && ` class="${cls}"`}${t ? ` transform="${t}"` : ''}/>`).join('') + '</g>';

/* ---------- diary ---------- */
const LINES = {
  born: ['today somebody drew me. i have two legs and a whole book. good start.'],
  birthday: ['it’s my birthday. there was cake. i made a wish and i’m not telling.'],
  meteor: ['the sky fell down tonight, but nicely. i wished on the third one.'], lantern: ['a lantern floated past. i waved. it didn’t mind.'], card: ['sent a postcard. delivered it myself, to be safe.'],
  tree: ['there’s a tree in my room. i didn’t plant it. nobody will explain.'],
  corner: ['i’ve decided this is my corner. i put a cushion on it, so it’s official.'], habit: { dance: 'i dance most days now. it seems to be who i am.', skip: 'i skip rope most days now. nobody told me to.', read: 'i read most days now. i’m becoming mysterious.', pushups: 'i do push-ups most days now. my arms are still lines.', bubbles: 'i blow bubbles most days now. it’s a job, sort of.', fish: 'i fish most days now. mostly for the sitting.', cartwheel: 'i do cartwheels most days now. the floor and i are close.', skate: 'i skate most days now. the pencil is nearly used to me.', garden: 'i check the garden every morning now. they expect me.' },
  achieved: { flip: 'i did the backflip. THE BACKFLIP. nobody clapped so i clapped.', juggle: 'juggled three things and dropped none. i’ve retired undefeated.', wings: 'the wings worked for almost two seconds. that’s flying. i looked it up.', skate: 'landed the pencil trick at last. i’d like it called the joy.' },
  failed: { flip: ['tried a backflip. did a back.', 'backflip news: still a backflop.'], juggle: ['juggled. the balls had other plans.', 'three balls, two hands, one head. ow.'], wings: ['built wings. the floor was closer than i remembered.', 'the wings need work. so does the landing.'], skate: ['the pencil went left. i did not.', 'fell off a pencil today. don’t ask.'] },
  chase: ['a butterfly chased me. i know how that sounds.', 'ran from a butterfly again. we’re not discussing it.'],
  snow: ['made a snowman. he’s a good listener.', 'built somebody out of snow. he has my nose. i don’t have a nose.'],
  fort: ['built a fort under your picture. password: pillow.', 'lived in a fort today. rent was one pillow.'],
  lights: ['hung lights between your pictures. now it’s always a bit evening there.'], sunset: ['watched the sun go down from the corner. good seats.'],
  found: { default: ['went over the edge of the page and came back with # . keeping it.', 'found # . put it on the shelf. it looks right there.', 'traded a hum for # . fair, i think.'] },
  planted: ['planted something. i won’t say what, because i don’t know.', 'put a seed in the ground and told it to take its time.'], bloom: ['something flowered today. i was standing right there.'], watered: ['watered the garden. one of them leaned on me.'],
  wip: ['started a drawing. got to the hard part. having a rest from it.'], finished: ['finished the drawing i left. it was waiting exactly where i put it.'],
  plane: ['made a plane out of a corner. it flew better than i do.'], coffee: ['made you coffee. it’s small but it’s hot.'], course: ['ran along your handwriting. the tall letters are the tricky ones.'], skate: ['rode a pencil across two whole pages.'],
  fishing: ['went fishing off the bottom of the page. it’s deep down there.'], photo: ['you gave me a new picture to look at. i looked at it a lot.'], wrote: ['you wrote today. i sat next to it and kept quiet.'], drew: ['you drew something. i watched the whole line appear.'], thrown: ['i was thrown. good height.'], dizzy: ['got shaken about. for a while there were two of everything.'], rain: ['it rained in the book today. i stood under the umbrella and listened.', 'rain again, all over the pages. nothing got wet except me.'],
  alone: ['nobody opened the book today. i practised being surprised.', 'quiet day. walked to page nine and back.', 'it’s dark when the book is shut. i’ve named the dark. it’s called gerald.', 'counted the dots on the page. lost count at the good bit.', 'had a long talk with my shadow. we disagree about lunch.', 'took a nap. then another one, to compare.', 'heard a page move. it was me.', 'tidied the shelf. put it all back how it was.', 'thought about soup.', 'invented a dance. forgot the middle.', 'sat in the garden. nothing happened, slowly.', 'learned to whistle. the plants asked me to stop.', 'read my own book again. the ending is still good.', 'wondered what you were doing. guessed: something with a door.', 'the wind got in between the pages. i held on to the tape.', 'today i was brave about a small thing.', 'stood on my head until the page looked new.', 'wrote a song about corners. it has four verses.', 'practised waving, for when you’re back.', 'dreamt i had elbows. woke up. had elbows.', 'saved you the good spot. it’s still saved.', 'measured the room. it’s eleven of me long.', 'argued with a paper clip. it was stubborn.', 'made a list of everything i own. it was a nice short read.']
};
const ORDER = ['born', 'birthday', 'meteor', 'lantern', 'card', 'tree', 'achieved', 'corner', 'habit', 'finished', 'chase', 'snow', 'fort', 'lights', 'failed', 'found', 'bloom', 'wip', 'sunset', 'plane', 'planted', 'skate', 'course', 'dizzy', 'coffee', 'rain', 'fishing', 'photo', 'wrote', 'drew', 'thrown', 'watered'];

const CARDS = { sea: ['the sea is bigger than the drawing of it. i got my foot wet.', 'M-34 6q8-7 17 0t17 0 17 0 17 0M-34 14q8-7 17 0t17 0 17 0 17 0M-6 0V-24L12-4H-14L-9 3H6L12-4'], mountain: ['climbed a mountain. it was a letter M. the view was very good.', 'M-36 16L-14-16-2 0 12-22 36 16ZM5-11l7 5 6-3'], moon: ['the moon is nice. no corners though. home soon.', 'M10-20A20 20 0 1 0 18 10 17 17 0 0 1 10-20ZM-28-14v6M-31-11h6M28-6v6M25-3h6'], city: ['went to the city. everyone is very tall there. bought nothing.', 'M-34 16V-6H-20V16M-20 0V-22H-4V16M-4 4V-12H12V16M12 16V-18L22-24 32-18V16M-38 16H38'], forest: ['got lost in a forest. it was nice, so i stayed lost till lunch.', 'M-26 16V8L-36 8-26-14-16 8H-26M0 16V6L-12 6 0-22 12 6H0M26 16V8L16 8 26-14 36 8H26'], desert: ['the desert is just a page nobody has written on yet.', 'M-38 14Q-18-2 2 12 20 0 38 14M-2 10V-14M-2-2H-12V-10M-2-6H8V-14M26-16a5 5 0 1 0 .1 0'] };

/* ---------- the life itself ---------- */
const FRESH = () => ({ day: today(), since: today(), plants: [], things: [], diary: [], read: 0, log: [], spots: {}, corner: null, did: {}, habit: '', goal: null, tried: {}, wip: null, lights: [], fort: null, snow: null, plane: null, cup: null, seen: {} });

return Object.assign(({ me, save }) => {
  const L = () => {
    const m = me(); if (m.life) return m.life;
    const l = m.life = FRESH(); l.since = Math.min(today(), today(m.met || Date.now())); l.day = today();
    l.things.push({ k: 'pebble', d: l.since }); l.plants.push({ p: 1, x: 194, k: pick(KINDS), b: l.since, w: l.since });
    l.log.push({ k: 'born' }); save(); return l;
  };
  const age = () => today() - L().since, month = () => new Date().getMonth(), hour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  function log(k, v) { const l = L(); if (!l.log.some(e => e.k === k && e.v === v)) { l.log.push(v === undefined ? { k } : { k, v }); if (l.log.length > 40) l.log.splice(ORDER.length, 1); } save(); }
  function line({ k, v }, used) {
    let a = LINES[k]; if (!a) return ''; if (!Array.isArray(a)) a = a[v] || a.default; if (!a) return ''; if (!Array.isArray(a)) return a;
    const fresh = a.filter(t => !used.some(u => u.includes(t.slice(0, 18)))); return pick(fresh.length ? fresh : a).replace('# ', (NAMES[v] || 'something')).replace('#', NAMES[v] || 'something');
  }
  /* one entry a day, made of what really happened */
  function write(d = today()) {
    const l = L(), old = l.diary.find(e => e.d === d), seen = l.log.filter(e => !old?.k?.includes(e.k + (e.v || '')));
    // Let the first diary page remember the drawing, even on a holiday.
    const rank = k => !l.diary.length && k === 'drew' ? .5 : ORDER.indexOf(k);
    seen.sort((a, b) => rank(a.k) - rank(b.k)); const room = 3 - (old?.k?.length || 0), use = seen.slice(0, Math.max(0, Math.min(old ? 1 : 2, room))); if (!use.length) return false;
    const used = l.diary.slice(-25).map(e => e.t), t = use.map(e => line(e, used)).filter(Boolean).join(' '), k = use.map(e => e.k + (e.v || '')); if (!t) return false;
    if (old) { old.t += ' ' + t; old.k = [...(old.k || []), ...k]; l.read = Math.min(l.read, d - 1); } else l.diary.push({ d, t, k });
    if (l.diary.length > 400) l.diary.shift(); save(); return true;
  }
  const slots = [194, 228, 262, 296, 330, 364, 398];
  function sow(d) { const l = L(), s = slots.filter(x => !l.plants.some(p => p.p === 1 && p.x === x)); if (!s.length) return false; l.plants.push({ p: 1, x: pick(s), k: pick(KINDS), b: d, w: d }); return true; }
  function find(d) { const l = L(), last = l.things.slice(-7).map(t => t.k), k = pick(LOOT.filter(k => !last.includes(k))); l.things.push({ k, d }); if (l.things.length > 60) l.things.shift(); return k; }
  /* everything that happened since the last time anybody looked */
  function wake() {
    const l = L(), d = today(); if (d < l.day) { l.day = d; return 0; } if (d === l.day) return 0;
    const gap = d - l.day; if (l.log.length) write(l.day);
    for (let k = Math.max(l.day + 1, d - 21); k < d; k++) {
      l.log = []; const r = Math.random(); if (r > .72) continue; /* some days nothing is worth writing */
      if (r < .16) l.log.push({ k: 'found', v: find(k) }); else if (r < .3 && sow(k)) l.log.push({ k: 'planted' });
      if (l.log.length) write(k); else { const used = l.diary.slice(-24).map(e => e.t), a = LINES.alone.filter(t => !used.includes(t)); l.diary.push({ d: k, t: pick(a.length ? a : LINES.alone), k: ['alone'] }); }
    }
    l.log = []; l.day = d; for (const p of l.plants) { if (p.p === 1) p.w = d - 1; if (d - p.b >= 5 && d - gap - p.b < 5 && !l.log.length) l.log.push({ k: 'bloom' }); }
    if (l.fort && d - l.fort.d > 4) l.fort = null; if (l.plane && d - l.plane.d > 2) l.plane = null; if (l.snow && (d - l.snow.d > 9 || ![11, 0, 1].includes(month()))) l.snow = null;
    l.lights = l.lights.filter(o => d - o.d < 45); l.cup = null; delete l.rain;
    const best = Object.entries(l.spots).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] > 180 && d - l.since >= 2) { const s = parseInt(best[0]), side = best[0].slice(-1); if (!l.corner || (l.corner.s !== s || l.corner.side !== side) && d - l.corner.d > 30) { l.corner = { s, side, d }; l.log.push({ k: 'corner' }); } }
    for (const k in l.spots) l.spots[k] *= .97;
    const top = Object.entries(l.did).filter(([k]) => LINES.habit[k]).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 6 && d - l.since >= 3 && top[0] !== l.habit) { l.habit = top[0]; l.log.push({ k: 'habit', v: top[0] }); }
    if (isXmas() && !l.seen['tree' + dateOf(d).getUTCFullYear()] ) tree();
    save(); return gap;
  }
  const isXmas = () => { const m = month(), n = new Date().getDate(); return m === 11 && n >= 24 || m === 0 && n <= 7; };
  function tree() { const l = L(), D = new Date(), y = D.getFullYear() - (D.getMonth() === 0 ? 1 : 0); if (!l.seen['tree' + y]) { l.seen['tree' + y] = 1; log('tree'); return true; } return false; }
  /* surprises: decided by the date, so opening the book again and again doesn't bring them sooner */
  const rare = (k, oneIn) => { const l = L(), d = today(); return age() >= 3 && l.seen[k] !== d && hash(k + d + ':' + l.since + me().met) % oneIn === 0; };
  const sawRare = k => { L().seen[k] = today(); save(); };
  /* rain: about one stretch of 45 minutes in six has a shower of 12 to 32 minutes in it, decided by the clock, nothing to do with real weather.
     Gives how hard it is raining, 0 to 1, easing in and out over a minute and a half */
  const raining = () => { const m = Date.now() / 6e4, n = Math.floor(m / 45), h = hash('rain' + n + ':' + L().since + me().met); if (h % 6) return 0; const from = 2 + (h >>> 8) % 9, long = 12 + (h >>> 16) % 21, t = m - n * 45 - from; return clamp(Math.min(t, long - t) / 1.5, 0, 1); };
  const birthday = () => { const b = dateOf(L().since), n = dateOf(today()), y = n.getUTCFullYear() - b.getUTCFullYear(); return y > 0 && b.getUTCMonth() === n.getUTCMonth() && b.getUTCDate() === n.getUTCDate() ? y : 0; };
  /* roughly when the sun sets, north of the equator, without knowing where you are */
  const sunset = () => { const D = new Date(), n = (D - new Date(D.getFullYear(), 0, 1)) / 864e5; return abs(hour() - (18.4 - 2.2 * Math.cos((n + 10) / 365 * 6.283))) < .8; };
  const abs = Math.abs;

  /* ---------- what a page shows of all this ---------- */
  const string = (a, b) => { const x1 = a.x < b.x ? a.x + a.w / 2 - 6 : a.x - a.w / 2 + 6, x2 = a.x < b.x ? b.x - b.w / 2 + 6 : b.x + b.w / 2 - 6, h = i => (i.h || i.w * i.ar) / 2, y1 = a.y - h(a) + 14, y2 = b.y - h(b) + 14; return { x1, y1, x2, y2, sag: 24 + abs(x2 - x1) * .13 }; };
  const along = (q, t) => [q.x1 + (q.x2 - q.x1) * t, q.y1 + (q.y2 - q.y1) * t + q.sag * 4 * t * (1 - t)];
  function scene(idx, page) {
    const l = L(), d = today(), s = Math.ceil(idx / 2), off = idx % 2 ? 0 : PW, side = idx % 2 ? 'L' : 'R', out = [], put = (k, x, y = FLOOR, z = 1) => out.push(svg(ART[k], x, y, z)); if (idx < 1) return '';
    if (idx === 1) {
      const a = age(), rows = [l.things.slice(-7), l.things.slice(-14, -7)].filter(r => r.length);
      rows.forEach((r, i) => { const y = 612 - i * 52; out.push(svg([['M0 0H254M22 0l0 9M232 0l0 9', null, 2.4]], 153, y)); r.forEach((t, j) => ART[t.k] && put(t.k, 206 + j * 30, y - 1.5)); });
      if (a >= 14) { put('mushroom', 176); put('mushroom', 420, FLOOR, .75); } if (a >= 30) for (let i = 0; i < 6; i++) put('fence', 172 + i * 42, FLOOR + 1, .9);
      if (a >= 45) { const z = clamp((a - 45) / 195, 0, 1), h = 22 + z * 58; out.push(svg([[`M0 0C2 ${-h / 2} -2 ${-h * .7} 0 ${-h}`, null, 2.4 + z * 4, BROWN]], 108, FLOOR)); put('crown', 108, FLOOR - h + 6, .34 + z * .5); }
      if (a >= 90) put('birdhouse', 448, FLOOR, .8);
      if (isXmas()) { put('xmas', 498); put('gift', 452, FLOOR, a >= 90 ? .01 : 1); }
    }
    if (l.corner && l.corner.s === s && l.corner.side === side) put('cushion', idx % 2 ? 44 : PW - 44);
    l.plants.forEach(p => { if (p.p === idx) out.push(svg(plant(p.k, d - p.b, hash(p.k + p.x + p.b)), p.x, FLOOR)); });
    if (l.fort) { const it = page(idx)?.items.find(i => i.id === l.fort.id); if (it) for (const k of ['fort3', 'fort1', 'fort2']) put(k, clamp(it.x, 84, PW - 84)); }
    if (l.snow?.p === idx) { const z = clamp(1 - (d - l.snow.d) * .075, .3, 1); for (const k of ['snow1', 'snow2', 'snow3']) put(k, l.snow.x, FLOOR, z); }
    if (l.plane?.p === idx) put('plane', l.plane.x, FLOOR - 3); if (l.cup?.p === idx && l.cup.d === d) put('cup', l.cup.x);
    const all = {}; for (const i of [2 * s - 1, 2 * s]) for (const it of page(i)?.items || []) if (it.type === 'photo') all[it.id] = { ...it, x: it.x + (i % 2 ? 0 : PW) };
    for (const o of l.lights) {
      const a = all[o.a], b = all[o.b]; if (!a || !b) continue; const q = string(a, b), n = Math.max(4, Math.round(Math.hypot(q.x2 - q.x1, q.y2 - q.y1) / 26));
      out.push(`<path d="M${(q.x1 - off).toFixed(1)} ${q.y1.toFixed(1)}Q${((q.x1 + q.x2) / 2 - off).toFixed(1)} ${((q.y1 + q.y2) / 2 + q.sag * 2).toFixed(1)} ${(q.x2 - off).toFixed(1)} ${q.y2.toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1.4"/>`);
      for (let i = 1; i < n; i++) { const [x, y] = along(q, i / n); out.push(svg([[ring(0, 5, 9), YEL, 0, 'none', 'glow b' + i % 4], [ring(0, 5, 3.8), [YEL, RED, BLUE, PINK][i % 4], 1.1, INK, 'bulb b' + i % 4]], x - off, y)); }
    }
    return out.join('');
  }
  /* lines the AI mind can know him by: only about himself, never what you wrote */
  function about() {
    const l = L(), out = [], n = k => `${k} day${k === 1 ? '' : 's'}`, p = l.plants.filter(p => p.p === 1).sort((a, b) => a.b - b.b)[0];
    if (p) out.push(`you planted a ${p.k} in your room ${today() - p.b ? n(today() - p.b) + ' ago' : 'today'}`);
    out.push(`on your shelf you keep ${l.things.slice(-3).map(t => NAMES[t.k]).join(', ')}`);
    if (l.goal) out.push(`you are trying to learn ${{ flip: 'a backflip', juggle: 'juggling', wings: 'to fly with paper wings' }[l.goal]}, ${l.tried[l.goal] || 0} failures so far`);
    if (l.wip) out.push('you left a drawing unfinished and mean to go back to it'); if (l.corner) out.push('you have a favourite corner with a cushion on it');
    return out;
  }
  return { get it() { return L(); }, wake, log, write, find, sow, scene, about, age, hour, rare, sawRare, birthday, sunset, tree, isXmas, string, along, today, winter: () => [11, 0, 1].includes(month()), late: () => hour() >= 22 || hour() < 6, raining,
    did(k) { const l = L(); l.did[k] = (l.did[k] || 0) + 1; }, unread: () => L().diary.some(e => e.d > L().read) };
}, {
  ART, CARDS, KINDS, NAMES, plant, dateOf, hash,
  /* a life read from a backup file, rebuilt from known fields only */
  clean(o, ids) {
    if (!o || typeof o !== 'object') return undefined;
    const l = FRESH(), T = today(), int = (v, a, b, d) => Number.isFinite(v) ? Math.round(clamp(v, a, b)) : d, day = v => int(v, 0, T, T), list = (v, n) => (Array.isArray(v) ? v : []).filter(e => e && typeof e === 'object').slice(-n), word = v => typeof v === 'string' && /^[a-zA-Z]{1,12}$/.test(v) ? v : '';
    const own = (t, k) => typeof k === 'string' && Object.hasOwn(t, k), pg = v => int(v, 1, 200, 1), tally = v => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, n]) => /^\w{1,14}$/.test(k) && Number.isFinite(n)).slice(0, 400));
    l.day = day(o.day); l.since = day(o.since); l.read = int(o.read, 0, T, 0);
    l.plants = list(o.plants, 120).filter(p => KINDS.includes(p.k)).map(p => ({ p: pg(p.p), x: int(p.x, 10, 550, 280), k: p.k, b: day(p.b), w: day(p.w) }));
    l.things = list(o.things, 60).filter(t => LOOT.includes(t.k)).map(t => ({ k: t.k, d: day(t.d) }));
    l.diary = list(o.diary, 400).filter(e => typeof e.t === 'string').map(e => ({ d: day(e.d), t: e.t.slice(0, 600), k: (Array.isArray(e.k) ? e.k : []).map(word).filter(Boolean).slice(0, 6) }));
    l.log = list(o.log, 40).filter(e => own(LINES, e.k)).map(e => word(e.v) ? { k: e.k, v: e.v } : { k: e.k }); l.spots = tally(o.spots); l.did = tally(o.did); l.tried = tally(o.tried); l.seen = tally(o.seen); l.habit = own(LINES.habit, o.habit) ? o.habit : ''; l.goal = ['flip', 'juggle', 'wings'].includes(o.goal) ? o.goal : null;
    if (o.corner) l.corner = { s: int(o.corner.s, 1, 100, 1), side: o.corner.side === 'L' ? 'L' : 'R', d: day(o.corner.d) };
    if (o.wip && word(o.wip.k)) l.wip = { p: pg(o.wip.p), k: o.wip.k, x: int(o.wip.x, 0, 560, 280), y: int(o.wip.y, 0, 760, 600), n: int(o.wip.n, 1, 20, 1), d: day(o.wip.d) };
    l.lights = list(o.lights, 20).filter(e => ids.has(e.a) && ids.has(e.b)).map(e => ({ a: ids.get(e.a), b: ids.get(e.b), d: day(e.d) })); if (o.fort && ids.has(o.fort.id)) l.fort = { id: ids.get(o.fort.id), d: day(o.fort.d) };
    for (const k of ['snow', 'plane', 'cup']) if (o[k] && typeof o[k] === 'object') l[k] = { p: pg(o[k].p), x: int(o[k].x, 10, 550, 280), d: day(o[k].d) };
    return l;
  }
});
})();

/* ==================== his moods, memory and words ==================== */
window.Mind = ({ doc, save }) => {
const pick = a => a[Math.floor(Math.random() * a.length)], clamp = v => Math.max(0, Math.min(1, v));
const FRESH = () => ({ met: Date.now(), last: 0, visits: 0, photos: 0, notes: 0, drawings: 0, pokes: 0, throws: 0, walked: 0, energy: .8, mood: .7, lonely: .2, fav: '', heard: {} });
const me = () => { const d = doc(); if (!d.mind) d.mind = FRESH(); return d.mind; };

/* Things he understands, in English, Russian and Kazakh. `w` are whole words, `s` are word beginnings. */
const THEMES = {
  sad: { w: 'sad cry lonely anxious anxiety stress stressed scared afraid hurt', s: 'груст одинок страшно тревож плач мұң жалғыз', say: ['i’m right here', 'come sit with me', 'that sounds heavy'], do: 'keepCompany', draw: 'heart' },
  happy: { w: 'happy yay proud won excited amazing grateful', s: 'счаст ура горжусь бақыт қуан', say: ['yes!!', 'happy for you', 'let’s celebrate'], do: 'cartwheel', draw: 'smile' },
  love: { w: 'love loved heart', s: 'любл любов махаббат сүй', say: ['aw', 'my heart', 'i felt that'], draw: 'heart' },
  sea: { w: 'ocean sea beach surf surfing waves island', s: 'море моря океан пляж теңіз', say: ['i can smell the salt', 'i’d fish there', 'can we go?'], draw: 'wave' },
  travel: { w: 'travel trip fly flight airplane japan tokyo paris italy korea visit', s: 'путешеств поезд поехать саяхат', say: ['take me with you', 'i’ll pack my umbrella', 'window seat, please'], draw: 'plane' },
  home: { w: 'home house apartment room', s: 'дом квартир үй', say: ['with a big window', 'mine is this page'], draw: 'house' },
  money: { w: 'money rich million salary invest income', s: 'деньг денег миллион зарплат ақша', say: ['i have zero coins', 'buy me a hat?'], do: 'dance' },
  study: { w: 'study exam learn read book books university class', s: 'учит учеб экзамен книг оқу кітап', say: ['i’ll study too', 'quiet, we’re learning'], do: 'read' },
  work: { w: 'work job career startup launch build ship project', s: 'работ стартап проект жұмыс', say: ['one small step today', 'you’ve got this', 'i’ll supervise'], do: 'pushups' },
  food: { w: 'food eat coffee tea cake pizza cook breakfast dinner matcha', s: 'кофе чай торт еда готов тамақ шай', say: ['save me a bite', 'i’m hungry now'], draw: 'cup' },
  music: { w: 'music sing song dance dancing guitar piano concert', s: 'музык песн танц ән би', say: ['i know this one', 'turn it up'], do: 'dance' },
  rest: { w: 'sleep tired rest nap relax', s: 'спать устал отдых ұйқы шарша демал', say: ['yes. rest.', 'lie down with me'], do: 'nap', draw: 'moon' },
  animal: { w: 'cat cats dog dogs kitten puppy pet', s: 'кошк котик котён собак мысық күшік', say: ['can we keep it?', 'i’d share my page'], draw: 'cat' },
  sport: { w: 'run running gym fit fitness swim marathon yoga workout', s: 'спорт бег трениров жүгір', say: ['race you', 'watch my form'], do: 'pushups' },
  nature: { w: 'sun sunny flower flowers garden tree forest spring mountain mountains', s: 'солн цвет сад лес гор гүл тау күн', say: ['i’ll plant something', 'fresh air…'], do: 'garden', draw: 'flower' },
  sky: { w: 'star stars moon space night sky', s: 'звёзд звезд луна космос жұлдыз аспан', say: ['make a wish', 'so many dots up there'], draw: 'star' },
  dream: { w: 'dream dreams goal goals future someday wish become 2027', s: 'мечт цель цели арман болашақ', say: ['i’ll hold you to it', 'i can see it', 'write the date'], draw: 'star' }
};
const words = t => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
for (const t of Object.values(THEMES)) { t.w = new Set(t.w.split(' ')); t.s = t.s.split(' '); }
/* short stems have to match the whole word, so «би» doesn't fire inside «бизнес» */
const matches = (t, w) => t.w.has(w) || t.s.some(s => s.length < 4 ? w === s : w.startsWith(s));
function understand(text) {
  const W = words(text), name = doc().manName.trim().toLowerCase();
  if (name && W.includes(name)) return { key: 'me', say: ['that’s me!', 'you wrote my name', 'i’m famous'], do: 'wave' };
  for (const key in THEMES) if (W.some(w => matches(THEMES[key], w))) return { key, ...THEMES[key] };
  return null;
}

const life = window.JoyLife({ me, save });
const recent = []; /* so he doesn't repeat himself */
function fresh(lines) { const l = lines.filter(x => x && !recent.includes(x)), x = pick(l.length ? l : lines.filter(Boolean)); recent.push(x); if (recent.length > 14) recent.shift(); return x; }
const quote = t => { t = t.trim().replace(/\s+/g, ' '); return `“${t.length > 26 ? t.slice(0, 25).trim() + '…' : t}”`; };
const days = ms => Math.floor(ms / 864e5), n = (k, one, many = one + 's') => `${k} ${k === 1 ? one : many}`;

return {
  get me() { return me(); }, life, understand, quote, fresh,
  feel(o) { const m = me(); for (const k in o) m[k] = clamp(m[k] + o[k]); },
  count(k, by = 1) { me()[k] += by; const e = { photos: 'photo', notes: 'wrote', drawings: 'drew', throws: 'thrown' }[k]; if (e) life.log(e); save(); },
  hear(key) { const h = me().heard; h[key] = (h[key] || 0) + 1; save(); },
  /* a doodle about something you've written before, or null */
  inspiration() { const k = Object.keys(me().heard).filter(k => THEMES[k]?.draw); return k.length && Math.random() < .65 ? THEMES[pick(k)].draw : null; },
  /* feelings drift by themselves */
  drift(dt, napping) {
    const m = me(); m.energy = clamp(m.energy + dt * (napping ? .035 : -.0011)); m.lonely = clamp(m.lonely + dt * .0016); m.mood = clamp(m.mood + (.65 - m.mood) * dt * .004);
  },
  hello() {
    const m = me(), d = doc(), gap = m.last ? Date.now() - m.last : 0, first = !m.visits, you = d.owner.trim().split(/\s+/)[0]; m.visits++; m.lonely = clamp(m.lonely + gap / 864e5 * .3); if (gap > 36e5) m.energy = clamp(m.energy + .5); save();
    const news = life.wake(); life.isXmas() && life.tree();
    if (first) return d.manName ? `hi, i’m ${d.manName}` : 'hi, i’m Joy';
    if (life.birthday()) return 'guess what day it is';
    if (news >= 1 && Math.random() < .6) return fresh(['i have news', 'things happened', 'come and see my room', 'it’s all in the diary', 'i’ve been busy']);
    if (days(gap) >= 2) return `${n(days(gap), 'day')}! i counted`;
    if (gap > 6 * 36e5) return pick(['you came back!', you ? `hi ${you}!` : 'hi!', 'i kept your place']);
    return pick(['oh, you again', 'open it, open it', you ? `hey ${you}` : 'hey']);
  },
  back: s => s > 1800 ? fresh(['you were gone a while', 'i did some thinking', 'missed you']) : fresh(['you’re back!', 'there you are', 'where did you go?']),
  photo(tone) { return fresh([...({ blue: ['so blue', 'feels like cold water'], green: ['so green', 'smells like grass'], warm: ['it feels warm', 'golden'], red: ['bold!', 'so red'], pink: ['soft', 'so pink'], dark: ['ooh, mysterious', 'it’s dark in there'], light: ['so bright', 'airy'], grey: ['quiet picture', 'like an old film'] }[tone] || []), 'i like this one', 'who took this?', 'i could live here']); },
  /* small true or silly thoughts */
  thought({ empty, idle, notes }) {
    const m = me(), h = new Date().getHours(), age = days(Date.now() - m.met), top = Object.keys(m.heard).sort((a, b) => m.heard[b] - m.heard[a])[0];
    if (idle > 150 && Math.random() < .5) return fresh(['are you still there?', 'i’ll wait', 'take your time', 'staring contest?']);
    if (m.energy < .25) return fresh(['so sleepy', 'my line is heavy', 'yawn']);
    return fresh([
      'what’s outside the paper?', 'do i have a back?', 'i heard the next page move', 'my legs are just two lines', 'is the ink still wet?', 'i think, a little',
      empty && 'this page is very empty', empty && 'draw me something?', h < 6 && 'it’s so late', h >= 5 && h < 11 && 'good morning', h >= 21 && 'long day?',
      m.photos > 1 && `you gave me ${m.photos} pictures`, m.throws > 2 && `you’ve thrown me ${m.throws} times`, m.pokes > 4 && `${m.pokes} pokes. i counted`,
      m.walked > 4000 && `i’ve walked ${Math.round(m.walked / 640)} pages`, age > 0 && `we met ${n(age, 'day')} ago`,
      m.heard[top] > 2 && { sea: 'you think about the sea a lot', travel: 'you really want to go places', love: 'you write about love a lot', work: 'you work so hard', dream: 'you dream big', sad: 'be kind to yourself' }[top],
      notes > 2 && 'i’ve read everything here'
    ]);
  },
  /* a little note he leaves on the page, about something you wrote if he can */
  letter() {
    const m = me(), you = doc().owner.trim().split(/\s+/)[0], sign = doc().manName ? `\n– ${doc().manName}` : '';
    const about = { sea: 'i dreamt we had a boat. you were rowing.', travel: 'if you go, fold the corner so i can come too.', love: 'there’s a lot of love in this book. i checked.', work: 'you worked today. i saw. now drink water.', dream: 'i read your dream again. still good.', home: 'one day we’ll have a big window.', sad: 'if today is heavy, leave it here. i’ll hold it.', food: 'i’m saving you a crumb.', study: 'i learned a word today: page.', animal: 'i asked the cat. it said maybe.', sky: 'i counted the dots at night. all here.', nature: 'planted something. be patient.' };
    const k = Object.keys(m.heard).filter(k => about[k]);
    return (k.length && Math.random() < .7 ? about[pick(k)] : pick([`dear ${you || 'you'}, today i walked to the edge and back.`, 'things i like: corners, tape, you.', 'to do: nap, look around, nap.', 'if you read this, wave.', 'nobody was looking so i did a perfect cartwheel.'])) + sign;
  },
  /* how his feelings bend what he feels like doing */
  lean(w) {
    const m = me(), tired = m.energy < .3, k = (o, f) => { for (const a of o) if (w[a]) w[a] *= f; };
    if (tired) { k(['nap'], 9); k(['sit', 'read'], 2); k(['run', 'dance', 'cartwheel', 'pushups', 'skip', 'trip'], .15); }
    if (m.energy > .7) { k(['nap'], .3); k(['run', 'dance', 'cartwheel', 'explore'], 1.4); }
    if (m.mood > .75) k(['dance', 'bubbles', 'garden', 'draw'], 1.7);
    if (m.mood < .4) { k(['sit', 'look', 'muse'], 2); k(['dance', 'cartwheel'], .3); }
    if (m.lonely > .5) k(['visit', 'wave', 'peek'], 3);
    return w;
  }
};
};
