# fills what lies hidden under the curbs and the temple so no black creeps in at the edges; makes the lawn mask
import cv2,numpy as np,sys
def fill(a,m):
    L=[(a*m[...,None],m)]; 
    while min(L[-1][1].shape)>8:
        c,w=L[-1]; h,k=c.shape[0]//2*2,c.shape[1]//2*2; c=c[:h,:k].reshape(h//2,2,k//2,2,3).sum((1,3)); w=w[:h,:k].reshape(h//2,2,k//2,2).sum((1,3)); s=np.minimum(w,1); L.append((c/np.maximum(w,1e-6)[...,None]*s[...,None],s))
    cur=L[-1][0]/np.maximum(L[-1][1],1e-6)[...,None]
    for c,w in L[-2::-1]: cur=c+cv2.resize(cur,(c.shape[1],c.shape[0]),interpolation=cv2.INTER_LINEAR)*(1-w)[...,None]
    return cur
mode=sys.argv[1]; D=cv2.imread('dev/work/ground_day.png',-1); hid=(D[...,:3].max(2)<11)|(D[...,3]<250); hid=cv2.morphologyEx(hid.astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5),np.uint8)); hid=cv2.dilate(hid,np.ones((5,5),np.uint8))>0
if mode=='day':
    a=D[...,:3]; b,g,r=[cv2.GaussianBlur(a[...,i].astype(np.float32),(0,0),2) for i in range(3)]; m=((g>.70*r)&(g>9)&~hid).astype(np.uint8); m=cv2.erode(cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((9,9),np.uint8)),np.ones((7,7),np.uint8)); cv2.imwrite('lawn_mask.png',m*255); print('lawn',round(float(m.mean()),3))
else:
    s=cv2.imread('dev/work/ground_night.png',-1)[...,:3].astype(np.float32); H,W=D.shape[:2]; k=W/s.shape[1]
    # the night picture is smaller: borrow the fine grain of grass and stone from the day picture
    d=D[...,:3].astype(np.float32)+6; lo=cv2.resize(cv2.resize(d,(s.shape[1],s.shape[0]),interpolation=cv2.INTER_AREA),(W,H),interpolation=cv2.INTER_CUBIC); a=np.clip(cv2.resize(s,(W,H),interpolation=cv2.INTER_CUBIC)*np.clip(d/np.maximum(lo,4),.7,1.4),0,255)
# seen from straight above, the dark soil shows between the blades; lift the lawn to how it looks from the side
gm=cv2.GaussianBlur(cv2.dilate(cv2.imread('lawn_mask.png',0),np.ones((7,7),np.uint8)).astype(np.float32)/255,(0,0),2)[...,None]; a=a.astype(np.float32); a=a*(1-gm)+gm*a*np.array([1.02,1.24,1.02],np.float32)
o=fill(a.astype(np.float32),(~hid).astype(np.float32)); cv2.imwrite(f'ground_{mode}.png',np.clip(o+.5,0,255).astype(np.uint8)); e=cv2.imread(f'dev/work/env_{mode}.png'); cv2.imwrite(f'site/model/env-{mode}.jpg',e,[cv2.IMWRITE_JPEG_QUALITY,90])
