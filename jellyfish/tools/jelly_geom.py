# ミズクラゲ1匹の形(numpy だけ)。寸法は docs/design/jellyfish.md の寸法表。傘の直径 D = 1、z が上、縁の中心が原点
# 各部位は「ゆるんだ形 P」と「縮んだ形 Q」を同じ頂点の並びで持つ(Blender ではシェイプキー、ブラウザでは補間)
import numpy as np

G = dict(
    H=0.35,             # ゆるんだ傘の高さ
    Rc=0.395, Hc=0.41,  # 縮んだ傘の半径と高さ(直径 0.75、高さは直径の 0.55)
    flex0=0.68, flex=0.55,   # 縮むとき、縁の側(s>flex0)が内へ曲がる角度(rad)
    t_apex=0.10, t_margin=0.018,
    lappet=0.016,       # 8つの弁の深さ
    n_theta=192, n_s=40,
    tent_n=384, tent_s=0.975,
    arm_len=0.78, arm_w=0.085,   # 長さは付け根(口)から。写真では縁から 0.56 D 下まで垂れる
    gon_r=0.145, gon_rad=0.0775, gon_band=0.035,
    canal_r=0.0045,
)

def _outer(s, state):
    """傘の外側の輪郭(縦断面)。s: 0 頂点 → 1 縁。返り値 r, z, 外向きの法線 (nr, nz)"""
    a = s * np.pi / 2
    R, H = (0.5, G['H']) if state == 0 else (G['Rc'], G['Hc'])
    r, z = R * np.sin(a), H * np.cos(a)
    nr, nz = r / R**2, z / H**2
    l = np.hypot(nr, nz); nr, nz = nr / l, nz / l
    if state == 1:   # 縁の側を内側(下・中心向き)へ曲げる
        s0 = G['flex0']; a0 = s0 * np.pi / 2; r0, z0 = R * np.sin(a0), H * np.cos(a0)
        k = np.clip((s - s0) / (1 - s0), 0, 1) ** 2 * G['flex']
        dr, dz = r - r0, z - z0; c, sn = np.cos(k), -np.sin(k)   # 縁の側を下・内へ回す
        r, z = np.where(s > s0, r0 + dr * c - dz * sn, r), np.where(s > s0, z0 + dr * sn + dz * c, z)
        nr, nz = np.where(s > s0, nr * c - nz * sn, nr), np.where(s > s0, nr * sn + nz * c, nz)
    return r, z, nr, nz

def thick(s): return G['t_apex'] * (1 - s) ** 1.3 + G['t_margin']

def lobe(theta, s):
    """8つの弁(弁の中心は 0°, 45°…、くぼみは 22.5°…)。縁ほど効く"""
    return 1 + G['lappet'] * (np.abs(np.cos(4 * theta)) ** 0.6 * 2 - 1) * s ** 8

def surf(s, theta, state, depth=0.0):
    """外面から内へ depth*厚み だけ入った点(depth=0 外面、1 内面)。返り値 (…,3), 外向き法線 (…,3)"""
    r, z, nr, nz = _outer(s, state)
    t = thick(s) * depth
    r, z = (r - nr * t) * lobe(theta, s), z - nz * t
    P = np.stack([r * np.cos(theta), r * np.sin(theta), z], -1)
    N = np.stack([nr * np.cos(theta), nr * np.sin(theta), nz], -1)
    return P, N

def grid_faces(nu, nv, wrap_v=True):
    F = []
    for i in range(nu - 1):
        for j in range(nv if wrap_v else nv - 1):
            a, b = i * nv + j, i * nv + (j + 1) % nv
            F.append([a, a + nv, b + nv, b])
    return np.array(F)

def bell():
    """傘: 外面 → 縁の丸み → 内面 を1枚の閉じた殻に。属性 s(頂点0→縁1→内面の頂点2)"""
    nt, ns = G['n_theta'], G['n_s']
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    s = np.linspace(0, 1, ns) ** 0.8          # 縁の近くを細かく
    rows = [(si, 0.0) for si in s] + [(1.0, d) for d in (0.25, 0.5, 0.75)] + [(si, 1.0) for si in s[::-1]]
    out = {}
    for st in (0, 1):
        V, N = [], []
        for si, d in rows:
            S = np.full(nt, max(si, 1e-4)); p, n = surf(S, th, st, d)
            if 0 < d < 1:   # 縁の丸み: 外向きにふくらませる
                r, z, nr, nz = _outer(np.ones(1), st); bulge = np.sin(d * np.pi) * thick(1.0) * 0.5
                p = p + np.stack([nr * np.cos(th), nr * np.sin(th), np.full(nt, nz[0])], -1) * bulge
            V.append(p); N.append(n if d < 0.5 else -n)
        out[st] = (np.concatenate(V), np.concatenate(N))
    F = grid_faces(len(rows), nt)
    sval = np.repeat([si if d < 1 else 2 - si for si, d in rows], nt)
    return dict(P=out[0][0], Q=out[1][0], N=out[0][1], F=F, attr=dict(s=sval, inner=np.repeat([d for _, d in rows], nt)))

def tube(path_fn, n, radius, sides=6):
    """path_fn(u, state) → 点の列 (n,3)。両方の形で同じ並びの管"""
    u = np.linspace(0, 1, n); res = {}
    for st in (0, 1):
        C = path_fn(u, st); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        up = np.where(np.abs(T[:, 2:3]) > 0.9, [[1, 0, 0]], [[0, 0, 1]])
        B = np.cross(T, up); B /= np.linalg.norm(B, axis=1, keepdims=True); Nn = np.cross(B, T)
        a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        rr = radius(u) if callable(radius) else np.full(n, radius)
        ring = (np.cos(a)[None, :, None] * B[:, None] + np.sin(a)[None, :, None] * Nn[:, None])
        res[st] = ((C[:, None] + ring * rr[:, None, None]).reshape(-1, 3), ring.reshape(-1, 3))
    F = grid_faces(n, sides)
    return dict(P=res[0][0], Q=res[1][0], N=res[0][1], F=F, attr=dict(u=np.repeat(u, sides)))

def merge(parts):
    P, Q, N, F, A, o = [], [], [], [], {}, 0
    keys = set(k for p in parts for k in p['attr'])
    for p in parts:
        P.append(p['P']); Q.append(p['Q']); N.append(p['N']); F.append(p['F'] + o)
        for k in keys: A.setdefault(k, []).append(p['attr'].get(k, np.zeros(len(p['P']))))
        o += len(p['P'])
    return dict(P=np.concatenate(P), Q=np.concatenate(Q), N=np.concatenate(N), F=np.concatenate(F), attr={k: np.concatenate(v) for k, v in A.items()})

def canals():
    """放射管 16本(枝分かれ 8本は縁の近くで網に)と環状管。内面のすぐ内側"""
    rng = np.random.default_rng(3); parts = []
    def on_inner(s_of_u, th_of_u, wob=rng.uniform(0, 6.28)):
        return lambda u, st: surf(s_of_u(u), th_of_u(u) + 0.007 * np.sin(s_of_u(u) * 30 + wob), st, 0.82)[0]
    for k in range(16):
        th0 = k * np.pi / 8
        branched = k % 2 == 0          # 0°,45°…(正軸・間軸)は枝分かれ、22.5°…(従軸)はまっすぐ
        parts.append(tube(on_inner(lambda u: 0.22 + 0.78 * u, lambda u, t=th0: np.full_like(u, t)), 40, G['canal_r']))
        if branched:
            for side in (-1, 1):
                for lvl, (s0, dth) in enumerate([(0.42, 0.075), (0.58, 0.035), (0.58, 0.115), (0.74, 0.02), (0.74, 0.055), (0.74, 0.095), (0.74, 0.135)]):
                    w = rng.uniform(0.7, 1.3)
                    parts.append(tube(on_inner(lambda u, s0=s0: s0 + (1 - s0) * u,
                                               lambda u, a=th0 + side * dth * w: th0 + (a - th0) * np.sqrt(np.clip(u * 3, 0, 1))), 28, G['canal_r'] * 0.75))
            for s1 in (0.7, 0.8, 0.9):   # 横のつながり(網)
                parts.append(tube(on_inner(lambda u, s1=s1: np.full_like(u, s1), lambda u: th0 - 0.11 + 0.22 * u), 10, G['canal_r'] * 0.6))
    parts.append(tube(on_inner(lambda u: np.full_like(u, 0.985), lambda u: u * 2 * np.pi), 192, G['canal_r'] * 1.1))
    return merge(parts)

def gonads():
    """4つの馬蹄形(間軸 45°…)。開いた側は中心向き。帯は細かく波打つ"""
    parts = []
    for k in range(4):
        th0 = np.pi / 4 + k * np.pi / 2; cx, cy = np.cos(th0) * G['gon_r'], np.sin(th0) * G['gon_r']
        def path(u, st, th0=th0, cx=cx, cy=cy):
            a = th0 + np.pi + np.radians(32) + u * np.radians(296)   # 中心向きに 64° 開く
            x, y = cx + np.cos(a) * G['gon_rad'], cy + np.sin(a) * G['gon_rad']
            r, th = np.hypot(x, y), np.arctan2(y, x)
            s = np.arcsin(np.clip(r / 0.5, 0, 1)) / (np.pi / 2)
            return surf(s, th, st, 0.62)[0]
        parts.append(tube(path, 96, lambda u: G['gon_band'] * 0.5 * (0.92 + 0.08 * np.sin(u * 60)), sides=8))
    m = merge(parts); m['attr']['u'] = m['attr']['u']; return m

def arms():
    """口腕 4本(正軸 0°,90°…)。中肋から V 字に開く2枚の帯で、縁は細かく波打つ。属性 u(付け根0→先1)、v(中肋0→縁1)"""
    nu, nv = 160, 9; parts = []
    for k in range(4):
        th = k * np.pi / 2; d = np.array([np.cos(th), np.sin(th), 0]); side = np.array([-np.sin(th), np.cos(th), 0])
        for blade in (-1, 1):
            res = {}
            for st in (0, 1):
                apex = surf(np.array([1e-4]), np.array([0.0]), st, 1.0)[0][0]
                root = apex + np.array([0, 0, -0.045])
                u = np.linspace(0, 1, nu)[:, None]; v = np.linspace(0, 1, nv)[None, :]
                L = G['arm_len']
                cen = root + d * (0.04 + 0.2 * u ** 0.8 + 0.025 * np.sin(u * 4 + k)) + np.array([0, 0, -1]) * L * u + side * 0.03 * np.sin(u * 2.6 + k * 1.3)   # X 字に開きながら垂れる
                w = G['arm_w'] * (1 - 0.65 * u) + 0.012
                fold = np.radians(70)
                bdir = d * np.cos(fold) * 0.6 + side * blade * np.sin(fold)
                frill = (0.0035 * np.sin(u * 420 + blade * 1.3) + 0.012 * np.sin(u * 22 + blade + k)) * v ** 2 * (0.6 + 0.6 * u)   # 細かい縮れ + ゆるい波
                nrm = np.cross(bdir, [0, 0, 1]); nrm = nrm / np.linalg.norm(nrm)
                pts = cen[:, None, :] + bdir[None, None, :] * (w * v)[..., None] + nrm[None, None, :] * frill[..., None]
                res[st] = pts.reshape(-1, 3)
            F = grid_faces(nu, nv, wrap_v=False)
            uu, vv = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing='ij')
            parts.append(dict(P=res[0], Q=res[1], N=np.zeros_like(res[0]), F=F, attr=dict(u=uu.ravel(), v=vv.ravel(), arm=np.full(nu * nv, k))))
    m = merge(parts); m['N'] = vnormals(m['P'], m['F']); return m

def manubrium():
    def path(u, st):
        apex = surf(np.array([1e-4]), np.array([0.0]), st, 1.0)[0][0]
        return apex + np.stack([np.zeros_like(u), np.zeros_like(u), -0.05 * u], -1)
    return tube(path, 8, lambda u: 0.03 + 0.012 * u, sides=12)

def rhopalia():
    parts = []
    for k in range(8):
        th = np.pi / 8 + k * np.pi / 4
        parts.append(tube(lambda u, st, th=th: surf(np.full_like(u, 0.995), np.full_like(u, th), st, 0.5)[0] + np.stack([0 * u, 0 * u, -0.012 + 0.012 * u], -1), 4, 0.0055, sides=6))
    return merge(parts)

def tentacle_roots():
    """縁の触手の付け根(外面の縁の少し上)。角度は弁ごとにそろえ、くぼみ(感覚器)の近くはあける"""
    rng = np.random.default_rng(7); th = []
    while len(th) < G['tent_n']:
        t = rng.uniform(0, 2 * np.pi); m = (t - np.pi / 8) % (np.pi / 4)
        if min(m, np.pi / 4 - m) > 0.03: th.append(t)
    th = np.sort(np.array(th)); S = np.full(len(th), G['tent_s'])
    P, N = surf(S, th, 0, 0.0); Q, M = surf(S, th, 1, 0.0)
    ln = 0.05 + 0.25 * rng.random(len(th)) ** 2.6   # 多くは短く、長いものが混じる(写真)
    return dict(P=P, Q=Q, N=N, M=M, theta=th, length=ln, seed=rng.random(len(th)))

def vnormals(V, F):
    T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V)
    for i in range(3): np.add.at(N, T[:, i], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)

def build_all():
    return dict(bell=bell(), canals=canals(), gonads=gonads(), arms=arms(), manubrium=manubrium(), rhopalia=rhopalia(), tentacles=tentacle_roots())

if __name__ == '__main__':
    J = build_all()
    for k, v in J.items():
        print(k, len(v['P']), 'faces' , len(v.get('F', [])))
    b = J['bell']; print('relaxed D', np.ptp(b['P'][:, 0]).round(3), 'H', np.ptp(b['P'][:, 2]).round(3), ' contracted D', np.ptp(b['Q'][:, 0]).round(3), 'H', np.ptp(b['Q'][:, 2]).round(3))
