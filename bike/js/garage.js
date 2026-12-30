// 車種選択の画面(ガレージ): メーカー・排気量・色でしぼりこみ、選んだバイクを専用の照明の中で回して見る。値は data/bike.json の pick、見た目は garage.css
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeContact } from './contact.js';
import { createMetal } from './metal.js';
import { createSpec } from './spec.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onClick; return b; };
const arrow = (d) => `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const paint = (c) => c.length === 1 ? c[0] : `linear-gradient(135deg, ${c.map((x, i) => `${x} ${i * 100 / c.length}% ${(i + 1) * 100 / c.length}%`).join(', ')})`;
const short = (m) => m.replace('ダビッドソン', '');

// 条件に合うバイクと、その時に見せる色の番号。colorOf(id) = いま選んである色
export function choose(bikes, { maker, size, tone }, colorOf) {
  return Object.entries(bikes).filter(([, { pick: p }]) => (!maker || p.maker === maker) && (!size || (p.cc >= size[1] && p.cc <= size[2])) && (!tone || p.tone.includes(tone)))
    .map(([id, { pick: p }]) => { const c = colorOf(id); return { id, color: tone && p.tone[c] !== tone ? p.tone.indexOf(tone) : c }; });
}

// renderer は走る画面と共用。load(id) = モデルを読む、specOf(id) = スペックの表を読む、colorOf(id) = 覚えてある色、onPick(id, color) = 決定(終わるまで待つ)、onToggle(open)
export function createGarage({ renderer, cfg, calm, load, specOf, colorOf, onPick, onToggle }) {
  const P = cfg.pick, bikes = cfg.bikes, order = P.makers.flatMap((m) => Object.keys(bikes).filter((id) => bikes[id].pick.maker === m)), sorted = Object.fromEntries(order.map((id) => [id, bikes[id]]));
  const S = { open: false, id: null, maker: '', size: null, tone: '', color: {} }, shot = (id, c) => `./img/pick/${id}-${c}.webp`, best = (k) => Math.max(...order.map((id) => bikes[id].pick[k] ?? 0));
  const colorNow = (id) => S.color[id] ?? colorOf(id); let list = [], stage = null, back = null, busy = false, sheet = null;

  // ---------- 画面 ----------
  const box = el('section', 'gar'), head = el('div', 'gar-head'), title = el('h2', null, '車種選択'), side = el('div', 'gar-side'), hero = el('div', 'gar-hero'), wait = el('div', 'gar-wait'), info = el('div', 'gar-info'), strip = el('div', 'gar-strip'), say = el('p', 'gar-sr');
  box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); title.id = 'gar-title'; box.setAttribute('aria-labelledby', title.id); title.tabIndex = -1; say.setAttribute('role', 'status'); wait.innerHTML = '<i aria-hidden="true"></i><span>読み込み中</span>'; wait.hidden = true;
  const filter = button('gar-line gar-filter', 'しぼりこみ', () => { const on = side.classList.toggle('is-more'); filter.setAttribute('aria-expanded', on); }); filter.setAttribute('aria-expanded', 'false'); head.append(title, filter, button('gar-line', 'もどる', () => close()));
  const group = (cls, name, more) => { const g = el('div', more ? 'gar-more' : null), h = el('h3', null, name), r = el('div', cls); h.id = cls; r.setAttribute('role', 'group'); r.setAttribute('aria-labelledby', h.id); g.append(h, r); side.append(g); return r; };
  const toggles = [], toggle = (row, b, key, value, off) => { toggles.push([b, key, value]); b.onclick = () => { S[key] = S[key] === value ? off : value; refresh(true); }; row.append(b); return b; };
  const makers = group('gar-makers', 'メーカー'); for (const m of ['', ...P.makers]) { const b = toggle(makers, button(null, m ? short(m) : 'すべて'), 'maker', m, ''); b.append(el('span', 'gar-num', order.filter((id) => !m || bikes[id].pick.maker === m).length)); }
  const sizes = group('gar-sizes', '排気量(cm³)', true); for (const z of P.sizes) toggle(sizes, button(null, z[0]), 'size', z, null);
  const tones = group('gar-dots', '色', true); for (const [name, c] of Object.entries(P.tones)) { const b = toggle(tones, button(), 'tone', name, ''); b.style.setProperty('--c', c); b.setAttribute('aria-label', name + '系'); b.title = name + '系'; }
  const step = (d) => { if (list.length) select(list[(Math.max(0, list.findIndex((x) => x.id === S.id)) + d + list.length) % list.length].id); };
  const prev = button('gar-step prev', null, () => step(-1)), next = button('gar-step next', null, () => step(1)); prev.innerHTML = arrow('M12.5 4 6.5 10l6 6'); next.innerHTML = arrow('m7.5 4 6 6-6 6'); prev.setAttribute('aria-label', '前のバイク'); next.setAttribute('aria-label', '次のバイク'); hero.append(wait, prev, next); for (const b of [prev, next]) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  const by = el('p'), name = el('h3'), top = el('div'), stats = el('dl', 'gar-stats'), colors = el('div', 'gar-color'), colorName = el('p'), dots = el('div', 'gar-dots'), go = button('gar-go', 'このバイクで走る', decide); top.append(by, name); dots.setAttribute('role', 'group'); dots.setAttribute('aria-label', '車体の色'); colors.append(colorName, dots); const more = button('gar-line gar-spec', 'スペック'); more.append(el('span', null, 'を見る')); more.title = 'スペックの表 (I)'; info.append(top, stats, more, colors, go);
  const bars = [['cc', '排気量', 'cm³'], ['ps', '最高出力', 'PS'], ['nm', '最大トルク', 'N·m'], ['kg', '重さ', 'kg']].map(([k, label, unit]) => { const d = el('div', 'gar-stat'), bar = el('i'), dd = el('dd'), b = el('b'), u = el('small', null, unit); bar.setAttribute('aria-hidden', 'true'); dd.append(b, u); d.append(el('dt', null, label), bar, dd); stats.append(d); const max = best(k); return (p) => { const v = p[k]; b.textContent = v ? v.toLocaleString() : '—'; u.hidden = !v; bar.style.setProperty('--w', (v ?? 0) / max * 100 + '%'); }; });
  strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'バイクの一覧'); box.append(head, side, hero, info, strip, say); document.body.append(box);
  const mark = (b, on) => b.setAttribute('aria-pressed', String(on));

  function refresh(announce) {      // しぼりこみが変わったら、並びを作り直す
    list = choose(sorted, S, colorNow); if (S.tone) for (const x of list) S.color[x.id] = x.color; for (const [b, k, v] of toggles) mark(b, S[k] === v); filter.textContent = 'しぼりこみ' + (S.size || S.tone ? ` ${(S.size ? 1 : 0) + (S.tone ? 1 : 0)}` : '');
    strip.replaceChildren(...list.map(({ id, color }) => { const b = button(null, null, () => select(id)), im = el('img'); im.src = shot(id, color); im.alt = ''; im.width = 500; im.height = 380; im.decoding = 'async'; b.append(im, el('span', null, bikes[id].title)); b.dataset.id = id; return b; }));
    if (!list.length) { const p = el('p', 'gar-none', 'この条件のバイクはまだありません。'); p.append(button(null, '条件をすべて外す', () => { S.maker = S.tone = ''; S.size = null; refresh(true); makers.firstChild.focus(); })); strip.append(p); }
    prev.disabled = next.disabled = list.length < 2; if (announce) say.textContent = `${list.length}台`; const at = list.find((x) => x.id === S.id) ?? list[0]; if (at) select(at.id);
  }
  function select(id) {
    S.id = id; const b = bikes[id], p = b.pick, c = colorNow(id); by.textContent = `${short(p.maker)}・${p.year}年`; name.textContent = b.title; bars.forEach((f) => f(p));
    dots.replaceChildren(...p.swatch.map((w, i) => { const d = button(null, null, () => { S.color[id] = i; tint(); }); d.style.setProperty('--c', paint(w)); d.setAttribute('aria-label', (b.colors?.[i].label ?? '黒') + (b.colors && !i ? '(おすすめ)' : '')); return d; }));
    for (const x of strip.querySelectorAll('button[data-id]')) { mark(x, x.dataset.id === id); if (x.dataset.id === id) { const l = x.offsetLeft - strip.offsetLeft, r = l + x.offsetWidth; if (l < strip.scrollLeft || r > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: l - (strip.clientWidth - x.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' }); } }
    tint(); stage?.show(id); showSpec(id);
  }
  async function showSpec(id) {      // スペックの表。開いたままバイクを替えたら、中身だけを入れ替える
    if (sheet?.of === id) return; const open = sheet?.shown; sheet?.remove(); sheet = null; more.disabled = true; let data; try { data = await specOf(id); } catch (e) { console.warn('スペックを読めません', e); return; }
    if (!S.open || S.id !== id || sheet) return; sheet = createSpec(data, more); sheet.of = id; box.append(sheet.el); more.disabled = false; if (open) sheet.open(true);
  }
  function tint() {      // 色だけを替える
    const id = S.id, c = colorNow(id); colorName.replaceChildren(el('span', null, '色'), bikes[id].colors?.[c].label ?? '黒'); if (bikes[id].colors && !c) colorName.append(el('em', null, 'おすすめ'));      // 色は、おすすめを先頭に並べてある
     [...dots.children].forEach((d, i) => mark(d, i === c)); const im = strip.querySelector(`button[data-id="${id}"] img`); if (im && !im.src.endsWith(shot(id, c).slice(1))) im.src = shot(id, c); stage?.dress();
  }

  // ---------- 3D: 照明・床・カメラ ----------
  function makeStage() {
    const scene = new THREE.Scene(), root = new THREE.Group(), C = P.camera, camera = new THREE.PerspectiveCamera(C.fov, C.aspect, .1, 60), contact = makeContact(cfg.contact), metal = createMetal(renderer, cfg.metal, root); scene.background = new THREE.Color(P.background); contact.group.visible = false; root.add(contact.group); scene.add(root);
    const floorMat = new THREE.MeshStandardMaterial({ color: P.floor, roughness: .62 }), floor = new THREE.Mesh(new THREE.CircleGeometry(1.36, 96).rotateX(-Math.PI / 2), floorMat); floor.receiveShadow = true; scene.add(floor);
    // 映り込み用の部屋: 暗い箱に、天井の長い灯り・両脇の縦の灯り・手前の弱い灯り
    const room = new THREE.Scene(), bin = []; const panel = (w, h, x, y, z, k) => { const g = new THREE.PlaneGeometry(w, h), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k * 1.02), side: THREE.DoubleSide }), o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.lookAt(0, .5, 0); room.add(o); bin.push(g, m); }; const wall = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 16), new THREE.MeshBasicMaterial({ color: '#20242a', side: THREE.BackSide })); wall.position.y = 3; room.add(wall); bin.push(wall.geometry, wall.material);
    const under = new THREE.Mesh(new THREE.CircleGeometry(4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a3f47' })); under.position.y = -.4; room.add(under); bin.push(under.geometry, under.material); panel(2.2, 7, 0, 6.2, .3, 7); panel(1.6, 4.2, -5.6, 2.4, 3.2, 5); panel(1.4, 4.2, 5.4, 2.2, -2.6, 4); panel(5, 1.6, -1.5, 2.6, 6.4, 1.6); panel(5, 1.4, 1, 2.6, -6.4, 2);
    const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(room, .015, .1, 40, { position: new THREE.Vector3(0, .6, 0) }); pm.dispose(); bin.forEach((x) => x.dispose()); scene.environment = env.texture; scene.environmentIntensity = .25;
    const key = new THREE.DirectionalLight('#fff4e6', 2.6), rim = new THREE.DirectionalLight('#cfe0ff', 1.5); key.position.set(-2.6, 4.6, 2.4); rim.position.set(3, 2.6, -3.4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.normalBias = .01; Object.assign(key.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 1, far: 9 }); scene.add(key, rim);
    const controls = new OrbitControls(camera, hero); controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = .08; controls.minDistance = 2.2; controls.maxDistance = 5; controls.minPolarAngle = .75; controls.maxPolarAngle = 1.55; let turning = !calm; controls.addEventListener('start', () => { turning = false; });
    let bike = null, shown = null, want = null, gone = false; const waiting = (on, text = '読み込み中') => { wait.hidden = !on; wait.classList.toggle('is-fail', text !== '読み込み中'); wait.lastChild.textContent = text; }; const home = () => { camera.position.set(...C.pos); controls.target.set(...C.target); root.rotation.y = 0; controls.update(); }; home();
    let wearing = null; const wear = () => { if (bike && bikes[wearing].colors) bike.setColor(bikes[wearing].colors[colorNow(wearing)]); };
    return {
      ready: (id) => shown === id, dress: wear, home,
      async show(id) {      // 読み終わって描く用意ができるまでは「読み込み中」を出す
        if (want === id) return; want = id; if (shown === id) { waiting(false); return; } waiting(true);
        try {
          const b = await load(id); if (gone || want !== id) { b.dispose(); return; }
          if (bike) { root.remove(bike.object); bike.dispose(); } bike = b; shown = null; metal.fit(b, bikes[id].heat); b.setEnv(env.texture, P.reflect); b.setLights('off', 0); b.setSignal('off'); wearing = id; wear(); root.add(b.object); contact.fit(b); home(); await renderer.compileAsync(scene, camera); if (gone || bike !== b) return; shown = id; if (want === id) waiting(false);
        } catch (e) { console.warn('モデルを読めません', e); if (want === id) { want = null; waiting(true, '読み込めませんでした。もう一度選んでください'); } }
      },
      frame(dt) {
        if (turning && shown === S.id) root.rotation.y += dt * P.turn; controls.update(); metal.update(); const r = hero.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
        const w = Math.min(r.width, r.height * C.aspect), h = w / C.aspect; camera.aspect = C.aspect; camera.setViewOffset(w, h, -(r.left + (r.width - w) / 2), -(r.top + (r.height - h) / 2), innerWidth, innerHeight);      // 板の中の広さに合わせて置く
        if (bike) bike.object.visible = shown === S.id; contact.group.visible = !!bike?.object.visible; const e = renderer.toneMappingExposure; renderer.toneMappingExposure = 1.05; renderer.setRenderTarget(null); renderer.render(scene, camera); renderer.toneMappingExposure = e;
      },
      dispose() { gone = true; if (bike) { root.remove(bike.object); bike.dispose(); } controls.dispose(); metal.dispose(); contact.group.traverse((o) => { if (o.isMesh) { o.material.map?.dispose(); o.material.dispose(); o.geometry.dispose(); } }); floor.geometry.dispose(); floorMat.dispose(); key.dispose(); env.dispose(); },
    };
  }

  // ---------- 開く・決める・閉じる ----------
  function open(id) { if (S.open) return; back = document.activeElement; S.open = true; Object.assign(S, { id, maker: '', size: null, tone: '', color: {} }); box.hidden = false; onToggle(true); stage = makeStage(); refresh(); title.focus({ preventScroll: true }); }
  function close() { if (!S.open || busy) return; S.open = false; box.hidden = true; sheet?.remove(); sheet = null; stage.dispose(); stage = null; onToggle(false); back?.focus?.({ preventScroll: true }); }
  async function decide() { if (busy) return; busy = true; go.disabled = true; go.textContent = '準備しています'; try { await onPick(S.id, colorNow(S.id)); } finally { busy = false; go.disabled = false; go.textContent = 'このバイクで走る'; } close(); }
  addEventListener('keydown', (e) => {
    if (!S.open || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); } else if (e.key.toLowerCase() === 'i') more.click();
    else if (e.key === 'Tab') { const f = [...box.querySelectorAll('button:not(:disabled)')].filter((b) => b.offsetParent && !b.closest('[hidden]')), a = document.activeElement, end = e.shiftKey ? f[0] : f.at(-1); if (a === end || !box.contains(a) || (e.shiftKey && a === title)) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); } }
  });
  return { get sheet() { return sheet; }, open, close, decide, select, state: S, frame: (dt) => stage?.frame(dt), get isOpen() { return S.open; }, get list() { return list; }, get settled() { return !!stage?.ready(S.id); } };
}
