# kifune.blend から、サイト用のモデル(社殿・石段・灯籠・桂の御神木・砂利)を書き出す。木と下草は plants.glb にあるので入れない
# 使い方: python3 export_base.py kifune.blend base_raw.glb → node pack.mjs base_raw.glb base.glb
import bpy,sys,json,struct,math,collections,numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
src,out=sys.argv[-2:];bpy.ops.wm.open_mainfile(filepath=src,load_ui=False,use_scripts=False)
SKIP={'森','下草','砂利の元','カメラ','昼の光','夜の光'};PEBBLES=30000
rng=np.random.default_rng(1);BIN=bytearray();G=dict(asset={'version':'2.0'},scene=0,scenes=[{'nodes':[0]}],nodes=[{'name':'root','rotation':[-math.sqrt(.5),0,0,math.sqrt(.5)],'children':[]}],meshes=[],materials=[],accessors=[],bufferViews=[],buffers=[{}],extensionsUsed=['KHR_mesh_quantization','EXT_mesh_gpu_instancing'],extensionsRequired=['KHR_mesh_quantization'])
CT={np.dtype('i2'):5122,np.dtype('i1'):5120,np.dtype('u1'):5121,np.dtype('u4'):5125,np.dtype('u2'):5123,np.dtype('f4'):5126}
def acc(a,ty,norm=False,target=34962,mm=False):
    w=a.reshape(len(a),-1);st=w.shape[1]*w.itemsize;pad=(-st)%4 if target==34962 else 0
    raw=w.tobytes() if not pad else np.concatenate([w.view('u1').reshape(len(w),-1),np.zeros((len(w),pad),'u1')],1).tobytes()
    while len(BIN)%4:BIN.append(0)
    bv={'buffer':0,'byteOffset':len(BIN),'byteLength':len(raw)}
    if target: bv['target']=target
    if target==34962: bv['byteStride']=st+pad
    G['bufferViews'].append(bv);BIN.extend(raw);x=dict(bufferView=len(G['bufferViews'])-1,componentType=CT[a.dtype],count=len(w),type=ty)
    if norm:x['normalized']=True
    if mm:x['min'],x['max']=w.min(0).tolist(),w.max(0).tolist()
    G['accessors'].append(x);return len(G['accessors'])-1
MAT={}
def mat(n):
    if n not in MAT:MAT[n]=len(G['materials']);G['materials'].append({'name':n})
    return MAT[n]
kinds={m['name']:m['kind'] for m in json.load(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','data','materials.json')))};MESH={};stat=collections.Counter()
def mesh(me,key):
    if key in MESH:return MESH[key]
    nv=len(me.vertices);co=np.empty(nv*3,'f4');me.vertices.foreach_get('co',co);co=co.reshape(-1,3);lo,hi=co.min(0),co.max(0);c=(lo+hi)/2;s=float(max((hi-lo).max()/2,1e-4)/32767);Q=np.round((co-c)/s).astype('i2')
    me.calc_loop_triangles();nt=len(me.loop_triangles);tl=np.empty(nt*3,'i4');me.loop_triangles.foreach_get('loops',tl);tp=np.empty(nt,'i4');me.loop_triangles.foreach_get('polygon_index',tp)
    lv=np.empty(len(me.loops),'i4');me.loops.foreach_get('vertex_index',lv);cn=np.empty(len(me.loops)*3,'f4');me.corner_normals.foreach_get('vector',cn);cn=np.round(cn.reshape(-1,3)*127).astype('i1')
    mi=np.empty(len(me.polygons),'i4');me.polygons.foreach_get('material_index',mi);e=np.empty(len(me.edges)*2,'i4');me.edges.foreach_get('vertices',e);e=e.reshape(-1,2);k,lab=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(nv,nv)),directed=False);R=(rng.random(k)*255).astype('u1')[lab]
    gr=None
    if 'gr' in me.attributes: gr=np.empty(nv*3,'f4');me.attributes['gr'].data.foreach_get('vector',gr);gr=np.clip(np.round(gr.reshape(-1,3)*256),-32767,32767).astype('i2')
    P=[]
    for i in np.unique(mi):
        n=me.materials[i].name;kd=kinds[n]
        if kd=='leafm':
            ps=[p for p in me.polygons if p.material_index==i];q=len(ps[0].vertices);assert all(len(p.vertices)==q for p in ps);v=np.array([p.vertices[:] for p in ps]).ravel();P.append(dict(attributes={'POSITION':acc(Q[v],'VEC3',mm=True)},material=mat(n),extras={'fan':q}));stat[n]+=len(ps)*(q-2);continue
        L=tl.reshape(-1,3)[mi[tp]==i].ravel();v=lv[L];key_=np.concatenate([v[:,None].astype('i8'),cn[L]],1);u,ix,inv=np.unique(key_,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();fo=np.full(len(u),-1);first=np.full(len(u),len(inv));np.minimum.at(first,inv,np.arange(len(inv)));o=np.argsort(first);rk=np.empty(len(o),int);rk[o]=np.arange(len(o));ix=ix[o];idx=rk[inv];vv=v[ix]
        A={'POSITION':acc(Q[vv],'VEC3',mm=True),'NORMAL':acc(cn[L][ix],'VEC3',True)}
        if kd!='flat': r=np.zeros((len(vv),4),'u1');r[:,0]=R[vv];A['_RND']=acc(r,'VEC4',True)
        if kd=='wood': A['_GR']=acc((gr if gr is not None else np.round(co*256).astype('i2'))[vv],'VEC3')
        P.append(dict(attributes=A,material=mat(n),indices=acc(idx.astype('u4' if len(vv)>65535 else 'u2'),'SCALAR',target=34963)));stat[n]+=len(idx)//3
    G['meshes'].append(dict(name=key,primitives=P));MESH[key]=(len(G['meshes'])-1,c,s);return MESH[key]
def node(name,m,M):
    t,r,s=M.decompose();i,c,q=m;p=M@__import__('mathutils').Vector(c.tolist());G['nodes'].append(dict(name=name,mesh=i,translation=list(p),rotation=[r.x,r.y,r.z,r.w],scale=[x*q for x in s]));G['nodes'][0]['children'].append(len(G['nodes'])-1)
def inst(name,m,Ms):
    i,c,q=m;T,R,S=[],[],[]
    for M in Ms: t,r,s=M.decompose();T.append((M@__import__('mathutils').Vector(c.tolist()))[:]);R.append([r.x,r.y,r.z,r.w]);S.append([x*q for x in s])
    G['nodes'].append(dict(name=name,mesh=i,extensions={'EXT_mesh_gpu_instancing':{'attributes':{'TRANSLATION':acc(np.array(T,'f4'),'VEC3',target=None),'ROTATION':acc(np.array(R,'f4'),'VEC4',target=None),'SCALE':acc(np.array(S,'f4'),'VEC3',target=None)}}}));G['nodes'][0]['children'].append(len(G['nodes'])-1)
dg=bpy.context.evaluated_depsgraph_get();scatter=collections.defaultdict(list)
for it in dg.object_instances:
    if it.is_instance and it.object.name.startswith('小石'): scatter[it.object.name].append(it.matrix_world.copy())
tot=sum(map(len,scatter.values()));print('砂利の数',tot)
grp=collections.defaultdict(list)
for c in bpy.data.collections:
    if c.name in SKIP:continue
    for o in c.objects:
        if o.type=='MESH': grp[o.data.name].append(o)
        elif o.type=='FONT': me=o.to_mesh() ;m2=me.copy();o.to_mesh_clear();m2.name=o.name;node(o.name,mesh(m2,o.name),o.matrix_world)
for k,L in grp.items():
    m=mesh(L[0].data,k)
    (inst(L[0].name,m,[o.matrix_world for o in L]) if len(L)>1 else node(L[0].name,m,L[0].matrix_world))
def light(o):   # 砂利は小さいので、1粒 24三角形ほどに減らす
    c=o.copy();c.data=o.data.copy();bpy.context.scene.collection.objects.link(c);m=c.modifiers.new('d','DECIMATE');m.ratio=.125;bpy.context.view_layer.update();e=c.evaluated_get(bpy.context.evaluated_depsgraph_get());me=bpy.data.meshes.new_from_object(e);bpy.data.objects.remove(c);return me
for n,Ms in scatter.items():
    j=rng.permutation(len(Ms))[:max(1,int(len(Ms)*min(1,PEBBLES/tot)))];inst(n,mesh(light(bpy.data.objects[n]),n),[Ms[i] for i in j])
G['buffers'][0]['byteLength']=len(BIN);j=json.dumps(G,ensure_ascii=False).encode();j+=b' '*(-len(j)%4);BIN.extend(b'\0'*(-len(BIN)%4))
open(out,'wb').write(b'glTF'+struct.pack('<II',2,28+len(j)+len(BIN))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(BIN),b'BIN\0')+BIN);print('書き出し',len(BIN)/1e6,'MB 三角形(重複なし)',sum(stat.values()),'メッシュ',len(G['meshes']))
