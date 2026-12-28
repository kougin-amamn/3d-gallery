# 上越線・利根川沿いの谷を作って書き出す(先に tools/trees.py を実行しておく)
# 座標は three.js と同じ: x(s)=進む向き y=上 z=右。1周 1600m で s=-400..1200 をくり返す
# 出力: assets/valley.bin + valley.json、textures/ground_a(材料) ground_l(光) river(流れ) detail canopy rice
import numpy as np,math,json,os,cv2
from PIL import Image
from scipy.spatial import cKDTree
here=os.path.dirname(os.path.abspath(__file__));ROOT=os.path.join(here,'..');TX=os.path.join(ROOT,'textures');AS=os.path.join(ROOT,'assets');os.makedirs(AS,exist_ok=True)
rng=np.random.default_rng(11);P=1600.;S0=-400.;CH=80.;NC=20;ZM=232.;WY=-11.6
SUN={'day':(.45,.75,-.5),'eve':(.75,.18,-.6)}
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1));mix=lambda a,b,t:a+(b-a)*t
nrm=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
_l={}
def pn(s,z,c,seed,oct=1):   # s 方向に 1600m で周期のある滑らかな雑音 -1..1
    o=0;a=1;t=0
    for k in range(oct):
        n=int(round(P/c));key=(n,seed+k*17);L=_l.setdefault(key,np.random.default_rng(seed+k*17).uniform(-1,1,(n,512)))
        u=(s-S0)/P*n;v=z/(P/n)+256;i=np.floor(u).astype(int);j=np.floor(v).astype(int);f=u-i;g=v-j;f=f*f*f*(f*(f*6-15)+10);g=g*g*g*(g*(g*6-15)+10)
        q=lambda a_,b_:L[(i+a_)%n,(j+b_)%512];o=o+a*mix(mix(q(0,0),q(1,0),f),mix(q(0,1),q(1,1),f),g);t+=a;a*=.5;c/=2
    return o/t
# ---- 川の中心線
def zr(s): return -80*np.tanh(5*np.sin(2*np.pi*s/P))/np.tanh(5)+13*np.sin(6*np.pi*s/P)*np.sin(2*np.pi*s/P)**2
cs=np.arange(S0-200,S0+P+200,1.5);cp=np.stack([cs,zr(cs)],1);ct=nrm(np.gradient(cp,axis=0));KT=cKDTree(cp)
def rd(s,z): d,i=KT.query(np.stack([np.ravel(s),np.ravel(z)],1));return d.reshape(np.shape(s)),i.reshape(np.shape(s))
def foot(s,z): r=-np.sin(2*np.pi*s/P);pr=ss(-.1,.45,np.sign(z)*r);return mix(101,143,pr)+13*pn(s,np.sign(z)*300,160,3)
# ---- 田んぼ
PAD=[];LOTS=[(-330,-62),(-262,-70),(-214,-66),(-150,-90),(168,66),(222,92),(262,70),(356,72),(420,93),(560,70),(612,66),(1010,-72),(1080,-92),(1130,-68)]
ROADS=[[(120,82),(300,84),(500,82),(690,82)],[(300,84),(300,-26),(330,-34)],[(-400,-82),(-250,-80),(-110,-82)],[(910,-82),(1050,-80),(1200,-82)]]
def seg(s,z,pl):
    d=np.full(np.shape(s),1e9)
    for (a,b),(c,e) in zip(pl[:-1],pl[1:]):
        t=np.clip(((s-a)*(c-a)+(z-b)*(e-b))/((c-a)**2+(e-b)**2),0,1);d=np.minimum(d,np.hypot(s-a-t*(c-a),z-b-t*(e-b)))
    return d
def road(s,z): return np.min([seg(s,z,p) for p in ROADS],0)
for sg in(1,-1):
    for k in range(int(P/46)):
        for r,(a,b) in enumerate([(10.5,30),(31.4,53),(54.4,77)]):
            s0=S0+k*46+1+ (r%2)*7*0;s1=s0+44.6;z0,z1=sorted((a*sg,b*sg));cx=np.array([s0,s1,s0,s1,(s0+s1)/2]);cz=np.array([z0,z0,z1,z1,(z0+z1)/2]);d,_=rd(cx,cz)
            if d.min()<57 or (foot(cx,cz)-np.abs(cz)).min()<9 or road(cx,cz).min()<4: continue
            if any(abs((s0+s1)/2-hs)<34 and abs((z0+z1)/2-hz)<21 for hs,hz in LOTS): continue
            PAD.append((s0,s1,z0,z1,round(-1.35-.32*r+.18*float(pn(np.array(s0),np.array(sg*50.),200,9)),2),rng.random()))
print('田',len(PAD))
def height(s,z):
    d,_=rd(s,z);az=np.abs(z);f=foot(s,z);t=az-f
    land=-1.55-.006*az+.35*pn(s,z,46,1,2)
    hill=np.maximum(t,0);k=.60*(1+.55*pn(s,z,130,5));hz=hill*k*(1-.0011*hill)+ss(4,60,hill)*(17*pn(s,z,90,21,4)+9*(1-2*np.abs(pn(s,z,150,31,2))));land=land+np.maximum(hz,-2)*(hill>0)+ss(-22,0,t)*1.1
    pd=np.zeros(np.shape(s))
    for a,b,c,e,l,_r in PAD:
        w=np.minimum(np.minimum(s-a,b-s),np.minimum(z-c,e-z));m=ss(-.1,.35,w);land=mix(land,l,m);pd=np.maximum(pd,m)
        rim=ss(-1.6,-.5,w)*(1-m);land=mix(land,l+.32,rim*.9)
    for hs,hz_ in LOTS:
        q=np.maximum(np.abs(s-hs)-15,np.abs(z-hz_)-11);land=mix(land,-1.35-.004*abs(hz_)+max(0,abs(hz_)-86)*.1,ss(7,0,q))
    rdv=road(s,z);land=mix(land,np.where(az<9,-.28-.09*np.maximum(az-2.2,0),-1.15),ss(5.5,2.2,rdv)*(d>44))
    wg=15+pn(s,z*0,70,13)*3;bar=-11.75+1.35*ss(0,20,d-wg)+.35*pn(s,z,9,41,2)*ss(0,8,d-wg);bed=-11.75-1.5*ss(0,9,wg-d)
    rv=np.where(d<wg,bed,bar);edge=35+4.5*pn(s,z,38,43,2);bank=ss(edge,edge+13,d);bank=np.where(bank<1,bank+.10*np.sin(bank*np.pi)*pn(s,z,12,47,2),bank);y=mix(rv,land,np.clip(bank,0,1))
    em=ss(6.6,2.35,az)*ss(46,51,d);y=mix(y,-.47,em)
    return y,d,pd,em,rdv
# ---- 地形の格子
zp=np.concatenate([np.arange(0,2.2,1.1),np.arange(2.2,20,1.1),np.arange(20,60,2.),np.arange(60,146,2.6),np.arange(146,ZM+6,6.)]);zg=np.concatenate([-zp[:0:-1],zp]);DX=4.;sg_=np.arange(S0,S0+P+.1,DX)
# 田の縁に格子の線を合わせる
for v in {c for q in PAD for c in(q[2]-.35,q[2]+.35,q[3]-.35,q[3]+.35)}: zg=np.append(zg,v)
zg=np.unique(np.round(zg,2));zg=zg[np.concatenate([[True],np.diff(zg)>.3])];SG,ZG=np.meshgrid(sg_,zg,indexing='ij');H,_,_,_,_=height(SG,ZG);H[-1]=H[0]
e=.6;Nx=-(height(SG+e,ZG)[0]-height(SG-e,ZG)[0])/(2*e);Nz=-(height(SG,ZG+e)[0]-height(SG,ZG-e)[0])/(2*e);NG=nrm(np.stack([Nx,np.ones_like(Nx),Nz],-1));NG[-1]=NG[0]
from scipy.interpolate import RegularGridInterpolator
HI=RegularGridInterpolator((sg_,zg),H,bounds_error=False,fill_value=None);wrap=lambda s:(np.asarray(s)-S0)%P+S0;hat=lambda s,z:(lambda r:r if np.ndim(s) else r[0])(HI(np.stack([wrap(s),z],-1)))
print('地形',H.shape,H.min(),H.max())
# ---- 動かない物(橋・家・柱)。面ごとに法線、色は sRGB
class Mesh:
    def __init__(s): s.v=[];s.n=[];s.c=[];s.f=[]   # f: 0=ふつう 1=夜に光る 2=雪が積もりにくい
    def quad(s,a,b,c,d,col,fl=0,n=None):
        q=np.array([a,b,c,d],float);m=np.cross(q[1]-q[0],q[2]-q[0]);m=nrm(m) if n is None else n
        for i in(0,1,2,0,2,3): s.v.append(q[i]);s.n.append(m);s.c.append(col);s.f.append(fl)
    def tri(s,a,b,c,col,fl=0):
        q=np.array([a,b,c],float);m=nrm(np.cross(q[1]-q[0],q[2]-q[0]))
        for i in range(3): s.v.append(q[i]);s.n.append(m);s.c.append(col);s.f.append(fl)
    def beam(s,p,q,w,h,col,up=(0,1,0),fl=0,ends=True):
        p,q=np.array(p,float),np.array(q,float);d=nrm(q-p);up=np.array(up,float)
        if abs(d@up)>.98: up=np.array([1.,0,0])
        r=nrm(np.cross(d,up))*w/2;u=nrm(np.cross(r,d))*h/2;A=[p-r-u,p+r-u,p+r+u,p-r+u];B=[x+q-p for x in A]
        for i in range(4): j=(i+1)%4;s.quad(A[i],B[i],B[j],A[j],col,fl)
        if ends: s.quad(A[0],A[1],A[2],A[3],col,fl);s.quad(B[3],B[2],B[1],B[0],col,fl)
    def box(s,c,sz,col,yaw=0,fl=0):
        c=np.array(c,float);d=np.array([math.cos(yaw),0,-math.sin(yaw)])*sz[0]/2;s.beam(c-d,c+d,sz[2],sz[1],col,fl=fl)
    def lathe(s,c,prof,n,colf,ax=1.,az=1.,fl=0):
        a=np.linspace(0,2*np.pi,n+1);ca,sa=np.cos(a),np.sin(a)
        for k in range(len(prof)-1):
            (r0,y0),(r1,y1)=prof[k],prof[k+1]
            for i in range(n):
                g=lambda r,y,j:(c[0]+r*ax*ca[j],c[1]+y,c[2]+r*az*sa[j]);s.quad(g(r0,y0,i),g(r1,y1,i),g(r1,y1,i+1),g(r0,y0,i+1),colf(k,i),fl) if min(r0,r1)>1e-6 else s.tri(*((g(r0,y0,i),g(r1,y1,i),g(r0,y0,i+1)) if r1<1e-6 else (g(r0,y0,i),g(r1,y1,i),g(r1,y1,i+1))),colf(k,i),fl)
hx=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)]);var=lambda c,a=.05:np.clip(c*(1+rng.uniform(-a,a)),0,1)
M=Mesh();GR=hx('#9fb0a2');GR2=hx('#8a9c90');CO=hx('#a7a498');RUST=hx('#7a6a58')
def abut(x,sgn):   # 橋台
    for dz in range(1):
        M.box((x+sgn*1.6,-4.9,0),(3.2,8.9,6.4),CO);M.box((x+sgn*2.2,-.62,0),(2,.9,5),var(CO));y=-9.3
        for w in(-1,1): M.beam((x+sgn*1.0,-3.2,w*3.1),(x+sgn*7.5,-2.2,w*6.2),.5,5.4,var(CO))
def truss(x0,x1,deep=5.6,n=6):
    yt=-.75;yb=yt-deep;X=np.linspace(x0+.35,x1-.35,n+1);w=1.5
    for sd in(-w,w):
        M.beam((X[0],yt,sd),(X[-1],yt,sd),.34,.42,GR);M.beam((X[1]-0*(X[1]-X[0]),yb,sd),(X[-2],yb,sd),.32,.36,GR)
        for i in range(n+1):
            if 0<i<n: M.beam((X[i],yt,sd),(X[i],yb,sd),.2,.24,GR2)
        for i in range(n):
            a,b=(yt,yb) if i%2==0 else (yb,yt)
            M.beam((X[i],a,sd),(X[i+1],b,sd),.26,.30,GR)
        for i in range(1,n): 
            for y in(yt,yb): M.box((X[i],y,sd+math.copysign(.19,sd)),(.95,.75,.03),GR2)
    for i in range(n+1):
        M.beam((X[i],yt+.02,-w),(X[i],yt+.02,w),.24,.36,GR2)
        if 0<i<n: M.beam((X[i],yb,-w),(X[i],yb,w),.18,.2,GR2);M.beam((X[i],yt,-w),(X[i],yb,w),.1,.1,GR2);M.beam((X[i],yt,w),(X[i],yb,-w),.1,.1,GR2)
        if 0<i<n-1: M.beam((X[i],yb,-w),(X[i+1],yb,w),.1,.1,GR2);M.beam((X[i],yb,w),(X[i+1],yb,-w),.1,.1,GR2)
    for z in(-.62,.62): M.beam((x0+.2,-.49,z),(x1-.2,-.49,z),.2,.34,GR2)
def walk(x0,x1):   # 点検通路と手すり(右側だけ)
    M.beam((x0,-.42,2.25),(x1,-.42,2.25),.75,.05,RUST*.9)
    n=int((x1-x0)/1.72);X=np.linspace(x0,x1,n+1)
    for x in X: M.beam((x,-.42,2.6),(x,.62,2.6),.05,.05,GR,ends=False)
    for y in(.1,.6): M.beam((x0,y,2.6),(x1,y,2.6),.045,.045,GR,ends=False)
    for x in X[::3]: M.beam((x,-.5,1.4),(x,-.5,2.62),.09,.1,GR2)
def stone(c1,c2):
    def f(k,i): return var(mix(c1,c2,rng.random()),.10)
    return f
for x0,x1 in((-62,-20.7),(-20.7,20.7),(20.7,62)): truss(x0,x1)
walk(-62,62);abut(-62,-1);abut(62,1)
for x in(-20.7,20.7):   # 太い小判形の橋脚
    pr=[(2.3,-14.5),(2.15,-9.9),(1.72,-7.55),(2.05,-7.5),(2.05,-6.85),(0,-6.85)];M.lathe((x,0,0),pr,20,lambda k,i:var(CO*(.80 if k==0 else 1),.03),ax=.72,az=1.55)
    for z in(-1.5,1.5): M.box((x,-6.6,z),(1.6,.5,.6),var(CO))
XB=np.linspace(738,862,6);GD=hx('#9db3a0')
for x0,x1 in zip(XB[:-1],XB[1:]):
    for z in(-.85,.85):
        M.beam((x0+.15,-1.42,z),(x1-.15,-1.42,z),.05,1.75,GD)
        for y in(-.55,-2.3): M.beam((x0+.15,y,z),(x1-.15,y,z),.42,.06,GD)
        for x in np.arange(x0+.5,x1,1.55): M.beam((x,-.58,z*1.13),(x,-2.27,z*1.13),.19,.05,GD*.95,ends=False)
    for x in np.arange(x0+2,x1,4.6): M.beam((x,-1.0,-.85),(x,-2.1,.85),.09,.09,GR2);M.beam((x,-2.1,-.85),(x,-1.0,.85),.09,.09,GR2)
walk(738,862);abut(738,-1);abut(862,1)
for x in XB[1:-1]:   # 石積みの円い橋脚
    ys=np.linspace(-14.5,-3.1,17);pr=[]
    for a,b in zip(ys[:-1],ys[1:]): r=1.75-.35*(a+14.5)/11.4;pr+=[(r-.05,a),(r,a+.05),(r,b-.05),(r-.05,b)]
    pr+=[(1.75,-3.1),(1.75,-2.55),(0,-2.55)];M.lathe((x,0,0),pr,18,stone(hx('#8d877a'),hx('#a59e8e')))
# 架線柱・架線
WIRE=[];PX=[x for x in np.arange(S0+20,S0+P,40)]
for x in PX:
    on=abs(x)<62 or abs(x-800)<62
    if on: M.beam((x,-1,3.0),(x,6.9,3.0),.22,.22,GR);M.beam((x,-1.0,1.4),(x,-1.0,3.0),.2,.2,GR)
    else:
        for a,b,r in((-2.,7.6,.17),): M.lathe((x,0,3.35),[(r+.02,a),(r-.04,b),(0,b)],8,lambda k,i:var(hx('#a9a69c'),.02))
    z=3.0 if on else 3.35;M.beam((x,6.2,z),(x,6.25,-.35),.06,.06,hx('#76797a'));M.beam((x,5.15,z),(x,6.2,.5),.05,.05,hx('#76797a'));M.beam((x,5.35,1.6),(x,5.3,-.2),.035,.035,hx('#76797a'));M.box((x,6.2,z-.45),(.14,.14,.34),hx('#d8d4c8'));M.box((x,5.25,z-.45),(.14,.14,.34),hx('#d8d4c8'))
    if not on: M.beam((x-.9,7.2,3.35),(x+.0,7.2,3.35),.07,.07,hx('#8a8a84'))
    for i in range(8):
        a,b=x+40*i/8,x+40*(i+1)/8;sag=lambda q:6.18-.75*(1-((q-x-20)/20)**2);stg=.2*math.cos((x-20)/40*math.pi)
        WIRE+=[(a,5.12,stg*(1-2*i/8)),(b,5.12,stg*(1-2*(i+1)/8)),(a,sag(a),0),(b,sag(b),0),(b-2.5,5.12,0),(b-2.5,sag(b-2.5),0)]
        g=lambda q:7.35-.5*(1-((q-x-20)/20)**2);WIRE+=[(a,g(a),z),(b,g(b),z)]
# 距離標・踏切
for x in np.arange(S0+70,S0+P,100):
    if abs(x)<66 or abs(x-800)<66: continue
    M.box((x,.0,-2.75),(.12,1.1,.12),hx('#e9e8e2'))
for z,yw in((-4.6,0),(4.6,0)):
    x=300+(3.4 if z>0 else -3.4);g=-.6
    for k in range(8): M.box((x,g+.2+k*.42,z),(.13,.42,.13),hx('#e3b81e') if k%2 else hx('#26262a'))
    for r in(-.6,.6): M.beam((x-.55,g+2.75-r*.6,z*1.02),(x+.55,g+2.75+r*.6,z*1.02),.05,.16,hx('#e3b81e'))
    for dx in(-.32,.32): M.lathe((x+dx,g+2.05,z),[(0,-.14),(.13,-.14),(.13,.14),(0,.14)],8,lambda k,i:hx('#5a1414'))
    M.beam((x,g+.95,z*1.03),(x-math.copysign(6.2,z),g+3.4,z*1.03),.09,.09,hx('#e3b81e'))
for z in(-1.25,1.25): M.box((300,-.09,z),(5.4,.16,1.0),hx('#8b877e'))
M.box((300,-.09,0),(5.4,.16,.86),hx('#8b877e'))
# 家
TILE=[hx('#4b4f57'),hx('#3f434a'),hx('#5b4a40'),hx('#50555c')];WALL=[hx('#e4ddcd'),hx('#d8cdb6'),hx('#cfc9bd'),hx('#8a6a4a')];WOOD=hx('#5a4433')
def roof(c,L,W,y,rise,ov,col,yaw,hip=False):   # 切妻(入母屋は小さな屋根を重ねる)
    R=lambda p:(c[0]+p[0]*math.cos(yaw)+p[2]*math.sin(yaw),p[1],c[2]-p[0]*math.sin(yaw)+p[2]*math.cos(yaw));a=L/2+ov;b=W/2+ov;k=rise/(W/2);n=max(6,int(a*2/.55))
    for sd in(-1,1):
        X=np.linspace(-a,a,n+1)
        for i in range(n):
            q=[(X[i],y-ov*k,sd*b),(X[i+1],y-ov*k,sd*b),(X[i+1],y+rise,0),(X[i],y+rise,0)];q=q if sd>0 else q[::-1];M.quad(*[R(p) for p in q],var(col,.06))
            M.beam(R((X[i],y-ov*k+.05,sd*b)),R((X[i],y+rise+.05,0)),.10,.07,col*.92,ends=False)
        q=[(-a,y-ov*k-.16,sd*b),(a,y-ov*k-.16,sd*b),(a,y-ov*k,sd*b),(-a,y-ov*k,sd*b)];q=q if sd>0 else q[::-1];M.quad(*[R(p) for p in q],WOOD)
        q=[(-a,y-ov*k-.16,sd*b),(-a,y+rise-.16,0),(a,y+rise-.16,0),(a,y-ov*k-.16,sd*b)];q=q if sd>0 else q[::-1];M.quad(*[R(p) for p in q],WOOD*.8)
    for e_ in(-1,1):
        for sd in(-1,1): M.beam(R((e_*a,y-ov*k-.05,sd*b)),R((e_*a,y+rise-.05,0)),.08,.26,WOOD)
    M.beam(R((-a-.1,y+rise+.16,0)),R((a+.1,y+rise+.16,0)),.34,.36,col*.9)
def house(s,z,L,W,h,yaw,wall,tile,two=False):
    g=float(hat(np.array(s),np.array(z)))-.1;c=(s,g,z);R=lambda x,y,q:(s+x*math.cos(yaw)+q*math.sin(yaw),g+y,z-x*math.sin(yaw)+q*math.cos(yaw))
    M.box(R(0,.25,0),(L+.3,.6,W+.3),hx('#9a968b'),yaw);M.box(R(0,.5+h/2,0),(L,h,W),wall,yaw);M.box(R(0,1.0,0),(L+.06,.95,W+.06),WOOD*1.1,yaw)
    k=W*.29/ (W/2)
    for sd in(-1,1): M.tri(*[R(*p) for p in([(sd*L/2,.5+h,sd*W/2),(sd*L/2,.5+h,-sd*W/2),(sd*L/2,.5+h+W*.29,0)])],wall)
    roof(c,L,W,g+.5+h,W*.29,.85,tile,yaw)
    n=int(L/2.0)
    for sd in(-1,1):
        for i in range(n):
            x=(i+.5-n/2)*L/n;fl=1 if rng.random()<.45 else 0;big=sd>0 and i%3!=2;hh=1.75 if big else .95;yc=.6+.95 if big else 1.95
            for lv in range(2 if h>4 else 1):
                y=yc+lv*2.7;M.box(R(x,y,sd*(W/2+.03)),(L/n*.72,hh if lv==0 else 1.,.05),hx('#e8e6df'),yaw);M.box(R(x,y,sd*(W/2+.055)),(L/n*.66,(hh if lv==0 else 1.)-.1,.05),hx('#3a444c'),yaw,fl)
    if h>4:   # 下屋
        for sd in(1,):
            q=[R(-L/2-.4,3.05,sd*W/2),R(-L/2-.4,2.55,sd*(W/2+1.5)),R(L/2+.4,2.55,sd*(W/2+1.5)),R(L/2+.4,3.05,sd*W/2)];M.quad(*q,tile);M.quad(*[np.array(p)-[0,.1,0] for p in q[::-1]],WOOD)
            for i in range(5): M.beam(R(-L/2+i*L/4,.3,sd*(W/2+1.35)),R(-L/2+i*L/4,2.55,sd*(W/2+1.35)),.12,.12,WOOD)
for i,(s,z) in enumerate(LOTS):
    yw=(0 if z<0 else math.pi)+rng.uniform(-.12,.12);two=i%3!=1;house(s-3,z,12.5 if two else 14,7.6,5.3 if two else 2.9,yw,WALL[i%4],TILE[i%4]);house(s+10,z+rng.uniform(-3,3),5.4,4.4,3.4 if i%2 else 2.5,yw+math.pi/2,hx('#ece9e0') if i%2 else WOOD*1.25,TILE[(i+1)%4])
    for k in range(5): M.beam((s-13+k*2.4,-1.4,z-math.copysign(9.5,z)),(s-13+k*2.4+2.2,-1.4,z-math.copysign(9.5,z)),.8,1.7,var(hx('#3e5a2e'),.15))
for pl in ROADS[:1]+ROADS[2:]:   # 道ぞいの電柱
    for (a,b),(c,e_) in zip(pl[:-1],pl[1:]):
        for t in np.arange(0,1,38/math.hypot(c-a,e_-b)): x,z=a+(c-a)*t,b+(e_-b)*t-math.copysign(3.2,b);g=float(hat(np.array(x),np.array(z)));M.lathe((x,g,z),[(.17,-.5),(.11,9.5),(0,9.5)],7,lambda k,i:hx('#9d9a90'));M.beam((x,g+8.9,z-.8),(x,g+8.9,z+.8),.09,.09,hx('#77766e'))
# 河原と川の石
def rock(c,r):
    n=7;a=np.linspace(0,2*np.pi,n+1)[:-1]+rng.random();lv=[(1.0,-.35),(.95,.15),(.6,.52)];J=rng.uniform(.78,1.2,(3,n));sx,sz=r*rng.uniform(.8,1.35),r*rng.uniform(.7,1.1);V=[[(c[0]+sx*q*J[k,i]*math.cos(a[i]),c[1]+r*y*rng.uniform(.8,1.15),c[2]+sz*q*J[k,i]*math.sin(a[i])) for i in range(n)] for k,(q,y) in enumerate(lv)];top=(c[0],c[1]+r*.6,c[2]);col=var(hx('#8f8d86'),.18)
    for k in range(2):
        for i in range(n): j=(i+1)%n;M.quad(V[k][i],V[k+1][i],V[k+1][j],V[k][j],col)
    for i in range(n): M.tri(V[2][i],top,V[2][(i+1)%n],col)
for k in range(1500):
    i=rng.integers(140,len(cp)-140);o=rng.choice([-1,1])*(rng.uniform(9,17) if k%4==0 else rng.uniform(13,34));p=cp[i]+np.array([-ct[i,1],ct[i,0]])*o
    if abs(p[1])<5 and k%3: continue
    s=float(wrap(p[0]));r=min(1.9,.28/(rng.random()+.13));rock((s,float(hat(np.array(s),np.array(p[1])))+r*.05,p[1]),r)
MV,MN,MC,MF=np.array(M.v),np.array(M.n),np.array(M.c),np.array(M.f);print('橋・家・石 三角形',len(MV)//3)
# ---- 木
SPN=['sugi','sugi2','konara','konara2','keyaki','sakura','matsu','take','bush'];meta=json.load(open('/tmp/trees.json'));T=[]
g=5.3;gs,gz=np.meshgrid(np.arange(S0,S0+P,g),np.arange(-ZM+2,ZM,g*.93),indexing='ij');gs=(gs+rng.uniform(-.48,.48,gs.shape)*g).ravel();gz=(gz+rng.uniform(-.48,.48,gz.shape)*g).ravel();gs=wrap(gs);y,d,pd,em,rv=height(gs,gz);t=np.abs(gz)-foot(gs,gz);y=hat(gs,gz);pt=pn(gs,gz,85,61,2);mo=pn(gs,gz,40,67);clear=road(gs,gz)>7
for a,b in LOTS: clear&=(np.abs(gs-a)>19)|(np.abs(gz-b)>13)
u=rng.random(len(gs));add=lambda m,sp,h0,h1,sink=.25:[T.append((gs[i],y[i]-sink,gz[i],rng.uniform(h0,h1),SPN.index(sp))) for i in np.where(m)[0]]
F=(t>1)&clear&(d>48);cedar=F&(pt>.02)&(t>7);br=F&~cedar
add(cedar&(u<.5),'sugi',15,24);add(cedar&(u>=.5),'sugi2',14,22)
bam=br&(mo>.38)&(t<34);add(bam&(u<.85),'take',11,15);r=br&~bam;add(r&(u<.40),'konara',9,15);add(r&(u>=.40)&(u<.72),'konara2',9,15);add(r&(u>=.72)&(u<.84),'keyaki',11,17);add(r&(u>=.84)&(u<.90),'sakura',7,10);add(r&(u>=.90)&(u<.96),'matsu',10,16)
add((t>-7)&(t<=2)&clear&(d>48)&(u<.55),'bush',1.6,3.6)
bk=(d>34)&(d<53)&clear&(np.abs(gz)>7.5);add(bk&(u<.42),'bush',1.2,2.8);add(bk&(u>.94)&(np.abs(gz)>15),'konara2',6,10);add(bk&(u>.90)&(u<.94)&(np.abs(gz)>15),'take',8,11)
one=lambda s,z,sp,h:T.append((float(wrap(s)),float(hat(np.array(s),np.array(z)))-.2,z,h,SPN.index(sp)))
for s in(96,107,118,131,384,398,412,520,534,680,694,708):one(s,-19+rng.uniform(-1,1)*1.6,'sakura',rng.uniform(6.5,8.5))
for s in(-96,-108,-121,-300,-315,-330,905,918,931,1050,1064):one(s,19+rng.uniform(-1,1)*1.6,'sakura',rng.uniform(6.5,8.5))
for s,z in LOTS:
    one(s-15,z+rng.uniform(-6,6),'matsu',rng.uniform(5,7));one(s+16,z+math.copysign(7,z),'keyaki',rng.uniform(10,14));one(s+2,z+math.copysign(9,z),'sakura',6.5)
    for k in range(3):one(s-11+k*9,z-math.copysign(8.2,z),'bush',rng.uniform(1.2,1.9))
T=np.array(T)
def inpad(s,z,m):   # 田(と縁 m メートル)の中か
    k=np.zeros(len(s),bool)
    for a,b,c,e_,*_ in PAD:
        for o in(-P,0,P): k|=(s+o>a-m)&(s+o<b+m)&(z>c-m)&(z<e_+m)
    return k
bad=inpad(T[:,0],T[:,2],1.5)|(rd(T[:,0],T[:,2])[0]<34);print('田と川の中から除いた木',int(bad.sum()));T=T[~bad];assert not inpad(T[:,0],T[:,2],1.4).any()
print('木',len(T),{SPN[k]:int((T[:,4]==k).sum()) for k in range(9)})
# ---- 光: 空の見え方と影
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
ii=np.arange(len(sg_)*len(zg)).reshape(len(sg_),len(zg));q=np.stack([ii[:-1,:-1],ii[:-1,1:],ii[1:,1:],ii[1:,:-1]],-1).reshape(-1,4);TF=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]);TV=np.stack([SG,H,ZG],-1).reshape(-1,3)
tris=[TV[TF],MV.reshape(-1,3,3)];a=np.linspace(0,2*np.pi,8)[:-1]
prof={0:[(.55,.18),(1,.32),(.55,.65),(.05,1)],1:[(.55,.18),(1,.32),(.55,.65),(.05,1)],2:[(.4,.28),(1,.5),(.9,.75),(.2,1.05)],3:[(.4,.25),(1,.5),(.85,.8),(.2,1.1)],4:[(.3,.35),(1,.7),(.9,.95),(.3,1.15)],5:[(.4,.3),(1,.6),(.8,.95),(.2,1.2)],6:[(.4,.4),(1,.6),(.6,.9),(.1,1.05)],7:[(.4,.25),(1,.5),(1,.85),(.3,1)],8:[(.7,0),(1,.3),(.8,.7),(.1,1)]}
for k in range(9):
    A=T[T[:,4]==k];w=meta[SPN[k]]['w']/2*.86;R=np.array([[(r*w*math.cos(b),h,r*w*math.sin(b)) for b in a] for r,h in prof[k]]);V=A[:,None,None,:3]+R[None]*A[:,None,None,3:4]
    for j in range(3):
        for i in range(7): n=(i+1)%7;tris.append(np.stack([V[:,j,i],V[:,j+1,i],V[:,j+1,n]],1));tris.append(np.stack([V[:,j,i],V[:,j+1,n],V[:,j,n]],1))
    tw=.02*A[:,3];tris.append(np.stack([A[:,:3]-np.stack([tw,0*tw,0*tw],1),A[:,:3]+np.stack([tw,0*tw,0*tw],1),A[:,:3]+np.stack([0*tw,A[:,3]*.6,0*tw],1)],1));tris.append(np.stack([A[:,:3]-np.stack([0*tw,0*tw,tw],1),A[:,:3]+np.stack([0*tw,0*tw,tw],1),A[:,:3]+np.stack([0*tw,A[:,3]*.6,0*tw],1)],1))
tr=np.concatenate(tris);cx=tr[:,0,0];tr=np.concatenate([tr,tr[cx<S0+130]+[P,0,0],tr[cx>S0+P-130]-[P,0,0]]).astype('f4');SCN=rtcs.EmbreeScene();TriangleMesh(SCN,tr);print('遮る三角形',len(tr),flush=True)
def occ(o,d,far):
    r=np.zeros(len(o),bool)
    for i in range(0,len(o),400000):
        h=SCN.run(o[i:i+400000].astype('f4'),d[i:i+400000].astype('f4'),dists=np.full(len(o[i:i+400000]),far,'f4'),query='OCCLUDED');r[i:i+400000]=h!=-1
    return r
def sky(p,n,m,far=70):   # 余弦で重みをつけた空の見え方
    s=np.zeros(len(p));u=nrm(np.cross(n,np.where(np.abs(n[:,:1])<.8,[[1.,0,0]],[[0,0,1.]])));v=np.cross(n,u)
    for k in range(m): r=np.sqrt((k+.5)/m);f=k*2.39996+rng.random(len(p))*6.283;w=(r*np.cos(f))[:,None]*u+(r*np.sin(f))[:,None]*v+math.sqrt(1-r*r)*n;s+=1-occ(p+n*.06,w,far)
    return s/m
def sunv(p,n,dr,m,sp): 
    d=nrm(np.array(dr,float));s=np.zeros(len(p))
    for k in range(m): s+=1-occ(p+n*.08,nrm(d+rng.normal(0,sp,(len(p),3))),260)
    return s/m
W,Hh=4096,1280;us=S0+(np.arange(W)+.5)/W*P;vz=-ZM+(np.arange(Hh)+.5)/Hh*2*ZM;US,VZ=np.meshgrid(us,vz);y,d,pd,em,rv=height(US,VZ);yt=hat(US.ravel(),VZ.ravel());gx=np.gradient(yt.reshape(Hh,W),P/W,axis=1);gz_=np.gradient(yt.reshape(Hh,W),2*ZM/Hh,axis=0);n=nrm(np.stack([-gx,np.ones_like(gx),-gz_],-1)).reshape(-1,3);p=np.stack([US.ravel(),yt,VZ.ravel()],1)
hs=(np.arange(W*Hh).reshape(Hh,W)[::2,::2]).ravel();ao=sky(p[hs],n[hs],36).reshape(Hh//2,W//2);ao=cv2.GaussianBlur(cv2.resize(ao.astype('f4'),(W,Hh),interpolation=cv2.INTER_LINEAR),(0,0),1.4)
L=[ao]+[cv2.GaussianBlur(sunv(p,n,SUN[k],3,.008).reshape(Hh,W).astype('f4'),(0,0),.75) for k in('day','eve')];print('影',[float(x.mean()) for x in L],flush=True)
u8=lambda a:(np.clip(a,0,1)*255+.5).astype('u1');Image.fromarray(np.stack([u8(x) for x in L],-1)).save(f'{TX}/ground_l.webp',quality=84,method=6)
tt=np.abs(VZ)-foot(US,VZ);wood=np.clip(ss(-1,5,tt),0,1)*(d>46);grav=1-ss(33,41,d+4*pn(US,VZ,14,71,2));Image.fromarray(np.stack([u8(grav),u8(pd),u8(wood),u8(1-.8*ss(2.6,2.0,rv)*(d>44))],-1),'RGBA').save(f'{TX}/ground_a.webp',quality=88,method=6,exact=True)
for f in('ground_l','ground_a'): Image.open(f'{TX}/{f}.webp').resize((2048,640),Image.BOX).save(f'{TX}/{f}_s.webp',quality=88,method=6,exact=True)   # スマホ用
_,ix=rd(US[::4,::8],VZ[::4,::8]);tg=ct[ix];dep=np.clip((WY-y[::4,::8])/1.8,0,1);Image.fromarray(np.stack([u8(dep),u8(tg[...,0]*.5+.5),u8(tg[...,1]*.5+.5)],-1)).save(f'{TX}/river.webp',lossless=True)
# 頂点の明るさ
_c=np.repeat(MV.reshape(-1,3,3).mean(1),3,0);LP=MV+(_c-MV)*.28   # 部材の端はほかの部材に埋まるので、少し内側で光を調べる
key=np.round(np.concatenate([LP*50,MN*4],1)).astype(int);uq,ia,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();up=LP[ia];un=MN[ia];MA=np.stack([sky(up,un,32,25),sunv(up,un,SUN['day'],4,.01),sunv(up,un,SUN['eve'],4,.01)],1)[inv]
mid=T[:,:3]+np.stack([0*T[:,3],T[:,3]*.7,0*T[:,3]],1);un=np.tile([0,1.,0],(len(T),1));off=np.array([nrm(np.array(SUN[k])) for k in('day','eve')]);TA=np.stack([sky(mid+un*(T[:,3:4]*.35),un,20,60)]+[1-occ(mid+o*T[:,3:4]*.42,np.tile(o,(len(T),1)),260) for o in off],1);print('木の明るさ',TA.mean(0))
# ---- 遠い山(動かない)
na,nr=720,80;th=np.linspace(0,2*np.pi,na,endpoint=False);rr=np.concatenate([[0,25,50,80],np.linspace(115,2100,nr-4)**1.0]);c_,s_=np.cos(th),np.sin(th);inn=1/((np.abs(c_)/770)**5+(np.abs(s_)/214)**5)**.2
R=inn[:,None]+rr[None];X=R*c_[:,None];Z=R*s_[:,None]
def n2(x,z,c,seed,o=4): return pn(x*0+((x-S0)%P)+S0,z,c,seed,o) 
def ridged(x,z,c,seed,o=5):
    t=0;a=1;w=0
    for k in range(o): q=np.random.default_rng(seed+k).uniform(-1,1,(64,64));u=x/c+31.3;v=z/c+17.7;i=np.floor(u).astype(int);j=np.floor(v).astype(int);f=u-i;g=v-j;f=f*f*(3-2*f);g=g*g*(3-2*g);L_=lambda p,r:q[(i+p)%64,(j+r)%64];n=mix(mix(L_(0,0),L_(1,0),f),mix(L_(0,1),L_(1,1),f),g);t=t+a*(1-np.abs(n)*2);w+=a;a*=.5;c*=.5
    return t/w
rf=rr[None];env=mix(-26,1,ss(0,70,rf));big=ss(60,520,rf)*95+ss(380,1350,rf)*250;rg=ridged(X,Z,620,3);rs=ridged(X,Z,210,40,4);Y=env*(rf<70)+ss(20,140,rf)*(30+26*ridged(X,Z,240,77,3))+big*(.55+.75*rg)+ss(80,300,rf)*28*rs
gap=np.exp(-((th-.0)/.30)**2)+np.exp(-((th-2*np.pi)/.30)**2)+np.exp(-((th-np.pi)/.26)**2);Y-=big*.42*gap[:,None]*ss(1500,700,rf)
RA=ridged(X,Z,430,140,5);RB=ridged(X,Z,230,170,5)
def peak(a,r0,h,w):   # 名のある山に似せた峰
    global Y
    cx,cz=math.cos(a)*r0,math.sin(a)*r0;q=np.hypot(X-cx,Z-cz)/w*(1+.28*RA);Y=np.maximum(Y,h*(1-q**.8*.60)+(RB*.62+RA*.45+rs*.22-.35)*h*.42*np.clip(q*2.2,.18,1))
for a,r0,h,w in((3.42,1750,560,560),(3.05,1900,640,520),(2.62,1650,470,430),(0.16,1850,700,640),(-.22,1980,760,560),(.62,1700,480,480),(1.75,1500,430,480),(4.4,1500,440,520)): peak(a,r0,h,w)
Y+=ss(120,420,rf)*(9*ridged(X,Z,95,210,3)+4*ridged(X,Z,42,240,2));Y[:,0]=-26;FV=np.stack([X,Y,Z],-1);nx=np.zeros_like(FV);A_=np.roll(FV,-1,0)-np.roll(FV,1,0);B_=np.gradient(FV,axis=1);nx=nrm(np.cross(B_,A_));nx*=np.sign(nx[...,1:2]);cv=Y-cv2.GaussianBlur(Y.astype('f4'),(0,0),4.2);FA=np.clip(.80+cv/55,.35,1)
# ---- 草むら・稲
G=[];N=105000;s=rng.uniform(S0,S0+P,N);z=rng.choice([-1,1],N)*(2.45+rng.beta(1.0,2.2,N)*13);d,_=rd(s,z);pdm=height(s,z)[2];k=(d>36)&(pdm<.2)&(road(s,z)>2.6)&((np.abs(z)>2.7)|(rng.random(N)<.35));k&=~((np.abs(s)<66)&(np.abs(z)<3.4))&~((np.abs(s-800)<66)&(np.abs(z)<3.4))
s,z=s[k],z[k];G=np.stack([s,hat(s,z)-.04,z,rng.uniform(.2,.55,len(s))*np.where(np.abs(z)>4,1.35,.8),rng.random(len(s))],1)
N=130000;s=rng.uniform(S0,S0+P,N);z=rng.choice([-1,1],N)*rng.uniform(13,52,N);d,_=rd(s,z);k=(d>38)&(height(s,z)[2]<.1)&(road(s,z)>2.8)&(pn(s,z,16,91,2)>-.25)
for a,b in LOTS: k&=(np.abs(s-a)>19)|(np.abs(z-b)>13)
s,z=s[k],z[k];G=np.concatenate([G,np.stack([s,hat(s,z)-.04,z,rng.uniform(.35,.85,len(s))*(1+.35*pn(s,z,30,93)),rng.random(len(s))],1)])
N=16000;i=rng.integers(140,len(cp)-140,N);o=rng.choice([-1,1],N)*rng.uniform(32,56,N);q=cp[i]+np.stack([-ct[i,1],ct[i,0]],1)*o[:,None];s=wrap(q[:,0]);z=q[:,1];d,_=rd(s,z);k=(d>31)&((d>38)|(rng.random(N)<.25))&(np.abs(z)<120)&(road(s,z)>2.6)&(height(s,z)[2]<.1)&((np.abs(z)>3)|(d<44));s,z=s[k],z[k];G=np.concatenate([G,np.stack([s,hat(s,z)-.05,z,rng.uniform(.7,1.7,len(s)),1+rng.random(len(s))],1)]);print('草',len(G))   # 種類 1+ = 背の高い草(すすき)
RC=[]
for a,b,c,e_,l,r in PAD:
    for zz in np.arange(c+.5,e_-.3,.7): 
        for x in np.arange(a+.4+4,b-3,7.35): RC.append((x+rng.uniform(-.1,.1),l-.02,zz+rng.uniform(-.06,.06),0,r))
    for x in np.arange(a+.6,b-.3,1.7):
        for zz in np.arange(c+.4+3.6,e_-2.8,7.0): RC.append((x,l-.02,zz,1,r))
RC=np.array(RC);print('稲の列',len(RC))
# ---- 近くの木の形
nz=np.load('/tmp/trees.npz');SPR={'sugi':1,'sugi2':1,'konara':0,'konara2':0,'keyaki':5,'sakura':3,'matsu':2,'take':4,'bush':0};NT={}
CARD={'sugi':(230,.105),'sugi2':(230,.115),'konara':(190,.15),'konara2':(200,.16),'keyaki':(210,.14),'sakura':(190,.19),'matsu':(120,.13),'take':(230,.12),'bush':(54,.42)}
for sp in SPN:
    v,f,uvw=nz[sp+'_v'],nz[sp+'_f'],nz[sp+'_u'];pp,dd=nz[sp+'_p'],nz[sp+'_d'];cen=pp.mean(0);n=np.zeros_like(v);fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for j in range(4): np.add.at(n,f[:,j],fn)
    n=nrm(n);tri=np.concatenate([f[:,[0,1,2]],f[:,[0,2,3]]]);V=[v];Nn=[n];U=[np.stack([uvw[:,0]*2,v[:,2]*8],1)];Q=[np.zeros(len(v))];I=[tri];o=len(v);m,sz=CARD[sp];pick=rng.choice(len(pp),min(m,len(pp)),replace=False);cell=SPR[sp]
    for i in pick:
        dr=nrm(dd[i]*.7+rng.normal(0,.35,3)+nrm(pp[i]-cen)*.35);sd=nrm(np.cross(dr,rng.normal(0,1,3)));L_=sz*rng.uniform(.8,1.25);w=L_*.5;b=pp[i]-dr*L_*.62;q=np.array([b-sd*w,b+sd*w,b+sd*w+dr*L_,b-sd*w+dr*L_]);V.append(q);cn=nrm((q-cen)*[1,1,1]+dr*.12+[0,0,.10]);Nn.append(cn);U.append(np.array([[cell/6+.004,0],[(cell+1)/6-.004,0],[(cell+1)/6-.004,1],[cell/6+.004,1]]));rad=np.linalg.norm((q-cen)/np.abs(pp-cen).max(0),axis=1);Q.append(.5+.5*np.clip(.42+.6*rad,0,1));I.append(np.array([[0,1,2],[0,2,3]])+o);o+=4
    V=np.concatenate(V)[:,[0,2,1]]*[1,1,-1];Nn=np.concatenate(Nn)[:,[0,2,1]]*[1,1,-1];NT[sp]=(V,Nn,np.concatenate(U),np.concatenate(Q),np.concatenate(I))
# ---- 書き出し
blob=bytearray();man={}
def put(name,a,dt,**kw):
    a=np.ascontiguousarray(a.astype(dt));
    while len(blob)%4: blob.append(0)
    man[name]={'o':len(blob),'n':int(a.size),'t':str(np.dtype(dt)),**kw};blob.extend(a.tobytes())
i8=lambda n:np.round(np.clip(n,-1,1)*127)
ck=lambda s:np.clip(((np.asarray(s)-S0)//CH).astype(int),0,NC-1);cc=lambda k:S0+CH*(k+.5)
def bychunk(s):   # かたまりごとに並べ替え、始まりの位置を返す
    k=ck(s);o=np.argsort(k,kind='stable');return o,np.searchsorted(k[o],np.arange(NC+1)).tolist(),k[o]
put('terrain_z',zg,'<f4');put('terrain_h',H,'<f4');put('terrain_n',i8(NG),'i1');nq=int(CH/DX)
cm=MV.reshape(-1,3,3).mean(1)[:,0];o,st,k=bychunk(wrap(cm));V=MV.reshape(-1,3,3)[o].copy();V[...,0]-=cc(k)[:,None];r3=lambda a:a.reshape(-1,3,a.shape[-1])[o].reshape(-1,a.shape[-1])
cmq=lambda a:np.round(np.concatenate([a.reshape(-1,3),np.zeros((a.size//3,1))],1)*100);put('stat_p',cmq(V),'<i2',start=[x*3 for x in st]);put('stat_n',np.concatenate([i8(r3(MN)),np.zeros((len(MN),1))],1),'i1');put('stat_c',np.concatenate([r3(MC)*255,r3(MF[:,None].astype(float))*255],1),'u1');put('stat_a',np.concatenate([r3(MA)*255,np.zeros((len(MA),1))],1),'u1')
WV=np.array(WIRE).reshape(-1,2,3);o,st,k=bychunk(np.clip(WV.mean(1)[:,0],S0,S0+P-.01));WV=WV[o].copy();WV[...,0]-=cc(k)[:,None];put('wire',WV.reshape(-1,3),'<f4',start=[x*2 for x in st])
o,st,k=bychunk(T[:,0]);A=T[o].copy();put('tree_p',np.stack([A[:,0]-cc(k),A[:,1],A[:,2],A[:,3]],1),'<f4',start=st);put('tree_i',np.stack([A[:,4],rng.integers(0,256,len(A)),TA[o,0]*255,np.round(TA[o,1])*15+np.round(TA[o,2])*240],1),'u1')
o,st,k=bychunk(G[:,0]);A=G[o];put('grass_p',np.round(np.stack([A[:,0]-cc(k),A[:,1],A[:,2],A[:,3]],1)*100),'<i2',start=st);put('grass_k',A[:,4]*127,'u1')
o,st,k=bychunk(wrap(RC[:,0]));A=RC[o];put('rice_p',np.round(np.stack([wrap(A[:,0])-cc(k),A[:,1],A[:,2],A[:,3]+A[:,4]*.9],1)*100),'<i2',start=st)
put('far_p',np.round(np.concatenate([FV,FV[...,:1]*0],-1)*10),'<i2',shape=[na,nr]);put('far_n',np.concatenate([i8(nx),np.zeros((*nx.shape[:2],1))],-1),'i1');put('far_a',FA*255,'u1')
for sp,(V,Nn,U,Q,I) in NT.items():
    put(f'near_{sp}_p',V,'<f4');put(f'near_{sp}_n',np.concatenate([i8(Nn),np.zeros((len(Nn),1))],1),'i1');put(f'near_{sp}_u',U,'<f4');put(f'near_{sp}_q',Q,'<f4');put(f'near_{sp}_i',I,'<u2',wood=int((Q<=0).sum() and (I.max(1)<(Q<=0).sum()).sum()*3))
json.dump({'note':'tools/build_valley.py が書き出す。手で直さない','loop':P,'s0':S0,'chunk':CH,'chunks':NC,'zMax':ZM,'waterY':WY,'dx':DX,'bridges':[[-62,62],[738,862]],'crossing':[297.3,302.7],'species':SPN,'cells':meta,'atlas':[8,2],'paddies':[[round(v,2) for v in q] for q in PAD],'arrays':man},open(f'{AS}/valley.json','w'),ensure_ascii=False,separators=(',',':'))
import gzip;z=gzip.compress(bytes(blob),9,mtime=0);open(f'{AS}/valley.bin.gz','wb').write(z);print('書き出し',len(blob)/1e6,'→',len(z)/1e6,'MB');np.savez('/tmp/valley_dbg.npz',T=T,H=H,zg=zg,sg=sg_)
