# 写真の輪郭のうち、3Dで説明できている割合を測る。使い方: python3 gap.py <3Dの画像(1600x1200, 写真Sのカメラ)> <出力名> [x0 y0 x1 y1]
import cv2, numpy as np, sys
model=sys.argv[1]; out=sys.argv[2]
x0,y0,x1,y1=[int(v) for v in sys.argv[3:7]] if len(sys.argv)>6 else (330,230,560,450); K=4
def edges(im):
    roi=cv2.resize(im[y0:y1,x0:x1],None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC)
    L=cv2.cvtColor(roi,cv2.COLOR_BGR2LAB)[:,:,0]; cl=cv2.createCLAHE(3.0,(8,8)).apply(L)
    return cl,cv2.Canny(cv2.bilateralFilter(cl,9,40,9),40,110)
pcl,pe=edges(cv2.imread('refs/r13.jpg')); mcl,me=edges(cv2.resize(cv2.imread(model),(800,600),interpolation=cv2.INTER_AREA))
md=cv2.dilate(me,np.ones((13,13),np.uint8)); miss=(pe>0)&(md==0)
vis=(cv2.cvtColor(pcl,cv2.COLOR_GRAY2BGR)*0.45).astype(np.uint8); vis[(pe>0)&(md>0)]=(80,200,80); vis[miss]=(40,40,255)
gs=80; cells=sorted([(int(miss[y:y+gs,x:x+gs].sum()),x,y) for y in range(0,miss.shape[0],gs) for x in range(0,miss.shape[1],gs)],reverse=True)
for c,x,y in cells[:8]: cv2.rectangle(vis,(x,y),(x+gs,y+gs),(0,255,255),2)
cv2.imwrite(out,vis)
print('explained %.1f%%'%(100*((pe>0)&(md>0)).sum()/(pe>0).sum()))
print('top gaps (photo px):',[(c,x0+(x+gs/2)/K,y0+(y+gs/2)/K) for c,x,y in cells[:8]])
