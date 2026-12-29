"""Resize licensed PBR maps; pack normal XY/roughness/AO and preserve HDR radiance.
Inputs: exact filenames documented in PHOTOGRAPHIC.md. ffmpeg + numpy + pillow.
"""
import pathlib, sys, subprocess, numpy as np
from PIL import Image
src,out=map(pathlib.Path,sys.argv[1:3]);out.mkdir(parents=True,exist_ok=True)
for name,key in [('Bark014','bark'),('Rock030','stone'),('forest_floor','ground'),('wood_planks','wood')]:
 def im(t,mode):return Image.open(src/(name+'-'+t+'.jpg')).convert(mode).resize((512,512),Image.Resampling.LANCZOS)
 albedo=im('color','RGB');albedo.save(out/(key+'-color.webp'),quality=88,method=6)
 n=im('normal','RGB');r=im('roughness','L');a=im('ao','L')
 packed=Image.merge('RGBA',(*n.split()[:2],r,a));packed.save(out/(key+'-nra.webp'),lossless=True,method=6,exact=True)
 Image.merge('RGBA',tuple(ch.resize((256,256),Image.Resampling.LANCZOS) for ch in packed.split())).save(out/(key+'-nra-small.webp'),lossless=True,method=6,exact=True)
# EXR source is 1024x512 linear RGB, FFmpeg gives planar G,B,R float32.
raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(src/'forest.exr'),'-f','rawvideo','-pix_fmt','gbrpf32le','-frames:v','1','-'])
x=np.frombuffer(raw,'<f4').reshape(3,512,1024)[[2,0,1]].transpose(1,2,0)
x=np.maximum(0,x).reshape(256,2,512,2,3).mean((1,3))
v=x.max(2);m,e=np.frexp(v);s=np.where(v>1e-16,m*256/np.maximum(v,1e-16),0)
rgb=np.clip(x*s[:,:,None],0,255).astype(np.uint8);exp=np.where(v>1e-16,e+128,0).astype(np.uint8)
(out/'garden.rgbe').write_bytes(np.dstack([rgb,exp]).tobytes())
decoded=rgb.astype(np.float32)*np.exp2(exp.astype(np.float32)-136)[:,:,None]
print('HDR radiance max',float(x.max()),'RGBE decoded max',float(decoded.max()),'relative RMS',float(np.sqrt(np.mean((x-decoded)**2))/np.sqrt(np.mean(x**2))))
# Species-specific cedar and maple: optional source images and measured outline JSON
# from bevy_flora (CC0 source assets; see PHOTOGRAPHIC.md).
from PIL import ImageDraw
if (src/'bark-cedar_color.jpg').exists():
 c=Image.open(src/'bark-cedar_color.jpg').convert('RGB').resize((512,512),Image.Resampling.LANCZOS);c.save(out/'cedar-color.webp',quality=88,method=6)
 n=Image.open(src/'bark-cedar_normal.jpg').convert('RGB').resize((512,512),Image.Resampling.LANCZOS)
 r=Image.open(src/'Bark014-roughness.jpg').convert('L').resize((512,512),Image.Resampling.LANCZOS);a=Image.open(src/'Bark014-ao.jpg').convert('L').resize((512,512),Image.Resampling.LANCZOS)
 z=Image.merge('RGBA',(*n.split()[:2],r,a));z.save(out/'cedar-nra.webp',lossless=True,method=6,exact=True)
 Image.merge('RGBA',tuple(ch.resize((256,256),Image.Resampling.LANCZOS) for ch in z.split())).save(out/'cedar-nra-small.webp',lossless=True,method=6,exact=True)
if (src/'leaf-outline.json').exists():
 import json
 c=Image.open(src/'leaves-japanese_maple_color.jpg').convert('RGB');n=Image.open(src/'leaves-japanese_maple_normal.jpg').convert('RGB')
 d=json.loads((src/'leaf-outline.json').read_text());mask=Image.new('L',c.size);draw=ImageDraw.Draw(mask)
 for q in d:draw.polygon([(round(x*c.width),round(y*c.height)) for x,y in q['uv']],fill=255)
 Image.merge('RGBA',(*c.split(),mask)).save(out/'maple-scan.webp',quality=90,method=6,exact=True)
 n.save(out/'maple-scan-normal.webp',lossless=True,method=6)
 (out/'leaf-outline.json').write_text(json.dumps(d))
