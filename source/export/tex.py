# pictures -> ktx2 ; usage: tex.py day|night|stand-in [names]
import cv2,sys,subprocess,numpy as np,os,time
mode=sys.argv[1]; SIZE={'temple':4096,'roof':2048,'walls':4096,'ground':None}; SRC={'temple':'A','roof':'R','walls':'B'}; B='node_modules/@gpu-tex-enc/basis/bin/linux-x64/basisu'
names=sys.argv[2:] or list(SIZE)
for n in names:
    t=time.time()
    if mode=='stand-in':
        im=cv2.imread(f'dev/work/{SRC[n]}_EMIT.png') if n in SRC else np.full((1280,1024,3),(70,130,120),np.uint8); im=cv2.resize(im,(1024,1024 if n in SRC else 1280),interpolation=cv2.INTER_AREA); outs=['day','night']; lv='1'; q='128'
    else:
        f=f'{SRC[n]}_night_fixed.png' if n in('temple','roof') and mode=='night' else f'dev/export/{SRC[n]}_{mode}.png' if n in SRC else f'ground_{mode}.png'; im=cv2.imread(f); s=SIZE[n]; outs=[mode]; lv='2'; q='255'
        if s and im.shape[0]!=s: im=cv2.resize(im,(s,s),interpolation=cv2.INTER_AREA)
    for o in outs:
        x=im if o!='night' or mode!='stand-in' else (im*.35).astype(np.uint8); cv2.imwrite('tex/_t.png',x,[cv2.IMWRITE_PNG_COMPRESSION,1]); r=subprocess.run([B,'-ktx2','-file','tex/_t.png','-output_file',f'tex/{n}-{o}.ktx2','-mipmap','-q',q,'-comp_level',lv,'-mip_filter','kaiser'],capture_output=True,text=True)
        print(n,o,im.shape,r.returncode,r.stdout[-200:] if r.returncode else '',os.path.getsize(f'tex/{n}-{o}.ktx2')//1024,'KB',round(time.time()-t),'s')
