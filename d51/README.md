# D51 3Dモデル

- 置き方: このフォルダごと https のサイト(GitHub Pages など)に置き、index.html を開く。
- three.js r170 は vendor/three/ に同梱(importmap で読み込む。3d-gallery の他の作品と同じ)。
- 機関車は models/ の GLB(標準・軽量)。画質に合わせて自動で切り替わる。
- 調整値は data/d51.json、音は data/sound.json。設計の記録は 3d-gallery の docs/design/d51.md。
- ジャイロは https で直接開いたときだけ使える(iPhone は許可が必要)。
- ローカルで試すとき: フォルダで `python3 -m http.server` を実行し http://localhost:8000 を開く(file:// では data/d51.json を読めない)。
- 重いとき: 左下の歯車(設定)を開き、画質で 低 / 最低 を選ぶ(自動でも重いと段階的に下がる)。値は data/d51.json の quality。
