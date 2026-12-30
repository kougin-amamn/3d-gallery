// スペックの表: data/spec.json を読み、横(スマホでは下)から開く板。外部の部品は使わない。
const CSS = `
.spec{position:fixed;z-index:40;right:12px;top:calc(70px + env(safe-area-inset-top));bottom:calc(84px + env(safe-area-inset-bottom));width:min(392px,calc(100vw - 24px));display:flex;flex-direction:column;border-radius:10px;overflow:hidden;color:#f4efe4;background:rgba(18,18,20,.97);border:1px solid rgba(224,180,95,.32);font:15px/1.5 "Zen Kaku Gothic New","Hiragino Sans","Yu Gothic UI","Noto Sans JP",sans-serif;transition:opacity .22s,transform .22s,visibility .22s}
.spec[hidden]{display:flex!important;opacity:0;visibility:hidden;transform:translateX(18px);pointer-events:none}
.spec header{display:flex;align-items:flex-start;gap:8px;padding:14px 6px 8px 18px}.spec h2{margin:0;font-size:20px;line-height:1.3;text-wrap:balance}.spec header p{margin:2px 0 0;font-size:13px;color:#b9b3a6}.spec header div{flex:1}
.spec .x{min-width:44px;min-height:44px;border:0;background:none;color:inherit;font-size:24px;line-height:1;cursor:pointer;border-radius:6px}.spec .x:hover{color:#e0b45f}.spec :focus-visible{outline:2px solid #fff;outline-offset:-2px}
.spec .body{overflow:auto;overscroll-behavior:contain;padding:0 18px 18px;scrollbar-width:thin;scrollbar-color:rgba(224,180,95,.5) transparent}
.spec .top{display:grid;grid-template-columns:1fr 1fr;gap:1px;margin:0 0 6px;background:rgba(224,180,95,.22);border-block:1px solid rgba(224,180,95,.22)}.spec .top div{background:#141416;padding:9px 10px 8px 0}.spec .top div:nth-child(even){padding-left:12px}.spec .top dt{font-size:12.5px;color:#b9b3a6}.spec .top dd{margin:0;font-size:25px;font-weight:700;line-height:1.25;font-variant-numeric:tabular-nums;white-space:nowrap}.spec .top small{font-size:14px;font-weight:500;margin-left:3px}.spec .top i{display:block;font-style:normal;font-size:12.5px;font-weight:400;color:#b9b3a6}
.spec h3{margin:18px 0 2px;font-size:14px;color:#e0b45f}.spec .rows{margin:0}.spec .rows div{display:grid;grid-template-columns:8.2em 1fr;gap:10px;padding:6px 0;border-bottom:1px solid rgba(244,239,228,.10)}.spec .rows dt{color:#b9b3a6}.spec .rows dd{margin:0;font-variant-numeric:tabular-nums}
.spec .note{margin:16px 0 0;font-size:13px;color:#b9b3a6}.spec a{color:#e0b45f}
@media(max-width:760px){.spec{left:8px;right:8px;width:auto;top:auto;bottom:calc(8px + env(safe-area-inset-bottom));max-height:72vh}.spec[hidden]{transform:translateY(24px)}}
@media(min-width:601px) and (max-height:500px){.gar .spec{left:auto;width:min(392px,50vw);top:8px;bottom:8px;max-height:none}}
.gar .spec{background:#121214}
@media(min-width:901px){.gar .spec{left:12px;right:auto}.gar .spec[hidden]{transform:translateX(-18px)}}
@media(prefers-reduced-motion:reduce){.spec{transition:none}}`;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let count = 0;
export function createSpec(data, button, onToggle) {       // button: the control that opens the sheet; onToggle(open): lets the page make room
  if (!document.getElementById('spec-css')) { const s = el('style', null, CSS); s.id = 'spec-css'; document.head.append(s); }
  const box = el('section', 'spec'), head = el('header'), name = el('div'), shut = el('button', 'x', '×'), body = el('div', 'body'), title = el('h2', null, data.title); box.hidden = true; box.setAttribute('role', 'dialog'); title.id = `spec-title-${++count}`; box.setAttribute('aria-labelledby', title.id); shut.type = 'button'; shut.setAttribute('aria-label', 'スペックを閉じる'); body.tabIndex = 0;
  name.append(title, el('p', null, data.model)); head.append(name, shut); box.append(head, body);
  const top = el('dl', 'top'); for (const { label, value, unit, sub } of data.highlights) { const d = el('div'), dd = el('dd', null, value); dd.append(el('small', null, unit)); if (sub) dd.append(el('i', null, sub)); d.append(el('dt', null, label), dd); top.append(d); } body.append(top);
  for (const g of data.groups) { const dl = el('dl', 'rows'); for (const [k, v] of g.rows) { const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); dl.append(d); } body.append(el('h3', null, g.name), dl); }
  const note = el('p', 'note', (data.note ? data.note + ' ' : '') + '出典: '); data.sources.forEach((s, i) => { const a = el('a', null, s.name); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; if (i) note.append('、'); note.append(a); }); body.append(note); document.body.append(box);
  const set = (open, back, quiet) => { box.hidden = !open; onToggle?.(open); button?.setAttribute('aria-expanded', open); button?.setAttribute('aria-pressed', open); if (open && !quiet) requestAnimationFrame(() => requestAnimationFrame(() => shut.focus({ preventScroll: true }))); else if (back) button?.focus({ preventScroll: true }); };
  set(false); shut.onclick = () => set(false, true); const press = () => set(box.hidden), esc = (e) => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); set(false, true); } }; addEventListener('keydown', esc, true); button?.addEventListener('click', press); for (const k of ['pointerdown', 'wheel', 'keydown']) box.addEventListener(k, (e) => { if (e.key !== 'Escape') e.stopPropagation(); }, { passive: true });
  return { of: null, el: box, open: (quiet) => set(true, false, quiet), close: () => set(false), toggle: () => set(box.hidden, true), remove() { set(false); removeEventListener('keydown', esc, true); button?.removeEventListener('click', press); box.remove(); }, get shown() { return !box.hidden; } };
}
