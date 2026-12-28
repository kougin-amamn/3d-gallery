# 群れの道筋: 流木とエンゼルフィッシュをよける曲線を作る(export_web.py から読む)
from mathutils import kdtree,Quaternion,Matrix
wk=np.concatenate([WP[::2],SP[::4]]);kd=kdtree.KDTree(len(wk))
for i_,p_ in enumerate(wk):kd.insert(p_,i_)
kd.balance()
CX=np.array([6.6,5.2,4.2,3.1,1.6,0,-1.5,-3,-4.5,-5.6,-6.6]);CY=np.array([1.2,.8,.45,.35,.10,.30,.15,.30,.5,.6,.7]);CZ=np.array([2.2,2.2,2.1,2.15,2.45,2.55,2.5,2.25,2.1,2.0,2.0])
LX=np.linspace(6.2,-6.2,90);AN=[((-.70,-.55,2.95),(.95,.42,1.0)),((.78,-.05,3.35),(.9,.42,.95))]
def lane(dy,dz):
    y=np.interp(-LX,-CX,CY)+dy;z=np.interp(-LX,-CX,CZ)+dz;y0,z0=y.copy(),z.copy()
    for it in range(60):
        for i in range(len(LX)):
            p=np.array([LX[i],y[i],z[i]]);c_,_,d_=kd.find(p)
            if d_<.30: v=(p-np.array(c_))[1:];v=v/(np.linalg.norm(v)+1e-6);y[i]+=v[0]*(.30-d_)*.6;z[i]+=v[1]*(.30-d_)*.6
            for a_,r_ in AN:
                q=(np.array([LX[i],y[i],z[i]])-a_)/r_;e=np.linalg.norm(q)
                if e<1: z[i]+=(-1 if q[2]<.15 else 1)*(1-e)*.25;y[i]+=(1-e)*.12
        z=np.maximum(z,terr(LX,y)+.33);z=np.minimum(z,WL-.5);y=np.clip(y,-1.5,2.2)
        y[1:-1]=y[1:-1]*.5+.25*(y[2:]+y[:-2]);z[1:-1]=z[1:-1]*.5+.25*(z[2:]+z[:-2])
        if it<40:y+=(y0-y)*.03;z+=(z0-z)*.03
    P=np.stack([LX,y,z],1);L_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))];return P,L_
CELL=4.6;NC=44;cell=[]
while len(cell)<NC:
    c_=(rng.uniform(0,CELL),rng.normal(0,.36),rng.normal(0,.34))
    if abs(c_[1])>.9 or abs(c_[2])>.8:continue
    if any(((min(abs(c_[0]-q[0]),CELL-abs(c_[0]-q[0]))/.42)**2+((c_[1]-q[1])/.26)**2+((c_[2]-q[2])/.17)**2)<1 for q in cell):continue
    cell.append(c_)
