# Geometry helpers for the NM4 build. Model coords: x = left, y = up, z = forward (m). Blender coords = (x, -z, y).
import bpy, bmesh, math
from mathutils import Vector, Matrix
def B(p): return Vector((p[0], -p[2], p[1]))
MATS = {}
def mat(name, color=(0.5,0.5,0.5), metal=0.0, rough=0.5, alpha=1.0, emit=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if alpha < 1: b.inputs['Alpha'].default_value = alpha; m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1.0
    MATS[name] = m; return m
def obj_from_bm(bm, name, material, smooth_angle=35, parent=None):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    if smooth_angle is not None:
        # mark sharp edges by angle
        bm2 = bmesh.new(); bm2.from_mesh(me); bm2.edges.ensure_lookup_table()
        lim = math.radians(smooth_angle)
        for e in bm2.edges:
            if len(e.link_faces) == 2:
                if e.calc_face_angle(0) > lim: e.smooth = False
            else: e.smooth = False
        bm2.to_mesh(me); bm2.free()
    if parent: o.parent = parent
    return o
def ring(bm, pts):
    return [bm.verts.new(B(p)) for p in pts]
def bridge(bm, a, b, closed=True):
    n = len(a); fs = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        try: fs.append(bm.faces.new((a[i], a[j], b[j], b[i])))
        except ValueError: pass
    return fs
def loft(sections, name, material, closed=True, caps=True, smooth=14, parent=None, flip=False):
    """sections: list of rings (lists of 3D model points, same count)."""
    bm = bmesh.new(); rings = [ring(bm, s) for s in sections]
    for a, b in zip(rings, rings[1:]): bridge(bm, a, b, closed)
    if caps and closed:
        for r in (rings[0], rings[-1]):
            try: bm.faces.new(r)
            except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if flip:
        for f in bm.faces: f.normal_flip()
    return obj_from_bm(bm, name, material, smooth, parent)
def sym_section(z, half):
    """half: list of (x,y) from top centre (x=0) round the +x side to bottom centre (x=0). Returns full ring of 3D points."""
    pts = [(x, y, z) for x, y in half]
    mirror = [(-x, y, z) for x, y in reversed(half[1:-1])]
    return pts + mirror
def lathe(profile, name, material, segs=48, axis_point=(0,0,0), smooth=40, parent=None, cap=False):
    """profile: list of (r, a) with a along the axle (model x). Revolved around the model x axis through axis_point."""
    bm = bmesh.new(); rings = []
    cx, cy, cz = axis_point
    for i in range(segs):
        t = 2 * math.pi * i / segs
        rings.append(None)
    grid = []
    for (r, a) in profile:
        row = [bm.verts.new(B((cx + a, cy + r * math.cos(2*math.pi*i/segs), cz + r * math.sin(2*math.pi*i/segs)))) for i in range(segs)]
        grid.append(row)
    for a, b in zip(grid, grid[1:]): bridge(bm, a, b, True)
    if cap:
        for r in (grid[0], grid[-1]):
            try: bm.faces.new(r)
            except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(bm, name, material, smooth, parent)
def tube(path, radius, name, material, segs=12, smooth=60, parent=None, caps=True, radii=None):
    """path: list of model points. Sweeps a circle."""
    bm = bmesh.new(); P = [Vector(p) for p in path]; rings = []; prev_n = None
    for i, p in enumerate(P):
        t = (P[min(i+1, len(P)-1)] - P[max(i-1, 0)]).normalized()
        if prev_n is None:
            up = Vector((0,1,0)) if abs(t.y) < .9 else Vector((1,0,0))
            n = t.cross(up).normalized()
        else:
            n = (prev_n - t * prev_n.dot(t)).normalized()
        prev_n = n; b2 = t.cross(n).normalized(); r = radii[i] if radii else radius
        rings.append([bm.verts.new(B(p + (n * math.cos(2*math.pi*k/segs) + b2 * math.sin(2*math.pi*k/segs)) * r)) for k in range(segs)])
    for a, b in zip(rings, rings[1:]): bridge(bm, a, b, True)
    if caps:
        for r in (rings[0], rings[-1]):
            try: bm.faces.new(r)
            except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(bm, name, material, smooth, parent)
def box(c, size, name, material, parent=None, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        p = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))   # model-space dims (x,y,z)
        if rot: p = rot @ p
        v.co = B(Vector(c) + p)
    return obj_from_bm(bm, name, material, 30, parent)
def prism(outline, x0, x1, name, material, parent=None, smooth=30):
    """outline: list of (z,y) in the side view; extruded from x0 to x1 (model x)."""
    a = [(x0, y, z) for z, y in outline]; b = [(x1, y, z) for z, y in outline]
    bm = bmesh.new(); ra = ring(bm, a); rb = ring(bm, b); bridge(bm, ra, rb, True)
    bm.faces.new(ra); bm.faces.new(rb); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(bm, name, material, smooth, parent)
def poly_solid(top, bottom, name, material, parent=None, smooth=30):
    """two rings with the same count (model points) joined as a solid slab"""
    bm = bmesh.new(); ra = ring(bm, top); rb = ring(bm, bottom); bridge(bm, ra, rb, True)
    bm.faces.new(ra); bm.faces.new(rb); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(bm, name, material, smooth, parent)
def empty(name, pos=(0,0,0), parent=None):
    o = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(o); o.location = B(pos)
    if parent: o.parent = parent
    return o
def mirror_obj(o, name):
    c = o.copy(); c.data = o.data.copy(); c.name = name; bpy.context.scene.collection.objects.link(c)
    bm = bmesh.new(); bm.from_mesh(c.data)
    for v in bm.verts: v.co.x = -v.co.x
    for f in bm.faces: f.normal_flip()
    bm.to_mesh(c.data); bm.free(); return c
def lathe_ax(profile, name, material, center, axis, segs=32, smooth=40, parent=None, cap=True):
    """profile (r, a): a along axis (model vector) from center."""
    A = Vector(axis).normalized(); U = A.orthogonal().normalized(); W = A.cross(U); C = Vector(center)
    bm = bmesh.new(); grid = []
    for r, a in profile:
        grid.append([bm.verts.new(B(C + A * a + (U * math.cos(2*math.pi*i/segs) + W * math.sin(2*math.pi*i/segs)) * r)) for i in range(segs)])
    for g1, g2 in zip(grid, grid[1:]): bridge(bm, g1, g2, True)
    if cap:
        for r in (grid[0], grid[-1]):
            try: bm.faces.new(r)
            except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(bm, name, material, smooth, parent)
