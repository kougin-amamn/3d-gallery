# 宝箱(Three.js 用)

3d-gallery の作品「宝箱」。設計書: [../docs/design/treasure.md](../docs/design/treasure.md)。左上のボタンで作品一覧へ戻ります。

古びた宝箱と新しい宝箱の3Dモデル、開封の動き、光のエフェクトの一式です。Three.js r170 を同梱し、ビルドなしで動きます。JSON と GLB を読み込むので、https(手元では `python3 -m http.server`)で配信してください。

```text
index.html              動作見本
models/chest_old.glb    古びた宝箱
models/chest_new.glb    新しい宝箱
data/effects.json       結果ごとの色・光・火花・煙の量、抽選の重み、時間
src/chest-effect.js     エフェクト本体(ほかのサイトではこれを使う)
src/main.js             動作見本の画面・光・カメラ
vendor/three/           Three.js r170(MIT)
```

## モデル

- 大きさは箱の幅が 1。原点は箱の底の中心、上が +Y、正面が +Z です。
- 部品は `Chest` の下に `Body`(胴)、`Lid`(フタ)、`Lock`(南京錠)、`Shackle`(錠のつる)。
- 動き `Open`(約3.2秒)に、箱の揺れ、錠前が外れて落ちる、フタが開く、が入っています。

モデルだけを使う場合:

```js
const gltf = await new GLTFLoader().loadAsync('./models/chest_old.glb');
scene.add(gltf.scene);
const mixer = new THREE.AnimationMixer(gltf.scene);
const open = mixer.clipAction(gltf.animations[0]);
open.setLoop(THREE.LoopOnce); open.clampWhenFinished = true; open.play();
// 毎フレーム mixer.update(dt)
```

## エフェクトつきで使う

```js
import { ChestEffect } from './src/chest-effect.js';
const cfg = await (await fetch('./data/effects.json')).json();
const chest = new ChestEffect({ scene, gltf, timing: cfg.timing });
chest.setPixelHeight(renderer.domElement.height, camera.fov);   // 画面の大きさが変わるたびに呼ぶ
chest.on('opened', (rank) => {}).on('closed', () => {});
chest.itemAnchor.add(prize);                                    // 景品。光と一緒に浮かび上がる
chest.play(cfg.ranks.find((r) => r.id === 'jackpot'));          // 開ける
chest.close();                                                  // 閉じる(開ききった後)
// 毎フレーム chest.update(dt)。chest.dim(1→暗い)を太陽光の強さに、chest.shake をカメラの揺れに使う
```

影を使うときは `renderer.shadowMap.enabled = true` にします。箱の中の光が、開いた口の方向だけを照らします。
