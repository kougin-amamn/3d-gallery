# Aquascape V6 — Natural establishment
V5のオリジナル形状・魚・光学材質を土台に、根／植生／構図を再構築。既存の公開サイト・GitHubは変更していない。

## 参考資料
- ADA Aqua Journal, MAKE & KEEP 'LAYOUT TOOL', https://www.adana.co.jp/en/aquajournal/makeandkeep_017/ — モスを流木に巻き、シダとアヌビアスを石や木に定着させる配置。
- ADA Aqua Journal, Let's learn about moss, https://www.adana.co.jp/en/aquajournal/learn_about_moss/ — 枝の交差・切断面・陰、植栽との境をモスで自然に接続。
- ADA Nature in the Glass 'Change of Season', https://www.adana.co.jp/en/aquajournal/nature_in_the_glass_02/ — 凹型構図、緑と赤の群生、流木上のモスとシダ。
- Tropica, Anubias barteri nana, https://tropica.com/products/anubias-barteri-nana-101-yws — 石・木に根茎を固定し根茎を埋めない生長形態。
- V3から継承: Poly Haven CC0 rock_moss_set_01 / Kless Gyzen、bark_brown_02。https://polyhaven.com/license 。参考写真・動画そのものは同梱しない。
- V5で導入した魚の構造色近似、水草のオリジナル色・法線マップを継承。研究: https://pmc.ncbi.nlm.nih.gov/articles/PMC3024824/ 。
- Three.js MIT: vendor/three/LICENSE.txt。

## 植栽ルール
- Blender BVHTreeで**ワールド座標の実メッシュ表面**を取得し、岩・流木の上面や斜面、枝近傍・境界に根茎を設定。接線方向の候補点を最近接点に投影し、飛びや急変を拒否する。根茎から葉柄、細根、分岐根を生やす。
- アヌビアスとシダ: 18の根茎群、投影された根茎・枝分かれ根と節の葉柄。葉の形状は種類別。葉の完全なメッシュ衝突判定までは行っていない。
- モス: 16パッチ、901の微小な株。実表面法線に向かう付着茎から短い葉を生成。裸石を残し、枝・岩の上部に集中。
- モンテカルロ: 1,665の匍匐群。実底床上の3節以下を連続して辿り、各節から左右対生葉と地面に向かう根を伸ばす。群落の密度・葉の大きさに差をつけ、砂道の周縁に疎密を設ける。
- クリプトコリネ／ロタラ／バリスネリア: 底床との交差を確認し、岩の内部に植えない。左主・右従、赤いロタラを右奥に局所配置、後方のリボン葉の方向を揃え、中央の空間を確保。
- V5の強い床コースティクスを抑制し、前方フィルライトを増加、暗部の質感を維持。

## 反復改善
初回V6レンダーを別エージェントがレビュー。硬景の輪郭は改善した一方、植栽減量により後方の底床境界が露出。後景に疎密のあるリボン葉、前景に追加の匍匐群、岩と枝のモスを追加し全景・接写2枚を再レンダリング。

## 検証
planting-qa.json: 岩・木への接触確認1,076、底床2,279、投影棄却26、接触検査最大誤差0.031061モデル単位（根茎中心の意図した微小オフセットを含む）。実寸センチではない。チェックは根茎・植栽基部等のサンプルであり全頂点の干渉保証ではない。
Web: ルート/Rhizome/Anubias/Java fernの形状をモバイルでも全保持、細かな葉のみ間引く。V5の頂点カラー修正と水中光学シェーダーを継承。GLTFLoaderのパースと色・UV・法線マップ、シェーダー注入、8,000サンプル光学計算、32匹×60秒の遊泳テストを実施。高品質版67.2 MB・155万三角形、モバイル版44.1 MB・120万三角形。V5よりモバイル容量増加のため、さらなるLODが課題。ブラウザ実描画、GPUコンパイル、操作、FPSは環境制約で未確認。

## 使い方
- 別添 aquascape-v6.blend は全景・素材パック済み。メインカメラと2個の接写用カメラ。CPU環境での作業のためレンダリングに粒状ノイズあり。保存blendは52サンプル、GPUとデノイザーが使える環境では高品質再描画可。
- ZIPを展開・ディレクトリで `python -m http.server 8080` を実行し http://localhost:8080 を開く。quality=low/highで固定、autoはモバイル幅で切替。
- 再生成: V5の元blendを入力し `blender -b ../aquarium-v5/aquascape-v5.blend -t 8 --python vegetation.py`。レンダー: `blender -b aquascape-v6.blend -t 8 --python render.py`。Web: `python optimize_web.py habitat.glb`（numpy/scipy/ffmpeg）。V5 tetra.glbを再利用。
- Node: `mkdir -p node_modules; ln -s ../vendor/three node_modules/three`。 `node test-assets.mjs`、`node test-optics.mjs`、`node test-motion.mjs`、`node test-planting.mjs`。
- Blenderの再インポート `blender -b -t 2 --python validate_blender.py`。
- 植物ごとの物理成長／細根の実生態・全葉の厳密衝突・実寸の生体力学は仮想近似。

## 公開版 V6
- 従来版 /aquarium/ をそのまま残し、右上リンクから /aquarium/v6/ を開ける。
- モデルは gzip 圧縮したデータを最大 700 KiB の静的ファイルへ分割。ブラウザで6並列取得し、サイズ検証のうえ復元。高品質版43.5 MB、モバイル版26.4 MB、魚モデル2.2 MB（圧縮転送量、通信ヘッダ等除く）。
- 公開版には Blender ソースファイルそのものは含めない。元編集データと生成スクリプトは別途管理。
- Three.js本体は既存水槽の同一バージョンを使用。addons は互換のものを同梱。
