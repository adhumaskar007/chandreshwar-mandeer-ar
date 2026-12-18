# short grass tufts where the lawn is, coloured from the top view so they melt into it
import cv2,numpy as np
rng=np.random.default_rng(8); d=cv2.imread('ground_day.png')[...,::-1].astype(np.float32); n=cv2.imread('ground_night.png')[...,::-1].astype(np.float32); H,W,_=d.shape
m=cv2.imread('lawn_mask.png',0); ys,xs=np.nonzero(m); k=rng.choice(len(ys),15000); px,py=xs[k]+rng.random(15000),ys[k]+rng.random(15000)
x=px/W*26.6-13.3; y=16.05-py/H*33.25; db=cv2.GaussianBlur(d,(0,0),2.5); nb=cv2.GaussianBlur(n,(0,0),2.5); c=db[ys[k],xs[k]]; q=nb[ys[k],xs[k]]
a=rng.uniform(0,2*np.pi,15000); w=rng.uniform(.035,.06,15000); h=rng.uniform(.07,.15,15000); t=rng.uniform(0,2*np.pi,15000); v=rng.uniform(.88,1.16,(15000,1))
b0=np.stack([x-w*np.cos(a),y-w*np.sin(a),np.full(15000,.02)],1); b1=np.stack([x+w*np.cos(a),y+w*np.sin(a),np.full(15000,.02)],1); tp=np.stack([x+.04*np.cos(t),y+.04*np.sin(t),.03+h],1)
V=np.stack([b0,b1,tp],1).reshape(-1,3); T=np.arange(45000).reshape(-1,3); mix=lambda c:np.clip(np.stack([c*.92,c*.92,c*v*1.14+3],1),0,255).reshape(-1,3).astype(np.uint8)
S=np.zeros((45000,4),np.uint8); S[2::3,0]=255; S[:,1]=np.repeat(rng.integers(0,255,15000),3); S[2::3,2]=255; S[:,3]=95
np.savez('grass.npz',V=V.astype(np.float32),T=T,D=mix(c),N=mix(q),S=S); print('tufts',len(T))
