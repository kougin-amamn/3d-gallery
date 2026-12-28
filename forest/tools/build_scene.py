# 木漏れ日の水中林  1 unit = 10 cm   x:左右(-6..6) y:奥行(-3 手前..3 奥) z:高さ(0..5.5)
import bpy, numpy as np, math, sys, os
OUT=os.path.abspath(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else os.path.abspath('aquarium.blend')
rng=np.random.default_rng(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
W,D,H,WL=6.0,3.0,5.5,5.05
def coll(n,parent=None):
    c=bpy.data.collections.new(n);(parent or sc.collection).children.link(c);return c
C={n:coll(n) for n in ['01_水槽','02_底床と石','03_流木','04_水草','05_魚','06_水と光','07_カメラ','08_部屋']}
LIB=coll('99_部品')
# ---------- helpers
def norm(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def mk(name,parts,mats,col=None,smooth=True):
    """parts: list of dict(V,F(n,3|4),uv,mi,at{})"""
    keys=set(k for p in parts for k in p.get('at',{}))
    vo=0;Vs=[];lv=[];lt=[];uv=[];mi=[];at={k:[] for k in keys}
    for p in parts:
        V=np.asarray(p['V'],float);F=np.asarray(p['F'],int)
        Vs.append(V);lv.append((F+vo).ravel());lt.append(np.full(len(F),F.shape[1]))
        u=np.asarray(p.get('uv',np.zeros((len(V),2))),float);uv.append(u[F.ravel()])
        mi.append(np.full(len(F),p.get('mi',0)))
        for k in keys: at[k].append(np.broadcast_to(np.asarray(p.get('at',{}).get(k,0.),float),(len(V),)))
        vo+=len(V)
    V=np.concatenate(Vs);lv=np.concatenate(lv);lt=np.concatenate(lt)
    m=bpy.data.meshes.new(name);m.vertices.add(len(V));m.vertices.foreach_set('co',V.astype('f').ravel())
    m.loops.add(len(lv));m.loops.foreach_set('vertex_index',lv.astype('i'))
    m.polygons.add(len(lt));m.polygons.foreach_set('loop_start',(np.cumsum(lt)-lt).astype('i'))
    for x in mats:m.materials.append(x)
    m.polygons.foreach_set('material_index',np.concatenate(mi).astype('i'))
    m.uv_layers.new(name='UVMap').data.foreach_set('uv',np.concatenate(uv).astype('f').ravel())
    for k in keys:
        a=m.attributes.new(k,'FLOAT','POINT');a.data.foreach_set('value',np.concatenate(at[k]).astype('f'))
    m.update(calc_edges=True);m.validate()
    m.polygons.foreach_set('use_smooth',np.full(len(m.polygons),smooth))
    o=bpy.data.objects.new(name,m)
    if col:col.objects.link(o)
    return o
def grid(nu,nv):
    i,j=np.meshgrid(np.arange(nu-1),np.arange(nv-1),indexing='ij');a=(i*nv+j).ravel()
    return np.stack([a,a+nv,a+nv+1,a+1],1)
class N3:  # 滑らかな3Dノイズ
    def __init__(s,seed): s.t=np.random.default_rng(seed).random((32,32,32))*2-1
    def __call__(s,p):
        p=np.asarray(p,float);i=np.floor(p).astype(int);f=p-i;f=f*f*(3-2*f);r=0
        for a in(0,1):
            for b in(0,1):
                for c in(0,1):
                    w=(f[...,0] if a else 1-f[...,0])*(f[...,1] if b else 1-f[...,1])*(f[...,2] if c else 1-f[...,2])
                    r=r+w*s.t[(i[...,0]+a)%32,(i[...,1]+b)%32,(i[...,2]+c)%32]
        return r
nz=N3(1)
def fbm(p,o=4):
    p=np.asarray(p,float);return sum(nz(p*2**k+k*7.3)*.5**k for k in range(o))
def sstep(a,b,x): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
# ---------- node helper
class NT:
    def __init__(s,t): s.t=t;t.nodes.clear()
    def n(s,ty,inp=None,**kw):
        n=s.t.nodes.new(ty)
        for k,v in kw.items(): setattr(n,k,v)
        for k,v in (inp or {}).items():
            q=n.inputs[k]
            if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,q)
            else: q.default_value=v
        return n
    def m(s,op,a,b=0.,c=None,clamp=False):
        i={0:a,1:b}
        if c is not None:i[2]=c
        return s.n('ShaderNodeMath',i,operation=op,use_clamp=clamp).outputs[0]
    def mix(s,f,a,b,bt='MIX'):
        n=s.t.nodes.new('ShaderNodeMix');n.data_type='RGBA';n.blend_type=bt
        for q,v in((n.inputs[0],f),(n.inputs[6],a),(n.inputs[7],b)):
            if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,q)
            else: q.default_value=v if isinstance(v,(int,float)) else (*v,1)[:4]
        return n.outputs[2]
    def ramp(s,f,stops):
        n=s.n('ShaderNodeValToRGB',{0:f});e=n.color_ramp.elements
        while len(e)<len(stops):e.new(.5)
        for x,(p,c) in zip(e,stops):x.position=p;x.color=(*c,1)
        return n.outputs[0]
def mat(name):
    m=bpy.data.materials.new(name)
    try:m.use_nodes=True
    except Exception:pass
    return m,NT(m.node_tree)
def out(t,s=None,v=None):
    o=t.n('ShaderNodeOutputMaterial')
    if s:t.t.links.new(s,o.inputs[0])
    if v:t.t.links.new(v,o.inputs[1])
# ---------- materials
def leafmat(name,cA,cB,tip,trans=.45,rough=.38,vein=0.,spec=.4):
    m,t=mat(name);uv=t.n('ShaderNodeUVMap').outputs[0];s=t.n('ShaderNodeSeparateXYZ',{0:uv})
    r=t.n('ShaderNodeObjectInfo').outputs['Random']
    ns=t.n('ShaderNodeTexNoise',{'Vector':t.n('ShaderNodeNewGeometry').outputs['Position'],'Scale':2.2}).outputs[0]
    f=t.m('ADD',t.m('MULTIPLY',r,.6),t.m('MULTIPLY',ns,.5),clamp=True)
    c=t.mix(f,cA,cB);c=t.mix(t.m('POWER',s.outputs[1],2.2),c,tip)
    hs=t.n('ShaderNodeHueSaturation',{'Color':c,'Value':t.m('ADD',.75,t.m('MULTIPLY',r,.5))});c=hs.outputs[0]
    P={'Base Color':c,'Roughness':rough,'Specular IOR Level':spec}
    if vein:
        d=t.m('ABSOLUTE',t.m('SUBTRACT',s.outputs[0],.5))
        w=t.m('SINE',t.m('MULTIPLY',t.m('SUBTRACT',s.outputs[1],t.m('MULTIPLY',d,.7)),70.))
        mid=t.m('SMOOTH_MAX',t.m('SUBTRACT',1.,t.m('MULTIPLY',d,28.)),0.,.1)
        P['Normal']=t.n('ShaderNodeBump',{'Strength':vein,'Distance':.01,'Height':t.m('ADD',t.m('MULTIPLY',w,.35),mid)}).outputs[0]
        c=t.mix(t.m('MULTIPLY',mid,.45),c,(.45,.6,.18));P['Base Color']=c
    p=t.n('ShaderNodeBsdfPrincipled',P)
    tr=t.n('ShaderNodeBsdfTranslucent',{0:t.mix(.35,c,(.55,.8,.08))})
    out(t,t.n('ShaderNodeMixShader',{0:trans,1:p.outputs[0],2:tr.outputs[0]}).outputs[0]);return m
M={}
M['grass']=leafmat('草_前景',(.05,.16,.015),(.10,.27,.02),(.22,.42,.05))
M['moss']=leafmat('苔',(.03,.10,.012),(.08,.19,.02),(.20,.36,.05),.35,.6)
M['stemG']=leafmat('有茎草_緑',(.06,.20,.02),(.13,.32,.03),(.32,.50,.07),.5)
M['stemR']=leafmat('有茎草_赤',(.22,.10,.03),(.36,.08,.04),(.62,.10,.07),.5)
M['vall']=leafmat('長葉草',(.04,.15,.015),(.09,.25,.03),(.16,.34,.05),.5,.3)
M['anub']=leafmat('広葉草',(.015,.085,.012),(.03,.13,.018),(.05,.17,.02),.22,.28,.5,.5)
M['fern']=leafmat('細葉シダ',(.03,.13,.015),(.06,.21,.02),(.12,.30,.03),.35,.33,.4)
M['crypt']=leafmat('赤茶葉',(.12,.07,.025),(.20,.08,.03),(.26,.12,.04),.35,.35,.5)
def woodmat():
    m,t=mat('流木');uv=t.n('ShaderNodeUVMap').outputs[0];g=t.n('ShaderNodeNewGeometry').outputs['Position']
    mp=t.n('ShaderNodeMapping',{'Vector':uv,'Scale':(26,1.6,1)}).outputs[0]
    f=t.n('ShaderNodeTexNoise',{'Vector':mp,'Scale':1.,'Detail':7.,'Roughness':.65,'Distortion':.6}).outputs[0]
    b=t.n('ShaderNodeTexNoise',{'Vector':g,'Scale':1.7,'Detail':5.}).outputs[0]
    c=t.ramp(f,[(.28,(.012,.007,.004)),(.48,(.055,.030,.016)),(.62,(.13,.075,.040)),(.8,(.24,.155,.09))])
    c=t.mix(t.m('MULTIPLY',b,.55),c,(.05,.045,.02))
    k=t.n('ShaderNodeTexVoronoi',{'Vector':g,'Scale':9.}).outputs[0]
    h=t.m('ADD',f,t.m('MULTIPLY',k,.18))
    bp=t.n('ShaderNodeBump',{'Strength':.9,'Distance':.05,'Height':h}).outputs[0]
    out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.72,'Specular IOR Level':.3,'Normal':bp}).outputs[0]);return m
def stonemat():
    m,t=mat('青灰石');g=t.n('ShaderNodeNewGeometry').outputs['Position']
    a=t.n('ShaderNodeTexNoise',{'Vector':g,'Scale':2.3,'Detail':9.,'Roughness':.65}).outputs[0]
    v=t.n('ShaderNodeTexNoise',{'Vector':t.n('ShaderNodeMapping',{'Vector':g,'Scale':(1,1.3,4),'Rotation':(.5,.3,0)}).outputs[0],'Scale':1.6,'Detail':6.,'Distortion':2.2}).outputs[0]
    c=t.ramp(a,[(.3,(.035,.042,.045)),(.52,(.12,.135,.14)),(.72,(.27,.28,.27))])
    vein=t.m('SUBTRACT',1.,t.m('MULTIPLY',t.m('ABSOLUTE',t.m('SUBTRACT',v,.5)),34.),clamp=True)
    c=t.mix(t.m('MULTIPLY',vein,.6),c,(.5,.5,.46))
    up=t.n('ShaderNodeSeparateXYZ',{0:t.n('ShaderNodeNewGeometry').outputs['Normal']}).outputs[2]
    c=t.mix(t.m('MULTIPLY',t.m('MULTIPLY',up,a),.9,clamp=True),c,(.05,.09,.02))
    bp=t.n('ShaderNodeBump',{'Strength':.8,'Distance':.05,'Height':t.m('ADD',a,t.m('MULTIPLY',vein,-.2))}).outputs[0]
    out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.7,'Normal':bp}).outputs[0]);return m
def groundmat():
    m,t=mat('白砂とソイル');g=t.n('ShaderNodeNewGeometry').outputs['Position']
    vo=t.n('ShaderNodeTexVoronoi',{'Vector':g,'Scale':42.});vs=t.n('ShaderNodeTexVoronoi',{'Vector':g,'Scale':26.})
    sand=t.mix(t.n('ShaderNodeSeparateColor',{0:vo.outputs[1]}).outputs[0],(.50,.42,.30),(.83,.77,.65))
    sand=t.mix(t.m('MULTIPLY',t.n('ShaderNodeTexNoise',{'Vector':g,'Scale':1.3,'Detail':4.}).outputs[0],.45),sand,(.42,.34,.22))
    soil=t.mix(t.n('ShaderNodeSeparateColor',{0:vs.outputs[1]}).outputs[0],(.012,.009,.007),(.05,.036,.025))
    a=t.n('ShaderNodeAttribute',attribute_name='sand').outputs['Fac']
    a=t.m('GREATER_THAN',t.m('ADD',a,t.m('MULTIPLY',t.m('SUBTRACT',vs.outputs[0],.4),.25)),.5)
    h=t.m('ADD',t.m('MULTIPLY',vo.outputs[0],a),t.m('MULTIPLY',vs.outputs[0],t.m('SUBTRACT',1.7,t.m('MULTIPLY',a,1.7))))
    bp=t.n('ShaderNodeBump',{'Strength':.9,'Distance':-.025,'Height':h}).outputs[0]
    out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':t.mix(a,soil,sand),'Roughness':.8,'Normal':bp}).outputs[0]);return m
M['wood']=woodmat();M['stone']=stonemat();M['ground']=groundmat()
def peb():
    m,t=mat('小石');r=t.n('ShaderNodeObjectInfo').outputs['Random']
    c=t.ramp(r,[(0,(.06,.055,.05)),(.35,(.2,.16,.12)),(.65,(.42,.36,.28)),(1,(.68,.62,.52))])
    out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.55}).outputs[0]);return m
M['pebble']=peb()
# ---------- terrain
def pathx(y): return .35+.75*np.sin((y+3)*.62)-.35*(y+3)/6
def pathw(y): return 1.95-1.66*np.clip((y+3)/6,0,1)**.75
def terr(x,y,full=False):
    x=np.asarray(x,float);y=np.asarray(y,float);q=np.stack([x*.8,y*.8,0*x],-1)
    d=np.abs(x-pathx(y))-pathw(y)+.22*nz(q*2.1)
    side=sstep(-.05,1.9,d);dep=(y+3)/6
    h=.28+.55*dep+side*(.55+.75*dep)+.12*fbm(q,3)*(.25+side)+.10*sstep(-.1,.25,d)
    h=h+.018*np.sin(y*9+3*nz(q*1.7))*(1-sstep(-.3,0,d))
    return (h,d) if full else h
nx,ny=420,220
X,Y=np.meshgrid(np.linspace(-W+.03,W-.03,nx),np.linspace(-D+.03,D-.03,ny),indexing='ij')
Z,Ds=terr(X,Y,True)
GV=np.stack([X,Y,Z],-1).reshape(-1,3)
mk('底床',[dict(V=GV,F=grid(nx,ny),at={'sand':(.5-Ds*2.2).ravel()})],[M['ground']],C['02_底床と石'])
# 底床の断面(ガラス越しに見える層)
sk=[]
for xs_,ys_,z_,d_ in((X[:,0],Y[:,0],Z[:,0],Ds[:,0]),(X[0],Y[0],Z[0],Ds[0]),(X[-1],Y[-1],Z[-1],Ds[-1])):
    v_=np.linspace(0,1,14);nn_=len(xs_);zz=z_[:,None]*(1-v_)[None]
    sk.append(dict(V=np.stack([np.repeat(xs_[:,None],14,1),np.repeat(ys_[:,None],14,1),zz],-1).reshape(-1,3),F=grid(nn_,14),at={'sand':((.5-d_*2.2)[:,None]-v_[None]*1.6+.25*nz(np.stack([np.repeat((xs_+ys_)[:,None]*2,14,1),zz*5,0*zz],-1))).ravel()}))
mk('底床の断面',sk,[M['ground']],C['02_底床と石'])
# ---------- instancing (Geometry Nodes)
def rotm(nrm,spin,tilt=None):
    z=norm(nrm);a=np.where(np.abs(z[:,2:3])<.95,[[0,0,1.]],[[1.,0,0]]);x=norm(np.cross(a,z));y=np.cross(z,x)
    c,s=np.cos(spin)[:,None],np.sin(spin)[:,None];return np.stack([x*c+y*s,-x*s+y*c,z],-1)
def eul(R): return np.stack([np.arctan2(R[:,2,1],R[:,2,2]),-np.arcsin(np.clip(R[:,2,0],-1,1)),np.arctan2(R[:,1,0],R[:,0,0])],-1)
def gn():
    g=bpy.data.node_groups.new('配置','GeometryNodeTree');I=g.interface
    I.new_socket('Geometry',in_out='INPUT',socket_type='NodeSocketGeometry');I.new_socket('Parts',in_out='INPUT',socket_type='NodeSocketCollection')
    I.new_socket('Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    N=g.nodes;L=g.links.new;a=N.new('NodeGroupInput');o=N.new('NodeGroupOutput');ip=N.new('GeometryNodeInstanceOnPoints')
    ci=N.new('GeometryNodeCollectionInfo');ci.inputs['Separate Children'].default_value=True;ci.inputs['Reset Children'].default_value=True
    def at(n,ty):
        x=N.new('GeometryNodeInputNamedAttribute');x.data_type=ty;x.inputs[0].default_value=n;return [q for q in x.outputs if q.enabled][0]
    er=N.new('FunctionNodeEulerToRotation')
    L(a.outputs[0],ip.inputs['Points']);L(a.outputs[1],ci.inputs[0]);L(ci.outputs[0],ip.inputs['Instance']);ip.inputs['Pick Instance'].default_value=True
    L(at('idx','INT'),ip.inputs['Instance Index']);L(at('rot','FLOAT_VECTOR'),er.inputs[0]);L(er.outputs[0],ip.inputs['Rotation']);L(at('scl','FLOAT_VECTOR'),ip.inputs['Scale'])
    L(ip.outputs[0],o.inputs[0]);return g
GNG=gn();COUNT={}
def scatter(name,parts,P,R,S,col,idx=None):
    n=len(P);lc=coll('部品_'+name,LIB)
    for p in parts:lc.objects.link(p)
    m=bpy.data.meshes.new(name);m.vertices.add(n);m.vertices.foreach_set('co',np.asarray(P,'f').ravel())
    S=np.asarray(S,float);S=np.repeat(S[:,None],3,1) if S.ndim==1 else S
    for k,ty,v in(('rot','FLOAT_VECTOR',eul(R)),('scl','FLOAT_VECTOR',S)):
        m.attributes.new(k,ty,'POINT').data.foreach_set('vector',np.asarray(v,'f').ravel())
    m.attributes.new('idx','INT','POINT').data.foreach_set('value',(rng.integers(0,len(parts),n) if idx is None else idx).astype('i'))
    o=bpy.data.objects.new(name,m);col.objects.link(o);md=o.modifiers.new('配置','NODES');md.node_group=GNG
    getattr(md.properties.inputs,[i.identifier for i in GNG.interface.items_tree if i.name=='Parts'][0]).value=lc;COUNT[name]=n;return o
# ---------- tubes / driftwood
def tube(P,r,m,ridge=0.,seed=0):
    P=np.asarray(P,float);n=len(P);T=norm(np.gradient(P,axis=0));u=norm(np.cross(T[0],[.3,.9,.2]));U=[]
    for k in range(n): u=norm(u-T[k]*np.dot(u,T[k]));U.append(u)
    U=np.array(U);Vv=np.cross(T,U);a=np.linspace(0,2*np.pi,m+1);L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
    ca,sa=np.cos(a),np.sin(a);rr=np.repeat(np.asarray(r,float)[:,None],m+1,1)
    if ridge:
        q=np.stack([np.broadcast_to(ca*1.6,(n,m+1)),np.broadcast_to(sa*1.6,(n,m+1)),np.repeat(L[:,None]*.55,m+1,1)],-1)+seed*3.7
        rr=rr*(1+ridge*(1-2*np.abs(fbm(q,3)))-ridge*.5+ridge*.35*nz(q*np.array([4,4,1.2])))
    V=P[:,None]+rr[...,None]*(U[:,None]*ca[None,:,None]+Vv[:,None]*sa[None,:,None])
    return dict(V=V.reshape(-1,3),F=grid(n,m+1)[:,::-1],uv=np.stack([np.broadcast_to(a/(2*np.pi),(n,m+1)),np.repeat(L[:,None],m+1,1)],-1).reshape(-1,2)),V
wood=[];WP=[];WN=[];WA=[]
def limb(p,d,L,r0,r1,wander,up=0.,n=None,seg=20,ridge=.28):
    n=n or max(10,int(L*14));p=np.array(p,float);d=norm(np.array(d,float));s=rng.random(3)*30;P=[p];st=L/(n-1)
    for k in range(n-1):
        q=s+k*st*1.25;w=np.array([nz(q),nz(q+9.1),nz(q+17.7)])
        d=norm(d+wander*w*st*2.4+np.array([0,0,up*st]));p=p+d*st;P.append(p)
    P=np.array(P);x=np.linspace(0,1,n);r=r0+(r1-r0)*x**.8;r[-1]*=.35;r[-2]*=.8
    pt,V=tube(P,r,seg,ridge,rng.random()*20);wood.append(pt)
    nn=norm(V-P[:,None]);WP.append(V[:,:-1].reshape(-1,3));WN.append(nn[:,:-1].reshape(-1,3));WA.append(np.repeat(r,seg));return P,r
def tree(x,y,r,h,lean,arch,nb=5,roots=6):
    z=float(terr(x,y));P,R=limb((x,y,z-.15),(*lean,1.),h,r,r*.42,.50,.42,seg=36,ridge=.42)
    for k in range(roots):
        a=2*np.pi*(k+rng.random()*.7)/roots;d=np.array([math.cos(a),math.sin(a)])
        L=r*rng.uniform(3.5,6.5);n=16;t=np.linspace(0,1,n);bx=x+lean[0]*.2+d[0]*(r*.35+L*t);by=y+lean[1]*.2+d[1]*(r*.35+L*t)
        w=.35*r*np.sin(t*6+rng.random()*6)*t;bx=bx-d[1]*w;by=np.clip(by+d[0]*w,-2.85,2.85)
        bz=terr(bx,by)+r*2.1*(1-t)**3.2+r*.12-r*.55*t**2;p=np.stack([bx,by,bz],1)
        pt,V=tube(p,r*(.52*(1-t)**.8+.07),18,.35,rng.random()*20);wood.append(pt)
        WP.append(V[:,:-1].reshape(-1,3));WN.append(norm(V-p[:,None])[:,:-1].reshape(-1,3));WA.append(np.full(n*18,r*.3))
    for k in range(nb):
        i=int(len(P)*rng.uniform(.38,.97));a=rng.uniform(-1,1);d=np.array([arch[0]+a*.8,arch[1]+rng.uniform(-.6,.6),rng.uniform(.1,.9)])
        B,Br=limb(P[i],d,h*rng.uniform(.35,.62),R[i]*.62,R[i]*.14,1.45,.12,seg=16)
        for q in range(3):
            j=int(len(B)*rng.uniform(.3,.9));dd=norm(B[min(j+1,len(B)-1)]-B[j-1])+rng.normal(0,.6,3)+[0,0,.25]
            limb(B[j],dd,h*rng.uniform(.14,.3),Br[j]*.6,Br[j]*.15,1.9,.1,seg=9,ridge=.15)
tree(-3.35,-1.15,.46,5.0,(.10,.05),(.95,.2),6,7)
tree(3.25,-.55,.38,4.8,(-.16,.05),(-.9,.1),6,7)
tree(-1.95,.75,.24,4.4,(.05,0),(.5,.1),5)
tree(2.05,1.15,.21,4.3,(-.10,0),(-.5,.1),5)
tree(-.95,2.05,.13,3.7,(.08,0),(.4,0),4,5)
tree(.95,2.3,.115,3.5,(-.05,0),(-.4,0),4,5)
tree(-4.75,1.1,.26,4.4,(-.05,0),(.6,-.2),5)
tree(4.85,1.3,.24,4.3,(.02,0),(-.6,-.2),5)
for p in wood: p['V'][:,2]=np.where(p['V'][:,2]>WL-.12,WL-.12-.05*np.tanh(p['V'][:,2]-WL+.12),p['V'][:,2]);p['V'][:,0]=np.clip(p['V'][:,0],-5.9,5.9);p['V'][:,1]=np.clip(p['V'][:,1],-2.9,2.9)
mk('流木の木立',wood,[M['wood']],C['03_流木'])
WP=np.concatenate(WP);WN=np.concatenate(WN);WA=np.concatenate(WA);ok=(WP[:,2]<WL-.2)&(np.abs(WP[:,0])<5.8)&(np.abs(WP[:,1])<2.8)&(WP[:,2]>terr(WP[:,0],WP[:,1]));WP,WN,WA=WP[ok],WN[ok],WA[ok]
# ---------- stones
def ico(s):
    import bmesh
    b=bmesh.new();bmesh.ops.create_icosphere(b,subdivisions=s,radius=1.);V=np.array([v.co[:] for v in b.verts]);F=np.array([[v.index for v in f.verts] for f in b.faces]);b.free();return V,F
IV,IF=ico(6);iv,iff=ico(2)
def rock(seed,sc3,cuts=16):
    r=np.random.default_rng(seed);V=IV.copy()
    for k in range(cuts):
        d=norm(r.normal(size=3));o=r.uniform(.55,.9);e=V@d-o;V-=np.where(e>0,e*.93,0)[:,None]*d
    n=norm(V);V=V+n*(.10*fbm(V*2.2+seed,5)-.09*np.abs(nz(V*np.array([2,2,6.])+seed))**.6)[:,None];return V*np.array(sc3)
stones=[];SP=[];SN=[]
for s,(x,y,sz,rz) in enumerate([(-2.15,-1.7,(.72,.5,.62),.4),(-1.45,-2.05,(.36,.28,.26),1.2),(2.05,-1.65,(.6,.46,.44),2.),(2.75,-2.1,(.38,.3,.28),.3),(-1.35,-.3,(.42,.34,.42),2.6),(1.5,.15,(.4,.32,.36),1.),(-.75,1.05,(.24,.2,.24),.2),(1.05,1.4,(.22,.18,.2),1.7),(-4.7,-1.9,(.8,.55,.6),.9),(4.6,-1.7,(.85,.6,.7),2.2),(-.25,2.2,(.13,.1,.12),1),(.55,2.45,(.12,.1,.1),2)]):
    V=rock(s+3,sz);c,q=math.cos(rz),math.sin(rz);V=V@np.array([[c,q,0],[-q,c,0],[0,0,1]]);V=V+[x,y,float(terr(x,y))+sz[2]*.28]
    stones.append(dict(V=V,F=IF));k=rng.choice(len(V),int(2600*sz[0]),replace=False);SP.append(V[k]);SN.append(norm(V[k]-V.mean(0)))
mk('石組',stones,[M['stone']],C['02_底床と石']);SP=np.concatenate(SP);SN=np.concatenate(SN)
# ---------- plant parts
def leaf(L,w,nu=7,nv=12,curl=.5,fold=.25,wave=.0,pet=0.,sh=(.55,1.1),yaw=0.,pitch=.9,base=(0,0,0)):
    """根元から弧を描く葉。yaw=向き pitch=立ち上がり"""
    v=np.linspace(0,1,nv);u=np.linspace(-1,1,nu)
    ww=np.where(v<pet,.05,0)+np.where(v>=pet,1,0)*np.sin(np.pi*np.clip((v-pet)/(1-pet),0,1)**sh[0])**sh[1]
    ww=np.maximum(ww,.035)*w;ww[-1]=.002
    th=pitch-curl*v*1.6;ds=L/(nv-1);rx=np.r_[0,np.cumsum(np.cos(th[:-1])*ds)];rz=np.r_[0,np.cumsum(np.sin(th[:-1])*ds)]
    lat=ww[:,None]*u[None];up=np.abs(lat)*fold+wave*w*np.sin(v*22+rng.random()*6)[:,None]*np.abs(u)[None]
    x=rx[:,None]-np.sin(th)[:,None]*up;z=rz[:,None]+np.cos(th)[:,None]*up;c,s=math.cos(yaw),math.sin(yaw)
    V=np.stack([x*c-lat*s,x*s+lat*c,z],-1).reshape(-1,3)+np.array(base)
    return dict(V=V,F=grid(nv,nu),uv=np.stack([np.broadcast_to(u*.5+.5,(nv,nu)),np.repeat(v[:,None],nu,1)],-1).reshape(-1,2))
U=rng.uniform
def tuft_grass(k): return mk(f'草株{k}',[leaf(U(.16,.42),.009,3,7,U(.1,.7),.3,yaw=U(0,6.3),pitch=U(1.0,1.55),sh=(.35,.5),base=(U(-.05,.05),U(-.05,.05),-.02)) for _ in range(16)],[M['grass']])
def tuft_moss(k):
    ps=[]
    for _ in range(11):
        L=U(.07,.17);yaw=U(0,6.3);pt=U(.2,1.4);cu=U(.2,1.);n=8;t=np.linspace(0,1,n);th=pt-cu*t*1.5
        x=np.cumsum(np.cos(th))*L/n;z=np.cumsum(np.sin(th))*L/n;c,s=math.cos(yaw),math.sin(yaw);V=[];F=[];uv=[]
        for i in range(n):
            for sg in(-1,1):
                l=.022*(1-.6*t[i])*U(.7,1.3);b=np.array([x[i],0,z[i]]);e=b+np.array([l*.7,sg*l,l*U(-.2,.5)]);m1=b+np.array([l*.6,sg*l*.3,0]);j=len(V)
                V+=[b,m1,e];F.append([j,j+1,j+2]);uv+=[(.5,t[i])]*3
        V=np.array(V);V=np.stack([V[:,0]*c-V[:,1]*s,V[:,0]*s+V[:,1]*c,V[:,2]],1);ps.append(dict(V=V,F=F,uv=uv))
    return mk(f'苔株{k}',ps,[M['moss']],smooth=False)
def stem(k,h,m,ll,lw,per):
    n=26;t=np.linspace(0,1,n);s=U(0,9);P=np.stack([.16*h*np.sin(t*2.2+s)*t*.6,.12*h*np.cos(t*1.9+s)*t*.6,t*h],1);ps=[tube(P,.016*(1-.5*t),6)[0]];ps[0]['uv']=np.stack([np.full(len(ps[0]['V']),.5),np.repeat(t,7)*.8],1)
    st=int(h/.105)
    for i in range(1,st):
        f=i/st;b=[np.interp(f,t,P[:,j]) for j in range(3)];g=1-.55*max(0,(f-.8)/.2);o=U(0,6.3)
        for q in range(per):
            p=leaf(ll*g*U(.8,1.15)*(.6+.4*min(1,f*3)),lw*g,3,6,U(.1,.6),.25,yaw=o+q*2*np.pi/per,pitch=.25+.9*max(0,(f-.75)/.25)+U(-.1,.2),sh=(.7,.8),base=b);p['uv'][:,1]=f*.85+.15*p['uv'][:,1];ps.append(p)
    return mk(f'{m}茎{k}',ps,[M[m]])
def vall(k): return mk(f'長葉株{k}',[leaf(U(2.6,4.6),U(.035,.06),3,34,U(.05,.42),.15,.4,yaw=U(0,6.3),pitch=U(1.38,1.62),sh=(.22,.35),base=(U(-.08,.08),U(-.08,.08),-.05)) for _ in range(11)],[M['vall']])
def rosette(k,m,n,L,w,pet,wave=0.,pr=(.5,1.35),curl=(.3,.8)): return mk(f'{m}株{k}',[leaf(U(*L),U(*w),9,18,U(*curl),.22,wave,pet,yaw=j*2.4+U(-.3,.3),pitch=U(*pr),base=(0,0,-.03)) for j in range(n)],[M[m]])
G=C['04_水草']
def ground_pts(n,cond,sz=1.):
    x=rng.uniform(-5.85,5.85,n*6);y=rng.uniform(-2.88,2.88,n*6);h,d=terr(x,y,True);k=cond(x,y,d);x,y,h=x[k][:n],y[k][:n],h[k][:n]
    e=.05;nn=norm(np.stack([terr(x-e,y)-terr(x+e,y),terr(x,y-e)-terr(x,y+e),np.full(len(x),2*e)],1));return np.stack([x,y,h],1),nn
UP=np.array([0,0,1.])
P,Nn=ground_pts(15000,lambda x,y,d:(nz(np.stack([x*1.6+4,y*1.6,0*x],-1))>-.34)&(d>.10+.20*nz(np.stack([x*3,y*3,0*x],-1)))&(rng.random(len(x))<np.clip(1.25-.22*np.maximum(d,0),.35,1)))
scatter('前景草',[tuft_grass(k) for k in range(7)],P,rotm(norm(Nn*.4+UP),U(0,6.3,len(P))),U(.4,.95,len(P))*(1.0-.075*(P[:,1]+3))*(.62+.75*np.clip(.5+1.1*nz(np.stack([P[:,0]*1.1,P[:,1]*1.1,0*P[:,0]],-1)),0,1)),G)
wn=nz(WP*1.4+5)+.35*nz(WP*5.);w=np.clip((WN[:,2]*.75+wn*.95+.18),0,1)*np.clip(.3+WA*2.2,.35,1.0);k=rng.random(len(WP))<w*.62
mp=np.concatenate([WP[k],SP[(SN[:,2]+nz(SP*2.)*.9)>.62]]);mn=np.concatenate([WN[k],SN[(SN[:,2]+nz(SP*2.)*.9)>.62]])
scatter('苔',[tuft_moss(k) for k in range(8)],mp,rotm(norm(mn+rng.normal(0,.25,mn.shape)),U(0,6.3,len(mp))),U(.6,1.35,len(mp))*(1.05-.07*(mp[:,1]+3)),G)
P,_=ground_pts(330,lambda x,y,d:(y>.9)&(d>.35)&(x<1.5+nz(np.stack([x,y,0*x],-1))));scatter('有茎草_緑',[stem(k,U(1.7,3.0),'stemG',.24,.028,6) for k in range(5)],P,rotm(np.tile(UP,(len(P),1))+rng.normal(0,.08,P.shape),U(0,6.3,len(P))),U(.65,1.1,len(P)),G)
P,_=ground_pts(150,lambda x,y,d:(y>1.0)&(d>.35)&((np.abs(x-3.3)<.95)|(np.abs(x+3.0)<.6)));scatter('有茎草_赤',[stem(k,U(1.5,2.5),'stemR',.20,.045,4) for k in range(5)],P,rotm(np.tile(UP,(len(P),1))+rng.normal(0,.08,P.shape),U(0,6.3,len(P))),U(.65,1.05,len(P)),G)
P,_=ground_pts(85,lambda x,y,d:(y>1.5)&(d>.5)&(np.abs(x)>3.7));scatter('長葉草',[vall(k) for k in range(5)],P,rotm(np.tile(UP,(len(P),1)),U(0,6.3,len(P))),U(.65,.95,len(P)),G)
P,_=ground_pts(46,lambda x,y,d:(d>.12)&(d<1.)&(y>-2.2)&(y<1.2));scatter('赤茶葉草',[rosette(k,'crypt',11,(.3,.55),(.04,.06),.35,.3) for k in range(4)],P,rotm(np.tile(UP,(len(P),1)),U(0,6.3,len(P))),U(.6,1.,len(P))*(1.-.09*(P[:,1]+1)),G)
def onwood(n,zmin,zmax,rmin):
    k=np.where((WN[:,2]>.15)&(WP[:,2]>zmin)&(WP[:,2]<zmax)&(WA>rmin)&(np.linalg.norm(WP-[.35,-2.88,1.75],axis=1)>2.3)&~((np.abs(WP[:,0])<2.2)&(WP[:,1]<-1.0)))[0];k=rng.choice(k,n,replace=False);return WP[k],norm(WN[k]*.6+UP*.8)
P,n_=onwood(48,.4,2.0,.09);scatter('広葉草',[rosette(k,'anub',9,(.42,.72),(.10,.15),.38,0.,(.35,1.2)) for k in range(4)],P,rotm(n_,U(0,6.3,len(P))),U(.6,1.05,len(P))*(1.-.1*(P[:,1]+1)),G)
P,n_=onwood(56,.6,3.6,.05);scatter('細葉シダ',[rosette(k,'fern',12,(.6,1.15),(.045,.075),.12,.25,(.5,1.45),(.4,.9)) for k in range(4)],P,rotm(n_,U(0,6.3,len(P))),U(.5,1.,len(P))*(1.-.1*(P[:,1]+1)),G)
pb=[mk(f'小石{k}',[dict(V=iv*np.array([1,U(.65,.95),U(.45,.75)])*(1+.18*nz(iv*1.3+k*3))[:,None],F=iff)],[M['pebble']]) for k in range(6)]
P,Nn=ground_pts(2600,lambda x,y,d:(np.abs(d+.12)<.16+.12*nz(np.stack([x*2,y*2,0*x],-1)))|((d<0)&(rng.random(len(x))<.035)))
scatter('小石',pb,P,rotm(Nn,U(0,6.3,len(P))),(.016+.06*rng.random(len(P))**3.2),C['02_底床と石'])
# ---------- fish
def img(name,a,cs='sRGB',fl=False):
    h,w=a.shape[:2];b=np.ones((h,w,4),'f');b[...,:3]=a[...,:3];
    if a.shape[2]==4:b[...,3]=a[...,3]
    i=bpy.data.images.new(name,w,h,alpha=True,float_buffer=fl)
    if not fl:i.colorspace_settings.name=cs
    i.pixels.foreach_set(b[::-1].ravel());i.update();i.pack();return i
def fishmats(nm,tex,met,bump_sc,emi):
    m,t=mat(nm+'_体');uv=t.n('ShaderNodeUVMap').outputs[0];c=t.n('ShaderNodeTexImage',{0:uv},image=tex).outputs[0];mm=t.n('ShaderNodeSeparateColor',{0:t.n('ShaderNodeTexImage',{0:uv},image=met).outputs[0]})
    vv=t.n('ShaderNodeTexVoronoi',{'Vector':t.n('ShaderNodeMapping',{'Vector':uv,'Scale':bump_sc}).outputs[0],'Scale':1.,'Randomness':.25}).outputs[0]
    bp=t.n('ShaderNodeBump',{'Strength':.35,'Distance':.004,'Height':vv}).outputs[0]
    p=t.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Metallic':t.m('MULTIPLY',mm.outputs[0],.75),'Roughness':.3,'Coat Weight':.5,'Coat Roughness':.12,'Normal':bp,'Emission Color':c,'Emission Strength':t.m('MULTIPLY',mm.outputs[1],emi)})
    out(t,p.outputs[0])
    f,t=mat(nm+'_ひれ');uv=t.n('ShaderNodeUVMap').outputs[0];c=t.n('ShaderNodeTexImage',{0:uv},image=tex).outputs[0]
    fu=t.n('ShaderNodeAttribute',attribute_name='fu').outputs['Fac'];fv=t.n('ShaderNodeAttribute',attribute_name='fv').outputs['Fac'];op=t.n('ShaderNodeAttribute',attribute_name='op').outputs['Fac']
    ray=t.m('POWER',t.m('ABSOLUTE',t.m('COSINE',t.m('MULTIPLY',fu,math.pi))),6.)
    al=t.m('MULTIPLY',t.m('ADD',.50,t.m('MULTIPLY',ray,.5)),t.m('MULTIPLY',op,t.m('SUBTRACT',1.15,t.m('MULTIPLY',fv,.55))),clamp=True)
    s=t.n('ShaderNodeMixShader',{0:.5,1:t.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.3}).outputs[0],2:t.n('ShaderNodeBsdfTranslucent',{0:c}).outputs[0]}).outputs[0]
    out(t,t.n('ShaderNodeMixShader',{0:al,1:t.n('ShaderNodeBsdfTransparent').outputs[0],2:s}).outputs[0]);return m,f
def eyemat(nm,iris):
    m,t=mat(nm+'_目');r=t.n('ShaderNodeAttribute',attribute_name='fu').outputs['Fac']
    c=t.ramp(r,[(.0,(.002,.002,.003)),(.44,(.002,.002,.003)),(.50,iris),(.86,tuple(x*.75 for x in iris)),(1.,(.03,.03,.03))])
    out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.12,'Metallic':t.m('MULTIPLY',t.m('GREATER_THAN',r,.47),.55),'Coat Weight':1.,'Coat Roughness':.02}).outputs[0]);return m
def smooth_i(x,xp,fp):
    f=np.interp(x,xp,fp);k=np.hanning(15)[1:-1];k/=k.sum();g=np.convolve(np.pad(f,6,'reflect',reflect_type='odd'),k,'valid');g[0]=f[0];g[-1]=f[-1];return g
def scales(xx,yy,p,q):
    e=np.zeros_like(xx)
    d=[]
    for o in(0,1):
        i=np.round(xx/p-o*.5);j=np.round(yy/q-o*.5);d.append(np.hypot((xx/p-o*.5-i+.18)*1.0,(yy/q-o*.5-j)*1.0))
    m=np.minimum(*d);return np.clip((m-.34)/.2,0,1)   # うろこの縁
def makefish(name,xs,top,bot,wid,scale,x0,z0,cw,ch,oy,fins,eye,mats,bend,phase):
    n=64;m=36;t=np.linspace(0,1,n)**1.15;x=xs[0]+(xs[-1]-xs[0])*t;T=smooth_i(x,xs,top);B=smooth_i(x,xs,bot);Wd=smooth_i(x,xs,wid)
    a=np.linspace(0,2*np.pi,m+1);c=(T+B)/2;h=(B-T)/2;px=np.repeat(x[:,None],m+1,1);pz=c[:,None]-h[:,None]*np.sin(a);sq=np.sign(np.cos(a))*np.abs(np.cos(a))**.85;py=Wd[:,None]*sq
    def w(px,py,pz):
        X=-(px-x0)*scale;Zz=-(pz-z0)*scale;Yy=py*scale;s=(px-xs[0])/(xs[-1]-xs[0]);Yy=Yy+bend*scale*(xs[-1]-xs[0])*np.sin(s*3.6+phase)*np.clip(s,0,1.6)**1.6;return np.stack([X,Yy,Zz],-1).reshape(-1,3)
    def uv(px,pz): return np.stack([px/cw,1-(pz-oy)/ch],-1).reshape(-1,2)
    parts=[dict(V=w(px,py,pz),F=grid(n,m+1),uv=uv(px,pz),mi=0)]
    for f in fins:
        nr,nv=f.get('n',40),12;u=np.linspace(0,1,nr);v=np.linspace(0,1,nv);fu=np.linspace(0,1,len(f['b']))
        ft=f.get('fu',np.linspace(0,1,len(f['t'])));b=np.stack([np.interp(u,fu,[q[j] for q in f['b']]) for j in(0,1)],1);e=np.stack([np.interp(u,ft,[q[j] for q in f['t']]) for j in(0,1)],1)
        sag=f.get('sag',0.);qx=b[:,None,0]+(e-b)[:,None,0]*(v**(1+sag))[None];qz=b[:,None,1]+(e-b)[:,None,1]*(v**(1-sag*.35))[None]
        for sd in f.get('side',(0,)):
            y0=f.get('y0',0)*sd;qy=y0+sd*f.get('splay',0)*v[None]*np.ones((nr,1))+f.get('rip',3.)*np.sin(u*9+phase)[:,None]*v[None]
            parts.append(dict(V=w(qx,qy,qz),F=grid(nr,nv),uv=uv(qx,qz),mi=1,at={'fu':np.repeat(u*f.get('rays',14),nv),'fv':np.tile(v,nr),'op':f.get('op',.7)}))
    ex,ez,er,ey=eye;q=np.linspace(0,np.pi/2,10);ph=np.linspace(0,2*np.pi,25)
    for sd in(-1,1):
        rr=np.sin(q)[:,None]*er;qx=ex+rr*np.cos(ph);qz=ez+rr*np.sin(ph);qy=sd*(ey+np.cos(q)[:,None]*er*.42*np.ones((1,25)));F=grid(10,25)
        parts.append(dict(V=w(qx,qy,qz),F=F if sd>0 else F[:,::-1],mi=2,at={'fu':np.repeat(np.sin(q),25)}))
    return mk(name,parts,mats)
def noise2(h,w,cell,seed):
    r=np.random.default_rng(seed).random((h//cell+3,w//cell+3));y=np.arange(h)/cell;x=np.arange(w)/cell;i=y.astype(int);j=x.astype(int);f=(y-i)[:,None];g=(x-j)[None]
    f=f*f*(3-2*f);g=g*g*(3-2*g);return r[i][:,j]*(1-f)*(1-g)+r[i+1][:,j]*f*(1-g)+r[i][:,j+1]*(1-f)*g+r[i+1][:,j+1]*f*g
def lay(c,col,a): return c*(1-a[...,None])+np.array(col)*a[...,None]
# --- カージナルテトラ(写真の横姿から測った輪郭)
TX=[50,75,110,180,300,430,540,640,740,830];TT=[508,482,460,434,405,392,418,450,474,476];TB=[524,548,570,594,630,637,628,594,554,548];TW=[4,26,42,56,64,60,48,34,20,10]
Ht,Wt=420,1000;yy,xx=np.mgrid[0:Ht,0:Wt].astype(float);yy+=320;ns=noise2(Ht,Wt,7,1);n2=noise2(Ht,Wt,3,2)
mid=np.interp(xx[0],[50,180,430,700,830],[497,494,494,500,508]);tb=np.interp(xx[0],[50,120,200,430,730,800],[470,462,446,442,474,492]);yj=yy+(ns-.5)*17+(n2-.5)*6
c=np.zeros((Ht,Wt,3))+[.16,.13,.10];c=lay(c,(.09,.08,.09),sstep(395,440,yy)*.6)
blue=sstep(-5,6,yj-tb)*sstep(-6,5,mid-yj)*sstep(100,190,xx)*sstep(0,60,765-xx);red=sstep(-5,8,yj-mid)*sstep(150,215,xx)
c=lay(c,(.62,.008,.010),red);c*=(1-.38*red*scales(xx,yy,19,17))[...,None]*(1-.25*red*n2)[...,None];bel=sstep(-10,12,yj-np.interp(xx[0],[50,200,350,520,560],[556,584,602,612,645]))*sstep(0,70,560-xx)*.85;c=lay(c,(.80,.74,.72),bel)
g=np.clip((yy-tb)/(mid-tb),0,1);bc=np.array([.0,.045,.62])*(1-g[...,None])+np.array([.0,.62,.95])*g[...,None];bc*=(.45+1.0*n2)[...,None]*(1-.45*scales(xx,yy,19,17))[...,None];c=c*(1-blue[...,None])+np.clip(bc,0,1)*blue[...,None]
hd=sstep(0,45,185-xx);c=lay(c,(.42,.42,.44),hd*.8);c=lay(c,(.10,.10,.12),hd*sstep(0,25,470-yy))
tail=sstep(815,850,xx);c=lay(c,(.80,.76,.70),tail*sstep(860,925,xx));c=lay(c,(.62,.60,.55),sstep(0,8,np.interp(xx[0],TX,TT)-6-yy)*(xx<830));c=lay(c,(.66,.60,.56),sstep(0,8,yy-np.interp(xx[0],TX,TB)-8)*(xx<815))
met=np.zeros_like(c);met[...,0]=np.clip(blue+bel*.5+hd*.4+red*.25,0,1);met[...,1]=np.clip(blue+red*.22,0,1)
def srgb(a): a=np.clip(a,0,1);return np.where(a<.0031308,a*12.92,1.055*a**(1/2.4)-.055)
tm=(*fishmats('カージナルテトラ',img('tetra_color',srgb(c)),img('tetra_mask',met,'Non-Color'),(52,25,1),.42),eyemat('カージナルテトラ',(.78,.80,.80)))
tf=[dict(b=[(428,394),(545,424)],t=[(618,350),(606,366),(592,402)],rays=11,op=.55),dict(b=[(728,470),(748,476)],t=[(748,452),(766,470)],n=8,rays=3,op=.8),
 dict(b=[(545,624),(740,556)],t=[(664,696),(668,660),(742,582),(756,562)],rays=18,op=.5),dict(b=[(822,480),(830,512),(822,546)],t=[(972,414),(935,470),(888,518),(925,585),(945,650)],n=56,rays=20,op=.62),
 dict(b=[(232,590),(236,606)],t=[(318,612),(300,640)],n=12,rays=7,side=(-1,1),y0=42,splay=34,op=.4),dict(b=[(415,634),(432,636)],t=[(486,684),(470,694)],n=12,rays=6,side=(-1,1),y0=14,splay=14,op=.45)]
tetra=[makefish(f'カージナルテトラ{k}',TX,TT,TB,TW,.36/780,440,510,Wt,Ht,320,tf,(118,505,37,33),tm,b,p) for k,(b,p) in enumerate([(.0,0),(.05,.3),(-.05,.3),(.07,2.2),(-.07,2.2)])]
# --- エンゼルフィッシュ
AX=[80,105,140,200,280,360,430,500,560];AT=[636,608,572,500,432,408,436,528,598];AB=[656,684,718,788,858,878,842,748,690];AW=[4,20,34,46,54,52,40,22,9]
Ha,Wa=1400,1000;yy,xx=np.mgrid[0:Ha,0:Wa].astype(float);ns=noise2(Ha,Wa,9,3);n2=noise2(Ha,Wa,4,4)
c=np.zeros((Ha,Wa,3))+[.40,.47,.47];c*=(.82+.3*n2)[...,None];c=lay(c,(.27,.20,.075),sstep(-60,190,610-yy)*.9);c=lay(c,(.36,.29,.13),sstep(0,120,200-xx)*sstep(0,120,680-yy)*.6);c=lay(c,(.74,.77,.74),sstep(680,840,yy)*.5)
c*=(1-.20*scales(xx,yy,17,15)*sstep(170,230,xx))[...,None]
op_=np.exp(-((np.hypot((xx-165)/1.0,(yy-655)/1.25)-78)/5.)**2)*sstep(195,238,xx);c=lay(c,(.20,.18,.13),op_*.45);c=lay(c,(.75,.62,.35),sstep(0,30,78-np.hypot(xx-165,(yy-655)/1.25))*.28)
mo=np.exp(-((yy-647-(xx-80)*.28)/3.2)**2)*sstep(0,8,116-xx);c=lay(c,(.03,.02,.02),mo*.9)
top=np.interp(xx[0],AX,AT);bt=np.interp(xx[0],AX,AB);fin=np.maximum(sstep(-4,14,top-yy),sstep(-4,14,yy-bt));fin=np.maximum(fin,sstep(560,580,xx));c=lay(c,(.62,.62,.50),fin*.85)
r_=.5+.5*np.sin(yy*.16+xx*.09);c=lay(c,(.16,.19,.19),fin*sstep(.55,1.,r_)*.22)
def bar(cx,w): return np.exp(-((xx-cx+(ns-.5)*10)/w)**4)
b1=bar(150+.0009*(yy-645)**2*.7,15);b2=bar(318+.10*(yy-645)*.35,20);b3=bar(470+.28*np.abs(yy-645),28);b4=bar(572,14)
for b,s in((b1*(1-fin),.94),(b2,.93),(b3,.95),(b4,.6)):c=lay(c,(.008,.010,.014),b*s)
sp=(noise2(Ha,Wa,5,8)>.80)*(1-fin);c=lay(c,(.35,.85,.95),sp*sstep(0,170,420-xx)*.8)
dk=np.clip(b1*(1-fin)+b2+b3,0,1);met=np.zeros_like(c);met[...,0]=(1-dk)*(1-fin)*.85;met[...,1]=(1-dk)*(1-fin)*.12
am=(*fishmats('エンゼルフィッシュ',img('angel_color',srgb(c)),img('angel_mask',met,'Non-Color'),(59,93,1),.25),eyemat('エンゼルフィッシュ',(.75,.16,.05)))
af=[dict(b=[(290,428),(370,410),(430,438),(505,536)],t=[(400,300),(520,150),(700,20),(655,190),(620,330),(585,450)],fu=[0,.22,.42,.52,.72,1],n=70,rays=26,sag=.35,op=.95,rip=5),
 dict(b=[(290,862),(370,876),(430,840),(505,742)],t=[(395,985),(510,1120),(690,1330),(650,1130),(615,960),(585,835)],fu=[0,.22,.42,.52,.72,1],n=70,rays=30,sag=.35,op=.95,rip=5),
 dict(b=[(556,602),(562,645),(556,688)],t=[(880,440),(765,520),(745,645),(765,770),(890,860)],fu=[0,.1,.5,.9,1],n=60,rays=20,op=.8,rip=6),
 dict(b=[(222,806),(240,822)],t=[(345,1290),(352,1282)],n=6,rays=2,side=(-1,1),y0=16,splay=46,sag=.3,op=1.4,rip=0),
 dict(b=[(250,668),(254,712)],t=[(372,640),(386,690),(362,742)],n=24,rays=11,side=(-1,1),y0=50,splay=58,op=.55,rip=0)]
angel=[makefish(f'エンゼルフィッシュ{k}',AX,AT,AB,AW,.74/480,330,645,Wa,Ha,0,af,(143,618,21,31),am,b,p) for k,(b,p) in enumerate([(.03,.4),(-.045,.8)])]
# 群れ: 流れる帯に沿って泳ぐ
def headed(d,roll=0.):
    x=norm(d);s=norm(np.cross(np.tile(UP,(len(x),1)),x));return np.stack([x,s,np.cross(x,s)],-1)
F_=C['05_魚'];pts=[];hd=[]
def occupied(p): return np.min(np.linalg.norm(WP-p,axis=1)-WA*.0)<.17
n=0
while n<78:
    s=rng.beta(1.6,1.5);cx=3.1-6.0*s;cy=-.75+1.9*np.sin(s*2.7+.2);cz=2.05+1.0*np.sin(s*2.9)+.1*s
    p=np.array([cx,cy,cz-.15])+rng.normal(0,1,3)*[.40,.36,.36]
    if any(np.linalg.norm((p-q)*[.8,1,1.6])<.23 for q in pts) or occupied(p) or p[2]<terr(p[0],p[1])+.35 or p[1]<-1.6 or any(((p-np.array(a_))/[.85,.42,.95])@((p-np.array(a_))/[.85,.42,.95])<1 for a_ in((-.70,-.55,2.95),(.78,-.05,3.35))): continue
    e=.02;d=np.array([-6.0,1.9*2.7*math.cos(s*2.7+.2),2.9*math.cos(s*2.9)*.45]);d=norm(d+rng.normal(0,1,3)*[1.2,1.4,.55]);pts.append(p);hd.append(d);n+=1
scatter('カージナルテトラの群れ',tetra,np.array(pts),headed(np.array(hd)),U(.85,1.12,n),F_)
for o,(p,d,s) in zip(angel,[((-.70,-.55,2.95),(1.,-.16,.05),.95),((.78,-.05,3.35),(-.95,.22,.04),.80)]):
    F_.objects.link(o);R=headed(np.array([d],float))[0]
    from mathutils import Matrix
    o.matrix_world=Matrix.Translation(p)@Matrix(R.tolist()).to_4x4()@Matrix.Scale(s,4)
# ---------- 水面と集光模様: 同じ波の形から計算
Nw=1024;Lw=12.;kx=np.fft.fftfreq(Nw,Lw/Nw)*2*np.pi;KX,KY=np.meshgrid(kx,kx,indexing='ij');K=np.hypot(KX,KY);K[0,0]=1
A=np.exp(-(1.6/K)**2)*K**-2.6*np.exp(-(K/26)**2);A[0,0]=0;sp=A*np.exp(2j*np.pi*rng.random((Nw,Nw)));hgt=np.fft.ifft2(sp).real;sx=np.fft.ifft2(1j*KX*sp).real;sy=np.fft.ifft2(1j*KY*sp).real
q=.115/np.sqrt((sx**2+sy**2).mean());hgt*=q;sx*=q;sy*=q
R=2048;ac=np.zeros(R*R);from_=np.arange(R*2)/(R*2)*Nw
def smp(a,i,j):
    i0=i.astype(int);j0=j.astype(int);f=i-i0;g=j-j0;return a[i0%Nw,j0%Nw]*(1-f)*(1-g)+a[(i0+1)%Nw,j0%Nw]*f*(1-g)+a[i0%Nw,(j0+1)%Nw]*(1-f)*g+a[(i0+1)%Nw,(j0+1)%Nw]*f*g
dep=4.2
for b in range(0,R*2,256):
    I,J=np.meshgrid(from_[b:b+256],from_,indexing='ij');px=(I/Nw*Lw-.25*dep*smp(sx,I,J))/Lw*R;py=(J/Nw*Lw-.25*dep*smp(sy,I,J))/Lw*R
    ac+=np.bincount(((px.astype(int)%R)*R+py.astype(int)%R).ravel(),minlength=R*R)
ca=ac.reshape(R,R)/4;fk=np.fft.fftfreq(R)[:,None]**2+np.fft.fftfreq(R)[None]**2;ca=np.fft.ifft2(np.fft.fft2(ca)*np.exp(-fk*2*np.pi**2*1.6**2)).real
print('caustic max/mean',ca.max(),ca.mean());ca=np.clip(ca,0,9)
cim=img('caustics',np.repeat(ca[...,None],3,2),fl=True)
gi=np.arange(0,Nw,2);ng=len(gi)+1;ax=np.linspace(-6,6,ng);HH=hgt[np.ix_(np.r_[gi,0],np.r_[gi,0])]
XX,YY=np.meshgrid(ax,ax,indexing='ij');ky=np.abs(ax)<=3.0;m,t=mat('水面')
out(t,t.n('ShaderNodeBsdfGlass',{'IOR':1.333,'Roughness':0.}).outputs[0])
wat=mk('水面',[dict(V=np.stack([XX[:,ky],YY[:,ky],WL+HH[:,ky]],-1).reshape(-1,3),F=grid(ng,int(ky.sum())))],[m],C['06_水と光']);wat.visible_shadow=False;wat.visible_diffuse=False;wat.visible_volume_scatter=False
# 水の体積
def box(name,a,b,mt,col):
    v=np.array([[x,y,z] for x in(a[0],b[0]) for y in(a[1],b[1]) for z in(a[2],b[2])]);return mk(name,[dict(V=v,F=[[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]])],[mt],col,False)
m,t=mat('水の濁り');vs=t.n('ShaderNodeVolumeScatter',{'Color':(.62,.90,.92,1),'Density':.030,'Anisotropy':.55});va=t.n('ShaderNodeVolumeAbsorption',{'Color':(.45,.88,.86,1),'Density':.045})
out(t,None,t.n('ShaderNodeAddShader',{0:vs.outputs[0],1:va.outputs[0]}).outputs[0]);box('水の体積',(-W+.01,-D+.01,.02),(W-.01,D-.01,WL-.0),m,C['06_水と光'])
# 泡と漂う粒
m,t=mat('泡');out(t,t.n('ShaderNodeMixShader',{0:t.m('MULTIPLY',t.n('ShaderNodeFresnel',{0:1.33}).outputs[0],.45),1:t.n('ShaderNodeBsdfTransparent',{0:(1,1,1,1)}).outputs[0],2:t.n('ShaderNodeBsdfGlossy',{0:(1,1,1,1),'Roughness':.03}).outputs[0]}).outputs[0]);bv,bf=ico(3)
bub=mk('泡粒',[dict(V=bv,F=bf)],[m]);bp=[]
for x,y in((-2.55,.2),(2.6,.35),(-.95,1.3),(4.1,-.2)):
    z=float(terr(x,y))+.3
    while z<WL-.1: bp.append((x+.10*math.sin(z*3)+rng.normal(0,.03),y+.08*math.cos(z*2.3)+rng.normal(0,.03),z));z+=rng.exponential(.13)+.03
k=rng.choice(len(mp),420,replace=False);bp=np.concatenate([np.array(bp),mp[k]+mn[k]*.12]);scatter('気泡',[bub],bp,np.tile(np.eye(3),(len(bp),1,1)),.010+.020*rng.random(len(bp))**2,C['06_水と光'])
m,t=mat('漂う粒');out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':(.8,.85,.7,1),'Roughness':.6,'Emission Color':(.8,1,.9,1),'Emission Strength':.15}).outputs[0])
dust=mk('微粒子',[dict(V=iv,F=iff)],[m]);n=1500;P=rng.uniform([-5.5,-2.4,.8],[5.5,2.8,4.9],(n,3));scatter('漂う微粒子',[dust],P,np.tile(np.eye(3),(n,1,1)),.0025+.0045*rng.random(n)**2,C['06_水と光'])
# ---------- 光
def light(name,ty,loc,tgt,e,col,**kw):
    l=bpy.data.lights.new(name,ty);l.energy=e;l.color=col
    for a,b in kw.items():setattr(l,a,b)
    o=bpy.data.objects.new(name,l);o.location=loc
    from mathutils import Vector
    o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler();C['06_水と光'].objects.link(o);return o
sun=light('木漏れ日','SPOT',(-7.5,9.5,27),(.1,.0,1.6),145000,(1,.93,.78),spot_size=math.radians(28),spot_blend=.25,shadow_soft_size=.10)
l=sun.data
try:l.use_nodes=True
except Exception:pass
t=NT(l.node_tree);tc=t.n('ShaderNodeTexCoord').outputs['Normal'];s=t.n('ShaderNodeSeparateXYZ',{0:tc});ix=t.m('DIVIDE',s.outputs[0],s.outputs[2]);iy=t.m('DIVIDE',s.outputs[1],s.outputs[2])
v=t.n('ShaderNodeCombineXYZ',{0:ix,1:iy}).outputs[0];dist=29.
ci_=t.n('ShaderNodeTexImage',{0:t.n('ShaderNodeMapping',{'Vector':v,'Scale':(dist/Lw*1.25,)*3}).outputs[0]},image=cim).outputs[0]
big=t.n('ShaderNodeTexNoise',{'Vector':v,'Scale':30.,'Detail':1.5,'Roughness':.4}).outputs[0]
big=t.n('ShaderNodeMapRange',{'Value':big,'From Min':.50,'From Max':.62,'To Min':.04,'To Max':2.0},interpolation_type='SMOOTHSTEP').outputs[0]
st=t.m('MULTIPLY',t.m('ADD',.12,t.n('ShaderNodeSeparateColor',{0:ci_}).outputs[0]),big);em=t.n('ShaderNodeEmission',{'Strength':st});o=t.n('ShaderNodeOutputLight');t.t.links.new(em.outputs[0],o.inputs[0])
# 狙った場所へ落とす光の筋(同じ太陽の向き・同じ波模様)
for k,(tx,ty,tz,deg,pw) in enumerate([(.35,-.9,.6,2.9,1.5),(-.55,.3,2.6,2.1,1.3),(1.35,.0,2.4,1.7,1.1),(-2.2,-.8,1.4,2.3,1.0),(2.7,-.6,1.5,1.5,1.0),(.15,1.5,1.2,1.6,1.0)]):
    a=light(f'光の筋{k+1}','SPOT',(-7.5+tx*.9,9.5+ty*.9,27),(tx,ty,tz),145000*pw*1.5,(1,.94,.80),spot_size=math.radians(deg),spot_blend=.55,shadow_soft_size=.06)
    try:a.data.use_nodes=True
    except Exception:pass
    q=NT(a.data.node_tree);z=q.n('ShaderNodeSeparateXYZ',{0:q.n('ShaderNodeTexCoord').outputs['Normal']})
    vv=q.n('ShaderNodeCombineXYZ',{0:q.m('DIVIDE',z.outputs[0],z.outputs[2]),1:q.m('DIVIDE',z.outputs[1],z.outputs[2])}).outputs[0]
    ti=q.n('ShaderNodeTexImage',{0:q.n('ShaderNodeMapping',{'Vector':vv,'Scale':(dist/Lw*1.25,)*3,'Location':(k*.21,k*.37,0)}).outputs[0]},image=cim).outputs[0]
    e_=q.n('ShaderNodeEmission',{'Strength':q.m('ADD',.25,q.n('ShaderNodeSeparateColor',{0:ti}).outputs[0])});oo=q.n('ShaderNodeOutputLight');q.t.links.new(e_.outputs[0],oo.inputs[0])
light('天井灯','AREA',(0,.4,8.5),(0,.4,0),430,(.80,.95,1.),shape='RECTANGLE',size=10.,size_y=4.)
light('手前の補助光','AREA',(1.5,-6.5,6.),(0,0,2.),150,(.75,.92,1.),shape='RECTANGLE',size=6.,size_y=3.)
for a_ in('visible_volume_scatter','visible_camera','visible_glossy'):setattr(bpy.data.objects['手前の補助光'],a_,False)
# 背面の光るパネル(乳白バックライト)
m,t=mat('背面パネル');g=t.n('ShaderNodeSeparateXYZ',{0:t.n('ShaderNodeNewGeometry').outputs['Position']})
r=t.m('SQRT',t.m('ADD',t.m('POWER',t.m('DIVIDE',t.m('SUBTRACT',g.outputs[0],.25),4.4),2.),t.m('POWER',t.m('DIVIDE',t.m('SUBTRACT',g.outputs[2],3.7),2.9),2.)))
c=t.ramp(r,[(0,(.50,.92,.80)),(.35,(.16,.52,.50)),(.7,(.03,.17,.19)),(1,(.006,.04,.055))]);out(t,t.n('ShaderNodeEmission',{0:c,1:.9}).outputs[0])
mk('背面パネル',[dict(V=[[-W,D-.005,0],[W,D-.005,0],[W,D-.005,WL],[-W,D-.005,WL]],F=[[0,1,2,3]])],[m],C['01_水槽'],False).visible_shadow=False
# ---------- 水槽と部屋(外から見るカメラ用)
m,t=mat('ガラス');fr=t.n('ShaderNodeFresnel',{0:1.5}).outputs[0];out(t,t.n('ShaderNodeMixShader',{0:t.m('MULTIPLY',fr,.8),1:t.n('ShaderNodeBsdfTransparent',{0:(.93,.985,.965,1)}).outputs[0],2:t.n('ShaderNodeBsdfGlossy',{0:(1,1,1,1),'Roughness':.0}).outputs[0]}).outputs[0]);g_=.10
for nme,a,b in(('ガラス_前',(-W-g_,-D-g_,0),(W+g_,-D-.004,H)),('ガラス_左',(-W-g_,-D,0),(-W-.004,D,H)),('ガラス_右',(W+.004,-D,0),(W+g_,D,H)),('ガラス_奥',(-W-g_,D+.004,0),(W+g_,D+g_,H))):
    o=box(nme,a,b,m,C['01_水槽']);o.visible_shadow=False;o.visible_volume_scatter=False
def pm(n,c,r,**k):
    m,t=mat(n);out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':(*c,1),'Roughness':r,**k}).outputs[0]);return m
box('ガラス_底',(-W-g_,-D-g_,-g_),(W+g_,D+g_,0),pm('底板',(.02,.02,.02),.4),C['01_水槽'])
def wd():
    m,t=mat('台の木目');g=t.n('ShaderNodeNewGeometry').outputs['Position'];f=t.n('ShaderNodeTexNoise',{'Vector':t.n('ShaderNodeMapping',{'Vector':g,'Scale':(.18,2.5,2.5)}).outputs[0],'Scale':2.2,'Detail':8.,'Distortion':.8}).outputs[0]
    out(t,t.n('ShaderNodeBsdfPrincipled',{'Base Color':t.ramp(f,[(.3,(.035,.018,.010)),(.7,(.13,.07,.038))]),'Roughness':.38}).outputs[0]);return m
wm=wd();RM=C['08_部屋']
box('台_天板',(-6.5,-3.4,-.5),(6.5,3.4,-g_),wm,RM)
for k in range(4): box(f'台_扉{k}',(-6.35+k*3.18,-3.3,-7.4),(-6.35+k*3.18+3.14,-3.15,-.56),wm,RM)
box('台_箱',(-6.3,-3.14,-7.5),(6.3,3.2,-.5),pm('台の中',(.01,.01,.01),.6),RM)
box('床',(-40,-40,-7.9),(40,14,-7.7),wm,RM);box('壁',(-40,4.6,-8),(40,4.9,30),pm('壁',(.10,.105,.11),.85),RM)
lm=pm('照明器具',(.03,.03,.032),.35,Metallic=.8);box('照明器具',(-4.6,-1.2,8.9),(4.6,1.7,9.2),lm,RM)
for s in(-1,1): box(f'照明の支柱{s}',(s*4.5-.05,1.5,H),(s*4.5+.05,1.6,9.0),lm,RM)
for o in RM.objects:
    o.visible_shadow=False if o.name.startswith(('照明','壁')) else True
# ---------- カメラ
def cam(name,loc,tgt,f,focus=None,fs=.35):
    c=bpy.data.cameras.new(name);c.lens=f;c.clip_start=.01;c.clip_end=200;o=bpy.data.objects.new(name,c);o.location=loc
    from mathutils import Vector
    o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler();C['07_カメラ'].objects.link(o)
    if focus is not None:c.dof.use_dof=True;c.dof.focus_distance=(Vector(focus)-Vector(loc)).length;c.dof.aperture_fstop=fs
    return o
cam('01_水中の全景',(.35,-2.88,1.75),(.05,1.5,2.42),17,(-.4,-.4,2.8),.55)
cam('02_テトラに寄る',(.45,-2.5,2.4),(1.2,.3,2.52),36,(1.15,-.25,2.5),.7)
cam('03_エンゼルに寄る',(.15,-2.85,2.6),(-.42,-.55,2.95),30,(-.70,-.62,3.0),.6)
cam('04_部屋から見る',(-4.6,-18.5,3.6),(-.2,0,1.25),40)
light('部屋の間接光','AREA',(-9,-12,13),(0,-1,-3),2600,(1.,.80,.58),shape='DISK',size=5.)
for a_ in('visible_volume_scatter','visible_camera','visible_glossy'):setattr(bpy.data.objects['部屋の間接光'],a_,False)
sc.camera=bpy.data.objects['01_水中の全景']
w=bpy.data.worlds.new('部屋の闇');sc.world=w
try:w.use_nodes=True
except Exception:pass
t=NT(w.node_tree);o=t.n('ShaderNodeOutputWorld');t.t.links.new(t.n('ShaderNodeBackground',{0:(.32,.48,.55,1),1:.10}).outputs[0],o.inputs[0])
# ---------- render
sc.render.engine='CYCLES';cy=sc.cycles;cy.samples=256;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.use_adaptive_sampling=True;cy.adaptive_threshold=.02
cy.max_bounces=9;cy.diffuse_bounces=3;cy.glossy_bounces=3;cy.transmission_bounces=5;cy.transparent_max_bounces=18;cy.volume_bounces=0;cy.caustics_reflective=False;cy.caustics_refractive=False;cy.sample_clamp_indirect=4.;cy.sample_clamp_direct=0
sc.render.resolution_x,sc.render.resolution_y=1920,1080;sc.render.film_transparent=False
sc.view_settings.view_transform='AgX';sc.view_settings.exposure=.25
try:sc.view_settings.look='AgX - Medium High Contrast'
except Exception as e:print(e)
sc.unit_settings.system='METRIC';sc.unit_settings.scale_length=.1
def lc(v):
    for c_ in v.children:
        if c_.name==LIB.name:c_.exclude=True
lc(bpy.context.view_layer.layer_collection)
print('COUNT',COUNT,'mesh verts',sum(len(m.vertices) for m in bpy.data.meshes))
bpy.ops.wm.save_as_mainfile(filepath=OUT,compress=True);print('saved',OUT)
