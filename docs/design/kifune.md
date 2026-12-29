# 世界の絶景 貴船神社 設計書

## 目的
京都の貴船神社の本宮を、参道の石段から社殿まで見て回る。朝・昼・夜を切り替えられ、夜は灯籠の明かりを楽しむ。

## 作り方
| 部分 | 作り方 |
|---|---|
| 社殿・石段・灯籠・石垣・桂の御神木・砂利 | Blender(制作元 `kifune.blend`。リポジトリには入れていない)。`tools/export_base.py` → `tools/pack.mjs` で `models/base.glb` に書き出す |
| 木と下草 | `models/plants.glb`(近く・中くらいの2段階)と置き場所 `data/plants.json`。遠くの木は読み込み時に描いた絵の板(`src/plants.js`) |
| 材質 | 今は画像を使わず計算で塗る(画像も使ってよい)(`src/materials.js`)。木目は頂点の `_GR`(部材に沿った座標)、部材ごとの色の差は `_RND` |
| 夜の明かり | 1m の格子に明るさと向きを焼き込んだ `data/night-light.png` |

## 調整値
`data/materials.json`(色・つや・苔)、`times.json`(朝・昼・夜)、`views.json`(見る場所)、`lamps.json`(灯りの位置)。

## ほかの作品と違う点
操作画面は共通の Stage UI ではなく、この作品だけのもの。左上に一覧へ戻るボタン。

## 確認用
`window.kifune` に look(場所名)/ time(朝・昼・夜)/ quality / frame / renderer。

## 変更履歴
- v1.0(2026-12-29): アーティファクト「貴船神社」を 3d-gallery に追加。一覧へ戻るボタンを付けた。base.glb は制作元から書き出し直したもの(元のファイルは大きさの上限で取り出せなかったため)。砂利は1粒約24三角形・3万粒に減らした
