// ジャイロ(スマホの傾き)で視点を回す
// ON にした瞬間の向きを基準にし、そこからの回転量だけ、注視点のまわりをカメラが回る
// ドラッグで動かしたら、その位置を新しい基準にする
import * as THREE from 'three';

export class GyroView {
  constructor(camera, controls, cfg) {
    this.camera = camera; this.controls = controls; this.cfg = cfg;
    this.on = false; this.got = false;
    this.q = new THREE.Quaternion(); this.qBase = null; this.euler = new THREE.Euler(); this.fwd = new THREE.Vector3();
    this.base = new THREE.Spherical(); this.target = new THREE.Spherical(); this.cur = new THREE.Spherical();
    this.offset = new THREE.Vector3();
    this.zee = new THREE.Vector3(0, 0, 1); this.q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); this.q0 = new THREE.Quaternion();
    this.onOrient = (e) => {
      if (e.alpha === null && e.beta === null) return;
      this.got = true;
      const D = Math.PI / 180;
      const orient = (screen.orientation?.angle ?? window.orientation ?? 0) * D;
      this.euler.set((e.beta || 0) * D, (e.alpha || 0) * D, -(e.gamma || 0) * D, 'YXZ');
      this.q.setFromEuler(this.euler).multiply(this.q1).multiply(this.q0.setFromAxisAngle(this.zee, -orient));
      if (!this.qBase) this.rebase();
    };
    // ドラッグ中は止め、終わったらその位置を基準にし直す
    controls.addEventListener('start', () => { this.dragging = true; });
    controls.addEventListener('end', () => { this.dragging = false; if (this.on) this.rebase(); });
  }

  // 端末の背面カメラが向く方角と上下の角度(どんな持ち方でも、回す=方角、傾ける=上下に分かれる)
  headElev() {
    const f = this.fwd.set(0, 0, -1).applyQuaternion(this.q);
    return [Math.atan2(-f.x, -f.z), Math.asin(THREE.MathUtils.clamp(f.y, -1, 1))];
  }
  rebase() {
    this.qBase = true; [this.h0, this.e0] = this.headElev();
    this.offset.copy(this.camera.position).sub(this.controls.target);
    this.base.setFromVector3(this.offset); this.cur.copy(this.base);
  }

  // ボタンから呼ぶ。iPhone は許可を求める必要がある。使えなければ理由を返す
  async enable() {
    if (!('DeviceOrientationEvent' in window)) return 'この端末・ブラウザはジャイロに対応していません';
    if (!window.isSecureContext) return 'ジャイロは https で開いたときだけ使えます';
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') return 'ジャイロの使用が許可されませんでした';
      }
    } catch (e) {
      return 'ジャイロの許可を求められませんでした(このページの表示のしかたでは使えない可能性があります)';
    }
    this.qBase = null; this.got = false;
    addEventListener('deviceorientation', this.onOrient);
    // 1.5秒たってもセンサーの値が来なければ、使えないと判断する
    await new Promise((r) => setTimeout(r, 1500));
    if (!this.got) { this.disable(); return 'センサーの値が届きません。Claude の中の表示では使えないため、自分のサイトなどで直接開いてください'; }
    this.on = true;
    return null;
  }
  disable() { this.on = false; removeEventListener('deviceorientation', this.onOrient); }

  update(dt) {
    if (!this.on || !this.qBase || this.dragging) return false;
    const [h, e] = this.headElev();
    let dh = h - this.h0; dh = ((dh + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; // -180〜180°
    const de = e - this.e0;
    const g = this.cfg;
    this.target.radius = this.offset.copy(this.camera.position).sub(this.controls.target).length(); // 拡大縮小はそのまま
    this.target.theta = this.base.theta + g.yawSign * dh * g.gain;
    this.target.phi = THREE.MathUtils.clamp(this.base.phi + g.pitchSign * de * g.gain, 0.15, this.controls.maxPolarAngle);
    const k = 1 - Math.exp(-dt * g.smooth);                         // なめらかに追いかける
    this.cur.radius = this.target.radius;
    this.cur.theta += (this.target.theta - this.cur.theta) * k;
    this.cur.phi += (this.target.phi - this.cur.phi) * k;
    this.offset.setFromSpherical(this.cur);
    this.camera.position.copy(this.controls.target).add(this.offset);
    this.camera.lookAt(this.controls.target);
    return true;
  }
}
