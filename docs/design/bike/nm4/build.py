import sys, math, json
import os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy, bmesh
from mathutils import Vector, Matrix
from lib import *
bpy.ops.wm.read_factory_settings(use_empty=True)
WB=1.645; ZF=WB/2; ZR=-WB/2; RF=0.3126; RR=0.316; CAST=math.radians(33); TRAIL=0.110
# ---------- materials (names are read by js/nm4.js) ----------
M = dict(
 paint=mat('paint',(0.035,0.036,0.04),0.35,0.42), black=mat('black',(0.03,0.03,0.032),0.0,0.62), gloss=mat('gloss',(0.012,0.012,0.014),0.1,0.12),
 seat=mat('seat',(0.045,0.045,0.048),0.0,0.72), chrome=mat('chrome',(0.86,0.87,0.88),1.0,0.08), satin=mat('satin',(0.62,0.63,0.64),0.9,0.32),
 engine=mat('engine',(0.06,0.062,0.066),0.4,0.45), steel=mat('steel',(0.42,0.43,0.45),0.9,0.35), rubber=mat('rubber',(0.02,0.02,0.02),0.0,0.85),
 tyre=mat('tyre',(0.035,0.035,0.037),0.0,0.78), wheel=mat('wheel',(0.025,0.025,0.027),0.3,0.4), disc=mat('disc',(0.62,0.62,0.64),0.9,0.42),
 fork=mat('fork',(0.05,0.05,0.055),0.6,0.3), screen=mat('screen',(0.62,0.66,0.7),0.0,0.05,0.35), lens=mat('lens',(0.8,0.85,0.9),0.0,0.05,0.2),
 amber=mat('amber',(0.95,0.55,0.12),0.0,0.15), red=mat('red',(0.7,0.05,0.04),0.0,0.2), mirror=mat('mirror',(0.85,0.88,0.9),1.0,0.02),
 plate=mat('plate',(0.93,0.93,0.92),0.0,0.6), lamp=mat('lamp',(0.85,0.87,0.9),0.2,0.15), dark=mat('dark',(0.012,0.012,0.013),0.2,0.5),
 clear=mat('clear',(0.75,0.78,0.8),0.0,0.1,0.4), gauge=mat('gauge',(0.01,0.012,0.016),0.0,0.25))
parts = {}      # node -> list of objects
def put(node, o): parts.setdefault(node, []).append(o); return o
def both(node, o, name):
    put(node, o); put(node, mirror_obj(o, name)); return o
def S(z, half): return sym_section(z, half)
def lerp(a, b, t): return a + (b - a) * t
exec(open(os.path.join(HERE, 'body.py')).read())
exec(open(os.path.join(HERE, 'chassis.py')).read())
exec(open(os.path.join(HERE, 'assemble.py')).read())
