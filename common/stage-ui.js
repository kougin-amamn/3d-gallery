// Stage UI: 3d-gallery 共通の操作と設定。設計は docs/design/stage-ui.md
// 作品側は「遊ぶ操作」と「設定の項目」を渡すだけ。値が変わると作品側の関数を呼ぶ。
//
// const ui = createStageUI({
//   title: 'D51 蒸気機関車', en: 'Steam Locomotive', accent: '#f2cf87', back: '../',
//   intro: { wide: '長い説明', narrow: 'スマホ用の短い説明', seconds: 7 },
//   actions: [{ id: 'run', label: '走らせる', icon: 'play', primary: true }],
//   sections: [{ en: 'Scene', items: [{ id: 'bg', label: '背景', en: 'Sky', options: ['青空', '夕暮れ'], value: 0, onChange: (i) => {} }] }],
//   fullscreen: true, idleSeconds: 4,
//   tone: 'light', accentInk: '#8a5a00',   // 背景が明るい作品だけ。題と説明が濃い色になる
// });
// ui.action('run') → <button>、ui.setAction('run', { label, icon, pressed })、ui.set('bg', i)、ui.note('quality', '今は高')
// ui.dragStart() / ui.dragEnd() … 3Dをドラッグしている間、操作を薄くする

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  gear: '<path fill="currentColor" d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.63l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2.4h-3.84a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.56-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.67 8.88a.5.5 0 0 0 .12.63l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.63l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.38 1.04.7 1.63.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.59-.24 1.13-.56 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.63zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z"/>',
  play: '<path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/>',
  whistle: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 12h3l4-5v10l-4-5M15 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  food: '<circle cx="8" cy="9" r="1.6" fill="currentColor"/><circle cx="13" cy="6.5" r="1.6" fill="currentColor"/><circle cx="16" cy="11" r="1.6" fill="currentColor"/><circle cx="11" cy="13" r="1.6" fill="currentColor"/><path d="M5 18h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  open: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 11h16v8H4zM4 11l2-5h12l2 5M10 11v3h4v-3"/>',
  explode: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
  expand: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  hide: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createStageUI(opt) {
  const root = el('div', 'sui');
  if (opt.accent) root.style.setProperty('--sui-accent', opt.accent);
  if (opt.accentInk) root.style.setProperty('--sui-accent-ink', opt.accentInk);
  if (opt.tone === 'light') root.classList.add('sui--light');   // 明るい背景の作品: 題と説明を濃い色にする
  const items = new Map(), actions = new Map();

  // ---- 左上 ----
  const head = el('header', 'sui-head');
  head.innerHTML = `<a class="sui-back sui-glass" href="${esc(opt.back ?? '../')}" aria-label="作品一覧へ戻る" title="作品一覧へ戻る">${svg('back')}</a>
    <h1 class="sui-title">${opt.en ? `<small>${esc(opt.en)}</small>` : ''}<span>${esc(opt.title)}</span></h1>`;
  let intro = null;
  if (opt.intro) {
    intro = el('p', 'sui-intro', `<span class="sui-wide">${esc(opt.intro.wide ?? '')}</span><span class="sui-narrow">${esc(opt.intro.narrow ?? opt.intro.wide ?? '')}</span>`);
    head.appendChild(intro);
    setTimeout(() => intro.classList.add('is-gone'), (opt.intro.seconds ?? 7) * 1000);
  }
  root.appendChild(head);

  // ---- 設定パネル ----
  const panel = el('section', 'sui-panel sui-glass');
  panel.id = 'sui-panel'; panel.setAttribute('aria-label', '設定'); panel.setAttribute('role', 'dialog');
  for (const sec of opt.sections ?? []) {
    if (sec.en) panel.appendChild(el('h2', null, `<span>${esc(sec.en)}</span>`));
    for (const it of sec.items) panel.appendChild(buildItem(it));
  }
  const foot = el('div', 'sui-foot');
  if (opt.fullscreen !== false && document.fullscreenEnabled) {
    const fs = el('button', null, `${svg('expand')}<span>全画面</span>`); fs.type = 'button';
    fs.addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); });
    foot.appendChild(fs);
  }
  const hideBtn = el('button', null, `${svg('hide')}<span>操作を隠す</span>`); hideBtn.type = 'button';
  hideBtn.addEventListener('click', () => { setOpen(false); setHidden(true); });
  foot.appendChild(hideBtn);
  panel.appendChild(foot);
  panel.appendChild(el('p', 'sui-keys', '<kbd>S</kbd> 設定 &nbsp; <kbd>H</kbd> 操作を隠す &nbsp; <kbd>Esc</kbd> 閉じる'));
  root.appendChild(panel);

  // ---- 下 ----
  const bar = el('nav', 'sui-bar'); bar.setAttribute('aria-label', '操作');
  const gear = el('button', 'sui-gear sui-glass', svg('gear'));
  gear.type = 'button'; gear.setAttribute('aria-label', '設定'); gear.title = '設定 (S)';
  gear.setAttribute('aria-expanded', 'false'); gear.setAttribute('aria-controls', 'sui-panel');
  bar.append(gear, el('div', 'sui-spacer'));
  const acts = el('div', 'sui-actions');
  for (const a of opt.actions ?? []) {
    const b = el('button', 'sui-act ' + (a.primary ? 'is-primary' : 'sui-glass'), `${a.icon ? svg(a.icon) : ''}<span>${esc(a.label)}</span>`);
    b.type = 'button'; b.id = a.id; if (a.title) b.title = a.title;
    if (a.toggle) b.setAttribute('aria-pressed', 'false');
    if (a.onClick) b.addEventListener('click', a.onClick);
    acts.appendChild(b); actions.set(a.id, b);
  }
  bar.appendChild(acts);
  root.appendChild(bar);
  document.body.appendChild(root);

  // ---- 設定の項目 ----
  function buildItem(it) {
    const box = el('div', 'sui-item');
    const id = 'sui-' + it.id;
    box.innerHTML = `<div class="sui-item-head"><b id="${id}-l">${esc(it.label)}</b>${it.en ? `<i>${esc(it.en)}</i>` : ''}<span class="sui-note" id="${id}-n"></span></div>`;
    if (it.type === 'toggle') {
      const sw = el('button', 'sui-switch', `<span class="track"></span><span class="txt"></span>`);
      sw.type = 'button'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-labelledby', id + '-l');
      const set = (on) => { sw.setAttribute('aria-checked', String(!!on)); sw.querySelector('.txt').textContent = on ? (it.on ?? 'ON') : (it.off ?? 'OFF'); };
      sw.addEventListener('click', () => it.onChange?.(sw.getAttribute('aria-checked') !== 'true'));
      set(it.value); box.appendChild(sw);
      items.set(it.id, { set, note: box.querySelector('.sui-note') });
      return box;
    }
    const seg = el('div', 'sui-seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-labelledby', id + '-l');
    const ind = el('span', 'sui-seg-ind'); seg.appendChild(ind);
    const btns = it.options.map((label, i) => {
      const b = el('button', null, esc(label)); b.type = 'button'; b.setAttribute('role', 'radio');
      b.addEventListener('click', () => { set(i); it.onChange?.(i); });
      b.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return; e.preventDefault();
        const n = (i + d + btns.length) % btns.length; btns[n].focus(); btns[n].click();
      });
      seg.appendChild(b); return b;
    });
    let cur = it.value ?? 0;
    function place() {
      const b = btns[cur]; if (!b || !b.offsetWidth) return;
      ind.style.width = b.offsetWidth + 'px'; ind.style.transform = `translateX(${b.offsetLeft}px)`;
    }
    function set(i) { cur = i; btns.forEach((b, k) => { b.setAttribute('aria-checked', String(k === i)); b.tabIndex = k === i ? 0 : -1; }); place(); }
    set(cur); box.appendChild(seg);
    items.set(it.id, { set, place, note: box.querySelector('.sui-note') });
    return box;
  }

  // ---- 開け閉め・隠す ----
  function setOpen(open) {
    panel.classList.toggle('is-open', open); gear.setAttribute('aria-expanded', String(open));
    if (open) { setHidden(false); requestAnimationFrame(() => items.forEach((x) => x.place?.())); }
  }
  function setHidden(h) { root.classList.toggle('is-hidden', h); if (h) setOpen(false); }
  gear.addEventListener('click', () => setOpen(!panel.classList.contains('is-open')));
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape') { setOpen(false); }
    else if (e.key === 's' || e.key === 'S') { setOpen(!panel.classList.contains('is-open')); }
    else if (e.key === 'h' || e.key === 'H') { setHidden(!root.classList.contains('is-hidden')); }
  });
  addEventListener('resize', () => items.forEach((x) => x.place?.()));

  // ---- 触っていないと消える ----
  const idleMs = (opt.idleSeconds ?? 4) * 1000;
  let idleT = 0;
  const wake = () => {
    root.classList.remove('is-idle'); clearTimeout(idleT);
    if (!touched) return;
    idleT = setTimeout(() => { if (!panel.classList.contains('is-open')) root.classList.add('is-idle'); }, idleMs);
  };
  // 一度も触っていないうちは消さない(最初に来た人が操作を見つけられるように)
  let touched = false;
  const onUse = () => { touched = true; wake(); };
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(ev, onUse, { passive: true });

  return {
    root,
    action: (id) => actions.get(id),
    setAction(id, { label, icon, pressed } = {}) {
      const b = actions.get(id); if (!b) return;
      if (label != null || icon != null) b.innerHTML = `${icon ? svg(icon) : (b.querySelector('svg')?.outerHTML ?? '')}<span>${esc(label ?? b.textContent)}</span>`;
      if (pressed != null) b.setAttribute('aria-pressed', String(!!pressed));
    },
    set: (id, v) => items.get(id)?.set(v),
    note: (id, text) => { const x = items.get(id); if (x) x.note.textContent = text; },
    open: () => setOpen(true), close: () => setOpen(false),
    dragStart() { root.classList.add('is-dragging'); setOpen(false); },
    dragEnd() { root.classList.remove('is-dragging'); wake(); },
  };
}
