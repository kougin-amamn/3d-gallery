"""Split meshopt-compressed GLB without decoding; retain exact geometry."""
import copy,json,struct,sys,pathlib
src,out=map(pathlib.Path,sys.argv[1:3]); out.mkdir(parents=True,exist_ok=True)
data=src.read_bytes(); n=struct.unpack_from('<I',data,12)[0]; doc=json.loads(data[20:20+n]); binary=data[28+n:]
groups={'preview':[], 'maple':[], 'cedar':[], 'other':[]}
for i,node in enumerate(doc['nodes']):
 name=node.get('name','')
 if 'mesh' not in node:continue
 group='preview' if name.endswith('_中') or name.startswith(('低木','しだ')) else 'maple' if name.startswith('楓') else 'cedar' if name.startswith('杉') else 'other'
 groups[group].append(i)
manifest={}
for group,ids in groups.items():
 j=copy.deepcopy(doc); j['nodes']=[copy.deepcopy(doc['nodes'][0])];j['nodes'][0]['children']=list(range(1,len(ids)+1));j['meshes']=[];j['accessors']=[];j['bufferViews']=[];buf=bytearray();offset=0; amap={};vmap={}
 def view(old):
  global offset
  if old in vmap:return vmap[old]
  v=copy.deepcopy(doc['bufferViews'][old]); ext=v.get('extensions',{}).get('EXT_meshopt_compression')
  if ext:
   assert ext['buffer']==0
   raw=binary[ext.get('byteOffset',0):ext.get('byteOffset',0)+ext['byteLength']]
   while len(buf)%4:buf.append(0)
   ext['byteOffset']=len(buf);buf.extend(raw)
   if v['buffer']==1:offset=(offset+3)&~3;v['byteOffset']=offset;offset+=v['byteLength']
   else:raise ValueError('unexpected physical fallback')
  else:
   assert v['buffer']==0
   raw=binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
   while len(buf)%4:buf.append(0)
   v['byteOffset']=len(buf);buf.extend(raw)
  vmap[old]=len(j['bufferViews']);j['bufferViews'].append(v);return vmap[old]
 def accessor(old):
  if old in amap:return amap[old]
  a=copy.deepcopy(doc['accessors'][old]);a['bufferView']=view(a['bufferView']);amap[old]=len(j['accessors']);j['accessors'].append(a);return amap[old]
 for i in ids:
  node=copy.deepcopy(doc['nodes'][i]); mesh=copy.deepcopy(doc['meshes'][node['mesh']]);node['mesh']=len(j['meshes'])
  for p in mesh['primitives']:
   p['attributes']={k:accessor(v) for k,v in p['attributes'].items()}
   if 'indices' in p:p['indices']=accessor(p['indices'])
  j['meshes'].append(mesh);j['nodes'].append(node)
 j['buffers'][0]['byteLength']=len(buf);j['buffers'][1]['byteLength']=offset
 while len(buf)%4:buf.append(0)
 js=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();js+=b' '*(-len(js)%4)
 path=out/(group+'.glb');path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(buf))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
 manifest[group]={'file':path.name,'bytes':path.stat().st_size,'models':[doc['nodes'][i]['name'] for i in ids]}
(out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
