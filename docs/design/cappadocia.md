# 世界の絶景 カッパドキア 設計書

## 目的
海外旅行をした気分になれるサイトの1か所目。熱気球のかごに乗り、夜明け前の離陸から日の出、朝の谷までを自分の目線で飛ぶ。

## 参照した写真・映像(Wikimedia Commons。形・色・光の参考のみ。画像は作品に含めない)
- Cappadocia Aerial View (6998755984).jpg / Landscape.jpg … 縦ひだの崖、台地の枯れ草、畑の並び
- Love Valley in Cappadocia (3)(4).JPG、Bagildere Love Valley (Nevit) … 柱の比率、帽子岩、地層の帯
- Cappadocia in the sunrise.jpg、Flying Over Cappadocia 01.jpg、Magnificent Cappadocia sunrise!.jpg … 空の色、金色のもや
- Hot air balloons over valleys near Göreme at dawn … 夜明け前の色、気球の散らばり方
- Cappadocia 4K - TURKEY.webm … 地上で光る気球、ウチヒサル城、村

## 作り方
| 部分 | 作り方 |
|---|---|
| 地形 2.8km 四方 | 谷の線(`build/valleys.json`)→ 水の侵食の計算 → 円錐岩 → Blender のメッシュ(256万点)。サイト用に約62万面 / スマホ約23万面へ削減 |
| 柱・城・村・木 | `build/world.py` で形を作り Blender へ。柱238、家320、木約6500 |
| 気球・かご | `build/objs.py`。かごの編み目は実際に編んだ形を Blender で撮影した模様 |
| 光 | Blender の Cycles で焼き込み。太陽の高さ 5・11・19・30度の4枚、空の光、照り返し。サイト側で太陽の高さに合わせて混ぜる |
| 空・もや・炎・気球の透け | `js/shaders.js` |

## 調整値
`data/scene.json`(空の色、太陽の時刻表、飛行ルート、見どころ、気球の数、画質)。木の位置は `data/trees.json`。

## 実物と違う点
谷・村・城の位置関係は、一周で見られるようにまとめている。エルジェス山までの距離も縮めている(見える大きさは実際に近い)。

## ほかの作品と違う点
操作画面は共通の Stage UI ではなく、この作品だけのもの(ユーザーの希望で、作ったときのまま)。一覧へ戻るボタンは左上。

## 負荷
- タイトル画面を出す前に、全部の形・素材・画像を1回描いて準備を済ませる(飛びはじめの引っかかりをなくすため)
- 画面効果は `js/post.js`。シーンは1回だけまとめ、光のにじみは最後の1枚で重ねる
- 遠くて見えない細かい模様は読まない
- 1コマの時間を測って解像度を選ぶ。下げても速くならなければ元に戻す。基準は `data/scene.json` の `tuning`。決めた値はブラウザに覚えておき、次回の最初から使う

## 作り直す手順(制作用の一式 cappadocia-balloon.zip の build フォルダで。このリポジトリには入れていない)
terrain.py → albedo.py → world.py → objs.py → tex.py → bake.py(約13分)→ raw.py → pack.mjs

## 確認用
`?test` で自動再生を止める。`window.__cappadocia` に goto / advance / render / info。`?q=high` `?q=mobile` で画質を固定。

## 変更履歴
- v1.0(2026-12-28): 「世界の絶景」の第1弾として 3d-gallery に追加
- v1.1(2026-12-28): 一覧へ戻るボタンを追加。飛びはじめを軽くした(見た目は同じ)
