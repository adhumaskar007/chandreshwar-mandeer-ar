# mesh.npz + plants.npz (from Blender) -> raw.glb : day pictures as base colour, night colours as extra attributes
import numpy as np,json,struct,sys,os
m=np.load('dev/export/mesh.npz'); pl=np.load('dev/export/plants.npz'); meta=json.load(open('dev/work/prep.json'))['meta']; K=json.load(open('dev/export/const.json')); rng=np.random.default_rng(4)
name={i:n for i,n,_ in meta}; mat={i:np.array(M) for i,_,M in meta}
Cb=np.array([[1,0,0],[0,0,1],[0,-1,0.]]); gl=lambda p:np.stack([p[...,0],p[...,2],-p[...,1]],-1)
buf=bytearray(); views=[];acc=[];meshes=[];nodes=[];mats=[]
def add(a,ct,ty,target=34962,norm=False,mm=False):
    while len(buf)%4: buf.append(0)
    o=len(buf); st=a.itemsize*(a.shape[1] if a.ndim>1 else 1); buf.extend(a.tobytes()); v=dict(buffer=0,byteOffset=o,byteLength=a.nbytes); 
    if target: v['target']=target
    if target==34962: v['byteStride']=st
    views.append(v); d=dict(bufferView=len(views)-1,componentType=ct,count=len(a),type=ty)
    if norm: d['normalized']=True
    if mm: d['min']=a[:,:3].min(0).tolist(); d['max']=a[:,:3].max(0).tolist()
    acc.append(d); return len(acc)-1
pad=lambda a,v=0:np.concatenate([a,np.full((len(a),1),v,a.dtype)],1)
def mesh(nm,pos,idx=None,mode=4,material=0,uv=None,no=None,day=None,night=None,sway=None,glow=None,M=None,extras=None):
    """pos (n,3) metres in glTF axes; whole millimetres are stored and the node scales them back"""
    cols=[np.round(pos*1000).astype(np.int16)]; keys=['POSITION']
    if uv is not None: cols.append(np.round(np.clip(uv,0,1)*65535).astype(np.uint16)); keys.append('TEXCOORD_0')
    if no is not None: cols.append(np.round(no/np.maximum(np.linalg.norm(no,axis=1,keepdims=True),1e-9)*127).astype(np.int8)); keys.append('NORMAL')
    for k,a in (('COLOR_0',day),('_NIGHT',night),('_SWAY',sway)):
        if a is not None: cols.append(a.astype(np.uint8)); keys.append(k)
    if idx is None and mode==4: # weld equal corners
        raw=np.concatenate([np.ascontiguousarray(c).view(np.uint8).reshape(len(c),-1) for c in cols],1); v=np.ascontiguousarray(raw).view(np.dtype((np.void,raw.shape[1]))).ravel(); _,f,inv=np.unique(v,return_index=True,return_inverse=True); cols=[c[f] for c in cols]; idx=inv.reshape(-1,3); idx=idx[(idx[:,0]!=idx[:,1])&(idx[:,1]!=idx[:,2])&(idx[:,0]!=idx[:,2])]
    at={}
    for k,c in zip(keys,cols):
        if k=='POSITION': at[k]=add(pad(c),5122,'VEC3',mm=True)
        elif k=='TEXCOORD_0': at[k]=add(c,5123,'VEC2',norm=True)
        elif k=='NORMAL': at[k]=add(pad(c),5120,'VEC3',norm=True)
        else: at[k]=add(c if c.shape[1]==4 else pad(c,255),5121,'VEC4',norm=True)
    if glow is not None: at['_GLOW']=add(glow.astype(np.float32),5126,'VEC4')
    p=dict(attributes=at,mode=mode,material=material)
    if mode==4: i=idx.reshape(-1); p['indices']=add(i.astype(np.uint32 if len(cols[0])>65535 else np.uint16),5125 if len(cols[0])>65535 else 5123,'SCALAR',34963)
    meshes.append(dict(name=nm,primitives=[p])); S=np.diag([.001,.001,.001,1.]); T=(np.eye(4) if M is None else M)@S; nd=dict(name=nm,mesh=len(meshes)-1)
    if M is None: nd['scale']=[.001]*3
    else: nd['matrix']=T.T.ravel().tolist()
    if extras: nd['extras']=extras
    nodes.append(nd); print(nm.ljust(12),'verts',len(cols[0]),'tris',0 if mode!=4 else len(idx.reshape(-1))//3)
TEXN=['Temple','Roof','Walls','Ground']
for i,n in enumerate(TEXN): mats.append(dict(name=n,pbrMetallicRoughness=dict(baseColorTexture=dict(index=i),metallicFactor=0,roughnessFactor=1),extensions={'KHR_materials_unlit':{}}))
mats+=[dict(name='Vertex colours',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=1),doubleSided=True,extensions={'KHR_materials_unlit':{}}),dict(name='Glass',alphaMode='BLEND',pbrMetallicRoughness=dict(baseColorFactor=[.10,.12,.12,.45],metallicFactor=0,roughnessFactor=.05))]
VC,GLS=4,5
flip=lambda uv:np.stack([uv[...,0],1-uv[...,1]],-1)
for k,nm,gd in (('A','Temple','GoldTemple'),('R','Roof',None),('B','Walls','GoldYard')):
    co,uv,no,mi,ms,oid=m[k+'_co'],flip(m[k+'_uv']),m[k+'_no'].astype(np.float32),m[k+'_mi'],m[k+'_mats'],m[k+'_oid']; mn=ms[mi]; g=mn=='M_Metal_Gold'; fl=np.char.startswith(mn.astype(str),'M_Fabric'); r=~g&~fl if gd else np.ones(len(co),bool)
    mesh(nm,gl(co[r]).reshape(-1,3),uv=uv[r].reshape(-1,2),material=TEXN.index(nm))
    if gd and g.any(): mesh(gd,gl(co[g]).reshape(-1,3),uv=uv[g].reshape(-1,2),no=gl(no[g]).reshape(-1,3),material=TEXN.index(nm))
    if fl.any():
        C4=np.eye(4); C4[:3,:3]=Cb; ids=sorted(set(oid[fl].tolist()),key=lambda i:name[i]); pk=0
        for i in ids:
            s=fl&(oid==i); L=m['A_lc'][s]; main='Main' in name[i]; x=L[...,0]; e=dict(len=round(float(x.max()-x.min()),4),start=round(float(x.min()),4),wave=.150 if main else .030,phase=0. if main else round(1.7+pk*1.9,2)); pk+=0 if main else 1
            mesh('Flag'+('Main' if main else str(pk)),gl(L).reshape(-1,3),uv=uv[s].reshape(-1,2),material=0,M=C4@mat[i]@C4.T,extras=e)
g=m['Glass_co']; mesh('Glass',gl(g).reshape(-1,3),no=gl(m['Glass_no'].astype(np.float32)).reshape(-1,3),material=GLS)
# lit glass: lens, lantern panes, the panel behind the Om, oil flames
P=[];D=[];N=[];FP=[];FD=[];FN=[]
for k in ('LitA','LitB'):
    co=gl(m[k+'_co']); mn=m[k+'_mats'][m[k+'_mi']]
    for t,di,ni in (('M_Night_LampLens',4,0),('M_Night_LanternGlass',5,1),('M_Night_OmPanel',6,3),('M_Night_Flame',7,2)):
        s=mn==t
        if not s.any(): continue
        v=co[s].reshape(-1,3); d=np.tile(np.array(K['day'][di],np.uint8),(len(v),1)); n=np.tile(np.array(K['night'][ni],np.uint8),(len(v),1)); (FP if 'Flame' in t else P).append(v); (FD if 'Flame' in t else D).append(d); (FN if 'Flame' in t else N).append(n); print(t,K['day'][di],K['night'][ni])
# dark sheets just under the tiles, so no lit room shows through the hairline gaps
tc=m['R_co']; tn=np.cross(tc[:,1]-tc[:,0],tc[:,2]-tc[:,0]); tn/=np.maximum(np.linalg.norm(tn,axis=1,keepdims=True),1e-9); tc=tc[tn[:,2]>.7].mean(1); g0=.3; cells=0
for up in (True,False):
    z=tc[(tc[:,2]>5.25)&(np.abs(tc[:,0])<3.6) if up else (tc[:,2]<=5.25)|(np.abs(tc[:,0])>=3.6)]; ix=np.round(z[:,0]/g0).astype(int); iy=np.round(z[:,1]/g0).astype(int); h={}
    for k in set(zip(ix,iy)): pass
    o=np.lexsort((z[:,2],iy,ix)); ix,iy,zz=ix[o],iy[o],z[o][:,2]; st=np.flatnonzero(np.r_[True,(np.diff(ix)!=0)|(np.diff(iy)!=0)]); en=np.r_[st[1:],len(ix)]
    for a0,b0 in zip(st,en): h[(ix[a0],iy[a0])]=zz[a0:b0].mean()-.10
    q=[]
    for (i0,j0) in h:
        c=[(i0,j0),(i0+1,j0),(i0+1,j0+1),(i0,j0+1)]
        if all((v[0]+u,v[1]+t) in h for v in c for u in(-1,0,1) for t in(-1,0,1)) and max(h[v] for v in c)-min(h[v] for v in c)<.5: w=[(v[0]*g0,v[1]*g0,h[v]) for v in c]; q+=[w[0],w[1],w[2],w[0],w[2],w[3]]; cells+=1
    q=np.array(q); P.append(gl(q)); D.append(np.tile(np.array([58,24,14],np.uint8),(len(q),1))); N.append(np.tile(np.array([13,6,4],np.uint8),(len(q),1)))
print('sheet cells',cells)
mesh('Lamps',np.concatenate(P),day=np.concatenate(D),night=np.concatenate(N),material=VC); mesh('Flames',np.concatenate(FP),day=np.concatenate(FD),night=np.concatenate(FN),material=VC)
# soft halo round every lamp: size in metres, green, blue, flicker
gp=[];ga=[]
for i,n in name.items():
    if not n.startswith('NF_'): continue
    M=mat[i]; w=lambda z:(M@np.array([0,0,z,1.]))[:3]
    if n.startswith('NF_lantern'): gp.append(w(.64)); ga.append((1.9,.62,.26,0))
    elif n.startswith('NF_gate'): gp.append(w(.26)); ga.append((2.3,.62,.26,0))
    elif n.startswith('NF_spike'): gp.append(w(.16)); ga.append((.55,.70,.36,0))
    elif n.startswith('NF_puck'): gp.append(w(.02)); ga.append((.50,.66,.30,0))
    elif n.startswith('NF_stambh'):
        for z in (.53,.81,1.07,1.31,1.53): gp.append(w(z)); ga.append((1.0,.52,.18,1))
mesh('Glow',gl(np.array(gp)),mode=0,material=VC,glow=np.array(ga))
# plants: colours baked per vertex
V,T,S=pl['V'],pl['T'],pl['S']; rd=lambda n,fb:np.load(n) if os.path.exists(n) else fb
pd=rd('dev/export/plants_day.npy',np.tile(np.array([90,120,50],np.uint8),(len(V),1))); pn=rd('dev/export/plants_night.npy',np.tile(np.array([30,40,30],np.uint8),(len(V),1)))
pp,pi,dd,nn,ss=[V],[T],[pd],[pn],[S]
# fuller blossom: every petal kept from the Blender plants gets two neighbours, turned round its root, and a second flower close by
C=pl['C'] if 'C' in pl else None; q0=np.nonzero((T[:-1,1]==T[:-1,0]+1)&(T[:-1,2]==T[:-1,0]+2)&(T[1:,0]==T[:-1,0])&(T[1:,1]==T[:-1,2])&(T[1:,2]==T[:-1,0]+3))[0]; a=T[q0,0]
w=pd[a+1].astype(float); lum=w.sum(1); white=(w.min(1)>96)&(w[:,0]-w[:,2]<95)&(S[a,3]<200)&(w[:,1]>w[:,0]*.80)&(np.abs(w[:,0]-w[:,1])<40)&(w[:,2]>w[:,0]*.62); red=(w[:,0]>90)&(w[:,1]<w[:,0]*.42)&(w[:,2]<w[:,0]*.42)&(C[a,0]>.4 if C is not None else True)
if C is not None: white=(C[a].min(1)>.40); red=(C[a+1,0]>.42)&(C[a+1,1]<.10)
k=a[white|red]; print('petals',int(white.sum()),'white',int(red.sum()),'red'); base=len(V)
if len(k):
    Q=V[k[:,None]+np.arange(4)]; r0=Q[:,:1]; new=[];src=[]
    for n in range(5):
        an=rng.uniform(0,2*np.pi,len(k)) if n==2 else (2.1*(1+n%3)+rng.uniform(-.3,.3,len(k))); cs,sn=np.cos(an),np.sin(an); d=Q-r0; d=np.stack([d[...,0]*cs[:,None]-d[...,1]*sn[:,None],d[...,0]*sn[:,None]+d[...,1]*cs[:,None],np.abs(d[...,2])*.6+.008],-1)
        of=np.zeros((len(k),1,3)) if n<2 else np.stack([off[0],off[1],off[2]],-1)[:,None] if n>2 else None
        if n==2: off=[rng.normal(0,.075,len(k)),rng.normal(0,.075,len(k)),np.abs(rng.normal(.02,.03,len(k)))]; of=np.stack(off,-1)[:,None]
        new.append(r0+d*rng.uniform(.8,1.1,(len(k),1,1))+of); src.append(k[:,None]+np.arange(4))
    new=np.concatenate(new); src=np.concatenate(src).ravel(); m=len(new); pp.append(new.reshape(-1,3).astype(np.float32)); pi.append((np.array([[0,1,2],[0,2,3]])[None]+np.arange(m)[:,None,None]*4).reshape(-1,3)+base); dd.append(pd[src]); nn.append(pn[src]); ss.append(S[src]); base+=m*4
if os.path.exists('grass.npz'):
    q=np.load('grass.npz'); pi.append(q['T']+base); pp.append(q['V']); dd.append(q['D']); nn.append(q['N']); ss.append(q['S'])
pp,pi,dd,nn,ss=map(np.concatenate,(pp,pi,dd,nn,ss)); mesh('Plants',gl(pp),idx=pi,day=dd,night=nn,sway=ss,material=VC)
# ground: flat, seen from above in one picture that covers x -13.3..13.3 and y -17.2..16.05
q=[]
for x0,y0,x1,y1 in ((-13.35,-15.95,13.35,16.05),(-1.33,-17.13,1.33,-15.95)):
    q+=[(x0,y0),(x1,y0),(x1,y1),(x0,y0),(x1,y1),(x0,y1)]
q=np.array(q); mesh('Ground',gl(np.concatenate([q,np.full((len(q),1),.03)],1)),uv=np.stack([(q[:,0]+13.3)/26.6,1-(q[:,1]+17.2)/33.25],1),material=3)
while len(buf)%4: buf.append(0)
j=dict(asset=dict(version='2.0',generator='Chandreshwar Mandeer AR export'),scene=0,scenes=[dict(name='Chandreshwar Mandeer',nodes=list(range(len(nodes))))],nodes=nodes,meshes=meshes,materials=mats,accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(buf))],textures=[dict(source=i) for i in range(4)],images=[dict(uri=f'{n.lower()}.png',name=n) for n in TEXN],extensionsUsed=['KHR_materials_unlit','KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'])
s=json.dumps(j,separators=(',',':')).encode(); s+=b' '*(-len(s)%4); open('raw.glb','wb').write(struct.pack('<III',0x46546C67,2,12+8+len(s)+8+len(buf))+struct.pack('<II',len(s),0x4E4F534A)+s+struct.pack('<II',len(buf),0x004E4942)+bytes(buf)); print('raw',len(buf)//1024,'KB')
