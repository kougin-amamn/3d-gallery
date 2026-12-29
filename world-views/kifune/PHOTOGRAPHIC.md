# 貴船神社 第3段階：実写素材、植物形状、環境光、建築ストリーミング

2026-12-29。前版 `realistic.html` は変更せず、比較用の `photographic.html` を追加する。
[前回の効果記録](OPTIMIZATION_EFFECTS.md) ／ [アセット検証（GPU不要）](asset-check.html)。

## 実物素材とライセンス
元画像は公開リポジトリ内のCC0の素材ファイルを取得し、Git blob SHA一致を確認しました。素材は貴船神社で撮影した写真ではありません。葉の種の同定も現地との一致を保証しません。

| 用途 | 元素材（CC0） | 処理 |
|---|---|---|
| 一般樹皮 | [ambientCG Bark014](https://ambientcg.com/view?id=Bark014) | 色、法線、粗さ、AO |
| 杉の幹 | [Poly Haven japanese_cedar_bark](https://polyhaven.com/a/japanese_cedar_bark) / Charlotte Baglioni | 色と法線、粗さ・AOはBark014を代用 |
| 石材 | [ambientCG Rock030](https://ambientcg.com/view?id=Rock030) | 岩肌の色と法線、粗さ、AO。既存の石段の色を保持する合成 |
| 林床 | [ambientCG Ground038](https://ambientcg.com/view?id=Ground038) | 色、法線、粗さ、AO |
| 木材 | [ambientCG Planks021](https://ambientcg.com/view?id=Planks021) | 色の明暗・法線・粗さ・AO。朱色の塗装色は既存値を保持 |
| 楓の葉 | [ambientCG LeafSet021](https://ambientcg.com/view?id=LeafSet021) | 4枚の秋色の葉のスキャン。明暗と法線のみ使って緑色は維持。輪郭は既存モデルを維持 |
| 昼の環境光 | [Poly Haven Ninomaru Teien](https://polyhaven.com/a/ninomaru_teien) / Greg Zaal | 二の丸庭園のHDRI、昼の環境反射・間接光。空の背景は既存モデル |

入手元: [fable-cities CREDITS](https://github.com/rawprogress/fable-cities/blob/main/public/assets/CREDITS.md) と各 info.json、[bevy_flora Texture credits](https://github.com/dark-incorporated/bevy_flora/blob/main/src/textures/CREDITS.md)、[Pixal3D HDRI license](https://github.com/TencentARC/Pixal3D/blob/master/assets/hdri/license.txt)。
葉のUV輪郭の測定データは bevy_flora の CC0 葉スキャンから派生した `src/textures/leaves.rs` の数値を参照し、`assets/photographic/leaf-outline.json` に記録。シェーダと変換実装は新規作成。各素材のライセンスは CC0 1.0。素材の改変・再配布を行った。

## 実装
- 実写由来の色（512px）＋パックした法線XY・粗さ・AO（RGBA WebP lossless、標準256px、高画質512px）。非カラーデータは色管理なし。色はsRGB。近景中心に使い、従来の色・苔・葉脈・影を残した。
- 低負荷時は実写材質を停止。標準画質の後読み込みに留め、LOD3以上になったときだけ高精細法線マップを取得。画質メニューの実写素材・庭園HDRIは独立ON/OFF。HDRIはRGBE 512×256からhalf-floatに復号し、PMREM生成。朝・夜の既存照明は維持。
- 近景木11モデルの葉の各輪郭に中心頂点を追加；既存境界の座標はすべて維持。中心を面の法線方向に曲げ、近くで平面的に見える問題を改善する狙い。実測済み輪郭の代替は行っていない。
- 建築GLBをHTTP Rangeでヘッダ・JSON・必要な圧縮bufferViewだけ取得する経路を追加。初期位置の近傍・地面・大きな物体・建築インスタンスを先にし、遠い静的部品と小石を後読み込み。Range非対応・形式未対応・通信エラー時は従来の全GLB経路に復帰。Meshopt本体を再圧縮せず、圧縮ブロックを再配置。実際のHTTP効果は asset-check で確認。
- 前回の画面投影LOD、三角形予算、歩行、静止時停止、植物GLB分割、Impostor、Web Worker、二段階影、夜間データ遅延を継承。

## 効果の検証（CPU・ファイル）
| 指標 | 前回 | 今回 | 判定 |
|---|---:|---:|---|
| 8視点の可視植物の三角形数（標準L2） | 1,396,506 | 1,396,154 | −352、ほぼ同等。全視点下草欠落0 |
| 近景葉の頂点追加 | 0 | 92,557枚 | 輪郭点の全座標を照合し一致 |
| 近景葉のモデル内部三角形数（全11モデル） | 422,522 | 607,636 | +43.81%；画面の予算内で配置を調整 |
| HDRI RGBE変換 | 1024×512 EXR | 512×256 RGBE | 解像度半分、変換相対RMS誤差0.325%（縮小後の線形元データ比較、最大放射輝度984.13→984.0） |
| 標準法線マップ理論GPU画素数 | 512²を使う場合 | 256² | 75%減。高精細に切り替わる場合は元に戻る |
| 建築Range/分割 | 一括GLB | Range＋安全な全取得フォールバック | 実際の植物GLBを53メッシュに復号・再構成して一致。HTTP206/200は合成フィクスチャで検証 |

CPUテスト: `node world-views/kifune/tools/test-photographic.mjs`（Node 22.15+）。実行環境にWebGL対応ブラウザがないため、シェーダのGPU実コンパイル、見た目・実FPSは未確認。アセット検証ページはGLTFLoader + MeshoptDecoderのCPU復号で建築の実データを追加検証する。

## トレードオフ
- 前回版に対し通常の実写・HDRI追加転送は約1.99 MB、さらに高画質法線5枚は約3.36 MB。初期の建築・中景植生とは分離。WebPは転送圧縮でありGPU圧縮ではない。前回の独自ETC2の手続き材質は維持するが、実写材質へのKTX2は未実装。
- 法線・色の実在素材化、中心頂点の曲面化は高精細化の実装だが、写真との一致や画質改善の実測とは区別する。葉のメッシュ数や実物の枝構造までは再構築していない。実写葉スキャンは秋色で種の一致も未確定のため、輪郭を置換せず明暗・法線だけ利用。
- HTTP Range をサーバが無視する場合は軽量化効果なし。Range取得量はヘッダ・重複を含むので、分割GLBサイズと同一ではない。
- 実写背景を全周へ貼り付けることや現地のフォトグラメトリ、Gaussian Splatting、建築のオフラインAO本格ベイク、完全なCSMは引き続き未達。元のBlender制作データと許諾済現地写真セットが必要。

## 再現
`tools/prepare-photographic-assets.py <入力ディレクトリ> assets/photographic`。
入力名はスクリプトに記載（Bark014/Rock030/forest_floor/wood_planks の color/normal/roughness/ao JPG、forest.exr、bark-cedar_color/normal.jpg、leaves-japanese_maple_color/normal.jpg、leaf-outline.json）。FFmpeg、Pillow、NumPyを使用。

## 公開環境での実データ検証（第1回）
2026-12-29、GitHub Pages上の asset-check.html を実行。HTTP 206 Rangeが利用できることを確認。実建築GLBの全212メッシュ・30,717インスタンス・2,332,475三角形が再構成後も完全一致した。初期転送4,043,324 B（元11,518,312 B、約64.90%減）。全区画での累計16,217,208 Bとなり、重複区間が発生した。そのため第2回改修でRangeの絶対バイト位置キャッシュ・既取得区間の差分リクエスト・読み込み後のキャッシュ解放を実装した。合成206試験では全量3,821,756 Bに対して3,821,751 Bの取得、一致を確認。17枚のPBR画像（4,826,504 B）＋RGBE（524,288 B）は公開環境で寸法と復号を確認。

追加のシェーダ検証: Mesa OpenGL ES 3.2ソフトウェアコンパイラで、杉の樹皮・地面・石段・木材・楓の葉の5種類の実際のフラグメントシェーダを、Three.jsのinclude展開、非シャドウ設定とシャドウ/標準材質IBL設定に相当する定義・ループ展開でコンパイル成功（10件）。これは実ブラウザでの完全なプログラムリンク・描画・GPU FPSの検証ではない。


## 公開環境での実データ検証（第2回）
差分キャッシュ改修後の公開ページ `asset-check.html?v=2` では HTTP 200（whole）経路が選ばれた。元11,518,312 Bから再構成した全212メッシュ・30,717インスタンス・2,332,475三角形は一致し、17枚のPBR画像とRGBEも再度復号成功。Rangeが利用できない場合もモデルが欠落しないことを確認。第2回の公開検証では206が得られなかったため、差分キャッシュによる実公開環境の総転送量削減は未計測。第1回の64.90%は206時の初期転送量であり、毎回保証される値ではない。
