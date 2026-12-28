# 木漏れ日の水中林

流木を木々に見立てた水槽の中から、差し込む光と、カージナルテトラの群れ、2匹のエンゼルフィッシュを眺める作品。

- 森・草・魚の形と配置は、Blender の場面から書き出したデータ(`assets/scene.bin`、約2.3MB)
- 水面・光の網目・光の筋は、同じ波(正弦波12本)から計算
- 群れは木とエンゼルフィッシュをよける道筋に沿って泳ぐ。触れると散って戻る
- 朝・昼・夕・夜。水の音は Web Audio で合成

キー: M=音、S=設定、H=操作を隠す。URL: `?view=all|school|angel|path|up`、`?time=morning|day|evening|night`、`?q=low|medium|high`。

設計: `docs/design/forest.md`。調整値: `data/scene.json`・`data/quality.json`。

## 形を作り直すとき

```sh
cd forest
pip install bpy==5.3.1 numpy scipy pillow trimesh embreex
python3 tools/export_web.py   # assets/ を書き直す
```

`tools/build_scene.py` が Blender の場面、`tools/lanes.py` が群れの道筋、`tools/export_web.py` が書き出し。
