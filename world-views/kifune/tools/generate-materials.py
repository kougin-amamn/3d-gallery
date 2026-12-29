"""Original repeatable physically-based detail maps (not scans).
RGB channels: height, roughness, occlusion. Tileable Fourier/random fields.
"""
from pathlib import Path
from PIL import Image
from scipy.ndimage import gaussian_filter
import numpy as np,sys
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True);N=512
rng=np.random.default_rng(3901);y,x=np.mgrid[0:N,0:N]/N
def noise(sx,sy=None):
 a=rng.normal(size=(N,N));v=gaussian_filter(a,(sy or sx,sx),mode='wrap');return np.clip((v-v.mean())/(v.std()+1e-7)*.2+.5,0,1)
def fBm():return .38*noise(22)+.28*noise(7)+.21*noise(2)+.13*noise(.6)
def store(name,h,r,a):
 arr=np.clip(np.stack([h,r,a],axis=-1)*255,0,255).astype(np.uint8);Image.fromarray(arr).save(out/(name+'.webp'),lossless=True,method=4);return arr
n=fBm();fine=noise(.65);warped=x+.034*(noise(20,40)-.5)
bark_wave=.5+.5*np.sin(2*np.pi*(warped*19+.08*np.sin(y*2*np.pi*3)));groove=np.power(bark_wave,3.5)
h=np.clip(.17+.51*n+.29*groove+.09*fine,0,1);store('bark',h,np.clip(.76+.22*n,0,1),.57+.43*h)
wood=.5+.5*np.sin(2*np.pi*(x*27+.17*noise(6,38)+.13*np.sin(y*2*np.pi*2)));h=.30+.36*noise(2,36)+.22*wood+.11*fine;store('wood',h,.54+.34*n,.83+.17*h)
h=np.clip(.16+.55*n+.18*fine+.15*np.power(noise(3),4),0,1);store('stone',h,.72+.24*n,.72+.28*h)
m=noise(1.1);h=np.clip(.2+.5*m+.3*noise(4),0,1);store('moss',h,.86+.12*n,.5+.5*h)
for key,lobes in [('leaf-maple',5),('leaf-broad',1),('leaf-needle',1),('leaf-fern',2)]:
 # Leaf-specific central veins and branching ribs in normalized local leaf coordinates.
 xx=x-.5;yy=y;central=np.exp(-np.square(xx/0.012))
 side=np.abs(xx);ribs=np.exp(-np.square(np.sin(np.pi*(yy*(6 if lobes>1 else 9)-side*2.5))/.10))*np.exp(-side*1.2)
 h=np.clip(.39+.19*noise(1.2)+.16*noise(8)+.22*central+.12*ribs,0,1)
 if key=='leaf-needle':h=np.clip(.45+.22*np.cos(xx*2*np.pi)+.1*noise(2),0,1)
 store(key,h,np.clip(.39+.32*(1-h)+.1*noise(5),0,1),.86+.14*h)
