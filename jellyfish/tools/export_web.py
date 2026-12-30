# Blender と同じ形(jelly_geom.py)を、ブラウザ用の assets/jelly.bin + jelly.json に書き出す
# 使い方: python3 tools/export_web.py   (numpy だけ。Blender の画面は build_jelly.py)
import os, sys, json, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
import jelly_geom as JG
AS = os.path.join(here, '..', 'assets'); os.makedirs(AS, exist_ok=True)
T3 = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)   # Blender(z上) → three(y上)
blob = bytearray(); MAN = {'unit': '傘の直径 D = 1', 'parts': {}, 'tentacles': {}}

def put(a, ty):
    a = np.ascontiguousarray(a, dtype=ty)
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return {'o': o, 'n': int(a.size), 't': {'<f4': 'f32', '<u4': 'u32', '<u2': 'u16', '<f2': 'f16'}[a.dtype.str]}

J = JG.build_all()
for name in ('bell', 'canals', 'gonads', 'arms', 'manubrium', 'rhopalia'):
    p = J[name]; F = p['F']; T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
    P, Q = T3(p['P']), T3(p['Q'])
    NP_, NQ = JG.vnormals(P, T), JG.vnormals(Q, T)
    if name == 'bell' and (NP_[:, 1] * (P[:, 1] - 0.15)).mean() < 0: NP_, NQ = -NP_, -NQ
    attr = {k: put(v, '<f4') for k, v in p['attr'].items()}
    MAN['parts'][name] = {'v': len(P), 'P': put(P, '<f4'), 'Q': put(Q, '<f4'), 'N': put(NP_, '<f2'), 'M': put(NQ, '<f2'),
                          'i': put(T, '<u4' if len(P) >= 65536 else '<u2'), 'attr': attr}
t = J['tentacles']
MAN['tentacles'] = {'n': len(t['P']), 'P': put(T3(t['P']), '<f4'), 'Q': put(T3(t['Q']), '<f4'), 'N': put(T3(t['N']), '<f4'), 'M': put(T3(t['M']), '<f4'),
                    'length': put(t['length'], '<f4'), 'seed': put(t['seed'], '<f4')}
open(os.path.join(AS, 'jelly.bin'), 'wb').write(blob)
json.dump(MAN, open(os.path.join(AS, 'jelly.json'), 'w'), ensure_ascii=False)
print('jelly.bin', round(len(blob) / 1e6, 2), 'MB', {k: v['v'] for k, v in MAN['parts'].items()})
