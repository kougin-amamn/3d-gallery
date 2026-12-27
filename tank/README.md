# 10式戦車(演習場)

霧の演習場で、陸上自衛隊の10式戦車を眺め、走らせ、的を狙って撃つ3D作品。設計は [docs/design/tank.md](../docs/design/tank.md)。

- 開く: `https://kougin-amamn.github.io/3d-gallery/tank/`
- 確認用: `?q=low|medium|high`(画質)、`?view=b|gun|a|side|rear|low`(最初の視点)、`?time=day|night`(時間帯)
- 確認用の入口: `window.__tank`(pause / resume / advance(秒) / setView / aim(x, y, z) / fire / setLamp / setTime / toggleDrive / useModel / look(位置, 注視点, 画角) ※look は戦車の座標)
- three.js r170 を `vendor/three/` に同梱。ビルドなし。
- 戦車は models/ の GLB(標準・軽量)。画質「高」で標準、ほかは軽量。調整値は data/tank.json、履帯の通り道は data/track.json、音は data/sound.json。
- 音声ファイルは使わず、測った値から音を作る。ボタンを押してから鳴る。
- 番号と部隊名は架空。部隊マークは入れていない。
