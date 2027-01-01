// RGV250Γ(VJ22A・1990〜1992年) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(年式で替わる塗り分け・針の計器3つと警告灯の帯・だいだい色のウインカー)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], BAND = /^[ab]_/;

export class Rgv250 extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .12); m.lens.roughness = .02; glass(m.screenc, .2); m.screenc.color.set('#d9e0e4'); glass(m.redlens, .5); m.redlens.color.set('#b00812'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of ['low', 'high']) Object.assign(m[k], { metalness: .75, roughness: .3 }).color.set('#c9ced2');
    Object.assign(m.seatb, { metalness: 0, roughness: .9 }); Object.assign(m.alu, { metalness: .4, roughness: .32 }).color.set('#dfe2e4'); Object.assign(m.can, { metalness: .9, roughness: .2 }).color.set('#b9bbbc');
    for (const k of SIG) { glass(m[k], .82); m[k].roughness = .12; }
    this.bands = []; for (const n of ['Decal', 'DecG']) get(n).traverse((o) => { o.castShadow = false; if (o.isMesh) { this.bands.push(o); Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); } });
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .787, .74], eyes: [[0, .787, .735]], eye: .62, tail: [0, .9, -.955], tailSize: .46, front: [.222, .662, .645], rear: [.170, .768, -.89] }); }
  setColor(c) {       // 塗り分けの帯は、その色の一覧に名前があるものだけを見せる
    for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; }
    for (const o of this.bands) o.visible = !BAND.test(o.material.name) || o.material.name in c.parts;
  }
  glow(on) {         // 一つのライトの中で、ローは外側、ハイは真ん中も光る
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.4 : 0; m.high.emissiveIntensity = high ? 3.2 : lit ? 1.1 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .95 : .82; }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = Math.min(t, 1) * .8 + t * .35;
  }
}

// 左に速度計、まん中の少し上に回転計、右に小さな水温計、その下に警告灯の帯。並びと目盛りの角度は実車の計器の写真から読んだ。絵の単位は mm
const DASH = { c: [0, .936, .512], a: 48 * Math.PI / 180 }, W = 250, H = 150, S = 7, DEG = Math.PI / 180, INK = '#eceeec', NEEDLE = '#f08a1c';
const SPD = { x: -88, y: 12, r: 35, at: (v) => (v < 20 ? 169 + v * .85 : 186 + (v - 20) * 1.54) * DEG }, TAC = { x: 0, y: -18, r: 35.5, at: (v) => (157 + v * 17.6) * DEG }, TMP = { x: 72, y: 6, r: 20.5, at: (v) => (232 + v * 128) * DEG };
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(0, Math.sin(DASH.a), -Math.cos(DASH.a)), u = new THREE.Vector3(0, Math.cos(DASH.a), Math.sin(DASH.a)), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const put = (geo, mat, x, y, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x / 1000).addScaledVector(u, -y / 1000).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(W / 2, H / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map);
  put(new THREE.PlaneGeometry(W / 1000, H / 1000), new THREE.MeshBasicMaterial({ map, transparent: true }), 0, 0, .0024);
  const disc = (x, y, R, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); }, box = (x, y, w, h, R, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, R); g.fill(); }, t = (s, x, y, f, col, al = 'center') => { g.fillStyle = col; g.font = f; g.textAlign = al; g.fillText(s, x, y); };
  const on = (d, v, k) => [d.x + Math.sin(d.at(v)) * d.r * k, d.y - Math.cos(d.at(v)) * d.r * k], tick = (d, v, a, b, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(...on(d, v, a)); g.lineTo(...on(d, v, b)); g.stroke(); };
  const needle = (d, L, w) => { const o = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w, -.006, 0, w, -.006, 0, w * .6, L, 0, -w * .6, L, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), new THREE.MeshBasicMaterial({ color: NEEDLE }), d.x, d.y, .0036); return o; }, ns = needle(SPD, .029, .0009), nt = needle(TAC, .030, .0009), nw = needle(TMP, .014, .0007);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, d, v) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -d.at(v))); let wait = 1, seen = '', a = 0, b = 0, w = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(14, rpm / 1000) - a) * Math.min(1, dt * 16); b += (Math.min(190, speed) - b) * Math.min(1, dt * 10); const run = rpm > 200; w += ((run ? .5 : 0) - w) * Math.min(1, dt * .15); aim(nt, TAC, Math.max(1, a)); aim(ns, SPD, b); aim(nw, TMP, w);
    wait += dt; const key = [gear, lamp, side, run].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key; g.clearRect(-W / 2, -H / 2, W, H);
    for (const d of [SPD, TAC, TMP]) { disc(d.x, d.y, d.r, '#1a1b1c'); disc(d.x, d.y, d.r * .2, '#242527'); }
    for (let v = 0; v <= 180; v += 10) { const big = v % 20 === 0; tick(SPD, v, big ? .78 : .84, .95, big ? .9 : .6, INK); if (big && v) t(v, ...on(SPD, v, .62), '600 5px sans-serif', INK); } t('km/h', SPD.x + 21, SPD.y + 3, '600 4.6px sans-serif', INK);
    for (const [s, y] of [['00000', -11], ['000', 13]]) { const k = s.length * 4.6; box(SPD.x - k / 2, SPD.y + y - 2.8, k, 5.6, .6, '#0b0b0c'); t(s, SPD.x, SPD.y + y, '600 5.4px monospace', INK); }
    for (let i = 2; i <= 28; i++) { const v = i / 2, big = i % 2 === 0, red = v >= 12; tick(TAC, v, big ? .80 : .86, .95, big ? .9 : .6, red ? '#e0392f' : INK); if (big) t(v, ...on(TAC, v, .66), '600 5px sans-serif', red ? '#e0392f' : INK); } t('×1000r/min', TAC.x + 16, TAC.y + 7, '600 4px sans-serif', INK);
    for (const v of [0, .25, .5, .75, 1]) tick(TMP, v, .72, .92, .8, v > .8 ? '#e0392f' : INK); t('水温', TMP.x, TMP.y + 11, '600 4px sans-serif', INK);
    box(-41, 42, 82, 18, 2, '#120c0e'); [['N', !gear, '#39d66f', '#12321f'], ['⇔', side !== 'off', '#39d66f', '#12321f'], ['≡D', lamp === 'high', '#4f9dff', '#11263c'], ['OIL', !run, '#ff3b2e', '#3a1210']].forEach(([s, v, col, dim], i) => { const x = -30 + i * 20; box(x - 8, 45.5, 16, 11, 1.5, v ? col : dim); t(s, x, 51.2, '700 6px sans-serif', v ? '#0a0c0d' : '#58595b'); }); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
