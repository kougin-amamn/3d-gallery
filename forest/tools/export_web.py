# Blender のシーン(build_scene.py)から、ブラウザ用のデータ assets/scene.bin + scene.json と質感の画像を書き出す
# 使い方: python3 tools/export_web.py   (bpy 5.3, numpy, pillow, trimesh, embreex)
import sys,os,json,re,math
here=os.path.dirname(os.path.abspath(__file__));AS=os.path.join(here,'..','assets')
sys.argv=['x','--','/tmp/forest_scene.blend']
SRC=open(os.path.join(here,'build_scene.py')).read()
exec(compile(SRC,'build_scene.py','exec'))
import numpy as np,trimesh
from PIL import Image
T3=lambda v:np.stack([v[...,0],v[...,2],-v[...,1]],-1)   # Blender(z上) → three(y上)
blob=bytearray();MAN={'arrays':{},'meshes':{},'inst':{}}
def put(name,a,ty,size):
    a=np.ascontiguousarray(a,dtype=ty)
    while len(blob)%4:blob.append(0)
    MAN['arrays'][name]={'o':len(blob),'n':int(a.size),'t':{'<u2':'u16','<i2':'i16','|u1':'u8','<u4':'u32','|i1':'i8','<f4':'f32'}[a.dtype.str],'s':size};blob.extend(a.tobytes())
def vnorm(V,F):
    N=np.zeros_like(V);n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    for k in range(3):np.add.at(N,F[:,k],n)
    return norm(N)
def tri(F): F=np.asarray(F);return F if F.shape[1]==3 else np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]]])
def mesh(name,V,F,N,uv,extra):   # extra: dict 名前→0..1 の値(最大4)
    lo,hi=V.min(0),V.max(0);hi=np.maximum(hi,lo+1e-6)
    put(name+'.p',np.round((V-lo)/(hi-lo)*65535),'<u2',3);put(name+'.n',np.round(np.clip(N,-1,1)*127),'|i1',3)
    ul,uh=uv.min(0),np.maximum(uv.max(0),uv.min(0)+1e-6);put(name+'.uv',np.round((uv-ul)/(uh-ul)*65535),'<u2',2)
    ks=list(extra);e=np.zeros((len(V),4));
    for i,k in enumerate(ks):e[:,i]=extra[k]
    put(name+'.a',np.round(np.clip(e,0,1)*255),'|u1',4);put(name+'.i',F,'<u2' if len(V)<65536 else '<u4',1)
    MAN['meshes'][name]={'lo':lo.tolist(),'hi':hi.tolist(),'ul':ul.tolist(),'uh':uh.tolist(),'a':ks,'v':len(V),'t':len(F)}
# ---------- 地形
ii=np.unique(np.round(np.linspace(0,nx-1,230)).astype(int));jj=np.unique(np.round(np.linspace(0,ny-1,120)).astype(int))
g=np.stack([X,Y,Z],-1)[np.ix_(ii,jj)];tV=T3(g.reshape(-1,3));tF=tri(grid(len(ii),len(jj)));tN=vnorm(tV,tF)
if tN[:,1].mean()<0:tF=tF[:,::-1];tN=-tN
tS=np.clip(.5-Ds*2.2,0,1)[np.ix_(ii,jj)].ravel();tU=np.stack([tV[:,0],tV[:,2]],-1)
# ---------- 流木
wV=[];wF=[];wU=[];wN=[];o=0
for p in wood:
    cols=int(p['F'][0].max()-p['F'][0].min());V=p['V'];uv=p['uv'];m1=int(np.sum(np.isclose(uv[:,1],uv[0,1])));n1=len(V)//m1;Vg=T3(V).reshape(n1,m1,3);ug=uv.reshape(n1,m1,2)
    c=np.unique(np.round(np.linspace(0,m1-1,max(5,int((m1-1)*.55))+1)).astype(int));r=np.unique(np.r_[np.round(np.linspace(0,n1-1,max(6,int(n1*.62)))).astype(int),n1-2])
    vg=Vg[np.ix_(r,c)];uu=ug[np.ix_(r,c)].copy();f=tri(grid(len(r),len(c))[:,::-1]);vv=vg.reshape(-1,3)
    ce=vg[:,:-1].mean(1,keepdims=True);nn=vnorm(vv,f).reshape(vg.shape);s=nn[:,0]+nn[:,-1];nn[:,0]=nn[:,-1]=norm(s)
    if ((vg-ce)*nn).sum(-1).mean()<0: nn=-nn;f=f[:,::-1]
    rad=np.linalg.norm(vg-ce,axis=-1).mean();uu[...,0]*=max(1,round(2*np.pi*rad/.55));uu[...,1]/=1.1
    gz=terr(vv[:,0],-vv[:,2]);keep=~((vv[:,1]<gz-.05)[f].all(1));f=f[keep]
    wV.append(vv);wF.append(f+o);wU.append(uu.reshape(-1,2));wN.append(nn.reshape(-1,3));o+=len(vv)
wV,wF,wU,wN=map(np.concatenate,(wV,wF,wU,wN));used=np.unique(wF);mp_=np.full(len(wV),-1);mp_[used]=np.arange(len(used));wV,wU,wN,wF=wV[used],wU[used],wN[used],mp_[wF]
bw=np.stack([wV[:,0],-wV[:,2],wV[:,1]],1);wM=np.clip(wN[:,1]*.75+(nz(bw*1.4+5)+.35*nz(bw*5.))*.95+.10,0,1)
# ---------- 石
from scipy.spatial import cKDTree
I4,F4=ico(4);i4=cKDTree(IV).query(I4)[1]
sV=[];sF=[];sN=[];o=0
for p in stones:
    v=T3(p['V'][i4]);n=vnorm(v,F4)
    f=F4
    if ((v-v.mean(0))*n).sum(-1).mean()<0:n=-n;f=F4[:,::-1]
    sV.append(v);sF.append(f+o);sN.append(n);o+=len(v)
sV,sF,sN=map(np.concatenate,(sV,sF,sN));bs=np.stack([sV[:,0],-sV[:,2],sV[:,1]],1);sM=sstep(.35,1.0,sN[:,1]+nz(bs*2.)*.9)
# ---------- 草の株(ブラウザ用に軽く作り直す)
rng=np.random.default_rng(5)
def join(ps):
    V=[];F=[];U_=[];o=0
    for p in ps:
        V.append(np.asarray(p['V'],float));F.append(tri(p['F'])+o);U_.append(np.asarray(p['uv'],float));o+=len(V[-1])
    return T3(np.concatenate(V)),np.concatenate(F),np.concatenate(U_)
def t_grass(): return join([leaf(U(.16,.42),.012,2,4,U(.1,.7),0.,yaw=U(0,6.3),pitch=U(1.0,1.55),sh=(.35,.5),base=(U(-.06,.06),U(-.06,.06),-.02)) for _ in range(9)])
def t_moss():
    ps=[]
    for _ in range(8):
        L=U(.07,.17);yaw=U(0,6.3);pt=U(.2,1.4);cu=U(.2,1.);n=4;t=np.linspace(.12,1,n);th=pt-cu*t*1.5;x=np.cumsum(np.cos(th))*L/n;z=np.cumsum(np.sin(th))*L/n;c,s=math.cos(yaw),math.sin(yaw);V=[];F=[];uv=[]
        for i in range(n):
            for sg in(-1,1):
                l=.034*(1-.55*t[i])*U(.7,1.3);b=np.array([x[i],0,z[i]]);j=len(V);V+=[b,b+[l*.7,sg*l*.28,0],b+[l*.8,sg*l,l*U(-.2,.5)]];F.append([j,j+1,j+2]);uv+=[(.5,t[i])]*3
        V=np.array(V);V=np.stack([V[:,0]*c-V[:,1]*s,V[:,0]*s+V[:,1]*c,V[:,2]],1);ps.append(dict(V=V,F=F,uv=uv))
    return join(ps)
def t_stem(h,ll,lw,per):
    n=8;t=np.linspace(0,1,n);s=U(0,9);P=np.stack([.16*h*np.sin(t*2.2+s)*t*.6,.12*h*np.cos(t*1.9+s)*t*.6,t*h],1);q=tube(P,.016*(1-.5*t),3)[0];q['uv']=np.stack([np.full(len(q['V']),.5),np.repeat(t,4)*.8],1);ps=[q];st=int(h/.125)
    for i in range(1,st):
        f=i/st;b=[np.interp(f,t,P[:,j]) for j in range(3)];g_=1-.55*max(0,(f-.8)/.2);o=U(0,6.3)
        for k in range(per):
            p=leaf(ll*g_*U(.85,1.2)*(.6+.4*min(1,f*3)),lw*1.25*g_,2,3,U(.1,.6),0.,yaw=o+k*2*np.pi/per,pitch=.25+.9*max(0,(f-.75)/.25)+U(-.1,.2),sh=(.7,.8),base=b);p['uv'][:,1]=f*.85+.15*p['uv'][:,1];ps.append(p)
    return join(ps)
def t_vall(): return join([leaf(U(2.6,4.6),U(.035,.06),2,13,U(.05,.42),0.,0.,yaw=U(0,6.3),pitch=U(1.38,1.62),sh=(.22,.35),base=(U(-.08,.08),U(-.08,.08),-.05)) for _ in range(11)])
def t_ros(n,L,w,pet,wave=0.,pr=(.5,1.35),curl=(.3,.8)): return join([leaf(U(*L),U(*w),3,9,U(*curl),.22,wave,pet,yaw=j*2.4+U(-.3,.3),pitch=U(*pr),base=(0,0,-.03)) for j in range(n)])
v1,f1=ico(1)
def t_peb(k): return T3(v1*np.array([1,U(.65,.95),U(.45,.75)])*(1+.18*nz(v1*1.3+k*3))[:,None]),f1,v1[:,:2]
TP={'grass':('前景草',[t_grass() for _ in range(3)]),'moss':('苔',[t_moss() for _ in range(3)]),'stemG':('有茎草_緑',[t_stem(h,.25,.028,6) for h in(1.8,2.3,2.8)]),'stemR':('有茎草_赤',[t_stem(h,.21,.045,4) for h in(1.6,2.1,2.4)]),
 'vall':('長葉草',[t_vall() for _ in range(2)]),'crypt':('赤茶葉草',[t_ros(11,(.3,.55),(.04,.06),.35,.3) for _ in range(2)]),'anub':('広葉草',[t_ros(9,(.42,.72),(.10,.15),.38,0.,(.35,1.2)) for _ in range(2)]),
 'fern':('細葉シダ',[t_ros(12,(.6,1.15),(.045,.075),.12,.2,(.5,1.45),(.4,.9)) for _ in range(2)]),'pebble':('小石',[t_peb(k) for k in range(3)])}
def quat(R):
    from scipy.spatial.transform import Rotation as Ro
    q=Ro.from_matrix(R).as_quat();return np.stack([q[:,0],q[:,2],-q[:,1],q[:,3]],-1),R
def euR(e):
    cx,sx,cy,sy,cz,sz=np.cos(e[:,0]),np.sin(e[:,0]),np.cos(e[:,1]),np.sin(e[:,1]),np.cos(e[:,2]),np.sin(e[:,2])
    return np.stack([np.stack([cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],-1),np.stack([sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],-1),np.stack([-sy,cy*sx,cy*cx],-1)],1)
INS={};occV=[tV,wV,sV];occF=[tF,wF+len(tV),sF+len(tV)+len(wV)];tot=len(tV)+len(wV)+len(sV)
def apply(V,p,q,s):
    qv,w=q[:3],q[3];v=V*s;t=2*np.cross(qv,v);return v+w*t+np.cross(qv,t)+p
for k,(jn,tp) in TP.items():
    me=bpy.data.objects[jn].data;n=len(me.vertices);co=np.zeros(n*3,'f');me.vertices.foreach_get('co',co);ro=np.zeros(n*3,'f');me.attributes['rot'].data.foreach_get('vector',ro);sc_=np.zeros(n*3,'f');me.attributes['scl'].data.foreach_get('vector',sc_);ix=np.zeros(n,'i');me.attributes['idx'].data.foreach_get('value',ix)
    P=T3(co.reshape(-1,3).astype(float));q,_=quat(euR(ro.reshape(-1,3).astype(float)));S=sc_.reshape(-1,3)[:,0].astype(float);pm=np.random.default_rng(3).permutation(n);P,q,S,ix=P[pm],q[pm],S[pm],ix[pm]%len(tp)
    if k=='moss':   # 全景のカメラのすぐ前は粗さが目立つので置かない
        kp=np.linalg.norm(P-[.35,1.75,2.86],axis=1)>2.3;kp|=P[:,1]<1.2;P,q,S,ix=P[kp],q[kp],S[kp],ix[kp];n=len(P)
    INS[k]=[P,q,S,ix,tp]
    if k!='pebble':
        for i in range(n):
            V,F,_u=tp[ix[i]];occV.append(apply(V,P[i],q[i],S[i]));occF.append(F+tot);tot+=len(V)
print('occluder tris',sum(map(len,occF)))
from trimesh.ray.ray_pyembree import RayMeshIntersector
RI=RayMeshIntersector(trimesh.Trimesh(np.concatenate(occV),np.concatenate(occF),process=False,validate=False))
def ao(P,N,nr=40,dist=2.6,off=.02,seed=1):
    r=np.random.default_rng(seed);out_=np.zeros(len(P));N=norm(N*.7+np.array([0,.45,0.12]))
    for k in range(nr):
        d=norm(r.normal(size=P.shape));d=norm(N*1.001+d);o=P+N*off
        hit=np.zeros(len(P),bool)
        loc,ir,_=RI.intersects_location(o,d,multiple_hits=False)
        L=np.linalg.norm(loc-o[ir],axis=1);np.add.at(out_,ir,np.clip(1-L/dist,0,1)**.6)
    return 1-out_/nr
mesh('terrain',tV,tF,tN,tU,{'ao':ao(tV,tN,off=.06),'sand':tS})
mesh('wood',wV,wF,wN,wU,{'ao':ao(wV,wN,off=.05),'moss':wM})
mesh('stone',sV,sF,sN,np.zeros((len(sV),2)),{'ao':ao(sV,sN,off=.05),'moss':sM})
for k,(P,q,S,ix,tp) in INS.items():
    H=np.array([max(.05,t[0][:,1].max()) for t in tp]);h=H[ix]*S;up=np.tile([0,1.,0],(len(P),1));base=ao(P+up*np.minimum(.06,h*.3)[:,None],up,24,off=.01);top=ao(P+up*(h*.85)[:,None],up,24,off=.01)
    lo,hi=P.min(0),P.max(0);sm=S.max();order=np.argsort(ix,kind='stable');cnt=[int((ix==j).sum()) for j in range(len(tp))]
    put(k+'.ip',np.round((P[order]-lo)/(hi-lo)*65535),'<u2',3);put(k+'.iq',np.round(q[order]*32767),'<i2',4)
    e=np.stack([S/sm*255,base*255,top*255,np.random.default_rng(9).random(len(P))*255],-1);put(k+'.ie',np.round(np.clip(e[order],0,255)),'|u1',4)
    MAN['inst'][k]={'lo':lo.tolist(),'hi':hi.tolist(),'sm':float(sm),'cnt':cnt}
    for j,(V,F,u) in enumerate(tp): mesh(f'{k}{j}',V,F,vnorm(V,F),u,{})
    print(k,len(P),'tris/株',[len(t[1]) for t in tp],'ao',base.mean().round(2),top.mean().round(2))
# ---------- 魚
fs=SRC[SRC.index('def makefish('):SRC.index('def noise2(')]
def light_fish(nm,args,n,m,fd):
    s=fs.replace('n=64;m=36',f'n={n};m={m}').replace("f.get('n',40),12",f"max(6,int(f.get('n',40)*{fd})),{6 if fd<.5 else 9}").replace('np.pi/2,10)','np.pi/2,5)').replace('np.pi,25)','np.pi,13)').replace('(1,25)','(1,13)').replace('grid(10,25)','grid(5,13)').replace(',25)}',',13)}')
    d=dict(globals());exec(s,d);o=d['makefish'](nm,*args);me=o.data;n_=len(me.vertices);co=np.zeros(n_*3,'f');me.vertices.foreach_get('co',co);V=T3(co.reshape(-1,3).astype(float))
    me.calc_loop_triangles();lt=np.zeros(len(me.loop_triangles)*3,'i');me.loop_triangles.foreach_get('vertices',lt);F=lt.reshape(-1,3);tm_=np.zeros(len(F),'i');me.loop_triangles.foreach_get('material_index',tm_)
    lu=np.zeros(len(me.loops)*2,'f');me.uv_layers[0].data.foreach_get('uv',lu);lv=np.zeros(len(me.loops),'i');me.loops.foreach_get('vertex_index',lv);uv=np.zeros((n_,2));uv[lv]=lu.reshape(-1,2)
    at={}
    for k in('fu','fv','op'):
        a=np.zeros(n_,'f');me.attributes[k].data.foreach_get('value',a);at[k]=a.astype(float)
    part=np.zeros(n_)
    for j in range(3): part[F[tm_==j].ravel()]=j
    F=np.concatenate([F[tm_!=1],F[tm_==1]]);mesh(nm,V,F,vnorm(V,F),uv,{'fu':at['fu']/40,'fv':at['fv'],'op':at['op']/1.5,'part':part/2});MAN['meshes'][nm]['solid']=int((tm_!=1).sum())
    print(nm,n_,len(F))
light_fish('tetra',(TX,TT,TB,TW,.36/780,440,510,Wt,Ht,320,tf,(118,505,37,33),tm,0.,0.),26,16,.3)
light_fish('angel',(AX,AT,AB,AW,.74/480,330,645,Wa,Ha,0,af,(143,618,21,31),am,0.,.4),52,30,.7)
# ---------- 群れの道筋(木と主役の魚をよける)
F_=C['05_魚'];ms=open(os.path.join(here,'lanes.py')).read();exec(ms)
LN=[];MAN['lanes']=[]
for s0,dy,dz in cell:
    P,L_=lane(dy,dz);s=np.linspace(0,L_[-1],64);LN.append(T3(np.stack([np.interp(s,L_,P[:,i]) for i in range(3)],1)));MAN['lanes'].append([round(s0,3),round(float(L_[-1]),3)])
LN=np.array(LN);lo,hi=LN.reshape(-1,3).min(0),LN.reshape(-1,3).max(0);put('lanes.p',np.round((LN-lo)/(hi-lo)*65535),'<u2',3);MAN['laneBox']=[lo.tolist(),hi.tolist()]
st=[]
for x,y in((-2.55,.2),(2.6,.35),(-.95,1.3),(4.1,-.2)): st.append([x,round(float(terr(x,y))+.3,3),-y])
MAN['bubbles']=st
# ---------- 画像
def save(im,name,sz=None,q=90):
    w,h=im.size;px=np.zeros(w*h*4,'f');im.pixels.foreach_get(px);a=(np.clip(px.reshape(h,w,4)[::-1,:,:3],0,1)*255).astype('u1');p=Image.fromarray(a)
    if sz:p=p.resize(sz,Image.LANCZOS)
    p.save(os.path.join(AS,name),quality=q,method=6)
save(bpy.data.images['tetra_color'],'tetra.webp',(1024,432),92);save(bpy.data.images['tetra_mask'],'tetra_mask.webp',(512,216));save(bpy.data.images['angel_color'],'angel.webp',(716,1000),92);save(bpy.data.images['angel_mask'],'angel_mask.webp',(358,500))
S_=512;r=np.random.default_rng(4);fx=np.fft.fftfreq(S_)*S_
def tnoise(bx,by,p,seed):
    w=np.random.default_rng(seed).normal(size=(S_,S_));k=np.hypot(fx[None]/bx,fx[:,None]/by);f=np.where(k<1,0,np.maximum(k,1)**-p);a=np.fft.ifft2(np.fft.fft2(w)*f).real;a=(a-a.mean())/a.std();return a
q01=lambda a:np.clip(.5+a*.19,0,1)
wood_=1-np.abs(tnoise(9,1.2,1.5,1))*.8;wood_=(wood_-wood_.mean())/wood_.std()+.5*tnoise(20,3,1.3,2);wood_/=wood_.std()
stone_=tnoise(3,3,1.25,3)-1.1*np.exp(-(tnoise(2,5,1.8,6)/.10)**2);stone_=(stone_-stone_.mean())/stone_.std()
Image.fromarray((np.stack([q01(wood_),q01(stone_),q01(tnoise(3,3,1.6,5))],-1)*255).astype('u1')).save(os.path.join(AS,'detail.webp'),quality=92,method=6)
from scipy.spatial import cKDTree
n=46;pj=(np.stack(np.meshgrid(np.arange(n),np.arange(n),indexing='ij'),-1).reshape(-1,2)+.5+r.uniform(-.38,.38,(n*n,2)))/n;all_=np.concatenate([pj+[i,j] for i in(-1,0,1) for j in(-1,0,1)]);yy_,xx_=np.mgrid[0:S_,0:S_]/S_
dd,id_=cKDTree(all_).query(np.stack([yy_.ravel(),xx_.ravel()],-1),k=2);ed=np.clip((dd[:,1]-dd[:,0])*n*1.5,0,1).reshape(S_,S_);dome=np.clip(1-(dd[:,0]*n/.75)**2,0,1).reshape(S_,S_);rv=r.random((n*n,2))[id_[:,0]%(n*n)].reshape(S_,S_,2)
Image.fromarray((np.stack([np.minimum(ed,dome**.6),rv[...,0],rv[...,1]],-1)*255).astype('u1')).save(os.path.join(AS,'grain.webp'),quality=92,method=6)
# 木漏れ日のむら: 太陽の向きに z=0 の面へ投影した座標。x -8..8, y -6..6
sd=np.array([7.6,-9.5,-25.4]);sd/=np.linalg.norm(sd);gx,gy=np.meshgrid(np.linspace(-8,8,320),np.linspace(6,-6,240));gn_=nz(np.stack([gx*.95+7,gy*.95+2,0*gx],-1))+.4*nz(np.stack([gx*2.1,gy*2.1,0*gx+5],-1))
go=.05+1.8*sstep(-.02,.42,gn_)
pj_=lambda x,y,z:(x-z*sd[0]/sd[2],y-z*sd[1]/sd[2])
for tx,ty,tz,deg,pw in [(.35,-.9,.6,2.9,1.5),(-.55,.3,2.6,2.1,1.3),(1.35,.0,2.4,1.7,1.1),(-2.2,-.8,1.4,2.3,1.0),(2.7,-.6,1.5,1.5,1.0),(.15,1.5,1.2,1.6,1.0)]:
    cx,cy=pj_(tx,ty,tz);R_=29*math.tan(math.radians(deg/2));go+=1.5*pw*(1-sstep(.42*R_,R_,np.hypot(gx-cx,gy-cy)))
for tx,ty,tz,R_,pw in [(-1.7,-1.75,1.0,.95,1.5),(-2.7,-.9,1.3,.6,1.2),(1.75,-1.85,.8,.75,1.5),(.75,-2.1,.45,.5,1.2),(2.9,-.2,1.9,.7,1.3),(-2.6,1.4,2.4,.9,1.5),(3.1,1.4,2.2,.7,1.3)]:   # 手前の草・苔・奥の茂みにも当てる
    cx,cy=pj_(tx,ty,tz);wv=.8+.5*nz(np.stack([gx*3.1,gy*3.1,0*gx+9],-1));go+=pw*wv*(1-sstep(.35*R_,R_,np.hypot(gx-cx,gy-cy)))
Image.fromarray((np.clip(go/6,0,1)*255).astype('u1')).save(os.path.join(AS,'canopy.webp'),quality=95,method=6)
MAN['sun']=T3(sd[None])[0].round(5).tolist();MAN['waterY']=WL
open(os.path.join(AS,'scene.bin'),'wb').write(blob);json.dump(MAN,open(os.path.join(AS,'scene.json'),'w'),separators=(',',':'),ensure_ascii=False)
print('bin KB',len(blob)//1024,{k:(v['v'],v['t']) for k,v in MAN['meshes'].items()})
