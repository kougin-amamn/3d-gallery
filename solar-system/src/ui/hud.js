// 操作と設定(3d-gallery 共通の Stage UI、docs/design/stage-ui.md)・天体の説明・ラベル
import { createStageUI } from '../../../common/stage-ui.js';
import { SPEEDS } from '../core/clock.js';

const TYPE = { star: '恒星 · Star', planet: '惑星 · Planet', moon: '衛星 · Moon', dwarf: '準惑星 · Dwarf planet' };
const fmt = (n, d = 0) => n.toLocaleString('ja-JP', { maximumFractionDigits: d, minimumFractionDigits: d });

function lightTime(km) {
  const s = km / 299792.458;
  if (s < 60) return `${fmt(s, 1)}秒`;
  if (s < 3600) return `${fmt(s / 60, 1)}分`;
  return `${fmt(s / 3600, 1)}時間`;
}
function distText(km) {
  const au = km / 149597870.7;
  if (au < 0.05) return `${fmt(km)}<small>km</small>`;
  return `${fmt(au, au < 10 ? 3 : 2)}<small>au</small>`;
}
function periodText(days) {
  if (days > 730) return `${fmt(days / 365.25, 2)}年`;
  return `${fmt(days, days < 30 ? 2 : 1)}日`;
}

export function createHud({ bodies, theme, clock, canvas, onSelect, onScale, onToggle, onQuality, onDate }) {
  const U = theme.ui;
  const TIER = { low: '低', medium: '中', high: '高' };
  const dot = (id) => theme.dotColors[id] || (id === 'sun' ? '#FFB46B' : '#D8E1EA');
  const mainItems = [{ id: 'system', label: '全体' }, ...bodies.filter((d) => d.type !== 'moon').map((d) => ({ id: d.id, label: d.name, color: dot(d.id) }))];
  // 選んでいる惑星の衛星を、その惑星のすぐ後ろに差し込む
  const navFor = (id) => {
    const d = bodies.find((b) => b.id === id);
    const parent = d ? (d.type === 'moon' ? d.parent : d.id) : null;
    const moons = bodies.filter((b) => b.type === 'moon' && b.parent === parent).map((m) => ({ id: m.id, label: m.name, cls: 'is-sub' }));
    if (!moons.length) return mainItems;
    const i = mainItems.findIndex((x) => x.id === parent);
    return [...mainItems.slice(0, i + 1), ...moons, ...mainItems.slice(i + 1)];
  };

  // ---- 日時の入力(設定パネルに入れる) ----
  const dateBox = document.createElement('div');
  dateBox.className = 'date-field';
  dateBox.innerHTML = '<input type="datetime-local" step="60" aria-label="日時"><button type="button">今</button>';
  const dateInput = dateBox.querySelector('input');
  dateBox.querySelector('button').addEventListener('click', () => clock.now());
  let editingDate = false;
  dateInput.addEventListener('focus', () => { editingDate = true; });
  dateInput.addEventListener('blur', () => { editingDate = false; });
  dateInput.addEventListener('change', () => {
    const v = Date.parse(dateInput.value);
    if (Number.isFinite(v)) onDate(v);
    dateInput.blur(); // キー操作(天体の選択など)をすぐ使えるようにする
  });
  const credits = document.createElement('p');
  credits.className = 'credits';
  credits.innerHTML = '地球の画像: <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener">Solar System Scope</a>(CC BY 4.0)· 恒星: Yale Bright Star Catalog(HEASARC)· 軌道: <a href="https://ssd.jpl.nasa.gov/planets/approx_pos.html" target="_blank" rel="noopener">JPL</a> · その他の天体の地表は手続き生成';

  const ui = createStageUI({
    title: U.title, en: U.en, accent: U.accent, back: '../',
    intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '天体', items: mainItems, value: 'system', onChange: (id) => onSelect(id) },
    actions: [
      { id: 't-slower', label: '遅く / 逆向き', icon: 'rewind', iconOnly: true, title: '遅く / 逆向き([)', onClick: () => clock.slower() },
      { id: 't-toggle', label: '', icon: 'pause', primary: true, title: '一時停止 / 再生(スペース)', onClick: () => clock.toggle() },
      { id: 't-faster', label: '速く', icon: 'forward', iconOnly: true, title: '速く(])', onClick: () => clock.faster() },
    ],
    sections: [
      { en: 'Time', items: [{ id: 'date', type: 'custom', label: '日時', en: 'Date', el: dateBox }] },
      { en: 'View', items: [
        { id: 'scale', label: '表示', en: 'Scale', options: ['見やすい', '実寸'], value: 0, onChange: (i) => onScale(i) },
        { id: 'orbits', type: 'toggle', label: '軌道', en: 'Orbits', value: true, onChange: (on) => { ui.set('orbits', on); onToggle('orbits', on); } },
        { id: 'labels', type: 'toggle', label: '名前', en: 'Labels', value: true, onChange: (on) => { ui.set('labels', on); onToggle('labels', on); } },
      ] },
      { en: 'Display', items: [
        { id: 'quality', label: '画質', en: 'Quality', options: U.qualities.map((q) => q.label), value: 0, onChange: (i) => onQuality(U.qualities[i].id) },
      ] },
      { en: 'Credits', items: [{ id: 'credits', type: 'custom', label: '出典', en: 'Sources', el: credits }] },
    ],
  });
  // 3Dをドラッグしている間は操作を薄くする(押しただけ=天体を選ぶときは薄くしない)
  let press = null, dragging = false;
  canvas.addEventListener('pointerdown', (e) => { press = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointermove', (e) => {
    if (press && !dragging && Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 6) { dragging = true; ui.dragStart(); }
  });
  const release = () => { press = null; if (dragging) { dragging = false; ui.dragEnd(); } };
  addEventListener('pointerup', release); addEventListener('pointercancel', release);

  // 右上: 今の日時と表示の種類
  ui.status.innerHTML = '<div class="readout"><span class="when"></span><span class="mode"></span></div>';
  const whenEl = ui.status.querySelector('.when'), modeEl = ui.status.querySelector('.mode');

  // ---- 時間 ----
  function syncTime() {
    ui.setAction('t-toggle', { label: clock.label, icon: clock.paused ? 'play' : 'pause', pressed: clock.paused });
    ui.action('t-toggle').setAttribute('aria-label', (clock.paused ? '再生 ' : '一時停止 ') + clock.label);
  }
  clock.onChange(syncTime);
  syncTime();
  const pad = (n) => String(n).padStart(2, '0');
  const localValue = (ms) => {
    const d = new Date(ms);
    const y = d.getFullYear();
    if (y < 1 || y > 9999) return '';
    return `${String(y).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // ---- キー操作 ----
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const d = bodies.find((b) => b.key === e.key);
    if (d) { onSelect(d.id); return; }
    if (e.key === ' ') { e.preventDefault(); clock.toggle(); }
    if (e.key === '[') clock.slower();
    if (e.key === ']') clock.faster();
    if (e.key === 'Escape') onSelect('system');
  });

  // ---- 天体の説明(左下の板) ----
  function showInfo(id, facts) {
    const d = bodies.find((b) => b.id === id);
    if (!d) ui.caption({ kicker: 'Overview', title: '太陽系', en: 'Solar System', facts, text: U.overview });
    else ui.caption({ kicker: TYPE[d.type] || '', title: d.name, en: d.en, facts, text: d.info?.desc || '' });
  }

  return {
    ui,
    setFocus(id) { ui.setNav(navFor(id), id); },
    setScale(v) {
      ui.set('scale', v ? 1 : 0);
      modeEl.textContent = U.modeNote[v ? 1 : 0];
      modeEl.classList.toggle('real', !!v);
    },
    setQuality(mode, tier) {
      ui.set('quality', U.qualities.findIndex((q) => q.id === mode));
      ui.note('quality', mode === 'auto' && TIER[tier] ? '今は ' + TIER[tier] : '');
    },
    updateTime(ms) {
      if (!editingDate) dateInput.value = localValue(ms);
      const t = new Date(ms).toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      if (whenEl.textContent !== t) whenEl.textContent = t;
    },
    showInfo,
    facts: { lightTime, distText, periodText, fmt },
  };
}

// ---- ラベル(天体名) ----
export function createLabels(root, onClick) {
  const items = new Map();
  return {
    add(id, text, cls) {
      const el = document.createElement('div');
      el.className = `label ${cls}`;
      el.textContent = text;
      if (cls !== 'star') el.addEventListener('click', () => onClick(id));
      root.appendChild(el);
      items.set(id, { el, x: 0, y: 0, visible: false });
    },
    /** placements: [{id, x, y, visible, priority}] 重なったら優先度の低い方を隠す */
    layout(placements) {
      const placed = [];
      placements.sort((a, b) => b.priority - a.priority);
      for (const p of placements) {
        const it = items.get(p.id);
        if (!it) continue;
        let show = p.visible;
        if (it.w === undefined || it.w === 0) it.w = it.el.offsetWidth;
        const w = it.w || 60;
        const cx = p.x + w / 2;
        if (show) {
          for (const q of placed) {
            if (Math.abs(q.x - cx) < (w + q.w) / 2 + 4 && Math.abs(q.y - p.y) < 15) { show = false; break; }
          }
        }
        if (show) {
          placed.push({ x: cx, y: p.y, w });
          it.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y - 8)}px)`;
        }
        it.el.classList.toggle('hidden', !show);
      }
    },
    setVisible(on) { root.style.display = on ? '' : 'none'; },
  };
}
export { SPEEDS };
