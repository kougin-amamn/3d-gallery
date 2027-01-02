# BOTANICA 3D｜植物立体図鑑

ソメイヨシノ V3・カナリーヤシ V2・桜の花の拡大標本を収録。
静的ファイルのみで動作する。WebGL2対応ブラウザで、HTTP(S)経由で index.html を開く（ローカルは python -m http.server 等）。

- index.html / style.css: レスポンシブUI
- app.mjs: 植物情報、検索、部位選択、モデルの遅延読み込みとGLB保存
- viewer.mjs: Three.jsビューアー、部位別カメラ
- models/manifest.json: チャンクと展開サイズの管理。低詳細GLB＋高詳細差分をgzip圧縮
- assets/: 元の3Dモデルのレンダリング画像
- vendor/three/: Three.js r170と必要なアドオンを同梱

初回はプレビュー画像を表示し、観察開始後にモデルを読み込む。高精細モードでは低詳細モデルと差分から元のGLBを復元する。端末でのFPS・メモリ使用量は未計測。WebGL非対応時は画像とGLB保存を利用可能。

## 素材
- 幹の樹皮(2027-01-02〜): Poly Haven の実物スキャン(CC0)。Sakura Bark(Charlotte Baglioni)、Tree Bark 03(Rob Tuytel)、Palm Tree Bark(Dimitrios Savva・Rico Cilliers)、Japanese Cedar Bark・Chinese Cedar Bark・Japanese Zelkova Bark・Japanese Camphor Bark・Trident Maple Bark(Charlotte Baglioni)。`textures/` に 2K で同梱。
- ソメイヨシノの樹皮：PumpkinSky、Wikimedia Commons [写真1](https://commons.wikimedia.org/wiki/File:Yoshino_cherry_tree_bark_1.jpg)・[写真2](https://commons.wikimedia.org/wiki/File:Yoshino_cherry_tree_bark_2.jpg)。写真由来の加工テクスチャは [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。
- カナリーヤシ：手続き生成。形態参考 [University of Florida IFAS](https://ask.ifas.ufl.edu/publication/st439)。
- 形状は実測スキャンではなく資料を参考に生成したもの。
