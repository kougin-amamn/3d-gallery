#!/usr/bin/env python3
"""植物の GLB を作る(画像テクスチャなし、頂点色とインスタンス化した葉)。

使い方: python3 botanica/tools/make_plant.py ginkgo
  値は botanica/data/plants/<名前>.json。出力は botanica/models/<名前>-low-*.bin / -hi-delta-*.bin
  (gzip、1ファイル 24MB 以下に分割)と manifest.json の更新。
  今は樹形 "excurrent"(まっすぐな幹に枝が段々につく: イチョウ・スギなど)だけ。
"""
import gzip, json, math, struct, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
CHUNK = 24 * 1024 * 1024


# ---------- 形 ----------
def frames(P):
    """折れ線に沿った向きの枠(平行移動法)。ねじれない管を作るため"""
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
    a = np.array([1.0, 0, 0]) if abs(T[0, 1]) > 0.9 else np.array([0, 1.0, 0])
    N = [np.cross(T[0], a)]; N[0] /= np.linalg.norm(N[0])
    for i in range(1, len(P)):
        n = N[-1] - T[i] * np.dot(N[-1], T[i]); N.append(n / (np.linalg.norm(n) + 1e-9))
    N = np.array(N); return T, N, np.cross(T, N)


def tube(P, R, sides, color, ridge=None, cap=True, seed=0):
    """管。ridge=(本数, 深さ, 溝の色) で樹皮の裂け目を刻む。cap で両端をふさぐ(切り口を見せない)"""
    T, N, B = frames(P); th = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    c, s = np.cos(th), np.sin(th); V, C, I, UVs = [], [], [], []
    rs = np.random.default_rng(seed); ph = rs.uniform(0, 6.28, 4)
    y = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    for i in range(len(P)):
        k = np.ones(sides); col = np.tile(np.asarray(color, float), (sides, 1))
        if ridge:
            n, d, fc = ridge; h = y[i]
            wob = 0.9 * np.sin(th * 2 + h * 1.7 + ph[0]) + 0.5 * np.sin(th * 5 - h * 3.1 + ph[1])   # 溝は縦に波打つ
            g = np.clip(np.cos(th * n + wob), 0, 1) ** 4                                             # 縦の深い溝
            brk = np.clip(np.sin(h * 9.0 + th * 3 + ph[2]) * np.sin(h * 4.3 - th * 2 + ph[3]), 0, 1) ** 3  # 樹皮の板を横に区切る割れ目
            fine = 0.5 + 0.5 * np.sin(th * 23 + h * 31 + ph[1]) * np.sin(th * 17 - h * 27 + ph[0])     # コルク状の細かい凹凸
            g = np.clip(g + 0.6 * brk * (1 - g), 0, 1)
            k = 1 - (d * g + 0.004 * fine) / max(R[i], 1e-3)
            t = (g * 0.85 + 0.15 * fine)[:, None]
            col = col * (1 - t) + np.array(fc) * t
            col *= (0.92 + 0.16 * np.sin(th * 7 + h * 13 + ph[2]))[:, None]                          # 色むら
        ring = P[i] + R[i] * k[:, None] * (c[:, None] * N[i] + s[:, None] * B[i])
        V.append(ring); C.append(col); UVs.append(np.stack([th * max(R[i], 0.01), np.full(sides, y[i])], 1))
    V = np.concatenate(V); C = np.concatenate(C); UV = np.concatenate(UVs)
    for i in range(len(P) - 1):
        a = i * sides; b = a + sides
        for j in range(sides):
            j2 = (j + 1) % sides; I += [a + j, a + j2, b + j, a + j2, b + j2, b + j]   # 外向き(反時計回り)
    if cap:   # 両端に中心点を足して扇でふさぐ
        n0 = len(V); V = np.vstack([V, P[0], P[-1]]); C = np.vstack([C, C[0], C[-sides]]); UV = np.vstack([UV, UV[0], UV[-sides]]); last = (len(P) - 1) * sides
        for j in range(sides):
            j2 = (j + 1) % sides; I += [n0, j, j2, n0 + 1, last + j2, last + j]
    return V, C, np.array(I, np.uint32), UV


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def ring_heights(y0, y1, near, dense, coarse):
    """輪切りの高さ。人の目の高さまでは細かく、その上は粗く"""
    a = np.arange(y0, min(near, y1), dense); b = np.arange(max(near, y0), y1, coarse)
    return np.concatenate([a, b, [y1]])


def bark_trunk(P, R, sides, B, rng):
    """樹皮を形で作った幹。B["style"]:
      plates … 縦に長い板状の樹皮が、枝分かれする細い溝で区切られる(イチョウ)。溝は引き伸ばしたボロノイの境目
      scars  … 葉の落ちた跡のひし形の盛り上がりが互い違いに並ぶ(カナリーヤシ)
    根元は B["lobes"] 本の根張りでふくらむ。頂点色で板の上を明るく、溝を暗く"""
    h = P[:, 1]; th = np.linspace(0, 2 * np.pi, sides, endpoint=False); C0 = 2 * np.pi * B["unwrapRadius"]
    X = th[None, :] * B["unwrapRadius"] + 0 * h[:, None]; Y = h[:, None] + 0 * th[None, :]
    disp = np.zeros_like(X); col = np.zeros(X.shape + (3,)); top, low = np.array(B["topColor"]), np.array(B["furrowColor"])
    if B["style"] == "plates":
        sx, sy = B["cell"]; n = int(C0 / sx * (h.max() - h.min() + 1) / sy)
        pts = np.stack([rng.uniform(0, C0, n), rng.uniform(h.min() - 0.5, h.max() + 0.5, n) / B["stretch"]], 1)
        pts = np.concatenate([pts + [dx, 0] for dx in (-C0, 0, C0)]); ids = np.tile(np.arange(n), 3)
        tree = cKDTree(pts); q = np.stack([X.ravel() % C0, Y.ravel() / B["stretch"]], 1)
        # 溝を少しくねらせる(ボロノイの直線をなくす)
        q[:, 0] += 0.012 * np.sin(q[:, 1] * 37 + q[:, 0] * 11); q[:, 1] += 0.004 * np.sin(q[:, 0] * 53)
        d, k = tree.query(q, k=2); edge = (d[:, 1] - d[:, 0]).reshape(X.shape)
        w = B["furrowWidth"]; f = 1 - smooth(edge, 0, w)                                     # 1 = 溝の底
        i1, i2 = ids[k[:, 0]], ids[k[:, 1]]; a1, a2 = np.minimum(i1, i2), np.maximum(i1, i2)
        keep = ((a1 * 73856093 ^ a2 * 19349663) % 1000 / 1000.0).reshape(X.shape)
        f *= smooth(keep, B["openEdges"], B["openEdges"] + 0.15)                              # 一部の境目は溝にしない(溝が途切れ、枝分かれして見える)
        cell = ids[k[:, 0]].reshape(X.shape); cr = np.random.default_rng(7).uniform(-1, 1, n)[cell]
        crack = smooth(np.sin(Y * 41 + cr * 9) * np.sin(X * 29 - cr * 5), 0.75, 1.0) * 0.5     # 板の表面の細い割れ
        fib = np.sin(X * 260 + 3 * np.sin(Y * 23 + cr * 7)) * 0.5 + 0.5                         # 板の表面の縦の繊維
        rim = smooth(edge, w * 0.4, w * 1.6)                                                          # 板の肩(溝のふち)は丸く落ちる
        disp = -B["furrowDepth"] * (f ** 0.6) + B["plateBulge"] * rim * (0.6 + 0.4 * cr) - 0.003 * crack - 0.0015 * fib * (1 - f)
        shade = np.clip(0.55 + 0.45 * rim - 0.85 * f - 0.2 * crack - 0.1 * fib, 0, 1)
        col = low + (top * (1 + 0.12 * cr[..., None]) - low) * shade[..., None]
        moss = smooth(np.cos(th - B["mossSide"]), 0.2, 1.0)[None, :] * smooth(-h, -2.5, -0.2)[:, None] * (1 - f)
        col = col * (1 - 0.18 * moss[..., None]) + np.array(B["mossColor"]) * 0.18 * moss[..., None]
    else:  # scars
        a, b = B["scar"]; tw = B["twist"]
        u = (X + Y * tw) / a; v = Y / b
        row = np.floor(v); u2 = u + 0.5 * (row % 2)                      # 段ごとに半分ずらす
        fu = u2 - np.floor(u2) - 0.5; fv = v - row - 0.5
        rid = (np.floor(u2) * 7.31 + row * 3.17) % 1.0
        half = np.clip(1 - (2 * np.abs(fu) / B["scarFill"]) ** 2, 0, 1) ** 0.6 * 0.5 * B["scarFill"] * (0.9 + 0.2 * rid)   # レンズ形: 横に長く、両端が丸く細る
        dd = np.abs(fv) / np.maximum(half, 1e-4)                          # 0=中心, 1=縁
        boss = smooth(1 - dd, 0.0, 0.22); seam = 1 - smooth(1 - dd, -0.08, 0.06)
        crack = smooth(np.sin(X * 90 + rid * 20) * np.sin(Y * 110 - rid * 13), 0.8, 1) * boss
        lip = smooth(fv, 0.2, 0.5) * (1 - seam)                           # 上の縁が少しめくれる(古い葉柄の切り口)
        disp = B["scarHeight"] * boss + B["lipHeight"] * lip - B["seamDepth"] * seam - 0.004 * crack
        shade = np.clip(0.6 + 0.4 * boss - 0.75 * seam - 0.35 * crack + 0.12 * (rid - 0.5) - 0.15 * smooth(fv, 0.15, 0.5), 0, 1)   # 下向きの面は暗い
        col = low + (top - low) * shade[..., None]
        dry = smooth(h, B["fiberFrom"], B["fiberFrom"] + 0.8)[:, None]    # 上の方は古い繊維で茶色く
        col = col * (1 - 0.5 * dry[..., None]) + np.array(B["fiberColor"]) * 0.5 * dry[..., None]
    lobes = B.get("lobes", 0)
    if lobes:
        ph = rng.uniform(0, 6.28); lb = (0.5 + 0.5 * np.cos(lobes * th + ph + 0.3 * np.sin(3 * th))) ** 2
        flare = B["lobeSize"] * np.exp(-np.maximum(h, 0) / B["lobeHeight"])[:, None] * lb[None, :]
    else: flare = 0
    T, N, Bn = frames(P); Rr = R[:, None] + disp + flare
    V = P[:, None, :] + Rr[..., None] * (np.cos(th)[None, :, None] * N[:, None, :] + np.sin(th)[None, :, None] * Bn[:, None, :])
    V = V.reshape(-1, 3); Cc = np.clip(col.reshape(-1, 3), 0, 1); I = []
    UV = np.stack([X.ravel(), Y.ravel()], 1)   # UV は m 単位(周り, 高さ)。スキャン樹皮の繰り返しは viewer 側で決める
    rows = len(P)
    for i in range(rows - 1):
        a0 = i * sides; b0 = a0 + sides; j = np.arange(sides); j2 = (j + 1) % sides
        I.append(np.stack([a0 + j, a0 + j2, b0 + j, a0 + j2, b0 + j2, b0 + j], 1).ravel())   # 外向き
    n0 = len(V); V = np.vstack([V, P[0], P[-1]]); Cc = np.vstack([Cc, Cc[0], Cc[-1]]); UV = np.vstack([UV, UV[0], UV[-1]]); j = np.arange(sides); j2 = (j + 1) % sides; last = (rows - 1) * sides
    I.append(np.stack([np.full(sides, n0), j, j2], 1).ravel()); I.append(np.stack([np.full(sides, n0 + 1), last + j2, last + j], 1).ravel())
    return V, Cc, np.concatenate(I).astype(np.uint32), UV


def leaf_mesh(L, seg=None, veins=False):
    """扇形の葉(中央に切れ込み)と葉柄。原点が葉柄の付け根、+Y が先、面は XY。
    veins=True で扇の放射状の葉脈(二又に分かれる平行脈)を頂点色の筋で入れる(標本用)"""
    w, p, sp, nt = L["width"], L["petiole"], math.radians(L["spread"]), L["notch"]; seg = seg or L["segments"]
    pw = 0.0012 if not veins else 0.0009
    V = [[-pw, 0, 0], [pw, 0, 0], [-pw * 0.8, p, 0], [pw * 0.8, p, 0]]; I = [0, 1, 2, 2, 1, 3]; C = [[0.55] * 3] * 4
    rings = 1 if not veins else 6
    base = len(V); V.append([0, p, 0]); C.append([0.6] * 3)
    cols = seg * 2 + 1
    for r_i in range(1, rings + 1):
        f = r_i / rings
        for k in range(cols):
            a = -sp / 2 + sp * k / (cols - 1); r = w * f * (1 - nt * math.exp(-(a / 0.09) ** 2)) * (0.97 + 0.03 * math.cos(a * 17) if r_i == rings else 1)
            V.append([r * math.sin(a), p + r * math.cos(a) * 0.82, 0.18 * r * r / w])
            vein = 0.5 + 0.5 * math.cos(a * (14 + 10 * f) * 2)          # 先ほど脈が増える(二又)
            C.append([0.86 + 0.14 * vein ** 8] * 3 if veins else [1.0] * 3)
    for k in range(cols - 1): I += [base, base + 1 + k, base + 2 + k]
    for r_i in range(1, rings):
        a0 = base + 1 + (r_i - 1) * cols; b0 = a0 + cols
        for k in range(cols - 1): I += [a0 + k, b0 + k, a0 + k + 1, a0 + k + 1, b0 + k, b0 + k + 1]
    return np.array(V, np.float32), np.array(I, np.uint32), np.array(C, np.float32)


def simple_leaf(L):
    """鋸歯のある卵形の葉(ケヤキ)。原点が葉柄の付け根、+Y が先、面は XY。中央脈で少し V 字に折れる"""
    l, w, p, n = L["length"], L["width"], L["petiole"], L["teeth"]; m = n * 2
    V = [[-0.0008, 0, 0], [0.0008, 0, 0], [-0.0006, p, 0], [0.0006, p, 0]]; I = [0, 1, 2, 2, 1, 3]
    for i in range(m + 1):
        t = i / m; y = p + l * t; hw = w / 2 * math.sin(math.pi * t ** 0.7) * (1.0 if i % 2 else 1 - L.get("toothDepth", 0.14))   # 奇数点が鋸歯の先
        tip = l * 0.03 * (i % 2) * (L.get("toothDepth", 0.14) > 0)
        V += [[0, y, 0], [-hw, y + tip, 0.15 * hw], [hw, y + tip, 0.15 * hw]]
    for i in range(m):
        a, b = 4 + i * 3, 4 + (i + 1) * 3
        I += [a, a + 1, b, b, a + 1, b + 1, a, b, a + 2, b, b + 2, a + 2]
    V = np.array(V, np.float32); return V, np.array(I, np.uint32), np.ones((len(V), 3), np.float32)


def lobed_leaf(L):
    """掌状に裂けた葉(カエデ)。葉柄の先から放射状に lobes 枚の裂片が広がる。原点が葉柄の付け根、+Y が先"""
    l, n, S, sn, p = L["length"], L["lobes"], math.radians(L["spread"]), L["sinus"], L["petiole"]
    V = [[-0.0008, 0, 0], [0.0008, 0, 0], [-0.0006, p, 0], [0.0006, p, 0], [0, p, 0]]; I = [0, 1, 2, 2, 1, 3]
    for j in range(4 * n + 1):                                 # 裂片ごとに 切れ込み・中・先・中
        th = -S / 2 + S * j / (4 * n); k = min(j // 4, n - 1); d = abs(j - (4 * k + 2)) / 2   # 0=先, 1=切れ込み
        side = (k - (n - 1) / 2) / max((n - 1) / 2, 1); r = l * (1 - L.get("sideShort", 0.3) * side ** 2) * (sn + (1 - sn) * (1 - d) ** L.get("lobeSharp", 1.0))
        if j in (0, 4 * n): r *= L.get("baseNarrow", 1.0)   # 付け根の両端(くさび形の基部)
        V.append([r * math.sin(th), p + r * math.cos(th), 0.12 * r])
    for j in range(4 * n): I += [4, 5 + j, 6 + j]
    V = np.array(V, np.float32); return V, np.array(I, np.uint32), np.ones((len(V), 3), np.float32)


def blossom(L):
    """桜の花1輪。花柄(+Y)の先に、先が少し切れ込んだ花びら5枚が XY 面に開く(少し椀形)。中心ほど頂点色を暗く(紅色がかる)"""
    r, p = L["radius"], L["petiole"]; V = [[-0.0006, 0, 0], [0.0006, 0, 0], [-0.0005, p, 0], [0.0005, p, 0], [0, p, 0]]; I = [0, 1, 2, 2, 1, 3]
    C = [[0.7] * 3] * 4 + [[0.75] * 3]
    for k in range(5):
        a0 = 2 * math.pi * k / 5; base = len(V)
        for da, f in ((-0.55, 0.6), (-0.2, 1.0), (0, 0.84), (0.2, 1.0), (0.55, 0.6))[::L.get("petalStep", 1)]:   # 付け根側・先・切れ込み・先・付け根側(petalStep 2 で3点に間引く)
            a = a0 + da; V.append([r * f * math.sin(a), p + r * f * math.cos(a), 0.3 * r * f]); C.append([1.0] * 3)
        for j in range(len(V) - base - 1): I += [4, base + j, base + j + 1]
    return np.array(V, np.float32), np.array(I, np.uint32), np.array(C, np.float32)


def spray_mesh(L):
    """スギの枝先(小枝の房)。原点が付け根、+Y が先、房は XY 面に広がる。
    針葉は1本ずつ作らず、ぎざぎざの帯を十字に組んだ「縄」で表す(針葉がらせんに付いた小枝の見え方)"""
    ln, sw, n, w = L["length"], L["shootLength"], L["shoots"], L["ropeWidth"]; V, I = [], []
    def rope(a, b, width, teeth, flat=False):
        d = b - a; side = np.cross(d, [0, 0, 1.0]); side = side / (np.linalg.norm(side) + 1e-9)
        for ax in ((side,) if flat else (side, np.array([0, 0, 1.0]))):    # 十字に2枚(flat は1枚)
            base = len(V); V.append(a)
            for k in range(1, teeth * 2 + 1):
                t = k / (teeth * 2); hw = width * ((1 - 0.35 * t) * (1.0 if k % 2 else 0.75) if flat else (1 - 0.7 * t) * (1.0 if k % 2 else 0.35))   # 山と谷を交互に(針葉の先。flat はうろこ葉の浅い波)
                V.append(a + d * t + ax * hw); V.append(a + d * t - ax * hw)
            V.append(b)
            m2 = teeth * 2; L_ = lambda k: base + 1 + (k - 1) * 2; R_ = lambda k: L_(k) + 1; end = base + 1 + m2 * 2
            I.extend([base, L_(1), R_(1)])
            for k in range(1, m2): I.extend([L_(k), L_(k + 1), R_(k), R_(k), L_(k + 1), R_(k + 1)])
            I.extend([L_(m2), end, R_(m2)])
    if L.get("type") == "frond":   # ヒノキ: 平らな房。軸から互い違いに側枝、側枝からさらに小枝(すべて同じ平面)
        rope(np.array([0, 0, 0.0]), np.array([0, ln, 0.0]), w * 1.3, L["teeth"] + 2, True)
        for k in range(n):
            t = 0.15 + 0.8 * k / max(n - 1, 1); o = np.array([0, ln * t, 0.0]); sgn = 1 if k % 2 else -1
            dl = sw * (1.1 - 0.75 * t); d = np.array([sgn * 0.8, 0.6, 0.0]); d /= np.linalg.norm(d); e = o + d * dl
            rope(o, e, w, L["teeth"] + 1, True)
            for q in range(L["sub"]):                                      # 側枝の小枝(先へ向かって斜めに)
                tq = 0.3 + 0.6 * q / max(L["sub"] - 1, 1); oq = o + d * dl * tq; sq = 1 if q % 2 else -1
                dq = d * 0.55 + np.array([-d[1], d[0], 0]) * 0.75 * sq; dq /= np.linalg.norm(dq)
                rope(oq, oq + dq * dl * 0.35 * (1.1 - tq * 0.6), w * 0.85, L["teeth"], True)
        return np.array(V, np.float32), np.array(I, np.uint32), None
    rope(np.array([0, 0, 0.0]), np.array([0, ln, 0.0]), w * 1.2, L["teeth"] + 2)   # 軸
    for k in range(n):
        t = 0.2 + 0.75 * k / max(n - 1, 1); o = np.array([0, ln * t, 0.0]); sgn = 1 if k % 2 else -1
        dl = sw * (1.1 - 0.6 * t); d = np.array([sgn * 0.75, 0.66, 0.08 * sgn]); d /= np.linalg.norm(d)
        rope(o, o + d * dl, w, L["teeth"])
    return np.array(V, np.float32), np.array(I, np.uint32), None


def quat_from(fwd, up):
    """+Y を fwd、+Z をできるだけ up に向ける回転"""
    y = fwd / np.linalg.norm(fwd); z = up - y * np.dot(up, y)
    z = z / (np.linalg.norm(z) + 1e-9) if np.linalg.norm(z) > 1e-6 else np.cross(y, [1, 0, 0])
    x = np.cross(y, z); m = np.array([x, y, z]).T; t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2; return [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
    s = math.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2; q = [0, 0, 0, 0]
    q[i] = s / 4; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; q[3] = (m[k, j] - m[j, k]) / s
    return q


def excurrent(cfg, level, rng):
    """まっすぐな幹に、下ほど長く水平に近い枝が段々につく樹形"""
    H, Tk, Cr, Br, Sp = cfg["height"], cfg["trunk"], cfg["crown"], cfg["branch"], cfg["spur"]
    lv = cfg["levels"][level]; sides = lv["trunkSides"]
    h = ring_heights(-0.15, H, 3.0, lv["ringDense"], lv["ringCoarse"]) if "bark" in cfg else np.linspace(-0.15, H, lv["trunkRings"]); n = len(h)   # 少し地面に埋める
    lean = Tk["lean"] * np.array([np.sin(h / H * 2.1), np.zeros(n), np.sin(h / H * 1.3 + 1)]).T * (h / H)[:, None] * H / 3
    P = np.stack([lean[:, 0], h, lean[:, 2]], 1); t = h / H
    t = np.clip(t, 0, 1); R = Tk["base"] * (1 - t) ** 0.85 + Tk["top"] * t + Tk["flare"] * np.exp(-np.maximum(h, 0) / 0.35)
    trunkR = lambda y: np.interp(y, h, R)
    wood = [bark_trunk(P, R, sides, cfg["bark"], np.random.default_rng(cfg["seed"] + 5)) if "bark" in cfg else tube(P, R, sides, Tk["color"], (Tk["furrows"], Tk["furrowDepth"], Tk["furrowColor"]), seed=cfg["seed"])]
    spurs = []  # (位置, 出る向き)

    def add_spurs(Q, D):
        L = np.linalg.norm(np.diff(Q, axis=0), axis=1).sum(); k = int(L / Sp["every"])
        for u in np.linspace(0.15, 1.0, max(k, 1)):
            i = min(int(u * (len(Q) - 1)), len(Q) - 2); f = u * (len(Q) - 1) - i
            spurs.append((Q[i] * (1 - f) + Q[i + 1] * f, D))

    y, az = Cr["start"], rng.uniform(0, 6.28)
    while y < Cr["end"]:
        tt = (y - Cr["start"]) / (Cr["end"] - Cr["start"]); az += math.radians(137.5) + rng.normal(0, 0.3)
        ang = math.radians(Cr["angleLow"] + (Cr["angleHigh"] - Cr["angleLow"]) * tt + rng.normal(0, 5))
        reach = (Cr["radiusBase"] + (Cr["radiusTop"] - Cr["radiusBase"]) * tt) * rng.uniform(0.8, 1.15)
        L = reach / math.sin(ang); d = np.array([math.sin(ang) * math.cos(az), math.cos(ang), math.sin(ang) * math.sin(az)])
        base = np.array([np.interp(y, h, P[:, 0]), y, np.interp(y, h, P[:, 2])])
        u = np.linspace(0, 1, 9); Q = base + np.outer(u * L, d); Q[0] = base - d * trunkR(y) * 0.3   # 付け根は幹の中から Q[:, 1] += Cr["rise"] * L * u ** 2   # 先が少し上を向く
        r0 = min(Br["radius"] * (1 - 0.55 * tt), trunkR(y) * 0.7); RB = r0 + (Br["tipRadius"] - r0) * u
        wood.append(tube(Q, RB, 7, Br["color"]))
        add_spurs(Q, d)
        for _ in range(rng.integers(*Br["twigs"], endpoint=True)):        # 枝から出る小枝
            uu = rng.uniform(0.25, 0.95); i = int(uu * 8); o = Q[i] + (Q[i + 1] - Q[i]) * (uu * 8 - i)
            side = np.cross(d, [0, 1, 0]); side /= np.linalg.norm(side) + 1e-9
            phi = rng.uniform(0, 6.28); off = side * math.cos(phi) + np.cross(side, d) * math.sin(phi)
            dd = d * 0.55 + off * 0.75 + np.array([0, 0.25, 0]); dd /= np.linalg.norm(dd)
            tl = rng.uniform(*Br["twigLength"]) * (1 - 0.45 * tt); uv = np.linspace(0, 1, 4)
            Q2 = o + np.outer(uv * tl, dd); Q2[:, 1] += 0.1 * tl * uv ** 2
            wood.append(tube(Q2, Br["twigRadius"] * (1 - 0.6 * uv) + 0.002, 5, Br["color"]))
            add_spurs(Q2, dd)
            for _ in range(rng.integers(*Br["subTwigs"], endpoint=True)):   # 小枝からさらに出る細い枝
                u3 = rng.uniform(0.2, 0.9); o3 = Q2[0] + (Q2[-1] - Q2[0]) * u3
                d3 = dd * 0.5 + rng.normal(0, 0.6, 3) + np.array([0, 0.3, 0]); d3 /= np.linalg.norm(d3)
                l3 = rng.uniform(*Br["subLength"]) * (1 - 0.4 * tt); Q3 = o3 + np.outer(np.linspace(0, 1, 3) * l3, d3)
                wood.append(tube(Q3, np.array([0.006, 0.004, 0.0025]), 4, Br["color"])); add_spurs(Q3, d3)
        y += Cr["spacing"] * rng.uniform(0.7, 1.3)

    # 幹の上の方にも短い枝(てっぺんまで葉)
    for yy in np.arange(Cr["end"], H - 0.1, 0.12): spurs.append((np.array([np.interp(yy, h, P[:, 0]), yy, np.interp(yy, h, P[:, 2])]), np.array([rng.normal(), 0.8, rng.normal()])))

    return wood, place_leaves(cfg, lv, spurs, rng)


def place_leaves(cfg, lv, spurs, rng):
    """短枝ごとに数枚の葉を扇に広げる"""
    Lf = cfg["leaf"]; groups = [[] for _ in Lf["colors"]]; keep = lv["leafKeep"]
    for pos, d in spurs:
        side = np.cross(d, [0, 1, 0]); side = side / (np.linalg.norm(side) + 1e-9) if np.linalg.norm(side) > 1e-6 else np.array([1.0, 0, 0])
        for _ in range(rng.integers(*cfg["spur"]["leaves"], endpoint=True)):
            if rng.random() > keep: continue
            phi = rng.uniform(0, 6.28); out = side * math.cos(phi) + np.cross(side, d) * math.sin(phi)
            f = out * 0.8 + d * 0.3 + np.array([0, 0.35 - Lf["droop"] * 0.5, 0]) + rng.normal(0, 0.15, 3); f /= np.linalg.norm(f)
            up = np.array([0, 1.0, 0]) + rng.normal(0, Lf.get("upJitter", 0.35), 3)
            g = rng.choice(len(groups), p=Lf["weights"]); s = rng.uniform(0.8, 1.15)
            groups[g].append((pos + d * cfg["spur"]["length"] + rng.normal(0, 0.008, 3), quat_from(f, up), s))
    return groups

def decurrent(cfg, level, rng):
    """低い所で幹が数本の太枝に分かれ、枝が分かれながら上と外へ広がる樹形(ケヤキのほうき状)"""
    Tk, Lm, Cr, Sp = cfg["trunk"], cfg["limbs"], cfg["crown"], cfg["spur"]; lv = cfg["levels"][level]; F = Tk["forkHeight"]
    h = ring_heights(-0.15, F + Tk.get("above", 0.35), 3.0, lv["ringDense"], lv["ringCoarse"]); t = np.clip(h / F, 0, 1)
    P = np.stack([Tk["lean"] * h, h, np.zeros_like(h)], 1)
    R = Tk["base"] * (1 - t) + Tk["top"] * t + Tk["flare"] * np.exp(-np.maximum(h, 0) / 0.4)
    wood = [bark_trunk(P, R, lv["trunkSides"], cfg["bark"], np.random.default_rng(cfg["seed"] + 5))]
    spurs, cy, RX, RY = [], (Cr["bottom"] + cfg["height"]) / 2, Cr["radius"], (cfg["height"] - Cr["bottom"]) / 2
    inside = lambda q: (q[0] / RX) ** 2 + (q[2] / RX) ** 2 + ((q[1] - cy) / RY) ** 2

    def grow(o, d, L, r, depth):
        out = np.array([d[0], 0, d[2]]); out = out / (np.linalg.norm(out) + 1e-9)
        Q = [o]; dd = d.copy(); seg = 6 if depth < 2 else 4
        for k in range(seg):
            dd = dd + out * Lm["bend"] / seg + np.array([0, Lm["up"] / seg, 0]) + rng.normal(0, Lm["wiggle"], 3); dd /= np.linalg.norm(dd); Q.append(Q[-1] + dd * L / seg)
        Q = np.array(Q); sc = 1.0
        while inside(o + (Q[-1] - o) * sc) > 1 and sc > 0.2: sc *= 0.85   # 樹冠の外へ出ないよう短く
        Q = o + (Q - o) * sc; L *= sc; r1 = max(r * Lm["radiusScale"], Lm["tipRadius"])
        wood.append(tube(Q, np.linspace(r, r1, len(Q)), max(5, min(16, int(r / 0.012) + 5)), Lm["color"]))
        if depth >= Lm["depth"] - Lm["leafDepths"] + 1:        # 先の数段に葉
            n = int(np.linalg.norm(np.diff(Q, axis=0), axis=1).sum() / Sp["every"])
            for u in np.linspace(0.2, 1, max(n, 1)):
                i = min(int(u * (len(Q) - 1)), len(Q) - 2); spurs.append((Q[i] + (Q[i + 1] - Q[i]) * (u * (len(Q) - 1) - i), dd))
        if depth == Lm["depth"]:                               # 最後の枝に細い小枝を並べる
            for _ in range(int(rng.integers(*Lm["twigs"], endpoint=True) * lv.get("twigKeep", 1))):   # 軽量では小枝を間引く
                u = rng.uniform(0.1, 1.0); i = min(int(u * (len(Q) - 1)), len(Q) - 2); po = Q[i] + (Q[i + 1] - Q[i]) * (u * (len(Q) - 1) - i)
                td = dd + rng.normal(0, 0.7, 3) + np.array([0, 0.2, 0]); td /= np.linalg.norm(td); tl = rng.uniform(*Lm["twigLength"])
                Q2 = po + np.outer(np.linspace(0, 1, 3) * tl, td); wood.append(tube(Q2, np.array([0.004, 0.003, 0.0018]), 4, Lm["color"]))
                for v in np.linspace(0.25, 1, max(int(tl / Sp["every"]), 1)): spurs.append((po + td * tl * v, td))
            return
        for c in range(rng.integers(*Lm["children"], endpoint=True)):
            u = 1.0 if c == 0 else rng.uniform(0.3, 0.95); i = min(int(u * (len(Q) - 1)), len(Q) - 2)
            po = Q[i] + (Q[i + 1] - Q[i]) * (u * (len(Q) - 1) - i)
            ax = np.cross(dd, rng.normal(0, 1, 3)); ax /= np.linalg.norm(ax); a = math.radians(rng.uniform(*Lm["childAngle"]))
            nd = dd * math.cos(a) + np.cross(ax, dd) * math.sin(a) + np.array([0, Lm["rise"], 0]); nd /= np.linalg.norm(nd)
            grow(po, nd, L * Lm["lengthScale"] * rng.uniform(0.8, 1.15), r1 * (1 if c == 0 else 0.8), depth + 1)

    top = np.array([Tk["lean"] * F, F, 0]); nL = rng.integers(*Lm["count"], endpoint=True); az0 = rng.uniform(0, 6.28)
    for k in range(nL):
        az = az0 + 6.28 * k / nL + rng.normal(0, 0.25); a = math.radians(rng.uniform(*Lm["angle"]))
        d = np.array([math.sin(a) * math.cos(az), math.cos(a), math.sin(a) * math.sin(az)])
        grow(top - d * Tk["top"] * Lm.get("rootOut", 0.3) + np.array([0, -Lm.get("rootDepth", 0.7), 0]), d, rng.uniform(*Lm["length"]), Lm["radius"] * rng.uniform(0.85, 1.1), 0)
    if Lm.get("leader"):                                       # 中央に立ち上がる枝(頂部を丸く埋める)
        grow(top + np.array([0, -0.5, 0]), np.array([0.05, 1.0, 0.03]) / 1.002, Lm["length"][1], Lm["radius"], 0)
    assert spurs and max(inside(q) for q, _ in spurs) < 1.6, "葉が樹冠の外に大きくはみ出している"
    return wood, place_leaves(cfg, lv, spurs, rng)

# ---------- GLB ----------
def lin(c):
    """JSON の色は見た目(sRGB)で書く。glTF は線形なので変換する"""
    c = np.asarray(c, np.float64); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Glb:
    def __init__(s): s.bin = bytearray(); s.j = {"asset": {"version": "2.0", "generator": "botanica make_plant.py"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "materials": [], "accessors": [], "bufferViews": [], "buffers": [{}]}

    def acc(s, a, kind, target=None, minmax=False):
        a = np.ascontiguousarray(a); s.bin += b"\0" * (-len(s.bin) % 4); off = len(s.bin); s.bin += a.tobytes()
        bv = {"buffer": 0, "byteOffset": off, "byteLength": a.nbytes}
        if target: bv["target"] = target
        s.j["bufferViews"].append(bv)
        ct = {np.float32: 5126, np.uint32: 5125, np.uint16: 5123}[a.dtype.type]
        ac = {"bufferView": len(s.j["bufferViews"]) - 1, "componentType": ct, "count": len(a), "type": kind}
        if minmax: ac["min"] = a.min(0).tolist(); ac["max"] = a.max(0).tolist()
        s.j["accessors"].append(ac); return len(s.j["accessors"]) - 1

    def mat(s, name, color, rough, double=False, seasons=None):
        m = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": lin(color).tolist() + [1], "metallicFactor": 0, "roughnessFactor": rough}}
        if seasons: m["extras"] = {"seasons": {k: lin(v).tolist() for k, v in seasons.items()}}   # 季節ごとの色(線形)
        if double: m["doubleSided"] = True
        s.j["materials"].append(m); return len(s.j["materials"]) - 1

    def mesh(s, name, V, I, mat, C=None, N=None, UV=None):
        V = V.astype(np.float32)
        if N is None: N = normals(V, I)
        attr = {"POSITION": s.acc(V, "VEC3", 34962, True), "NORMAL": s.acc(N.astype(np.float32), "VEC3", 34962)}
        if C is not None: attr["COLOR_0"] = s.acc(lin(C).astype(np.float32), "VEC3", 34962)
        if UV is not None: attr["TEXCOORD_0"] = s.acc(UV.astype(np.float32), "VEC2", 34962)
        idx = I.astype(np.uint16 if V.shape[0] < 65536 else np.uint32)
        s.j["meshes"].append({"name": name, "primitives": [{"attributes": attr, "indices": s.acc(idx, "SCALAR", 34963), "material": mat}]})
        return len(s.j["meshes"]) - 1

    def node(s, name, mesh, inst=None):
        n = {"name": name, "mesh": mesh}
        if inst:
            T, Q, S = (np.array(x, np.float32) for x in zip(*inst))
            n["extensions"] = {"EXT_mesh_gpu_instancing": {"attributes": {"TRANSLATION": s.acc(T, "VEC3"), "ROTATION": s.acc(Q, "VEC4"), "SCALE": s.acc(np.repeat(S[:, None], 3, 1), "VEC3")}}}
            s.j.setdefault("extensionsUsed", []).append("EXT_mesh_gpu_instancing") if "EXT_mesh_gpu_instancing" not in s.j.get("extensionsUsed", []) else None
        s.j["nodes"].append(n); s.j["scenes"][0]["nodes"].append(len(s.j["nodes"]) - 1)

    def bytes(s):
        s.bin += b"\0" * (-len(s.bin) % 4); s.j["buffers"][0]["byteLength"] = len(s.bin)
        js = json.dumps(s.j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
        return struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(s.bin)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(s.bin), 0x004E4942) + bytes(s.bin)


def normals(V, I):
    F = I.reshape(-1, 3); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def season_of(cfg, k):
    S = cfg["leaf"].get("seasons")
    return {name: cols[k % len(cols)] for name, cols in S.items()} if S else None


def specimen(cfg):
    """葉の標本: 長枝の一部と、その上の短枝に葉が集まったところを実寸で"""
    S, Br, Lf = cfg["specimen"], cfg["branch"], cfg["leaf"]; rng = np.random.default_rng(cfg["seed"] + 1)
    g = Glb(); bark = g.mat("Bark | vertex colour", [1, 1, 1], 0.85)
    P = np.array([[-S["shoot"] / 2, 0.0, 0], [0, 0.002, 0], [S["shoot"] / 2, 0.006, 0]])
    parts = [tube(P, np.array([0.0045, 0.004, 0.0035]), 14, Br["color"])]
    sp = np.array([[0, 0.002, 0], [0, S["spur"] * 0.5, 0.001], [0, S["spur"], 0.002]])     # 短枝: 太く短い(葉痕が輪になる)
    parts.append(tube(sp, np.array([0.0042, 0.0046, 0.0038]), 14, [c * 0.9 for c in Br["color"]]))
    Vs, Cs, Is, off = [], [], [], 0
    for V, C, I, _ in parts: Vs.append(V); Cs.append(C); Is.append(I + off); off += len(V)
    g.node("Shoot", g.mesh("Long and short shoot", np.concatenate(Vs), np.concatenate(Is), bark, np.concatenate(Cs)))
    LV, LI, LC = leaf_mesh(Lf, seg=24, veins=True); top = sp[-1]
    leaf = g.mat("Leaf specimen", Lf["colors"][0], 0.5, double=True, seasons=season_of(cfg, 0))
    inst = []
    for i in range(S["leaves"]):
        az = i / S["leaves"] * 6.283 + rng.normal(0, 0.2); out = np.array([math.cos(az), 0, math.sin(az)])
        f = out * 0.75 + np.array([0, 0.55, 0]) + rng.normal(0, 0.06, 3); up = np.array([0, 1.0, 0]) - out * 0.3
        inst.append((top + rng.normal(0, 0.0015, 3), quat_from(f, up), rng.uniform(0.9, 1.08)))
    g.node("Leaves", g.mesh("Leaf (veins)", LV, LI, leaf, LC), inst)
    return g.bytes()


def palm_trunk(cfg, level):
    """カナリーヤシの幹だけを作る(元の GLB の幹と差し替える)"""
    T = cfg["trunk"]; lv = cfg["levels"][level]; h = ring_heights(-0.1, T["height"], 3.0, lv["ringDense"], lv["ringCoarse"])
    t = np.clip(h / T["height"], 0, 1); R = T["base"] + (T["top"] - T["base"]) * t + T["bulge"] * np.sin(np.pi * t) + T["flare"] * np.exp(-np.maximum(h, 0) / 0.4)
    P = np.stack([T["lean"] * t ** 2, h, 0 * h], 1)
    V, C, I, UV = bark_trunk(P, R, lv["trunkSides"], cfg["bark"], np.random.default_rng(cfg["seed"]))
    g = Glb(); m = g.mat("Palm trunk | leaf scars in shape, vertex colour", [1, 1, 1], 0.9)
    g.node("Generated_trunk", g.mesh("Generated trunk", V, I, m, C, UV=UV)); return g.bytes(), {"triangles": len(I) // 3}


def build(cfg, level):
    rng = np.random.default_rng(cfg["seed"]); wood, groups = (decurrent if cfg.get("form") == "decurrent" else excurrent)(cfg, level, rng)
    g = Glb(); bark = g.mat("Bark | vertex colour, furrows in shape", [1, 1, 1], 0.92)
    off = 0; Vs, Cs, Is, Us = [], [], [], []
    for V, C, I, U in wood: Vs.append(V); Cs.append(C); Is.append(I + off); Us.append(U); off += len(V)
    g.node("Trunk_and_branches", g.mesh("Trunk and branches", np.concatenate(Vs), np.concatenate(Is), bark, np.concatenate(Cs), UV=np.concatenate(Us)))
    LV, LI, _ = {"spray": spray_mesh, "frond": spray_mesh, "simple": simple_leaf, "lobed": lobed_leaf, "blossom": blossom}.get(cfg["leaf"].get("type"), leaf_mesh)(cfg["leaf"]); n = 0
    if cfg["leaf"].get("cluster"):                             # 枝先に集まる数枚の葉を1つの束にして並べる数を減らす
        k, sp = cfg["leaf"]["cluster"], math.radians(cfg["leaf"].get("clusterSpread", 110)); Vs, Is = [], []
        for j in range(k):
            a = -sp / 2 + sp * j / max(k - 1, 1); b = 0.35 * (1 if j % 2 else -1)   # 扇に開き、互い違いに少し起こす
            Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); Rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
            Vs.append(LV @ (Rz @ Rx).T); Is.append(LI + j * len(LV))
        LV, LI = np.concatenate(Vs).astype(np.float32), np.concatenate(Is)
    for k, (col, inst) in enumerate(zip(cfg["leaf"]["colors"], groups)):
        m = g.mat(f"Leaf {k + 1}", col, cfg["leaf"].get("roughness", 0.55), double=True, seasons=season_of(cfg, k))
        g.node(f"Leaves_{k + 1}", g.mesh(f"Leaves {k + 1}", LV, LI, m), inst); n += len(inst)
    tris = sum(len(w[2]) // 3 for w in wood) + n * len(LI) // 3
    return g.bytes(), {"leaves": n * cfg["leaf"].get("cluster", 1), "triangles": tris}


def chunks(name, data):
    z = gzip.compress(data, 9); out = []
    for i in range(0, len(z), CHUNK):
        p = f"models/{name}-{i // CHUNK}.bin"; (ROOT / p).write_bytes(z[i:i + CHUNK]); out.append(p)
    return {"chunks": out, "bytes": len(z), "rawBytes": len(data)}


def _winding_check():
    """管の面が外を向いているか(裏返ると幹が透けて見える)"""
    P = np.stack([np.zeros(5), np.linspace(0, 1, 5), np.zeros(5)], 1); R = np.full(5, 0.2)
    for V, C, I, _ in (tube(P, R, 12, [0.5] * 3), bark_trunk(P, R, 24, {"style": "scars", "unwrapRadius": 0.2, "scar": [0.2, 0.1], "twist": 0, "scarFill": 1, "scarHeight": 0, "lipHeight": 0, "seamDepth": 0, "topColor": [1] * 3, "furrowColor": [0] * 3, "fiberFrom": 9, "fiberColor": [0] * 3}, np.random.default_rng(0))):
        F = I.reshape(-1, 3)[: 12 * 4 * 2]; c = V[F].mean(1); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); c[:, 1] = 0
        assert (np.einsum("ij,ij->i", n, c) > 0).mean() > 0.95, "面が内向き"


if __name__ == "__main__":
    _winding_check(); name = sys.argv[1]; cfg = json.loads((ROOT / f"data/plants/{name}.json").read_text())
    if cfg.get("kind") == "trunkOnly":   # 既存の GLB に差し込む幹だけ(gzip しない小さな .glb)
        for lvl in ("low", "high"):
            data, st = palm_trunk(cfg, lvl); (ROOT / f"models/{name}-{lvl}.glb").write_bytes(data); print(name, lvl, st, len(data))
        sys.exit()
    low, sl = build(cfg, "low"); high, sh = build(cfg, "high")
    meta = json.dumps({"size": len(high), "prefix": len(high), "copy": []}).encode()    # 差分の形式に合わせ、全部を入れる
    delta = struct.pack("<I", len(meta)) + meta + high
    man = json.loads((ROOT / "models/manifest.json").read_text())
    for old in list((ROOT / "models").glob(f"{name}-low-*.bin")) + list((ROOT / "models").glob(f"{name}-hi-delta-*.bin")): old.unlink()
    man[name] = {"low": chunks(f"{name}-low", low), "high": chunks(f"{name}-hi-delta", delta), "hiFull": len(high), "stats": {"low": sl, "high": sh}}
    if "specimen" in cfg:
        for old in (ROOT / "models").glob(f"{name}-leaf-*.bin"): old.unlink()
        man[f"{name}-leaf"] = {"low": chunks(f"{name}-leaf", specimen(cfg))}
    (ROOT / "models/manifest.json").write_text(json.dumps(man, ensure_ascii=False))
    print(name, "low", sl, len(low), "high", sh, len(high))

