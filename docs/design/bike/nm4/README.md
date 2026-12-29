# NM4-01 の形を作るスクリプト(Blender)

`python build.py`(Blender 5.3 の bpy、または `blender -b -P build.py`)で `nm4_raw.glb` と `out_rig.json`(チェーンの道筋・スタンド・ハンドルの軸)を書き出す。
サイトの GLB は gltfpack で圧縮した: 標準 `gltfpack -i nm4_raw.glb -o nm4.glb -c -kn -km`、軽量は `-si 0.45` を足す。

- `lib.py` … 断面をつないで面を張る・回転体・管などの道具。座標は 前 +Z、左 +X、上 +Y、m
- `body.py` … カウル・タンク・シート・テール・背もたれ(横の写真 Car Watch 643/773/02 の画素から測った値は `zy()` で変換)
- `chassis.py` … 車輪・前フォーク・スイングアーム・チェーン・マフラー・灯り・スクリーン・ミラー
- `assemble.py` … 部品の木(Lean / Body / Steer / WheelF / WheelR / Stand / 灯り / Link0・Link1)にまとめて書き出す
