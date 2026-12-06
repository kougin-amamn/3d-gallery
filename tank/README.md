# 10式戦車(演習場)

霧の演習場で、陸上自衛隊の10式戦車を眺め、砲塔を向け、走らせ、姿勢制御を見る3D作品。設計は [docs/design/tank.md](../docs/design/tank.md)。

- 開く: `https://kougin-amamn.github.io/3d-gallery/tank/`
- 確認用: `?q=low|medium|high`(画質)、`?view=b|a|side|rear|low`(最初の視点)
- 確認用の入口: `window.__tank`(ready / pause / resume / advance(秒) / setView / aim(x, y, z) / toggleDrive / look(位置, 注視点, 画角) ※look は戦車の座標)
- three.js r170 を `vendor/three/` に同梱。ビルドなし。外部の3Dモデル・テクスチャは使っていない。
- 番号と部隊名は架空。部隊マークは入れていない。
