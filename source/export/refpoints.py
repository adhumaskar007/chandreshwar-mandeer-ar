# plan image and the patches worth following, per pyramid level
import cv2,json,numpy as np
W=640; im=cv2.imread('marker_target.png'); h=round(im.shape[0]*W/im.shape[1]); g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY); g=cv2.resize(g,(W,h),interpolation=cv2.INTER_AREA); cv2.imwrite('site/plan/plan.png',g,[cv2.IMWRITE_PNG_COMPRESSION,9])
P=[]; a=g
for l,(n,d) in enumerate(((260,14),(220,9),(150,6),(60,5))):
    if l: a=cv2.resize(a[:a.shape[0]//2*2,:a.shape[1]//2*2],None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA)
    b=cv2.GaussianBlur(a,(0,0),.8); m=np.zeros_like(b); m[7:-7,7:-7]=255; R=cv2.cornerMinEigenVal(b,7)
    # strongest corners, spread over a grid so a hand over one part does not matter
    c=cv2.goodFeaturesToTrack(b,n*4,.01,d,mask=m,blockSize=7).reshape(-1,2); s=[R[int(y),int(x)] for x,y in c]; cell={}; out=[]
    for i in np.argsort(s)[::-1]:
        k=(int(c[i][0]*8/b.shape[1]),int(c[i][1]*10/b.shape[0])); 
        if cell.get(k,0)<max(1,round(n/60)): cell[k]=cell.get(k,0)+1; out.append(c[i])
    out=np.array(out[:n]); P.append([[round(float((x+.5)*2**l-.5),2),round(float((y+.5)*2**l-.5),2)] for x,y in out]); print(l,len(out),b.shape)
TX0,TY1=-13.75,16.6; json.dump({'w':W,'h':h,'k':W/27.5,'x0':TX0,'y1':TY1,'points':P},open('site/plan/plan.json','w'),separators=(',',':'))
