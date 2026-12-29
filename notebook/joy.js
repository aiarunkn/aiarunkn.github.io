'use strict';
/* Both the page and the optional local helper use the same pen curves. */
window.JoyPaper = (() => {
const pathOf = pts => {
  if (pts.length < 4) return `M${pts[0]} ${pts[1]}l.1 .1`;
  let d = `M${pts[0]} ${pts[1]}`;
  for (let i = 2; i < pts.length - 2; i += 2)
    d += `Q${pts[i]} ${pts[i + 1]} ${((pts[i] + pts[i + 2]) / 2).toFixed(1)} ${((pts[i + 1] + pts[i + 3]) / 2).toFixed(1)}`;
  return d + `L${pts[pts.length - 2]} ${pts[pts.length - 1]}`;
};
return { pathOf };
})();

window.Joy = options => {
const { doc } = options, $ = id => document.getElementById(id);
const helper = window.LocalMind?.(options);
function panel() {
  const name = doc().manName.trim() || 'Joy'; $('joy').textContent = name;
  $('joy').setAttribute('aria-label', `${name}’s menu`);
  $('joy-box').setAttribute('aria-label', name); $('joy-diary').textContent = `Read ${name}’s diary`;
  helper?.panel();
}
function refresh() { panel(); return helper?.refresh(); }
function show(on) {
  $('joy-box').hidden = !on;
  $('joy').setAttribute('aria-expanded', on);
  if (on) refresh();
}
$('joy').onclick = () => show($('joy-box').hidden);
addEventListener('pointerdown', e => { if (!$('joy-box').hidden && !e.target.closest('#joy-box, #joy')) show(false); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('joy-box').hidden) { show(false); $('joy').focus(); } });
return { ready: helper?.ready || (() => false), ask: helper?.ask, refresh, panel };
};
