// 発砲の炎と煙
import * as THREE from 'three';
const N = 34;
function puffTexture() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 6 + (i * 7 % 26), x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, q = g.createRadialGradient(x, y, 0, x, y, 30); q.addColorStop(0, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); }
export class Shot {
  constructor(scene) {
    this.scene = scene; this.t = 99; this.map = puffTexture(); this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.puffs = Array.from({ length: N }, (_, i) => { const m = new THREE.SpriteMaterial({ map: this.map, depthWrite: false, transparent: true, rotation: i * 1.7 }), s = new THREE.Sprite(m); s.v = new THREE.Vector3(); this.group.add(s); return s; });
    this.fire = Array.from({ length: 7 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, color: '#ffb35c', depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.group.add(s); return s; });
    this.light = new THREE.PointLight('#ffb060', 0, 40, 1.6); scene.add(this.light); this.dir = new THREE.Vector3();
  }
  go(at, dir) {
    this.t = 0; this.at = at.clone(); this.dir.copy(dir); this.group.visible = true; const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(dir, up).normalize(), u = new THREE.Vector3().crossVectors(side, dir), r = () => Math.random() * 2 - 1;
    this.puffs.forEach((s, i) => { const ring = i < 12, a = i / 12 * 6.283; s.position.copy(at).addScaledVector(dir, ring ? .1 : Math.random() * 2.4); s.v.copy(dir).multiplyScalar(ring ? 2 + Math.random() * 2 : 6 + Math.random() * 13); if (ring) s.v.addScaledVector(side, Math.cos(a) * 6.5).addScaledVector(u, Math.sin(a) * 6.5); else s.v.addScaledVector(side, r() * 1.8).addScaledVector(u, r() * 1.6 + .3); s.size = .7 + Math.random() * .9; s.life = 1.5 + Math.random() * 1.9; s.spin = r() * .5; });
    this.fire.forEach((s, i) => { s.position.copy(at).addScaledVector(dir, .2 + i * .42); s.size = [1.2, 1.7, 2.0, 1.8, 1.4, 1.0, .7][i]; }); this.light.position.copy(at).addScaledVector(dir, 1.2);
  }
  flashAt(p) { this.light.position.copy(p); this.light.position.y += 1; this.borrowed = .14; }
  update(dt, day) {
    if (this.borrowed > 0) { this.borrowed -= dt; this.light.intensity = Math.max(0, this.borrowed / .14) * 260; if (this.borrowed <= 0) { this.borrowed = 0; this.light.intensity = 0; } }
    if (this.t > 4) { this.group.visible = false; return; } this.t += dt; const t = this.t, f = Math.max(0, 1 - t / .11);
    if (!this.borrowed) this.light.intensity = f * 420; this.fire.forEach((s) => { s.visible = f > 0; s.material.opacity = f * .45; s.scale.setScalar(s.size * (1.1 + t * 6)); });
    this.puffs.forEach((s) => { const k = Math.min(1, t / s.life); s.v.multiplyScalar(Math.exp(-dt * 4.2)); s.v.y += dt * .25; s.position.addScaledVector(s.v, dt); s.position.x += dt * .35; if (s.position.y < this.at.y - 1.6) s.position.y = this.at.y - 1.6; s.scale.setScalar(s.size * (1 + 3.4 * Math.sqrt(k))); s.material.rotation += s.spin * dt; s.material.opacity = .55 * (1 - k) ** 1.4 * Math.min(1, t * 25); s.material.color.setScalar(day ? .86 : .16); });
  }
  dispose() { this.scene.remove(this.group, this.light); this.map.dispose(); [...this.puffs, ...this.fire].forEach((s) => s.material.dispose()); this.light.dispose(); }
}
