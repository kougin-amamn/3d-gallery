# 質感の絵を作る: detail(R=草 G=石 B=土) canopy(R=明るさ G=木ごとの乱数 B=高さ) waves(水面の法線) cards(草・すすき・稲)
import numpy as np,cv2,os,math
from PIL import Image
from scipy.spatial import cKDTree
TX=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','textures');rng=np.random.default_rng(3);u8=lambda a:(np.clip(a,0,1)*255+.5).astype('u1')
def tn(n,c,seed,oct=4):
    o=np.zeros((n,n),'f4');a=1;t=0;r=np.random.default_rng(seed)
    for k in range(oct):
        g=r.uniform(0,1,(c,c)).astype('f4');g=np.pad(g,2,mode='wrap');m=n//c;b=cv2.resize(g,((c+4)*m,(c+4)*m),interpolation=cv2.INTER_CUBIC)[2*m:2*m+n,2*m:2*m+n];o+=a*b;t+=a;a*=.55;c*=2
        if c>n: break
    return o/t
def worley(n,c,seed,jit=.45,rad=None):
    r=np.random.default_rng(seed);g=(np.stack(np.meshgrid(np.arange(c),np.arange(c)),-1)+.5+r.uniform(-jit,jit,(c,c,2))).reshape(-1,2)/c;idn=np.arange(len(g));Q=np.concatenate([g+[i,j] for i in(-1,0,1) for j in(-1,0,1)]);I=np.tile(idn,9);k=((Q>-.15)&(Q<1.15)).all(1);T=cKDTree(Q[k]);I=I[k];X=np.stack(np.meshgrid((np.arange(n)+.5)/n,(np.arange(n)+.5)/n),-1).reshape(-1,2);d,i=T.query(X,k=2);v=(X-Q[k][i[:,0]])*c;return (d*c).reshape(n,n,2),I[i[:,0]].reshape(n,n),v.reshape(n,n,2)
n=1024
# 草: 短い葉をたくさん重ねて描く
g=np.full((n,n),70,'u1')
for k in range(42000):
    x,y=rng.uniform(0,n,2);a=rng.uniform(0,6.28);l=rng.uniform(8,22);c=int(np.clip(60+110*k/42000+rng.normal(0,28),20,245))
    for ox in(0,-n,n) if x<24 or x>n-24 else (0,):
        for oy in(0,-n,n) if y<24 or y>n-24 else (0,): cv2.line(g,(int((x+ox)*8),int((y+oy)*8)),(int((x+ox+l*math.cos(a))*8),int((y+oy+l*math.sin(a))*8)),c,1,cv2.LINE_AA,3)
grass=g/255*.75+.25*tn(n,8,1);grass=.5+(grass-grass.mean())*1.15
def stones(c,seed):
    d,i,v=worley(n,c,seed);e=d[...,1]-d[...,0];h=np.clip(e*2.2,0,1)**.5;r=np.random.default_rng(seed).uniform(.55,1.1,i.max()+1)[i];return h*r*(.82-.32*v[...,1]-.18*v[...,0]),h
s1,h1=stones(26,5);s2,_=stones(64,6);m=(tn(n,8,9)>.52);grav=np.where((h1>.42)&m,s1,s2*.85);grav=.5+(grav-grav.mean())*.95
soil=tn(n,16,12,6);soil=.5+(soil-.5)*1.7
Image.fromarray(np.stack([u8(grass),u8(grav),u8(soil)],-1)).save(f'{TX}/detail.webp',quality=82,method=6)
# 森を上から見た絵(1枚 100m): 樹冠ごとの丸み
d,i,v=worley(n,17,21,.42);R=np.random.default_rng(8).uniform(0,1,i.max()+1)[i];rad=np.random.default_rng(9).uniform(.52,.78,i.max()+1)[i];h=np.sqrt(np.clip(1-(d[...,0]/rad)**2,0,1));h=h*(.75+.4*R)+.22*(tn(n,64,31,4)-.5)*2*(h>0);h=cv2.GaussianBlur(h.astype('f4'),(0,0),1.1)
gx=np.roll(h,-2,1)-np.roll(h,2,1);gy=np.roll(h,-2,0)-np.roll(h,2,0);lit=np.clip(.62-gx*2.0*.67+gy*2.0*.74,.05,1.3);sh=np.minimum(1,.45+h*.75);cnp=lit*sh*(.86+.28*tn(n,128,40,3));Image.fromarray(np.stack([u8(cnp*.8),u8(R),u8(h)],-1)).save(f'{TX}/canopy.webp',quality=84,method=6)
# 水面の法線
w=np.zeros((512,512));Y,X=np.mgrid[0:512,0:512]/512*2*np.pi
for k in range(90): a=rng.integers(-22,23);b=rng.integers(-22,23);q=math.hypot(a,b);w+=np.sin(a*X+b*Y+rng.uniform(0,6.28))/(1+q)**1.15*(q>2)
gx=(np.roll(w,-1,1)-np.roll(w,1,1));gy=(np.roll(w,-1,0)-np.roll(w,1,0));k=.33/np.sqrt((gx**2+gy**2).mean());Image.fromarray(np.stack([u8(.5+.5*gx*k),u8(.5+.5*gy*k),u8(.5+w/w.std()*.17)],-1)).save(f'{TX}/waves.webp',quality=90,method=6)
# 川の水面(R,G=傾き B=泡の筋模様)。周期のある雑音を周波数の側で作る
def fft(n,lo,hi,p,seed,ax=1.):
    r=np.random.default_rng(seed);k=np.fft.fftfreq(n)*n;K=np.hypot(k[None]*ax,k[:,None]);A=np.where((K>=lo)&(K<=hi),np.maximum(K,1)**-p,0);z=np.fft.ifft2(A*np.exp(2j*np.pi*r.random((n,n)))).real;return z/z.std()
h=fft(n,3,300,1.75,51);h=-np.abs(h+.35*fft(n,8,300,1.6,52))**.9*.8+.35*fft(n,30,420,1.5,53)   # とがった波頭
gx=(np.roll(h,-1,1)-np.roll(h,1,1));gy=(np.roll(h,-1,0)-np.roll(h,1,0));k_=.30/np.sqrt((gx**2+gy**2).mean())
wx,wy=fft(n,2,14,1.6,61)*26,fft(n,2,14,1.6,62)*26;Yy,Xx=np.mgrid[0:n,0:n];wp=lambda a:cv2.remap(a.astype('f4'),((Xx+wx)%n).astype('f4'),((Yy+wy)%n).astype('f4'),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
fl=1-np.abs(wp(fft(n,5,120,1.35,63)));f2=1-np.abs(wp(fft(n,18,400,1.25,64)));fo=np.clip(.55*fl+.45*f2,-1,1)*.5+.5;fo=fo*.75+.25*(fft(n,60,512,.9,65)*.2+.5);fo=np.argsort(np.argsort(fo.ravel(),kind='stable')).reshape(n,n)/n**2   # 0〜1 に均等
Image.fromarray(np.stack([u8(.5+.5*np.clip(gx*k_,-1,1)),u8(.5+.5*np.clip(gy*k_,-1,1)),u8(fo)],-1)).save(f'{TX}/stream.webp',quality=90,method=6)
# 札: 8段(512x128)。0,1=草 2=すすき 3=苗 4=青田 5=稲穂 6=切り株 7=予備。RGB=色のもと(R=明るさ G=穂の度合い)
C=np.zeros((1024,1024,4),'u1')
def blade(img,x,y0,h,b,w,c,ear=0):
    n_=9;t=np.linspace(0,1,n_);P=np.stack([x+b*t**2,y0-h*(t-.12*abs(b)/max(h,1)*t**2)],1)
    for i in range(n_-1): cv2.line(img,tuple(int(v*8) for v in P[i]),tuple(int(v*8) for v in P[i+1]),(int(c*(.55+.45*t[i])),0,0,255),max(1,int(round(w*(1-t[i]*.85)))),cv2.LINE_AA,3)
    if ear:
        d=np.array([np.sign(b or 1)*.75,.55]) if ear==1 else np.array([np.sign(b or 1)*.55,-.35])
        for k in range(16 if ear==1 else 34): q=P[-1]+d*k*(2.2 if ear==1 else 2.6)*[1,(.4+k*.07) if ear==1 else (1-k*.045)]+rng.normal(0,1.6 if ear==1 else 2.2,2);cv2.circle(img,tuple(int(v*8) for v in q),int((2.0 if ear==1 else 2.2)*8),(int(min(255,c*1.12+rng.uniform(-25,25))),255,0,255),-1,cv2.LINE_AA,3)
def row(j,fn): im=np.zeros((128*2,1024*1,4),'u1');fn(im);C[j*128:j*128+128]=cv2.resize(im,(1024,128),interpolation=cv2.INTER_AREA)
def wrapx(f):
    def g(im):
        big=np.zeros((256,1024+300,4),'u1');f(big);a=big[:,150:1174].copy();L=big[:,:150];R_=big[:,1174:]
        for src,sl in((L,slice(874,1024)),(R_,slice(0,150))): k=src[...,3]>a[:,sl][...,3];t=a[:,sl];t[k]=src[k];a[:,sl]=t
        im[:]=a
    return g
def fill(nn,hh,bend,w,ear=0,clump=0,lo=95,hi=225):
    def f(im):
        X=rng.uniform(150,1174,nn)
        if clump: X=150+np.round((X-150)/clump)*clump+rng.normal(0,clump*.12,nn)
        for k,x in enumerate(X):
            h=rng.uniform(*hh);blade(im,x,255,h,rng.normal(0,bend)*h,w,lo+(hi-lo)*(k/nn)*rng.uniform(.75,1.1),ear if ear and rng.random()<.62 else 0)
    return wrapx(f)
def tuft(cells,nn,hh,bend,w,ear=0,lo=95):
    def f(im):
        cw=1024//cells
        for c in range(cells):
            for k in range(nn):
                x0=(c+.5)*cw;x=x0+rng.normal(0,cw*.085);h=rng.uniform(*hh)*(1-.5*abs(x-x0)/cw);b=np.clip(rng.normal(0,bend)+(x-x0)/cw*1.6,-.8,.8)*h;b=np.clip(b,c*cw+6-x,(c+1)*cw-6-x);blade(im,x,255,h,b,w,lo+130*(k/nn)*rng.uniform(.75,1.1),ear if ear and k%4==0 else 0)
    return f
row(0,tuft(4,70,(110,235),.28,5));row(1,tuft(4,90,(80,215),.34,4));row(2,tuft(4,62,(120,205),.30,4,2));row(3,fill(210,(120,200),.12,4,0,51));row(4,fill(1100,(140,238),.12,5));row(5,fill(1000,(130,215),.17,5,1));row(6,fill(520,(40,75),.10,5,0,40));row(7,fill(900,(120,230),.15,5))
a=C[...,3:].astype('f4')/255;rgb=C[...,:3].astype('f4');b=cv2.GaussianBlur(rgb*a,(0,0),3)/np.maximum(cv2.GaussianBlur(a[...,0],(0,0),3),.02)[...,None];rgb=np.where(a>.3,rgb,np.clip(b,40,255)*[1,1,1]);Image.fromarray(np.concatenate([rgb,a*255],-1).astype('u1'),'RGBA').save(f'{TX}/cards.webp',quality=86,method=6,exact=True)
s=[np.asarray(Image.open(f'{TX}/{f}.webp').convert('RGB').resize((500,500))) for f in('detail','canopy','waves')];cc=np.where(np.array(C[...,3:])>90,C[...,:3],200);cc[...,2]=np.where(C[...,3]>90,60,200);Image.fromarray(np.concatenate([np.concatenate(s,1),np.asarray(Image.fromarray(cc.astype('u1')).resize((1500,1100)))])).save('/tmp/tx.png')
