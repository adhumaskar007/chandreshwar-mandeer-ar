# room light leaks through hairline gaps between the simplified tiles at night: hold those slivers to the brightness of the tiles round them
import cv2,numpy as np
m=np.load('dev/export/mesh.npz'); R=cv2.imread('dev/export/R_night.png').astype(np.float32); A=cv2.imread('dev/export/A_night.png').astype(np.float32)
def info(k,im):
    co,uv=m[k+'_co'],m[k+'_uv']; H=im.shape[0]; p=np.stack([uv[...,0]*H,(1-uv[...,1])*H],-1); bc=np.array([(1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6)]); s=np.einsum('bk,tkd->tbd',bc,p); q=np.clip(s.astype(int),0,H-1); c=im[q[...,1],q[...,0]].max(2).max(1); n=np.cross(co[:,1]-co[:,0],co[:,2]-co[:,0]); a=np.linalg.norm(n,axis=1); return co.mean(1),p,c,a/2,n[:,2]/np.maximum(a,1e-9)
cR,pR,lR,aR,nR=info('R',R); g=.45; key=lambda c:(np.round(c[:,0]/g).astype(int)+100)*100000+(np.round(c[:,1]/g).astype(int)+100)*100+np.round(c[:,2]/.9).astype(int)
top=nR>.55; kr=key(cR); med={}; o=np.argsort(kr[top]); kk=kr[top][o]; ll=lR[top][o]; aa=aR[top][o]; st=np.flatnonzero(np.r_[True,kk[1:]!=kk[:-1]]); 
for i,s in enumerate(st): e=st[i+1] if i+1<len(st) else len(kk); q=np.argsort(ll[s:e]); w=np.cumsum(aa[s:e][q]); med[kk[s]]=ll[s:e][q][np.searchsorted(w,w[-1]/2)]
def fix(im,c,p,l,sel,lim,nm):
    k=key(c); md=np.array([med.get(i,np.nan) for i in k]); md=np.where(np.isnan(md),np.nanmedian(list(med.values())),md); bad=sel&(l>lim*md+4); S=np.ones(im.shape[:2],np.float32)
    for t in np.flatnonzero(bad): cv2.fillConvexPoly(S,np.round(p[t]*16).astype(np.int32),float((1.05*md[t]+2)/l[t]),cv2.LINE_8,4)
    S=cv2.erode(S,np.ones((5,5),np.uint8)); print(nm,'slivers held back',int(bad.sum()),'of',int(sel.sum())); return im*S[...,None]
R2=fix(R,cR,pR,lR,np.ones(len(lR),bool),1.45,'tiles'); cA,pA,lA,aA,nA=info('A',A); mt=m['A_mats'][m['A_mi']]=='M_Roof_RidgeTile'; A2=fix(A,cA,pA,lA,mt&(nA>.2),1.2,'under the tiles')
cv2.imwrite('R_night_fixed.png',np.clip(R2,0,255).astype(np.uint8)); cv2.imwrite('A_night_fixed.png',np.clip(A2,0,255).astype(np.uint8))
