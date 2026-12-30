# Blender でミズクラゲを組み立て、写真と同じ向きから描いて比べる
# 使い方: python3 tools/build_jelly.py [出力フォルダ]   (bpy 5.3)。.blend は出力フォルダに保存(公開リポジトリには入れない)
import sys, os, math, numpy as np, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jelly_geom as JG
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.'); os.makedirs(OUT, exist_ok=True)
STATE = os.environ.get('JELLY_STATE', 'relaxed')   # relaxed / contracted(描く形)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def material(name, col, rim, core, alpha_core=0.0):
    """暗い背景で透けて光る見え方: 縁ほど明るい(フレネル)発光 + 透明"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.35
    mx = nt.nodes.new('ShaderNodeMapRange'); mx.inputs['To Min'].default_value = core; mx.inputs['To Max'].default_value = rim
    nt.links.new(lw.outputs['Facing'], mx.inputs['Value'])
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*col, 1); nt.links.new(mx.outputs['Result'], em.inputs['Strength'])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); ad = nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(em.outputs[0], ad.inputs[0]); nt.links.new(tr.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], o.inputs['Surface'])
    return m

MAT = dict(bell=material('傘', (0.85, 0.9, 1.0), 2.2, 0.05), canals=material('管', (1.0, 0.75, 0.9), 1.0, 0.35), gonads=material('生殖腺', (1.0, 0.55, 0.7), 1.6, 0.6),
           arms=material('口腕', (0.9, 0.85, 1.0), 1.6, 0.06), manubrium=material('口', (0.9, 0.8, 0.95), 1.0, 0.2), rhopalia=material('感覚器', (1.0, 0.7, 0.3), 3.0, 2.0),
           tentacles=material('触手', (0.95, 0.9, 1.0), 1.0, 0.5))

def mesh_obj(name, part):
    V = part['P']; F = part['F']
    m = bpy.data.meshes.new(name); m.from_pydata(V.tolist(), [], F.tolist()); m.update()
    o = bpy.data.objects.new(name, m); sc.collection.objects.link(o)
    o.shape_key_add(name='ゆるんだ形'); k = o.shape_key_add(name='縮んだ形')
    k.data.foreach_set('co', part['Q'].astype('f').ravel())
    k.value = 1.0 if STATE == 'contracted' else 0.0
    for p in m.polygons: p.use_smooth = True
    m.materials.append(MAT[name]); return o

J = JG.build_all()
for name in ('bell', 'canals', 'gonads', 'arms', 'manubrium', 'rhopalia'): mesh_obj(name, J[name])

# 触手: 付け根から下へ、少し外へ開きながら垂れる曲線(ゆるんだ形の見本。ブラウザでは拍動で動かす)
T = J['tentacles']; cu = bpy.data.curves.new('触手', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.0009; cu.bevel_resolution = 1
root = T['Q'] if STATE == 'contracted' else T['P']; nrm = T['M'] if STATE == 'contracted' else T['N']
for p0, n0, L, sd in zip(root, nrm, T['length'], T['seed']):
    sp = cu.splines.new('POLY'); sp.points.add(7)
    out = np.array([n0[0], n0[1], 0]); out /= np.linalg.norm(out) + 1e-9
    for i in range(8):
        u = i / 7; p = p0 + out * (0.08 + 0.12 * (STATE == 'relaxed')) * L * math.sin(u * 1.4) + np.array([0, 0, -L * u]) + np.array([math.sin(sd * 40 + u * 4), math.cos(sd * 30 + u * 3.5), 0]) * 0.07 * L * u * u
        sp.points[i].co = (*p, 1)
to = bpy.data.objects.new('tentacles', cu); sc.collection.objects.link(to); cu.materials.append(MAT['tentacles'])

# 描画: 黒い背景、Cycles(CPU)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(os.environ.get('JELLY_SAMPLES', 24)); sc.cycles.use_denoising = False
sc.render.resolution_x, sc.render.resolution_y = 600, 450; sc.render.film_transparent = False
w = bpy.data.worlds.new('黒'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1); sc.world = w
sc.view_settings.view_transform = 'AgX'
cam = bpy.data.objects.new('カメラ', bpy.data.cameras.new('カメラ')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 50

VIEWS = dict(side_below=(-22, 2.6, -0.12), side=(-6, 2.6, -0.08), top=(70, 2.6, 0.0))   # 仰角(度)、距離、注視点の高さ
for vname, (elev, dist, tz) in VIEWS.items():
    e = math.radians(elev); cam.location = (0, -dist * math.cos(e), tz + dist * math.sin(e))
    d = np.array([0, 0, tz]) - np.array(cam.location); cam.rotation_euler = (math.atan2(math.hypot(d[0], d[1]), -d[2]), 0, math.atan2(d[1], d[0]) - math.pi / 2)
    sc.render.filepath = os.path.join(OUT, f'blender_{STATE}_{vname}.png'); bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'jelly.blend'))
print('done', OUT)
