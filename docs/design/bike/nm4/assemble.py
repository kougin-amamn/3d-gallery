# ---------- join per node, set origins, build the node tree, export ----------
for o in list(bpy.context.scene.objects):
    for m in o.modifiers:
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m.name)
ORIGIN = {'WheelF': AXF, 'TyreF': AXF, 'WheelR': AXR, 'TyreR': AXR, 'Stand': tuple(SP), 'Steer': tuple(HEAD)}
PARENT = {'Lean': 'NM4', 'Body': 'Lean', 'Swing': 'Lean', 'WheelR': 'Lean', 'TyreR': 'WheelR', 'Stand': 'Lean', 'Steer': 'Lean', 'WheelF': 'Steer', 'TyreF': 'WheelF',
          'TailLamp': 'Lean', 'TailLens': 'Lean', 'SigRL': 'Lean', 'SigRR': 'Lean', 'LampLow': 'Lean', 'LampHigh': 'Lean', 'LampPos': 'Lean', 'HeadLens': 'Lean', 'SigFL': 'Lean', 'SigFR': 'Lean',
          'Link0': 'NM4', 'Link1': 'NM4'}
for objs in parts.values():
    for o in objs: o.name = 'p_' + o.name
nodes = {}
def world(n): return Vector(ORIGIN.get(n, (0, 0, 0)))
def make(n):
    if n in nodes: return nodes[n]
    par = make(PARENT[n]) if n in PARENT else None
    e = bpy.data.objects.new(n, None); bpy.context.scene.collection.objects.link(e)
    if par: e.parent = par
    w = world(n); pw = world(PARENT[n]) if n in PARENT else Vector((0, 0, 0))
    e.location = B(w - pw); nodes[n] = e; return e
for n in PARENT: make(n)
tris = 0
joined = {}
for n, objs in parts.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = n + 'Mesh'; o.data.name = n + 'Mesh'
    off = B(world(n)); o.data.transform(Matrix.Translation(-off)); o.location = (0, 0, 0); joined[n] = o
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
for n, o in joined.items(): o.parent = nodes[n]
print('triangles', tris)
json.dump({'chain': CHAIN, 'head': list(HEAD), 'stand': {'pivot': list(SP), 'foot': list(SF)}, 'axis': list(D), 'tris': tris}, open(os.path.join(HERE, 'out_rig.json'), 'w'))
bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, 'nm4_raw.glb'), export_format='GLB', export_yup=True, export_apply=True, export_materials='EXPORT', export_normals=True, export_texcoords=False, export_extras=False)
