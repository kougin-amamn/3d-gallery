# 沿線の木を Blender で作り、板に貼る絵(atlas)と、近くの木に使う枝葉の絵(spray)を描く
# 使い方: python3 tools/trees.py   出力: textures/trees_a.webp(R=明るさ G=葉 A=形) trees_n.webp(法線) spray.webp、/tmp/trees.npz(近くの木の骨組み)
import bpy,numpy as np,math,os,sys,json
from PIL import Image
here=os.path.dirname(os.path.abspath(__file__));TX=os.path.join(here,'..','textures')
rng=np.random.default_rng(5)
nrm=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def perp(d):
    a=np.array([0,0,1.]) if abs(d[2])<.9 else np.array([1.,0,0]);u=nrm(np.cross(d,a));return u,np.cross(d,u)
class Tree:
    def __init__(s): s.br=[];s.tips=[]
    def limb(s,p,d,L,r0,r1,wob,up,n=7,lvl=0):
        p=np.array(p,float);d=nrm(np.array(d,float));P=[p.copy()]
        for k in range(n):
            d=nrm(d+rng.normal(0,wob,3)+np.array([0,0,up/n]));p=p+d*L/n;P.append(p.copy())
        P=np.array(P);R=np.linspace(r0,r1,n+1);s.br.append((P,R,lvl));return P,R
def around(P,f,ang,spread):
    i=min(int(f*(len(P)-1)),len(P)-2);d=nrm(P[i+1]-P[i]);u,v=perp(d);o=u*math.cos(ang)+v*math.sin(ang);t=f*(len(P)-1)-i
    return P[i]*(1-t)+P[i+1]*t,nrm(d*math.cos(spread)+o*math.sin(spread))
def broad(h,cw,first,nb,sp=(.7,1.15),up=.35,lean=.04,dens=1.,crown=None):
    """広葉樹: 幹→主枝→枝→小枝。先に葉のかたまり"""
    t=Tree();P,R=t.limb((0,0,0),(rng.normal(0,lean),rng.normal(0,lean),1),h*.86,h*.026,h*.006,.05,.15,12)
    for k in range(nb):
        f=first+(0.97-first)*((k+rng.random()*.6)/nb);a=k*2.4+rng.random()*.7;q,d=around(P,f,a,rng.uniform(*sp)*(1.05-.55*f))
        prof=(1-((f-first)/(1-first)*1.25-.42)**2*1.0);L=cw*max(.32,prof)*rng.uniform(.85,1.12)
        Q,S=t.limb(q,d,L,h*.0125*(1.15-f*.6),h*.0035,.10,up,8,1)
        for j in range(6):
            g=.28+.72*(j+rng.random()*.5)/6;q2,d2=around(Q,min(g,.98),j*2.4+a,rng.uniform(.5,.95));W,_=t.limb(q2,d2,L*rng.uniform(.30,.48)*(1.25-g*.5),h*.0042,h*.0015,.14,up*.6,5,2)
            for m in range(4):
                g2=.3+.7*(m+rng.random()*.5)/4;q3,d3=around(W,min(g2,.98),m*2.4+j,rng.uniform(.4,.9));Z,_=t.limb(q3,d3,L*rng.uniform(.10,.18),h*.0017,h*.0007,.18,up*.3,3,3);t.tips.append((Z[-1],nrm(Z[-1]-Z[0])))
            t.tips.append((W[-1],nrm(W[-1]-W[0])))
    return t
def sugi(h,w):
    t=Tree();P,R=t.limb((0,0,0),(rng.normal(0,.008),rng.normal(0,.008),1),h,h*.0165,h*.002,.010,.05,16);n=int(74)
    for k in range(n):
        f=.20+.79*(k/n);a=k*2.4+rng.random()*.5;prof=(1-f)**.95*(.35+.65*min(1,(f-.14)/.16));L=w*prof*rng.uniform(.75,1.18)+.004*h
        q,d=around(P,f,a,1.35-f*.55+rng.normal(0,.08));Q,_=t.limb(q,d,L,h*.0035,h*.001,.06,.34,6,1)
        for j in range(7):
            g=.22+.78*(j+rng.random()*.4)/7;q2,d2=around(Q,min(g,.98),j*2.4,rng.uniform(.45,.8));t.tips.append((q2+d2*L*.13,nrm(d2+[0,0,.25])))
        t.tips.append((Q[-1],nrm(Q[-1]-Q[-2])))
    t.tips.append((P[-1],np.array([0,0,1.])));return t
def matsu(h):
    t=Tree();P,R=t.limb((0,0,0),(.16,.04,1),h*.94,h*.024,h*.006,.13,.35,10)
    for k in range(13):
        f=.42+.57*k/13;q,d=around(P,f,k*2.4,1.25-f*.35);L=h*.34*(1.25-f*.75)*rng.uniform(.75,1.15);Q,_=t.limb(q,d,L,h*.009,h*.002,.16,.20,7,1)
        for j in range(8):
            g=.35+.65*j/8;q2,d2=around(Q,min(g,.98),j*2.4,.8);d2[2]=abs(d2[2])*.35+.15;W,_=t.limb(q2,d2,L*.26,h*.003,h*.001,.15,.2,3,2);t.tips+= [(W[-1],nrm(d2+[0,0,.6])),((W[-1]+W[0])/2,nrm(d2+[0,0,.6]))]
    return t
def take(h):
    t=Tree()
    for c in range(15):
        a=rng.random()*6.28;r=h*.15*math.sqrt(rng.random());hh=h*rng.uniform(.78,1.04);P,_=t.limb((r*math.cos(a),r*math.sin(a),0),(rng.normal(0,.06)+.10*math.cos(a),rng.normal(0,.06)+.10*math.sin(a),1),hh,h*.0052,h*.0015,.025,-.45,14)
        for k in range(24):
            f=.34+.65*k/24;q,d=around(P,f,k*2.4,rng.uniform(.7,1.1));W,_=t.limb(q,d,h*.10*(1.25-f*.7),h*.0012,h*.0005,.10,-.25,3,2);t.tips+=[(W[-1],nrm(W[-1]-W[0]-[0,0,.03*h])),((W[1]+W[2])/2,nrm(d-[0,0,.3]))]
    return t
def bush(h,w):
    t=Tree()
    for k in range(46):
        a=k*2.4;r=w*.5*math.sqrt((k+.5)/46);q=(r*.55*math.cos(a),r*.55*math.sin(a),0);P,_=t.limb(q,(math.cos(a)*r/w*1.7,math.sin(a)*r/w*1.7,1),h*rng.uniform(.6,1.05)*(1-.35*(r/w*2)**2),h*.012,h*.004,.12,.1,4,2)
        for g in(.35,.55,.75,.95):t.tips.append(around(P,g,g*20+k,.7))
    return t
# ---- 葉の形: [長さ,幅,本数,広がり,枝先のかたまりの大きさ]
def leaves(t,h,kind,n,size,clump,droop=0.):
    P=np.array([p for p,_ in t.tips]);D=np.array([d for _,d in t.tips]);m=len(P);i=np.repeat(np.arange(m),n);r=rng.normal(0,1,(m*n,3))*clump*h
    c=P[i]+r*[1,1,.72];d=nrm(D[i]*.55+nrm(r)*.6+rng.normal(0,.55,(m*n,3))+[0,0,droop]);s=rng.normal(0,1,(m*n,3));s=nrm(s-d*(s*d).sum(1,keepdims=True))
    if kind!='needle': s=nrm(s*[1,1,.45]);
    tp=np.clip((1.03-P[i][:,2:]/h)/.42,.22,1) if kind=='needle' and droop<0 else 1.   # 杉は先ほど細かく(とがった形になる)
    c=P[i]+(c-P[i])*tp
    L=tp*size[0]*h*rng.uniform(.7,1.25,(m*n,1));W=np.sqrt(tp)*size[1]*h*rng.uniform(.8,1.2,(m*n,1))
    V=np.stack([c,c+d*L*.5+s*W*.5,c+d*L,c+d*L*.5-s*W*.5],1).reshape(-1,3);F=np.arange(len(V)).reshape(-1,4);shade=np.repeat(rng.uniform(.72,1.18,m*n)*np.repeat(rng.uniform(.82,1.12,m),n),4);return V,F,shade
def tubes(t,maxl=9,sg=(9,6,4,3)):
    Vs=[];Fs=[];o=0;U=[]
    for P,R,l in t.br:
        if l>maxl:continue
        k=sg[min(l,3)];T=nrm(np.gradient(P,axis=0));u,_=perp(T[0]);a=np.linspace(0,2*np.pi,k+1);V=[]
        for j in range(len(P)):
            u=nrm(u-T[j]*u.dot(T[j]));v=np.cross(T[j],u);rr=R[j]*(1+(0.55*np.exp(-P[j][2]/(R[0]*5)) if l==0 else 0));V.append(P[j]+rr*(np.cos(a)[:,None]*u+np.sin(a)[:,None]*v))
        V=np.array(V);n,m=V.shape[:2];i,j=np.meshgrid(np.arange(n-1),np.arange(m-1),indexing='ij');q=(i*m+j).ravel()
        Vs.append(V.reshape(-1,3));Fs.append(np.stack([q,q+1,q+m+1,q+m],1)+o);U.append(np.stack([np.tile(a/6.283,n),np.repeat(np.linspace(0,1,n),m)],1));o+=n*m
    return np.concatenate(Vs),np.concatenate(Fs),np.concatenate(U)
SP=[('sugi',lambda:sugi(1,.17),('needle',22,(.020,.0050),.015,-.25)),('sugi2',lambda:sugi(1,.21),('needle',22,(.022,.0052),.017,-.3)),
 ('konara',lambda:broad(1,.42,.24,15),('leaf',30,(.021,.012),.026,-.1)),('konara2',lambda:broad(1,.50,.20,16,(.75,1.25)),('leaf',30,(.022,.013),.028,-.1)),
 ('keyaki',lambda:broad(1,.50,.30,14,(.45,.85),.55),('leaf',26,(.017,.009),.026,-.1)),('sakura',lambda:broad(1,.74,.14,15,(.85,1.3),.28,.08),('leaf',30,(.028,.018),.034,-.15)),
 ('matsu',lambda:matsu(1),('needle',46,(.045,.0032),.020,.35)),('take',lambda:take(1),('leaf',12,(.036,.0065),.018,-.9)),('bush',lambda:bush(1,1.5),('leaf',30,(.085,.045),.075,.1))]
BARE=['konara','konara2','keyaki','sakura']
# ---- 描く
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=24;sc.cycles.use_denoising=False;sc.render.film_transparent=True;sc.view_settings.view_transform='Raw';sc.render.image_settings.color_mode='RGBA';sc.cycles.max_bounces=3
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;nt=w.node_tree;nt.nodes.clear();o=nt.nodes.new('ShaderNodeOutputWorld');bg=nt.nodes.new('ShaderNodeBackground');g=nt.nodes.new('ShaderNodeTexCoord');sx=nt.nodes.new('ShaderNodeSeparateXYZ');mr=nt.nodes.new('ShaderNodeMapRange');mr.inputs['From Min'].default_value=-.6;mr.inputs['To Min'].default_value=.25;mr.inputs['To Max'].default_value=1.25
nt.links.new(g.outputs['Generated'],sx.inputs[0]);nt.links.new(sx.outputs[2],mr.inputs[0]);nt.links.new(mr.outputs[0],bg.inputs[1]);nt.links.new(bg.outputs[0],o.inputs[0])
def mat(name,build):
    m=bpy.data.materials.new(name);m.use_nodes=True;t=m.node_tree;t.nodes.clear();o=t.nodes.new('ShaderNodeOutputMaterial');t.links.new(build(t),o.inputs[0]);return m
def shade(t,base):
    a=t.nodes.new('ShaderNodeAttribute');a.attribute_name='shade';m=t.nodes.new('ShaderNodeMath');m.operation='MULTIPLY';m.inputs[1].default_value=base;t.links.new(a.outputs['Fac'],m.inputs[0]);return m.outputs[0]
def lit(base):
    def f(t):
        d=t.nodes.new('ShaderNodeBsdfDiffuse');tr=t.nodes.new('ShaderNodeBsdfTranslucent');mx=t.nodes.new('ShaderNodeMixShader');mx.inputs[0].default_value=.35;s=shade(t,base)
        for n in(d,tr):t.links.new(s,n.inputs[0])
        t.links.new(d.outputs[0],mx.inputs[1]);t.links.new(tr.outputs[0],mx.inputs[2]);return mx.outputs[0]
    return f
def emi(v):
    def f(t): e=t.nodes.new('ShaderNodeEmission');e.inputs[0].default_value=(*v,1);return e.outputs[0]
    return f
def nor(t):
    a=t.nodes.new('ShaderNodeAttribute');a.attribute_name='cn';e=t.nodes.new('ShaderNodeEmission');t.links.new(a.outputs['Vector'],e.inputs[0]);return e.outputs[0]
LL,WL,ML,MW,NN=mat('l',lit(.80)),mat('w',lit(.55)),mat('ml',emi((1,1,1))),mat('mw',emi((0,0,0))),mat('n',nor)
def mk(name,V,F,sh,cn):
    m=bpy.data.meshes.new(name);m.from_pydata(V.tolist(),[],F.tolist());a=m.attributes.new('shade','FLOAT','POINT');a.data.foreach_set('value',np.asarray(sh,'f'));a=m.attributes.new('cn','FLOAT_VECTOR','POINT');a.data.foreach_set('vector',np.asarray(cn*.5+.5,'f').ravel());m.materials.append(LL);ob=bpy.data.objects.new(name,m);sc.collection.objects.link(ob);return ob
cam=bpy.data.cameras.new('c');cam.type='ORTHO';co=bpy.data.objects.new('c',cam);sc.collection.objects.link(co);sc.camera=co;co.rotation_euler=(math.pi/2,0,0)
RS=1536
def shoot(obs,bx,bz,W,H):   # カメラは -y から。正射影
    hw=(bx[1]-bx[0]);hz=(bz[1]-bz[0]);sc.render.resolution_x=W;sc.render.resolution_y=H;sc.render.pixel_aspect_x=1;sc.render.pixel_aspect_y=1
    sq=max(hw,hz);sc.render.resolution_x=sc.render.resolution_y=RS;cam.ortho_scale=sq;co.location=((bx[0]+bx[1])/2,-8,(bz[0]+bz[1])/2);out=[]
    for k,(ml,mw,spp) in enumerate(((LL,WL,20),(ML,MW,8),(NN,NN,8))):
        for ob,isleaf in obs: ob.data.materials[0]=ml if isleaf else mw
        sc.cycles.samples=spp;sc.render.filepath=f'/tmp/_t{k}.png';bpy.ops.render.render(write_still=True);im=Image.open(f'/tmp/_t{k}.png').convert('RGBA');cw=int(RS*hw/sq);ch=int(RS*hz/sq);x0=(RS-cw)//2;y0=(RS-ch)//2
        a=np.asarray(im.crop((x0,y0,x0+cw,y0+ch)),float)/255;a[...,:3]*=a[...,3:];p=[np.asarray(Image.fromarray(a[...,c].astype('f')).resize((W,H),Image.BOX if cw>W else Image.BILINEAR)) for c in range(4)];p=np.stack(p,-1);p[...,:3]/=np.maximum(p[...,3:],1e-3);out.append(p)
    return out
def bleed(rgb,a):   # 縁の外へ色を広げる(縮小したとき黒い縁が出ないように)
    import cv2
    m=(a>.35).astype('f');c=rgb*m[...,None]
    for s in(2,6,18,60,120):
        w_=cv2.GaussianBlur(m,(0,0),s);b=cv2.GaussianBlur(c,(0,0),s)/np.maximum(w_,1e-4)[...,None];k=(m<.5)&(w_>.004);c[k]=b[k];m[k]=1
    return c
CW,CH,COLS=512,1024,8;rows=2;A=np.zeros((rows*CH,COLS*CW,4));N=np.zeros((rows*CH,COLS*CW,3))+.5;meta={};npz={}
cells=[(n,f,l,False) for n,f,l in SP]
def place(idx,name,out,bx,bz):
    r,c=divmod(idx,COLS);y,x=r*CH,c*CW;a=np.clip(out[0][...,3]*1.12,0,1);lum=out[0][...,0];rgb=bleed(np.stack([lum,out[1][...,0],lum*0],-1),a);n=bleed(out[2][...,:3],a)
    A[y:y+CH,x:x+CW,:3]=rgb;A[y:y+CH,x:x+CW,3]=a;N[y:y+CH,x:x+CW]=n;meta[name]={'cell':[c,r],'w':round(float(bx[1]-bx[0]),4),'h':round(float(bz[1]),4)}
idx=0;keep=[]
for name,fn,(kind,n,size,cl,dr) in SP:
    t=fn();tv,tf,tu=tubes(t);lv,lf,ls=leaves(t,1,kind,n,size,cl,dr);c=np.array([p for p,_ in t.tips]).mean(0)
    cn=nrm((lv-c)*[1,1,1.0]+[0,0,.12]);tn=nrm(np.stack([tv[:,0]*0,tv[:,1]*0-1,tv[:,2]*0+.15],1))
    # 画面での法線: x=右 y=上 z=手前(-y)
    sc_=lambda q:np.stack([q[:,0],q[:,2],-q[:,1]],1);rad=np.linalg.norm((lv-c)/np.maximum(np.abs(lv-c).max(0),1e-6),axis=1);inner=np.clip(.45+.62*rad,0,1.08)
    a=mk('leaf',lv,lf,ls*inner,sc_(cn));b=mk('wood',tv,tf,np.full(len(tv),.8),sc_(tn))
    q=np.concatenate([lv,tv]);mx=np.percentile(np.abs(q[:,0]),99.8)*1.03;bx=(-mx,mx);bz=(0,q[:,2].max()*1.01)
    place(idx,name,shoot([(a,1),(b,0)],bx,bz,CW,CH),bx,bz);idx+=1;print(name,len(lf),len(tf),flush=True)
    if name in BARE: a.hide_render=True;keep.append((name,b,bx,bz))
    else: bpy.data.objects.remove(b)
    if name in BARE: b.hide_render=True
    bpy.data.objects.remove(a)
    # 近くの木の骨組み: 太い枝だけの管と、枝先のかたまり
    nv,nf,nu=tubes(t,{'take':0,'bush':2}.get(name,1),(7,4,3,3));P=np.array([p for p,_ in t.tips]);D=np.array([d for _,d in t.tips]);npz[name+'_v'],npz[name+'_f'],npz[name+'_u'],npz[name+'_p'],npz[name+'_d']=nv,nf,nu,P,D
for name,b,bx,bz in keep:
    b.hide_render=False;place(idx,name+'_bare',shoot([(b,0)],bx,bz,CW,CH),bx,bz);idx+=1;bpy.data.objects.remove(b)
im=Image.fromarray((np.clip(A,0,1)*255).astype('u1'),'RGBA');im.save(os.path.join(TX,'trees_a.webp'),quality=82,method=6,exact=True);im.resize((2048,1024),Image.BOX).save(os.path.join(TX,'trees_a_s.webp'),quality=86,method=6,exact=True)
Image.fromarray((np.clip(N,0,1)*255).astype('u1')).resize((2048,1024),Image.BOX).save(os.path.join(TX,'trees_n.webp'),quality=88,method=6)
# ---- 近くの木の枝葉(1枝ぶん)
S=np.zeros((256,256*6,4))
def spray(kind):
    t=Tree();P,_=t.limb((0,0,0),(0,0,1),.9,.012,.004,.05,0,6,0);n=9
    for k in range(n):
        f=.12+.86*k/n;q,d=around(P,f,(k%2)*math.pi+rng.normal(0,.5),.85);W,_=t.limb(q,d,.42*(1.15-f*.7),.006,.002,.08,.1,4,2);t.tips+=[(W[j],nrm(W[-1]-W[0])) for j in(1,2,3,4)]
    t.tips.append((P[-1],np.array([0,0,1.])));return t
for k,(kind,n,size,cl,dr) in enumerate([('leaf',9,(.17,.10),.055,.0),('needle',46,(.10,.014),.045,.1),('needle',60,(.16,.010),.030,.3),('leaf',16,(.12,.10),.06,.1),('leaf',10,(.26,.042),.05,-.5),('leaf',12,(.13,.055),.05,.0)]):
    t=spray(kind);tv,tf,_=tubes(t);lv,lf,ls=leaves(t,1,kind,n,size,cl,dr);z=lambda q:np.tile([0,0,1.],(len(q),1));a=mk('l',lv,lf,ls,z(lv));b=mk('w',tv,tf,np.full(len(tv),.7),z(tv));o=shoot([(a,1),(b,0)],(-.55,.55),(-.05,1.1),256,256)
    al=np.clip(o[0][...,3]*1.15,0,1);S[:,k*256:k*256+256,:3]=bleed(np.stack([o[0][...,0],o[1][...,0],al*0],-1),al);S[:,k*256:k*256+256,3]=al;bpy.data.objects.remove(a);bpy.data.objects.remove(b)
Image.fromarray((np.clip(S,0,1)*255).astype('u1'),'RGBA').save(os.path.join(TX,'spray.webp'),quality=88,method=6,exact=True)
np.savez('/tmp/trees.npz',**npz);json.dump(meta,open('/tmp/trees.json','w'));print(meta)
