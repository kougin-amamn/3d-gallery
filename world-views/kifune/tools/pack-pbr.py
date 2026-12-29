"""Pack RGB = height/roughness/AO from local, licensed material maps.
Use only assets you have rights to distribute. No downloading is performed.
Optional native ETC2 mip chain using encode-etc2.cpp executable.
"""
import argparse, pathlib, struct, subprocess, tempfile
from PIL import Image
p=argparse.ArgumentParser()
p.add_argument('output',type=pathlib.Path,help='output .webp file, e.g. assets/realistic/bark.webp')
for key in ['height','roughness','ao']:p.add_argument('--'+key,type=pathlib.Path)
p.add_argument('--encoder',type=pathlib.Path,help='compiled encode-etc2 executable')
p.add_argument('--packed',type=pathlib.Path,help='existing packed RGB map instead of individual maps')
a=p.parse_args();a.output.parent.mkdir(parents=True,exist_ok=True)
def channel(path,default):
 return Image.open(path).convert('L').resize((512,512),Image.Resampling.LANCZOS) if path else Image.new('L',(512,512),default)
if a.packed:
 im=Image.open(a.packed).convert('RGB').resize((512,512),Image.Resampling.LANCZOS)
else:
 if not any([a.height,a.roughness,a.ao]):p.error('supply map(s) or --packed')
 im=Image.merge('RGB',(channel(a.height,128),channel(a.roughness,180),channel(a.ao,255)))
im.save(a.output,quality=88,method=6)
if a.encoder:
 data=bytearray(b'ETC2'+struct.pack('<III',512,512,10))
 with tempfile.TemporaryDirectory() as d:
  src=pathlib.Path(d)/'raw';dst=pathlib.Path(d)/'etc'
  for i in range(10):
   n=max(1,512>>i);src.write_bytes(im.resize((n,n),Image.Resampling.LANCZOS).tobytes())
   subprocess.run([str(a.encoder.resolve()),str(src),str(dst),str(n),str(n)],check=True)
   data.extend(dst.read_bytes())
 a.output.with_suffix('.etc2').write_bytes(data)
