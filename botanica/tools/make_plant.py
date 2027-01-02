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
    c, s = np.cos(th), np.sin(th); V, C, I = [], [], []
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
        V.append(ring); C.append(col)
    V = np.concatenate(V); C = np.concatenate(C)
    for i in range(len(P) - 1):
        a = i * sides; b = a + sides
        for j in range(sides):
            j2 = (j + 1) % sides; I += [a + j, b + j, a + j2, a + j2, b + j, b + j2]
    if cap:   # 両端に中心点を足して扇でふさぐ
        n0 = len(V); V = np.vstack([V, P[0], P[-1]]); C = np.vstack([C, C[0], C[-sides]]); last = (len(P) - 1) * sides
        for j in range(sides):
            j2 = (j + 1) % sides; I += [n0, j2, j, n0 + 1, last + j, last + j2]
    return V, C, np.array(I, np.uint32)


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
    n = lv["trunkRings"]; h = np.linspace(-0.15, H, n);   # 少し地面に埋める(根元の切り口を見せない)
    h = np.maximum(h, -0.15); lean = Tk["lean"] * np.array([np.sin(h / H * 2.1), np.zeros(n), np.sin(h / H * 1.3 + 1)]).T * (h / H)[:, None] * H / 3
    P = np.stack([lean[:, 0], h, lean[:, 2]], 1); t = h / H
    t = np.clip(t, 0, 1); R = Tk["base"] * (1 - t) ** 0.85 + Tk["top"] * t + Tk["flare"] * np.exp(-np.maximum(h, 0) / 0.35)
    trunkR = lambda y: np.interp(y, h, R)
    wood = [tube(P, R, sides, Tk["color"], (Tk["furrows"], Tk["furrowDepth"], Tk["furrowColor"]), seed=cfg["seed"])]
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

    # 短枝ごとに 3〜5 枚の葉を扇に広げる
    Lf = cfg["leaf"]; groups = [[] for _ in Lf["colors"]]; keep = lv["leafKeep"]
    for pos, d in spurs:
        side = np.cross(d, [0, 1, 0]); side = side / (np.linalg.norm(side) + 1e-9) if np.linalg.norm(side) > 1e-6 else np.array([1.0, 0, 0])
        for _ in range(rng.integers(*cfg["spur"]["leaves"], endpoint=True)):
            if rng.random() > keep: continue
            phi = rng.uniform(0, 6.28); out = side * math.cos(phi) + np.cross(side, d) * math.sin(phi)
            f = out * 0.8 + d * 0.3 + np.array([0, 0.35 - Lf["droop"] * 0.5, 0]) + rng.normal(0, 0.15, 3); f /= np.linalg.norm(f)
            up = np.array([0, 1.0, 0]) + rng.normal(0, 0.35, 3)
            g = rng.choice(len(groups), p=Lf["weights"]); s = rng.uniform(0.8, 1.15)
            groups[g].append((pos + d * cfg["spur"]["length"] + rng.normal(0, 0.008, 3), quat_from(f, up), s))
    return wood, groups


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

    def mesh(s, name, V, I, mat, C=None, N=None):
        V = V.astype(np.float32)
        if N is None: N = normals(V, I)
        attr = {"POSITION": s.acc(V, "VEC3", 34962, True), "NORMAL": s.acc(N.astype(np.float32), "VEC3", 34962)}
        if C is not None: attr["COLOR_0"] = s.acc(lin(C).astype(np.float32), "VEC3", 34962)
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
    for V, C, I in parts: Vs.append(V); Cs.append(C); Is.append(I + off); off += len(V)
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


def build(cfg, level):
    rng = np.random.default_rng(cfg["seed"]); wood, groups = excurrent(cfg, level, rng)
    g = Glb(); bark = g.mat("Bark | vertex colour, furrows in shape", [1, 1, 1], 0.92)
    off = 0; Vs, Cs, Is = [], [], []
    for V, C, I in wood: Vs.append(V); Cs.append(C); Is.append(I + off); off += len(V)
    g.node("Trunk_and_branches", g.mesh("Trunk and branches", np.concatenate(Vs), np.concatenate(Is), bark, np.concatenate(Cs)))
    LV, LI, _ = leaf_mesh(cfg["leaf"]); n = 0
    for k, (col, inst) in enumerate(zip(cfg["leaf"]["colors"], groups)):
        m = g.mat(f"Leaf {k + 1}", col, 0.55, double=True, seasons=season_of(cfg, k))
        g.node(f"Leaves_{k + 1}", g.mesh(f"Leaves {k + 1}", LV, LI, m), inst); n += len(inst)
    tris = sum(len(I) // 3 for _, _, I in wood) + n * len(LI) // 3
    return g.bytes(), {"leaves": n, "triangles": tris}


def chunks(name, data):
    z = gzip.compress(data, 9); out = []
    for i in range(0, len(z), CHUNK):
        p = f"models/{name}-{i // CHUNK}.bin"; (ROOT / p).write_bytes(z[i:i + CHUNK]); out.append(p)
    return {"chunks": out, "bytes": len(z), "rawBytes": len(data)}


if __name__ == "__main__":
    name = sys.argv[1]; cfg = json.loads((ROOT / f"data/plants/{name}.json").read_text())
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
