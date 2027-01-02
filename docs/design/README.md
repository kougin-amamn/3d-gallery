# 設計書

3d-gallery の各作品の設計書です。作品を作る前にここで設計を決め、作ったあとに決めたことは各設計書の「変更履歴」に追記します。

| 作品 | 設計書 | 作品のフォルダ |
| --- | --- | --- |
| 静かな水槽 | [aquarium.md](aquarium.md) | `aquarium/` |
| 太陽系ビューア | [solar-system.md](solar-system.md) | `solar-system/` |
| ジェットコースター | [coaster.md](coaster.md) | `coaster/` |
| 10式戦車 | [tank.md](tank.md) | `tank/` |
| 機械式時計 | [clock.md](clock.md) | `clock/` |
| 宝箱 | [treasure.md](treasure.md) | `treasure/` |
| D51 蒸気機関車 | [d51.md](d51.md) | `d51/` |
| 世界の絶景 カッパドキア | [cappadocia.md](cappadocia.md) | `world-views/cappadocia/` |
| 世界の絶景 カレル橋 | [charles-bridge.md](charles-bridge.md) | `world-views/charles-bridge/` |
| 世界の絶景 マチュ・ピチュ | [machu-picchu.md](machu-picchu.md) | `world-views/machu-picchu/` |
| 世界の絶景 サマルカンド | [samarkand.md](samarkand.md) | `world-views/samarkand/` |
| 世界の絶景 タージ・マハル | [taj-mahal.md](taj-mahal.md) | `world-views/taj-mahal/` |
| 世界の絶景 貴船神社 | [kifune.md](kifune.md) | `world-views/kifune/` |
| 木漏れ日の水中林 | [forest.md](forest.md) | `forest/` |
| 共通の操作UI(Stage UI) | [stage-ui.md](stage-ui.md) | `common/` |

## 運用

- 新しい作品の設計書は `docs/design/<作品のフォルダ名>.md` に置く
- 設計を変えたら、コードと同じコミットで設計書も更新する
- 図(埋め込みの図版)は Markdown にしたときに文字の置き換えになっている。図が必要なときは画像として `docs/design/img/` に置く

## 共通の方針

- **画像のテクスチャは、なるべく使わない**(2026-12-29)。形・頂点の色・計算で作る模様(シェーダー)を先に考える。それでは出せないときだけ画像を使い、理由を設計書に書く。
- 外から持ってきた画像は、使ってよい条件のもの(CC0 など)だけにし、出典・作者・ライセンスを作品の `LICENSES.md` か設計書に書く。
- メーカーの商標・ロゴは、画像でも入れない。
- 画像を使うときは重さを抑える: WebP か KTX2 にし、軽量表示では小さい版を読む。
