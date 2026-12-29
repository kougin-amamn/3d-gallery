# ---------- wheels, steering, swingarm, chain, exhaust, lights ----------
AXF = (0, RF, ZF); AXR = (0, RR, ZR)
D = Vector((0, math.cos(CAST), -math.sin(CAST)))            # steering axis, up and back
GZ = ZF + TRAIL                                             # axis meets the ground
HEAD = Vector((0, .90, GZ - .90 * math.tan(CAST)))           # Steer node origin (on the axis)
def tyre(c, rim, od, w, name):
    h = (od - rim); pr = [(rim + .004, -w * .40), (rim + h * .30, -w * .50), (rim + h * .62, -w * .485), (rim + h * .86, -w * .40), (od - .004, -w * .22), (od, 0), (od - .004, w * .22), (rim + h * .86, w * .40), (rim + h * .62, w * .485), (rim + h * .30, w * .50), (rim + .004, w * .40), (rim, w * .30), (rim, -w * .30), (rim + .004, -w * .40)]
    return lathe_ax(pr, name, M['tyre'], c, (1, 0, 0), 96, 30, cap=False)
def rim_hub(c, rim, w, name, spokes=10):
    objs = [lathe_ax([(rim - .006, -w * .30), (rim + .006, -w * .34), (rim + .010, -w * .30), (rim + .003, -w * .26), (rim - .002, w * .26), (rim + .010, w * .30), (rim + .006, w * .34), (rim - .006, w * .30), (rim - .02, w * .22), (rim - .022, -w * .22), (rim - .006, -w * .30)], name + 'Rim', M['wheel'], c, (1, 0, 0), 96, 35, cap=False)]
    objs.append(lathe_ax([(.0, -.055), (.045, -.055), (.058, -.04), (.06, .04), (.045, .055), (0, .055)], name + 'Hub', M['wheel'], c, (1, 0, 0), 24))
    C = Vector(c)
    for k in range(spokes):
        a = 2 * math.pi * k / spokes + .1; rings = []
        for r, wd, th in [(.05, .030, .030), (.12, .022, .022), (rim - .02, .026, .020)]:
            t = Vector((0, math.cos(a), math.sin(a))); n = Vector((0, -math.sin(a + .12 * (r - .05) / .16), math.cos(a + .12 * (r - .05) / .16)))
            p = C + t * r
            rings.append([p + n * wd / 2 + Vector((th / 2, 0, 0)), p - n * wd / 2 + Vector((th / 2, 0, 0)), p - n * wd / 2 - Vector((th / 2, 0, 0)), p + n * wd / 2 - Vector((th / 2, 0, 0))])
        objs.append(loft(rings, name + 'Spoke%d' % k, M['wheel'], smooth=30))
    return objs
def wave_disc(c, x, ro, ri, waves, name, th=.005):
    C = Vector(c); bm = bmesh.new(); N = waves * 8
    outer = [C + Vector((0, math.cos(2*math.pi*i/N), math.sin(2*math.pi*i/N))) * (ro + .004 * math.sin(2*math.pi*i/N * waves)) for i in range(N)]
    inner = [C + Vector((0, math.cos(2*math.pi*i/N), math.sin(2*math.pi*i/N))) * ri for i in range(N)]
    rows = []
    for dx in (-th / 2, th / 2):
        rows.append([bm.verts.new(B(p + Vector((x + dx, 0, 0)))) for p in outer]); rows.append([bm.verts.new(B(p + Vector((x + dx, 0, 0)))) for p in inner])
    bridge(bm, rows[0], rows[2]); bridge(bm, rows[1], rows[3])
    bridge(bm, rows[0], rows[1]); bridge(bm, rows[2], rows[3])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(bm, name, M['disc'], 30)
# front wheel (node WheelF)
put('TyreF', tyre(AXF, .2286, RF, .120, 'TyreF'))
for o in rim_hub(AXF, .2286, .120, 'WF'): put('WheelF', o)
put('WheelF', wave_disc(AXF, -.068, .158, .118, 12, 'DiscF'))
put('WheelF', lathe_ax([(.118, -.066), (.121, -.068), (.118, -.070), (.112, -.068)], 'CarrierF', M['satin'], AXF, (1, 0, 0), 40, cap=False))
for k in range(6):
    a = k * math.pi / 3 + .3; t = Vector((0, math.cos(a), math.sin(a))); n = Vector((0, -math.sin(a), math.cos(a))); C = Vector(AXF)
    put('WheelF', loft([[C + t * r + n * w + Vector((dx, 0, 0)) for w, dx in ((.012, -.066), (-.012, -.066), (-.012, -.072), (.012, -.072))] for r in (.055, .116)], 'CarrierSpoke%d' % k, M['satin']))
# rear wheel (node WheelR)
put('TyreR', tyre(AXR, .2159, RR, .200, 'TyreR'))
for o in rim_hub(AXR, .2159, .150, 'WR'): put('WheelR', o)
put('WheelR', wave_disc(AXR, -.078, .118, .075, 10, 'DiscR'))
# rear sprocket, 39 teeth, left side
def sprocket(c, x, teeth, name, th=.006):
    pr = .015875 / (2 * math.sin(math.pi / teeth)); C = Vector(c); bm = bmesh.new(); N = teeth * 4; pts = []
    for i in range(N):
        a = 2 * math.pi * i / N; ph = i % 4; r = pr + (.006 if ph in (1, 2) else -.004)
        pts.append(C + Vector((0, math.cos(a), math.sin(a))) * r)
    hole = [C + Vector((0, math.cos(2*math.pi*i/N), math.sin(2*math.pi*i/N))) * (pr * .55) for i in range(N)]
    rows = [[bm.verts.new(B(p + Vector((x + dx, 0, 0)))) for p in pts] for dx in (-th/2, th/2)] + [[bm.verts.new(B(p + Vector((x + dx, 0, 0)))) for p in hole] for dx in (-th/2, th/2)]
    bridge(bm, rows[0], rows[1]); bridge(bm, rows[2], rows[3]); bridge(bm, rows[0], rows[2]); bridge(bm, rows[1], rows[3])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj_from_bm(bm, name, M['satin'], 30), pr
spr, PR_R = sprocket(AXR, .125, 39, 'SprocketR'); put('WheelR', spr)
put('WheelR', lathe_ax([(.0, .07), (.06, .07), (.06, .118), (0, .118)], 'SprHub', M['engine'], AXR, (1, 0, 0), 24))
# swingarm (node Swing), pivot ahead of the rear wheel
PIV = Vector((0, .41, -.13))
for sx in (1, -1):
    x = .135 * sx; a = Vector((x, PIV.y, PIV.z)); b = Vector((x, RR, ZR + .03))
    rings = []
    for t, hh, ww in [(0, .085, .05), (.5, .075, .045), (1, .05, .035)]:
        p = a.lerp(b, t); rings.append([p + Vector((ww/2, hh/2, 0)), p + Vector((-ww/2, hh/2, 0)), p + Vector((-ww/2, -hh/2, 0)), p + Vector((ww/2, -hh/2, 0))])
    put('Swing', loft(rings, 'Arm%d' % sx, M['engine']))
put('Swing', box((0, .42, -.20), (.27, .06, .07), 'ArmBrace', M['engine']))
put('Swing', tube([(.16, .41, -.13), (-.16, .41, -.13)], .022, 'PivotShaft', M['steel'], 14))
put('Swing', box((.135, .335, -.76), (.03, .06, .09), 'Caliper2', M['engine']))
put('Swing', box((-.078, .24, -.92), (.04, .07, .06), 'CaliperR', M['engine'], rot=Matrix.Rotation(-.6, 3, 'X')))
put('Swing', box((.124, .445, -.45), (.008, .02, .36), 'ChainGuard', M['black'], rot=Matrix.Rotation(-.11, 3, 'X')))
# chain path (z, y) around the 17 and 39 tooth sprockets
PR_F = .015875 / (2 * math.sin(math.pi / 17))
def chain_path(cf, cr, rf, rr, n_arc=40):
    import math as m
    dz, dy = cf[0] - cr[0], cf[1] - cr[1]; L = m.hypot(dz, dy); base = m.atan2(dy, dz); g = m.asin((rr - rf) / L)
    top = base + m.pi / 2 + g; bot = base - m.pi / 2 - g          # outward normals of the upper and lower runs
    pts = []
    # around the rear sprocket from the top run backwards to the bottom run
    a0, a1 = top, bot + 2 * m.pi
    for i in range(n_arc + 1): a = a0 + (a1 - a0) * i / n_arc; pts.append((cr[0] + rr * m.cos(a), cr[1] + rr * m.sin(a)))
    b0, b1 = bot, top
    if b1 < b0: b1 += 2 * m.pi
    for i in range(n_arc // 3 + 1): a = b0 + (b1 - b0) * i / (n_arc // 3); pts.append((cf[0] + rf * m.cos(a), cf[1] + rf * m.sin(a)))
    # straights are implicit between arcs; densify them
    out = []
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]; seg = m.hypot(q[0] - p[0], q[1] - p[1]); k = max(1, int(seg / .035))
        for j in range(k): out.append((round(p[0] + (q[0] - p[0]) * j / k, 4), round(p[1] + (q[1] - p[1]) * j / k, 4)))
    tot = sum(m.hypot(out[(i+1)%len(out)][0]-out[i][0], out[(i+1)%len(out)][1]-out[i][1]) for i in range(len(out)))
    return out, tot
CF = [-.075, .395]
for it in range(30):
    pts, total = chain_path(CF, [ZR, RR], PR_F, PR_R)
    links = int(round(total / .015875 / 2)) * 2
    CF[0] += (links * .015875 - total) / 2 * .9
CHAIN = dict(links=links, pitch=.015875, x=.125, radius=PR_R, pts=[[p[0], p[1]] for p in pts], total=total)
print('chain', links, total, CF)
spf, _ = sprocket((0, CF[1], CF[0]), .125, 17, 'SprocketF'); put('Body', spf)
# chain links (root nodes Link0 / Link1, centred at the origin and running along +z)
def link_mesh(name, gap, plate_h):
    objs = []
    for sx in (1, -1):
        outline = [(-.0095, -plate_h * .35), (-.0095, plate_h * .35), (-.004, plate_h / 2), (.004, plate_h / 2), (.0095, plate_h * .35), (.0095, -plate_h * .35), (.004, -plate_h / 2), (-.004, -plate_h / 2)]
        objs.append(prism([(z, y) for z, y in outline], sx * gap, sx * (gap + .0016), name + 'P%d' % sx, M['steel']))
    for z in (-.0079, .0079):
        objs.append(lathe_ax([(.0035, -gap - .002), (.0035, gap + .002)], name + 'Pin', M['satin'], (0, 0, z), (1, 0, 0), 8, cap=True))
    return objs
for o in link_mesh('L0', .0068, .0145): put('Link0', o)
for o in link_mesh('L1', .0050, .0135): put('Link1', o)
# front fork, clamps, fender, caliper (node Steer)
def along(t): return Vector(AXF) + D * t
for sx in (1, -1):
    x = .105 * sx
    put('Steer', tube([along(-.03) + Vector((x, 0, 0)), along(.34) + Vector((x, 0, 0))], .031, 'Slider%d' % sx, M['black'], 16))
    put('Steer', tube([along(.30) + Vector((x, 0, 0)), along(.74) + Vector((x, 0, 0))], .0215, 'Tube%d' % sx, M['fork'], 16))
    put('Steer', tube([along(.0) + Vector((x - .02 * sx, 0, 0)), along(.0) + Vector((x + .02 * sx, 0, 0))], .018, 'AxleEnd%d' % sx, M['satin'], 12))
for t in (.58, .73):
    p = along(t); put('Steer', box((0, p.y, p.z - .01), (.27, .03, .07), 'Clamp%.2f' % t, M['engine'], rot=Matrix.Rotation(-CAST, 3, 'X')))
cp = Vector(AXF) + Vector((0, .10, -.11))
put('Steer', box((-.07, cp.y, cp.z), (.045, .10, .05), 'CaliperF', M['engine'], rot=Matrix.Rotation(.6, 3, 'X')))
fr = []
for k in range(11):
    a = math.radians(lerp(48, 150, k / 10)); r = RF + .026; c = Vector(AXF) + Vector((0, math.sin(a), math.cos(a))) * r; n = Vector((0, math.sin(a), math.cos(a)))
    fr.append([c + Vector((.075, -.01, 0)), c + Vector((.055, 0, 0)) + n * .012, c - Vector((.055, 0, 0)) + n * .012, c - Vector((.075, .01, 0)) * 0 - Vector((.075, 0, 0)) - n * .01, c - Vector((.06, 0, 0)) - n * .002, c + Vector((.06, 0, 0)) - n * .002])
put('Steer', loft(fr, 'FenderF', M['black'], smooth=40))
# handlebar, grips, levers, switches
for sx in (1, -1):
    path = [Vector((.03 * sx, .995, .205)), Vector((.12 * sx, 1.005, .195)), Vector((.22 * sx, 1.02, .15)), Vector((.29 * sx, 1.027, .105)), Vector((.37 * sx, 1.03, .085))]
    put('Steer', tube(path, .0127, 'Bar%d' % sx, M['dark'], 12))
    put('Steer', tube([Vector((.255 * sx, 1.025, .113)), Vector((.37 * sx, 1.03, .085))], .0175, 'Grip%d' % sx, M['rubber'], 14))
    put('Steer', box((.225 * sx, 1.035, .135), (.04, .05, .05), 'Switch%d' % sx, M['dark']))
    put('Steer', tube([Vector((.24 * sx, 1.03, .155)), Vector((.31 * sx, 1.036, .15)), Vector((.36 * sx, 1.035, .128))], .006, 'Lever%d' % sx, M['satin'], 8))
    put('Steer', box((.05 * sx, .99, .20), (.035, .05, .035), 'Riser%d' % sx, M['dark']))
put('Steer', box((-.17, 1.06, .155), (.06, .035, .05), 'Master', M['dark']))
put('Steer', box((-.205, 1.042, .14), (.012, .03, .03), 'KillSw', M['red']))
# exhaust (right side)
hp = [(-.06, .47, .52), (-.065, .36, .55), (-.07, .26, .52), (-.08, .205, .42), (-.095, .20, .20), (-.12, .205, -.05), (-.15, .215, -.22), (-.175, .24, -.32), (-.19, .262, -.37)]
put('Body', tube(hp, .021, 'Header', M['chrome'], 14))
cone0 = Vector((-.19, .262, -.37)); can0 = Vector((-.225, .344, -.562)); can1 = Vector((-.238, .388, -.99)); ax = (can1 - can0).normalized()
put('Body', tube([cone0, cone0.lerp(can0, .5), can0], .02, 'Cone', M['chrome'], 24, radii=[.021, .035, .056]))
put('Body', lathe_ax([(.0, -.005), (.054, -.005), (.057, 0), (.057, .41), (.054, .428), (0, .428)], 'Can', M['chrome'], can0, ax, 36, 35))
put('Body', lathe_ax([(.0, .40), (.052, .40), (.054, .428), (.048, .438), (.02, .438), (.02, .43), (0, .43)], 'EndCap', M['black'], can0, ax, 32, 35))
put('Body', lathe_ax([(.017, .40), (.017, .446), (.021, .446), (.021, .40)], 'Tip', M['chrome'], can0, ax, 20, 35, cap=False))
put('Body', box((-.20, .41, -.74), (.05, .03, .10), 'CanMount', M['engine']))
# footboards and pillion steps
for sx in (1, -1):
    put('Body', poly_solid([(sx * .16, .352, .30), (sx * .31, .352, .31), (sx * .31, .372, .50), (sx * .16, .372, .49)], [(sx * .16, .332, .30), (sx * .31, .332, .31), (sx * .31, .352, .50), (sx * .16, .352, .49)], 'Board%d' % sx, M['rubber']))
    put('Body', box((sx * .19, .33, .40), (.05, .03, .16), 'BoardMount%d' % sx, M['engine']))
    put('Body', box((sx * .225, .50, -.585), (.02, .09, .035), 'PegFold%d' % sx, M['chrome'], rot=Matrix.Rotation(.45, 3, 'X')))
# side stand (node Stand), folded backwards; pivot on the left
SP = Vector((.15, .215, -.02)); SF = Vector((.17, .22, -.30))
put('Stand', tube([SP, SP.lerp(SF, .5) + Vector((.005, -.01, 0)), SF], .011, 'StandLeg', M['engine'], 10))
put('Stand', box((SF.x, SF.y - .005, SF.z - .01), (.035, .012, .06), 'StandFoot', M['engine']))
# rear hanger, number plate, reflector, inner fender
put('Body', poly_solid([(.05, .68, -1.03), (-.05, .68, -1.03), (-.06, .61, -1.15), (.06, .61, -1.15)], [(.05, .66, -1.01), (-.05, .66, -1.01), (-.06, .58, -1.13), (.06, .58, -1.13)], 'Hanger', M['black']))
put('Body', box((0, .555, -1.155), (.07, .045, .02), 'ReflBase', M['black']))
put('Body', box((0, .555, -1.168), (.055, .025, .006), 'Reflector', M['red']))
pl = Matrix.Rotation(math.radians(-14), 3, 'X')
put('Body', box((0, .455, -1.22), (.215, .125, .006), 'Plate', M['plate'], rot=pl))
put('Body', box((0, .455, -1.212), (.235, .145, .008), 'PlateBack', M['black'], rot=pl))
ins = []
for k in range(9):
    a = math.radians(lerp(60, 165, k / 8)); c = Vector(AXR) + Vector((0, math.sin(a), math.cos(a))) * (RR + .03); n = Vector((0, math.sin(a), math.cos(a)))
    ins.append([c + Vector((.11, 0, 0)), c - Vector((.11, 0, 0)), c - Vector((.11, 0, 0)) + n * .01, c + Vector((.11, 0, 0)) + n * .01])
put('Body', loft(ins, 'Hugger', M['black'], smooth=40))
# ---------- lights ----------
# head: dark visor in the nose with two LED lamps (low), a centre lamp (high), clear cover
vis = [(.0, .885, .86), (.10, .875, .85), (.125, .80, .87), (.09, .755, .885), (0, .745, .89)]
put('Body', poly_solid([(x, y, z) for x, y, z in vis] + [(-x, y, z) for x, y, z in reversed(vis[1:-1])], [(x, y, z - .05) for x, y, z in vis] + [(-x, y, z - .05) for x, y, z in reversed(vis[1:-1])], 'Visor', M['dark']))
for sx in (1, -1):
    put('LampLow', poly_solid([(sx * .028, .848, .868), (sx * .082, .842, .862), (sx * .086, .832, .864), (sx * .03, .836, .87)], [(sx * .028, .848, .862), (sx * .082, .842, .856), (sx * .086, .832, .858), (sx * .03, .836, .864)], 'Low%d' % sx, M['lamp']))
    put('Body', poly_solid([(sx * .02, .855, .866), (sx * .095, .848, .858), (sx * .10, .825, .862), (sx * .022, .828, .87)], [(sx * .02, .855, .855), (sx * .095, .848, .847), (sx * .10, .825, .851), (sx * .022, .828, .859)], 'LampHouse%d' % sx, M['gloss']))
put('LampHigh', poly_solid([(-.035, .808, .877), (.035, .808, .877), (.03, .798, .879), (-.03, .798, .879)], [(-.035, .808, .871), (.035, .808, .871), (.03, .798, .873), (-.03, .798, .873)], 'High', M['lamp']))
put('HeadLens', poly_solid([(x, y, z + .012) for x, y, z in vis] + [(-x, y, z + .012) for x, y, z in reversed(vis[1:-1])], [(x, y, z + .008) for x, y, z in vis] + [(-x, y, z + .008) for x, y, z in reversed(vis[1:-1])], 'HeadLens', M['lens']))
# position lamps: clear strips along the lower front edge of each wing
for sx in (1, -1):
    a = zy(668, 247); b = zy(708, 224)
    put('LampPos', poly_solid([(sx * .14, a[1] + .012, a[0]), (sx * .24, b[1] + .012, b[0])] + [(sx * .24, b[1], b[0]), (sx * .14, a[1], a[0])], [(sx * .145, a[1] + .012, a[0] - .01), (sx * .245, b[1] + .012, b[0] - .01), (sx * .245, b[1], b[0] - .01), (sx * .145, a[1], a[0] - .01)], 'Pos%d' % sx, M['lamp']))
put('SigFL', box((.16, .705, .905), (.07, .03, .02), 'SigFL', M['amber'], rot=Matrix.Rotation(.35, 3, 'Y')))
put('SigFR', box((-.16, .705, .905), (.07, .03, .02), 'SigFR', M['amber'], rot=Matrix.Rotation(-.35, 3, 'Y')))
# tail: LED strip with eight dots across the back of the tail unit, smoked cover
TL = []
for k in range(8):
    x = lerp(-.075, .075, k / 7); y = .757 - 10 * x * x * .1; TL.append((x, y))
    put('TailLamp', lathe_ax([(0, 0), (.0055, 0), (.0055, -.003), (0, -.004)], 'Dot%d' % k, M['red'], (x, y, -1.042 + 2.2 * x * x), (0, .25, -1), 12))
put('TailLamp', poly_solid([(.095, .765, -1.04 + .02), (-.095, .765, -1.04 + .02), (-.095, .745, -1.04 + .02), (.095, .745, -1.04 + .02)], [(.095, .765, -1.036), (-.095, .765, -1.036), (-.095, .745, -1.036), (.095, .745, -1.036)], 'TailBar', M['red']))
put('TailLens', box((0, .757, -1.047), (.20, .03, .008), 'TailLens', M['clear'], rot=Matrix.Rotation(math.radians(-14), 3, 'X')))
for sx, nm in ((1, 'SigRL'), (-1, 'SigRR')):
    put('Body', tube([(sx * .05, .60, -1.12), (sx * .13, .605, -1.13)], .008, 'Stalk%d' % sx, M['black'], 8))
    put(nm, lathe_ax([(0, 0), (.012, 0), (.014, .03), (.012, .055), (0, .057)], nm, M['amber'], (sx * .125, .605, -1.13), (sx, .05, -.15), 14))
# screen: tinted, curved, leaning far back
scr = []
for t in [0, .25, .5, .75, 1]:
    z = lerp(.311, .81, t); y = lerp(1.186, .906, t); w = lerp(.175, .135, t)
    scr.append([(x, y - .02 * (x / w) ** 2 - .012 * (1 - (x / w) ** 2) * 0, z - .03 * (x / w) ** 2) for x in [w * (i / 6 * 2 - 1) for i in range(7)]])
rows = scr; bm_s = bmesh.new(); grid = []
for r in rows:
    top = [bm_s.verts.new(B(p)) for p in r]; grid.append(top)
for a, b in zip(grid, grid[1:]): bridge(bm_s, a, b, False)
bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
sc = obj_from_bm(bm_s, 'Screen', M['screen'], 60); mod = sc.modifiers.new('t', 'SOLIDIFY'); mod.thickness = .004
put('Body', sc)
# mirrors built into the rear of the wings
for sx in (1, -1):
    put('Body', poly_solid([(sx * .37, 1.005, .372), (sx * .466, .985, .36), (sx * .462, .925, .36), (sx * .37, .93, .372)], [(sx * .37, 1.005, .335), (sx * .466, .985, .325), (sx * .462, .925, .325), (sx * .37, .93, .335)], 'MirrorBody%d' % sx, M['black']))
    put('Body', poly_solid([(sx * .378, .998, .3335), (sx * .458, .981, .3235), (sx * .455, .930, .3235), (sx * .378, .935, .3335)], [(sx * .378, .998, .331), (sx * .458, .981, .321), (sx * .455, .930, .321), (sx * .378, .935, .331)], 'MirrorGlass%d' % sx, M['mirror']))
# meter pod (the readout is drawn by js/nm4.js)
put('Body', poly_solid([(-.13, 1.06, .44), (.13, 1.06, .44), (.15, 1.015, .395), (-.15, 1.015, .395)], [(-.13, 1.02, .47), (.13, 1.02, .47), (.15, .985, .43), (-.15, .985, .43)], 'MeterPod', M['gauge']))
