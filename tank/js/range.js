// 射撃場: 演習場のまわりに立つ的、光る弾、着弾(土煙・土くれ・火花・焦げ跡)。値は data/tank.json の range
import * as THREE from 'three';
const G = 9.8, CLODS = 46, DUST = 26, SPARKS = 16, r = () => Math.random() * 2 - 1;

function canvas(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const soft = (stops) => canvas(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([s, c]) => q.addColorStop(s, c)); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });

export class Range {
  constructor(scene, cfg, puff, heightAt) {     // puff: 煙の絵, heightAt: 地面の高さ
    this.scene = scene; this.cfg = cfg; this.heightAt = heightAt; this.group = new THREE.Group(); scene.add(this.group); this.bin = []; const keep = (o) => (this.bin.push(o), o); this.keep = keep;
    const [w, h] = cfg.targets.size, post = cfg.targets.post;
    // --- targets: a cloth panel on two posts in front of an earth bank
    const face = keep(canvas(256, 208, (g, W, H) => { g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, W, H); g.strokeStyle = '#d1571b'; g.lineWidth = 16; g.strokeRect(12, 12, W - 24, H - 24); g.lineWidth = 13; g.strokeStyle = '#23262a'; g.beginPath(); g.moveTo(W / 2, 46); g.lineTo(W / 2, H - 46); g.moveTo(W / 2 - 58, H / 2); g.lineTo(W / 2 + 58, H / 2); g.stroke(); g.lineWidth = 9; g.beginPath(); g.arc(W / 2, H / 2, 40, 0, 6.3); g.stroke(); }));
    const cloth = keep(new THREE.MeshStandardMaterial({ map: face, roughness: .85, side: THREE.DoubleSide, envMapIntensity: .15 })), wood = keep(new THREE.MeshStandardMaterial({ color: '#8a6a45', roughness: .9, envMapIntensity: .3 })), dirt = keep(new THREE.MeshStandardMaterial({ color: '#66553f', roughness: 1, envMapIntensity: .3 }));
    const panel = keep(new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, post + h / 2, -.06)), stick = keep(new THREE.BoxGeometry(.1, post + h, .1).translate(0, (post + h) / 2, 0)), bar = keep(new THREE.BoxGeometry(w, .08, .08));
    const bank = keep(new THREE.SphereGeometry(1, 28, 8, 0, 6.2832, 0, Math.PI / 2)), p = bank.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .10 * Math.sin(p.getX(i) * 9 + p.getZ(i) * 5) + .06 * Math.sin(p.getX(i) * 21); p.setXYZ(i, p.getX(i) * 4.2 * k, p.getY(i) * 1.5 * k, p.getZ(i) * 1.7); } bank.computeVertexNormals();
    this.targets = cfg.targets.places.map(([x, z]) => {
      const o = new THREE.Group(), hinge = new THREE.Group(); hinge.add(new THREE.Mesh(panel, cloth)); for (const s of [-1, 1]) { const m = new THREE.Mesh(stick, wood); m.position.x = s * (w / 2 - .25); hinge.add(m); } for (const y of [post, post + h]) { const m = new THREE.Mesh(bar, wood); m.position.y = y; hinge.add(m); }
      const mound = new THREE.Mesh(bank, dirt); mound.position.z = 3.6; mound.scale.x = 1.15; o.add(hinge, mound); o.position.set(x, heightAt(x, z) - .05, z); o.rotation.y = Math.atan2(x, z); this.group.add(o); return { o, hinge, x, z, down: 0, tilt: 0, v: 0 };
    });
    // --- aim mark, tracer, dust, clods, sparks, scorched ground
    const ring = keep(canvas(128, 128, (g) => { g.strokeStyle = '#ffd98a'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 40, 0, 6.3); g.stroke(); g.beginPath(); for (const [a, b, c, d] of [[64, 6, 64, 38], [64, 90, 64, 122], [6, 64, 38, 64], [90, 64, 122, 64]]) { g.moveTo(a, b); g.lineTo(c, d); } g.stroke(); }));
    this.mark = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: ring, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }))); this.mark.scale.setScalar(.042); this.mark.renderOrder = 20; this.mark.visible = false; this.group.add(this.mark);
    const glow = keep(soft([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,220,150,.8)'], [1, 'rgba(255,150,60,0)']]));
    this.tracer = new THREE.Mesh(keep(new THREE.CylinderGeometry(.075, .02, 1, 8, 1, true).rotateX(Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, .7), fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))); this.head = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glow, color: '#ffc070', blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))); this.head.scale.setScalar(1.3); this.tracer.visible = this.head.visible = false; this.group.add(this.tracer, this.head);
    const sprite = (map, add) => { const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, rotation: Math.random() * 6 }))); s.v = new THREE.Vector3(); s.visible = false; this.group.add(s); return s; };
    this.dust = Array.from({ length: DUST }, () => sprite(puff)); this.sparks = Array.from({ length: SPARKS }, () => sprite(glow, true)); this.flash = sprite(glow, true);
    this.clods = new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 0)), dirt, CLODS); this.clods.frustumCulled = false; this.clods.visible = false; this.bits = Array.from({ length: CLODS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, s: 0 })); this.group.add(this.clods);
    const burn = keep(soft([[0, 'rgba(20,15,11,.85)'], [.35, 'rgba(34,26,19,.6)'], [1, 'rgba(50,40,30,0)']])), flat = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    this.scorch = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(flat, keep(new THREE.MeshBasicMaterial({ map: burn, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }))); m.renderOrder = 3; m.visible = false; this.group.add(m); return m; }); this.nextScorch = 0;
    this.aim = null; this.shell = null; this.t = 99; this.events = []; this.ray = new THREE.Raycaster(); this.group.updateMatrixWorld(true);
  }
  centre(t, out) { return t.hinge.localToWorld(out.set(0, this.cfg.targets.post + this.cfg.targets.size[1] / 2, 0)); }
  aimPoint(out) {    // 今狙う場所。なければ null
    const a = this.aim; if (!a) return null; if (a.target) this.centre(a.target, out); else out.copy(a.point); out.tag = a; return out;
  }
  nearest(root, yaw) {      // 今の砲の向きから、いちばん少ない回転で狙える的
    const v = new THREE.Vector3(), turn = (t) => { this.centre(t, v).sub(root.position); const d = Math.atan2(v.x, v.z) - yaw; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    return this.targets.filter((t) => !t.down).sort((a, b) => turn(a) - turn(b))[0];
  }
  pick(ndc, camera) {     // タップした所に近い的を選ぶ
    let best = null, near = .05; const v = new THREE.Vector3(); for (const t of this.targets) { this.centre(t, v).project(camera); if (v.z > 1) continue; const l = Math.hypot((v.x - ndc.x) * camera.aspect, v.y - ndc.y); if (l < near) { near = l; best = t; } }
    if (best) this.aim = { target: best }; return !!best;
  }
  fire(from, dir) {       // 砲の向きのまま、最初に当たる物まで進む
    const { size: [w, h], post } = this.cfg.targets, end = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Matrix4(); let far = this.cfg.shell.reach, hit = null;
    for (let k = 3; k < far; k += .5) if (from.y + dir.y * k < this.heightAt(from.x + dir.x * k, from.z + dir.z * k)) { far = k; hit = 'ground'; break; }
    this.group.updateMatrixWorld(true); for (const t of this.targets) { if (t.down) continue; m.copy(t.o.matrixWorld).invert(); a.copy(from).applyMatrix4(m); b.copy(dir).transformDirection(m); const k = -a.z / b.z, x = a.x + b.x * k, y = a.y + b.y * k; if (k > 0 && k < far && Math.abs(x) < w / 2 && y > post && y < post + h) { far = k; hit = t; } }
    end.copy(from).addScaledVector(dir, far); this.shell = { from: from.clone(), dir: dir.clone(), far, at: 0, hit, end };
  }
  burst(at, onTarget) {
    this.t = 0; this.floor = this.heightAt(at.x, at.z); this.hitTarget = onTarget; const big = onTarget ? .75 : 1; this.flash.visible = true; this.flash.position.copy(at); this.flash.position.y += .3;
    this.dust.forEach((s, i) => { s.position.copy(at); s.position.y = Math.max(this.floor + .3, at.y); const up = i < DUST * .55; s.v.set(r() * (up ? 2.2 : 8), up ? 5 + Math.random() * 13 : .6 + Math.random() * 1.5, r() * (up ? 2.2 : 8)).multiplyScalar(big); s.size = (.9 + Math.random() * 1.1) * big; s.life = 1.8 + Math.random() * 2.2; s.pale = onTarget ? .25 : 0; });
    this.bits.forEach((c) => { c.p.copy(at); c.v.set(r() * 6, 5 + Math.random() * 12, r() * 6 - 2).multiplyScalar(big); c.s = (.04 + Math.random() ** 3 * .16) * (onTarget ? .6 : 1); c.a = Math.random() * 6; }); this.clods.visible = true;
    this.sparks.forEach((s) => { s.position.copy(at); s.v.set(r() * 13, 2 + Math.random() * 10, r() * 13 - 5); s.size = .16 + Math.random() * .25; });
    if (!onTarget) { const m = this.scorch[this.nextScorch++ % this.scorch.length]; m.visible = true; m.position.set(at.x, this.heightAt(at.x, at.z) + .05, at.z); m.rotation.y = Math.random() * 6; m.scale.setScalar(4.2 + Math.random()); }
  }
  // 着弾したフレームだけ { at, target } を返す
  update(dt, day) {
    let impact = null; const light = day ? 1 : .22;
    this.mark.visible = !!this.aimPoint(this.mark.position);
    for (const t of this.targets) { if (t.down) { t.down = Math.max(0, t.down - dt); } const goal = t.down > 1.2 ? 1.5 : 0; t.v += ((goal - t.tilt) * (goal ? 34 : 9) - t.v * (goal ? 3.4 : 5)) * dt; t.tilt += t.v * dt; if (t.tilt > 1.5) { t.tilt = 1.5; t.v *= -.25; } if (t.tilt < 0) { t.tilt = 0; t.v = 0; } t.hinge.rotation.x = t.tilt; }
    const s = this.shell; if (s) {
      s.at += this.cfg.shell.speed * dt; const k = Math.min(s.at, s.far), l = Math.min(14, k); this.tracer.visible = this.head.visible = true; this.head.position.copy(s.from).addScaledVector(s.dir, k); this.tracer.position.copy(this.head.position).addScaledVector(s.dir, -l / 2); this.tracer.scale.set(1, 1, l); this.tracer.lookAt(this.head.position);
      if (s.at >= s.far) { this.shell = null; this.tracer.visible = this.head.visible = false; if (s.hit) { const t = s.hit === 'ground' ? null : s.hit, at = s.end; if (t) { t.down = this.cfg.targets.standUp; t.v = 9; if (this.aim?.target === t) this.aim = null; } this.burst(at, !!t); impact = { at, target: !!t }; } }
    }
    if (this.t < 5) {
      this.t += dt; const T = this.t, f = Math.max(0, 1 - T / .14); this.flash.visible = f > 0; this.flash.scale.setScalar(5 + T * 30); this.flash.material.opacity = f; this.flash.material.color.set('#ffc27a');
      this.dust.forEach((q) => { const k = Math.min(1, T / q.life); q.visible = k < 1; q.v.multiplyScalar(Math.exp(-dt * 2.1)); q.v.y -= dt * 1.1; q.position.addScaledVector(q.v, dt); q.position.x += dt * .5; if (q.position.y < this.floor + .35) q.position.y = this.floor + .35; q.scale.setScalar(q.size * (1 + 3.6 * Math.sqrt(k))); q.material.opacity = .8 * (1 - k) ** 1.3; q.material.color.setRGB((.40 + q.pale) * light, (.32 + q.pale) * light, (.235 + q.pale) * light); });
      this.sparks.forEach((q) => { const k = T / .55; q.visible = k < 1; q.v.y -= G * dt; q.position.addScaledVector(q.v, dt); q.scale.setScalar(q.size * Math.max(.01, 1 - k)); q.material.color.set('#ffb25a'); });
      const M = Range.M ??= new THREE.Matrix4(), Q = Range.Q ??= new THREE.Quaternion(), E = Range.E ??= new THREE.Euler(), S = Range.S ??= new THREE.Vector3(); let live = false;
      this.bits.forEach((c, i) => { if (c.p.y > this.floor || c.v.y > 0) { c.v.y -= G * dt; c.p.addScaledVector(c.v, dt); c.a += dt * 7; live = true; } if (c.p.y < this.floor) c.p.y = this.floor; this.clods.setMatrixAt(i, M.compose(c.p, Q.setFromEuler(E.set(c.a, c.a * 1.3 + i, i)), S.set(c.s * 1.3, c.s, c.s))); }); this.clods.instanceMatrix.needsUpdate = true; if (!live && T > 4.8) this.clods.visible = false;
    }
    return impact;
  }
  dispose() { this.scene.remove(this.group); this.clods.dispose(); this.bin.forEach((x) => x.dispose()); }
}
