// Keeps the model where it was placed. While the plan is in view it learns the surroundings (points on the table and in the room, with
// their depth); when the plan leaves the view, or the page is taken away, the pose comes from those points, and from the motion sensor
// when there is nothing to hold on to.
import {bil,rod,mul,ortho,solve} from './tracker.js';
const SD=[36,20,13,10],ME=[560,160,60,34]; // a patch must stand out from camera noise to be worth following
const N=9,NN=81,H=4,SHEET=[-16.6,-26.2,16.6,20],deg=Math.PI/180;
const T3=R=>[R[0],R[3],R[6],R[1],R[4],R[7],R[2],R[5],R[8]],ap=(R,v)=>[R[0]*v[0]+R[1]*v[1]+R[2]*v[2],R[3]*v[0]+R[4]*v[1]+R[5]*v[2],R[6]*v[0]+R[7]*v[1]+R[8]*v[2]];
const nrm=v=>{const l=Math.hypot(v[0],v[1],v[2]);return [v[0]/l,v[1]/l,v[2]/l];},dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const rotAng=(A,B)=>Math.acos(Math.max(-1,Math.min(1,(A[0]*B[0]+A[1]*B[1]+A[2]*B[2]+A[3]*B[3]+A[4]*B[4]+A[5]*B[5]+A[6]*B[6]+A[7]*B[7]+A[8]*B[8]-1)/2)));

export class Lock{
  constructor(plan){this.plan=plan;this.cap=100;this.I=new Float32Array(NN);this.reset();}
  reset(){this.map=[];this.cand=[];this.keys=[];this.pose=null;this.vel=null;this.locked=false;this.good=0;this.state='search';this.paperGone=false;this.against=0;this.frame=0;this.prevS=null;this.cell=0;this.lostFor=0;this.onPlan=false;this.back=0;this.safe=null;this.spin=-1;}
  get f(){return this.plan.f;}
  proj(p,X){const {R,t}=p,z=R[6]*X[0]+R[7]*X[1]+R[8]*X[2]+t[2];return [this.f*(R[0]*X[0]+R[1]*X[1]+R[2]*X[2]+t[0])/z+this.plan.cx,this.f*(R[3]*X[0]+R[4]*X[1]+R[5]*X[2]+t[1])/z+this.plan.cy,z];}
  ray(p,u,v){return nrm(ap(T3(p.R),[(u-this.plan.cx)/this.f,(v-this.plan.cy)/this.f,1]));}
  centre(p){return ap(T3(p.R),p.t).map(v=>-v);}

  // ---- patches
  capture(q,p,u,v,z){ // takes the picture of a point from this frame, at three sizes
    const pyr=this.plan.pyr,Rt=T3(p.R),g=z/this.f,X=q.X;let ex=[Rt[0]*g,Rt[3]*g,Rt[6]*g],ey=[Rt[1]*g,Rt[4]*g,Rt[7]*g];
    if(q.flat){const c=this.centre(p),hit=(a,b)=>{const d=this.ray(p,a,b),k=-c[2]/d[2];return [c[0]+d[0]*k,c[1]+d[1]*k,0];},o=hit(u,v),a=hit(u+1,v),b=hit(u,v+1);ex=a.map((w,i)=>w-o[i]);ey=b.map((w,i)=>w-o[i]);}
    // close to the sheet only the small patches are used: the page may be taken away, and its edge with it
    let free=1e9;if(!this.paperGone){const dx=Math.max(SHEET[0]-X[0],0,X[0]-SHEET[2]),dy=Math.max(SHEET[1]-X[1],0,X[1]-SHEET[3]);if(X[2]<6)free=Math.hypot(dx,dy)*this.f/z*.6;}
    const lv=[];
    for(let l=0;l<4;l++){
      const im=pyr[l],s=1<<l,cx=(u+.5)/s-.5,cy=(v+.5)/s-.5;if((H+1)*s>free||cx<H+2||cy<H+2||cx>im.w-H-3||cy>im.h-H-3)break;
      const T=new Float32Array(NN),gx=new Float32Array(NN),gy=new Float32Array(NN);let m=0;
      for(let j=0,i=0;j<N;j++)for(let k=0;k<N;k++,i++){const a=cx+k-H,b=cy+j-H;T[i]=bil(im,a,b);gx[i]=(bil(im,a+1,b)-bil(im,a-1,b))/2;gy[i]=(bil(im,a,b+1)-bil(im,a,b-1))/2;m+=T[i];}
      m/=NN;let sd=0,a=0,b=0,c=0;for(let i=0;i<NN;i++){T[i]-=m;sd+=T[i]*T[i];a+=gx[i]*gx[i];b+=gx[i]*gy[i];c+=gy[i]*gy[i];}sd=Math.sqrt(sd);const det=a*c-b*b;
      const rt=Math.sqrt((a-c)**2+4*b*b),mn=(a+c-rt)/2;lv.push(sd<SD[l]||mn<ME[l]||mn<.09*(a+c+rt)/2?null:{T,gx,gy,sd,ia:c/det,ib:-b/det,ic:a/det});
    }
    if(!lv[0]&&!lv[1]&&!lv[2])return false;q.lv=lv;q.ex=ex;q.ey=ey;q.view=this.ray(p,u,v);q.cz=z;return true;
  }
  align(q,p,l,start){ // where is this point now? fills q.u, q.v and returns the correlation
    const P=q.lv[l];if(!P)return -1;const {R,t}=p,f=this.f,{cx,cy}=this.plan,I=this.I,s=1<<l,pyr=this.plan.pyr,X=q.X;
    const bx=ap(R,q.ex),by=ap(R,q.ey),o=ap(R,X);o[0]+=t[0];o[1]+=t[1];o[2]+=t[2];if(o[2]<1)return -1;
    const px=Math.sqrt(Math.abs((bx[0]-bx[2]*o[0]/o[2])*(by[1]-by[2]*o[1]/o[2])-(bx[1]-bx[2]*o[1]/o[2])*(by[0]-by[2]*o[0]/o[2])))*f/o[2]*s;if(!(px>.22&&px<9))return -1;
    const lf=Math.max(0,Math.min(3,Math.round(Math.log2(px)))),im=pyr[lf],sc=1/(1<<lf),lim=start?9*s:6.5*s;let dx=start?q.ox:0,dy=start?q.oy:0,x0=dx,y0=dy,cor=0;
    for(let it=0;it<8;it++){
      let m=0;
      for(let j=0,i=0;j<N;j++){const b=(j-H)*s+dy;for(let k=0;k<N;k++,i++){const a=(k-H)*s+dx,z=o[2]+a*bx[2]+b*by[2],u=(f*(o[0]+a*bx[0]+b*by[0])/z+cx+.5)*sc-.5,v=(f*(o[1]+a*bx[1]+b*by[1])/z+cy+.5)*sc-.5;if(!(z>.5&&u>=0&&v>=0&&u<im.w-1.001&&v<im.h-1.001))return -1;m+=(I[i]=bil(im,u,v));}}
      m/=NN;let sd=0,c=0;for(let i=0;i<NN;i++){I[i]-=m;sd+=I[i]*I[i];c+=I[i]*P.T[i];}sd=Math.sqrt(sd);if(sd<14)return -1;cor=c/(sd*P.sd);const g=P.sd/sd;let a=0,b=0;
      for(let i=0;i<NN;i++){const e=I[i]*g-P.T[i];a+=P.gx[i]*e;b+=P.gy[i]*e;}
      const ux=P.ia*a+P.ib*b,uy=P.ib*a+P.ic*b;dx-=ux*s;dy-=uy*s;if(Math.abs(dx-x0)>lim||Math.abs(dy-y0)>lim)return -1;if(ux*ux+uy*uy<6e-4)break;
    }
    const z=o[2]+dx*bx[2]+dy*by[2];q.u=f*(o[0]+dx*bx[0]+dy*by[0])/z+cx;q.v=f*(o[1]+dx*bx[1]+dy*by[1])/z+cy;q.nx=dx;q.ny=dy;return cor;
  }

  // ---- whole-picture shift between two small blurred frames, so a quick turn does not shake the points off
  small(){const im=this.plan.pyr[3],w=im.w>>1,h=im.h>>1,d=new Float32Array(w*h),o=new Float32Array(w*h);let m=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=2*y*im.w+2*x;m+=d[y*w+x]=(im.d[i]+im.d[i+1]+im.d[i+im.w]+im.d[i+im.w+1])/4;}m/=w*h;
    let e=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,n=0;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const X=x+i,Y=y+j;if(X<0||Y<0||X>=w||Y>=h)continue;const k=(i?1:2)*(j?1:2);s+=k*d[Y*w+X];n+=k;}e+=(o[y*w+x]=s/n-m)**2;}e=Math.sqrt(e/(w*h))||1;for(let i=0;i<o.length;i++)o[i]/=e;return {w,h,d:o};}
  shift(A,B,x0,y0){ // B(x+s)=A(x): returns the shift in small pixels and how well it matches
    const {w,h}=A;let x=x0,y=y0,c=0;
    for(let it=0;it<12;it++){let a=0,b=0,d=0,p=0,q=0,n=0,e2=0;
      for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){const u=i+x,v=j+y;if(u<0||v<0||u>=w-1.001||v>=h-1.001)continue;const k=j*w+i,gx=(A.d[k+1]-A.d[k-1])/2,gy=(A.d[k+w]-A.d[k-w])/2,e=bil(B,u,v)-A.d[k];a+=gx*gx;b+=gx*gy;d+=gy*gy;p+=gx*e;q+=gy*e;n++;e2+=e*e;}
      if(n<w*h*.3)return {x:x0,y:y0,c:9};c=e2/n;const D=a*d-b*b+1e-9,ux=(d*p-b*q)/D,uy=(a*q-b*p)/D;x-=ux;y-=uy;if(ux*ux+uy*uy<1e-4)break;}
    return {x,y,c};
  }
  turned(p,sx,sy){const a=sx*16/this.f,b=sy*16/this.f,G=rod(-b,a,0);return {R:ortho(mul(G,p.R)),t:ap(G,p.t)};} // picture moved right by sx: turn the camera the other way

  // ---- pose from the learned points
  fromMap(p,wide,cap=this.cap){
    const {w,h}=this.plan.pyr[0],vis=[];for(const q of this.map){const a=this.proj(p,q.X);if(a[2]>1&&a[0]>-40&&a[1]>-40&&a[0]<w+40&&a[1]<h+40){const d=this.ray(p,a[0],a[1]);q.ang=dot(d,q.view);if(q.ang>(q.flat?.35:.6))vis.push(q);}}
    this.inView=vis.length;if(vis.length<8)return null;
    if(vis.length>cap){for(let i=vis.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[vis[i],vis[j]]=[vis[j],vis[i]];}vis.length=cap;}
    let r=null;
    for(const l of wide?[3,2,1,0]:[2,1,0]){const P=[];for(const q of vis){let c=this.align(q,p,l),k=1;if(l===0&&c<.7){c=this.align(q,p,1);k=.35;if(c<.72){c=this.align(q,p,2);k=.1;}}if(l===0)q.c=c;if(c>(l===0?.7:.6))P.push({X:q.X[0],Y:q.X[1],Z:q.X[2],u:q.u,v:q.v,w:c*c*k*Math.min(1,q.sure),q});}
      const g=P.length>=8?this.plan.refine(p,P,l===3?3.5:l===2?2.4:l===1?1.6:1,false):null;if(g){p={R:g.R,t:g.t};r={...g,n:P.length,P,l};}else if(l===0||l===3&&cap<this.cap)return null;}
    if(!r||r.l!==0||r.inl<10||r.inl<.45*r.n)return null;
    r.share=r.inl/Math.max(1,vis.length);return r;
  }
  search(p,now){ // lost: try where the movement was heading, then places seen before, then viewpoints round about, a few in every frame
    const b=this.pose,S=this.safe,L=[];
    if(S&&S.v&&now-S.when<2500){for(const k of [1,.6,1.4]){const q=(now-S.when)*k,v=S.v;L.push({R:ortho(mul(rod(v[0]*q,v[1]*q,v[2]*q),S.p.R)),t:S.p.t.map((x,i)=>x+v[3+i]*q)});}}
    const key=this.keys.length?this.relocate():null;if(key)L.push(key);
    if(!this.ring)this.ring=[[7,0],[-7,0],[14,0],[-14,0],[0,8],[0,-8],[22,0],[-22,0],[14,8],[-14,8],[14,-8],[-14,-8],[32,0],[-32,0],[26,9],[-26,9],[42,0],[-42,0]].map(([a,e])=>[a*deg,e*deg]);
    for(let i=0;i<5;i++){const [a,e]=this.ring[this.spin=(this.spin+1)%this.ring.length],o=i%2&&S?S.p:b;L.push({R:ortho(mul(rod(e,0,0),mul(o.R,rod(0,0,-a)))),t:o.t});}
    let best=null;for(const q of L){const r=this.fromMap(q,true,45);if(r&&r.inl>=14&&r.err<1.8&&(!best||r.inl>best.inl)){best=r;if(r.inl>=26)break;}}
    return best?this.fromMap({R:best.R,t:best.t},false)||best:null;
  }
  relocate(){ // looks like a place we have seen? start from there
    const s=this.prevS;let best=null;for(const k of this.keys){const m=this.shift(k.s,s,0,0);if(m.c<(best?best.c:1.1))best={c:m.c,k,m};}
    return best?this.turned(best.k,best.m.x,best.m.y):null;
  }

  // ---- learning
  observe(q,p,flat){const c=this.centre(p),d=this.ray(p,q.u,q.v),o=q.obs;if(o.length&&Math.acos(Math.min(1,dot(d,o[o.length-1].d)))<.22*deg&&Math.hypot(...c.map((v,i)=>v-o[o.length-1].c[i]))<.004*q.cz)return;
    const last=o[o.length-1];if(o.length&&Math.hypot(...c.map((v,i)=>v-last.c[i]))<.0035*q.cz)return;o.push({c,d});if(o.length>24)o.splice(1+(Math.random()*(o.length-2)|0),1);q.par=Math.max(q.par,Math.acos(Math.min(1,dot(d,o[0].d))));}
  triangulate(q){const A=new Float64Array(9),b=new Float64Array(3);for(const {c,d} of q.obs)for(let i=0;i<3;i++)for(let j=0;j<3;j++){const m=(i===j?1:0)-d[i]*d[j];A[i*3+j]+=m;b[i]+=m*c[j];}
    if(!solve(A,b,3))return null;const X=[b[0],b[1],b[2]];let e=0;for(const {c,d} of q.obs){const v=X.map((a,i)=>a-c[i]),k=dot(v,d);if(k<2)return null;e+=1-Math.min(1,(k/Math.hypot(...v)))**2;}return {X,err:Math.sqrt(e/q.obs.length)*this.f,k:Math.hypot(...X.map((a,i)=>a-q.obs[q.obs.length-1].c[i]))};}
  learn(p,src,inliers){
    const strong=src==='plan'||inliers>=28,{w,h}=this.plan.pyr[0],cen=this.centre(p);
    for(const c of this.cand){let r=this.align(c,p,2,true);if(r>.6){c.ox=c.nx;c.oy=c.ny;}const r1=this.align(c,p,1,true);if(r1>.7){c.ox=c.nx;c.oy=c.ny;r=r1;const r0=this.align(c,p,0,true);if(r0>.72)r=r0;else{c.nx=c.ox;c.ny=c.oy;this.align(c,p,1,true);}}if(r<.72){if(++c.miss>4)c.dead=true;continue;}c.ox=c.nx;c.oy=c.ny;c.miss=0;if(strong)this.observe(c,p);
      if(c.plane&&c.par>1.1*deg&&c.obs.length>=4){const a=this.proj(p,c.X);if(Math.hypot(a[0]-c.u,a[1]-c.v)<1.1){c.flat=true;if(this.capture(c,p,a[0],a[1],a[2])){c.sure=.8;c.bad=0;this.map.push(c);c.dead=true;continue;}c.flat=false;}}
      if(c.par>1.5*deg&&c.obs.length>=5){const s=this.triangulate(c);if(s&&s.err<1.3&&s.k<900){const a=this.proj(p,s.X);if(Math.hypot(a[0]-c.u,a[1]-c.v)<2.2&&a[2]>3){c.flat=Math.abs(s.X[2])<.008*s.k+.25;c.X=s.X;if(c.flat)c.X=[s.X[0],s.X[1],Math.abs(s.X[2])<.25?0:s.X[2]];if(this.capture(c,p,a[0],a[1],a[2])){c.sure=.6;c.bad=0;this.map.push(c);c.dead=true;}}else if(c.obs.length>14)c.dead=true;}else if(c.obs.length>18)c.dead=true;}}
    this.cand=this.cand.filter(c=>!c.dead);for(const q of this.map)q.dead=false;
    // known points: improve their depth, renew their picture when the view has changed a lot, drop the ones that never fit
    const R=this.last;if(R&&R.P){for(const o of R.P){const q=o.q,a=this.proj(p,q.X),e=Math.hypot(a[0]-o.u,a[1]-o.v);if(e>4){if(++q.bad>10)q.dead=true;continue;}q.bad=Math.max(0,q.bad-1);q.u=o.u;q.v=o.v;
        if(strong&&q.par<9*deg){const n=q.obs.length,pa=q.par;this.observe(q,p);if(q.par>pa+.5*deg){const s=this.triangulate(q);if(s&&s.err<1.6){q.X=s.X;if(q.flat&&Math.abs(s.X[2])<.35)q.X=[s.X[0],s.X[1],0];q.sure=Math.min(1,.6+q.par/(6*deg)*.4);}}}
        const z=a[2]/q.cz;if((q.ang<.88||z<.62||z>1.6)&&q.c>.8&&e<1.2&&strong){const keep=[q.lv,q.ex,q.ey,q.view,q.cz];if(!this.capture(q,p,a[0],a[1],a[2]))[q.lv,q.ex,q.ey,q.view,q.cz]=keep;}}}
    if(this.frame%10===0)for(const q of this.map)if(q.c===-1||q.c<.5){if(++q.out>60&&q.sure<.75)q.dead=true;}else q.out=0;
    this.map=this.map.filter(q=>!q.dead);if(this.map.length>520){this.map.sort((a,b)=>b.sure-a.sure);this.map.length=480;}
    if(!strong||this.frame%2)return;
    // new points where the picture still has none
    const im=this.plan.pyr[1],G=12,Q=Math.max(6,Math.round(G*im.h/im.w)),GX=im.w>=im.h?G:Math.max(6,Math.round(G*im.w/im.h)),GY=im.w>=im.h?Q:G,cw=im.w/GX,ch=im.h/GY,used=new Uint8Array(GX*GY);
    for(const L of [this.map,this.cand])for(const q of L){const a=L===this.cand?[q.u,q.v,1]:this.proj(p,q.X);if(a[2]>0){const x=a[0]/2/cw|0,y=a[1]/2/ch|0;if(a[0]>=0&&a[1]>=0&&x<GX&&y<GY)used[y*GX+x]+=1;}}
    const total=GX*GY,nw=im.w;let made=0;
    for(let n=0;n<Math.ceil(total/2)&&this.cand.length<70;n++){
      const id=this.cell=(this.cell+1)%total;if(used[id]>=3)continue;const x0=(id%GX)*cw|0,y0=(id/GX|0)*ch|0;let bs=0,bx=0,by=0;
      for(let y=Math.max(14,y0);y<Math.min(im.h-14,y0+ch);y+=2)for(let x=Math.max(14,x0);x<Math.min(im.w-14,x0+cw);x+=2){const i=y*nw+x,d=im.d,v=d[i];if(Math.abs(d[i+3]-v)+Math.abs(d[i-3]-v)+Math.abs(d[i+3*nw]-v)+Math.abs(d[i-3*nw]-v)<16)continue;
        let a=0,b=0,c=0;for(let q=-3;q<=3;q++)for(let k=-3;k<=3;k++){const o=i+q*nw+k,gx=d[o+1]-d[o-1],gy=d[o+nw]-d[o-nw];a+=gx*gx;b+=gx*gy;c+=gy*gy;}const rt=Math.sqrt((a-c)*(a-c)+4*b*b),s=(a+c-rt)/2;if(s>bs&&s>.07*(a+c+rt)/2){bs=s;bx=x;by=y;}}
      let sc=2;if(bs<650){const I=this.plan.pyr[2],W=I.w,d=I.d;bs=0;sc=4;for(let y=Math.max(8,y0>>1);y<Math.min(I.h-8,(y0+ch)/2);y+=2)for(let x=Math.max(8,x0>>1);x<Math.min(W-8,(x0+cw)/2);x+=2){const i=y*W+x;let a=0,b=0,c=0;for(let q=-3;q<=3;q++)for(let k=-3;k<=3;k++){const o=i+q*W+k,gx=d[o+1]-d[o-1],gy=d[o+W]-d[o-W];a+=gx*gx;b+=gx*gy;c+=gy*gy;}const rt=Math.sqrt((a-c)*(a-c)+4*b*b),s=(a+c-rt)/2;if(s>bs&&s>.07*(a+c+rt)/2){bs=s;bx=x;by=y;}}if(bs<260)continue;}
      const u=(bx+.5)*sc-.5,v=(by+.5)*sc-.5,d=this.ray(p,u,v);let z=0,pln=false;if(d[2]<-.08){const k=-cen[2]/d[2],X=cen[0]+d[0]*k,Y=cen[1]+d[1]*k;if(!this.paperGone&&X>SHEET[0]&&X<SHEET[2]&&Y>SHEET[1]&&Y<SHEET[3])continue;if(Math.hypot(X,Y)<130){z=k;pln=true;}}if(!z)z=260;
      const X=cen.map((a,i)=>a+d[i]*z),q={X,flat:false,plane:pln,obs:[],par:0,ox:0,oy:0,miss:0,sure:.6,bad:0,out:0,u,v};const pz=this.proj(p,X)[2];if(this.capture(q,p,u,v,pz)){this.observe(q,p);this.cand.push(q);if(++made>18)break;}
    }
  }

  // ---- one camera frame. gyro: turn of the camera since the last frame (3x3, camera axes) or null. plan0: pose of the plan when a finder has just seen it
  step(data,w,h,gyro,now=this.frame*33){
    const pl=this.plan;pl.begin(data,w,h);this.frame++;const s=this.small(),old=this.prevS;this.prevS=s;
    if(!this.pose)return null;
    const a=this.pose;let p;
    if(gyro)p={R:ortho(mul(gyro,a.R)),t:ap(gyro,a.t)};else if(this.vel&&this.state!=='coast'){const v=this.vel;p={R:ortho(mul(rod(v[0],v[1],v[2]),a.R)),t:a.t};}else p=a;
    const raw=p;
    if(old&&old.w===s.w){ // correct the guess with what the picture itself did
      const c=this.proj(a,[0,0,0]),mid=this.ray(a,pl.cx,pl.cy),C=this.centre(a),X=C.map((v,i)=>v+mid[i]*80),q=this.proj(p,X),g=this.shift(old,s,(q[0]-pl.cx)/16,(q[1]-pl.cy)/16);
      if(g.c<.5)p=this.turned(p,g.x-(q[0]-pl.cx)/16,g.y-(q[1]-pl.cy)/16);
    }
    // while the page is followed well, the learned points are only checked now and then
    const check=!this.onPlan||this.against>0||this.frame%3===0;let M=null;
    if(check&&this.map.length>=12){if(this.against>0&&this.mp)M=this.fromMap(this.mp,true);if(!M)M=this.fromMap(p,this.state==='coast'||!gyro&&g0(this.vel)>.05);if(!M&&p!==raw)M=this.fromMap(raw,true);}
    let mp=M?{R:M.R,t:M.t}:null,P=null;
    if(!this.paperGone||M&&M.inl>=20&&this.frame%15===0){const keep=pl.f;P=pl.track(null,w,h,mp||p);if(!P&&mp&&!this.paperGone)P=pl.track(null,w,h,p);if(!P){pl.pose=null;pl.f=keep;}else if(this.locked)pl.f=keep+(pl.f-keep)*.25;}
    if(!M&&!P&&this.map.length>=12&&(M=this.search(p,now)))mp={R:M.R,t:M.t};
    this.last=M;if(check)this.mp=mp;const strong=M&&M.inl>=20&&M.err<1.8;
    let out=null,src='coast',d=P&&M?this.apart(P,mp):0;
    // how many learned points sit where the page says they should? None of them does when it is the page that has moved
    let fits=1;if(P&&M){let n=0;for(const o of M.P){const c=this.proj(P,[o.X,o.Y,o.Z]);if(Math.hypot(c[0]-o.u,c[1]-o.v)<3)n++;}fits=n/M.P.length;}
    if(this.paperGone){ // the page was moved: hold the place, and trust the page again only if it lies exactly where it was
      if(P&&d<6){if(++this.back>3){this.paperGone=false;this.onPlan=true;this.against=0;}}else if(P||this.frame%15===0)this.back=0;if(!M&&this.lostFor>24){const keep=pl.f;P=pl.track(null,w,h,p);pl.f=keep;if(P)this.paperGone=false;else pl.pose=null;}else P=null;
    }
    if(P&&strong){
      if(this.onPlan){if(d>2.5&&fits<.6)this.against++;else this.against=0;
        if(d>4&&fits<.3&&this.against>2&&this.locked){out=mp;src='map';if(fits<.3&&this.against>12){this.paperGone=true;this.back=0;this.onPlan=false;}}else{out=P;src='plan';}}
      else if(d<34||!this.locked){const A=T3(P.R);for(const L of [this.map,this.cand])for(const q of L){const v=ap(mp.R,q.X);q.X=ap(A,[v[0]+mp.t[0]-P.t[0],v[1]+mp.t[1]-P.t[1],v[2]+mp.t[2]-P.t[2]]);if(q.flat&&Math.abs(q.X[2])<.5)q.X[2]=0;q.obs.length=0;} // back on the page after a while: take out the drift
        this.keys=[];out=P;src='plan';this.onPlan=true;this.against=0;this.last=null;}
      else{out=mp;src='map';if(fits<.2&&++this.against>12){this.paperGone=true;this.back=0;}}
    }else if(P){out=P;src='plan';if(!this.onPlan&&this.map.length&&(this.state==='coast'||check&&this.inView>25)){this.map=[];this.cand=[];this.keys=[];this.last=null;}this.onPlan=true;if(check&&!M)this.against=0;}
    else if(M){out=mp;src='map';this.onPlan=false;}
    else this.onPlan=false;
    if(out){
      const D=mul(out.R,T3(a.R));this.vel=[(D[7]-D[5])/2*.7,(D[2]-D[6])/2*.7,(D[3]-D[1])/2*.7];const dt=now-(this.then??now-33),was=this.state;this.then=now;
      if(dt>0&&dt<220&&was!=='coast'){const q=[(D[7]-D[5])/2,(D[2]-D[6])/2,(D[3]-D[1])/2,...out.t.map((x,i)=>x-a.t[i])].map(x=>x/dt),o=this.safe?.v,k=Math.min(1,dt/120);this.safe={p:out,when:now,v:o?q.map((x,i)=>o[i]+(x-o[i])*k):q};}else this.safe={p:out,when:now,v:null};
      this.pose={R:out.R,t:out.t};this.state=src;this.lostFor=0;
      if(src==='plan'&&!this.locked&&++this.good>=10)this.locked=true;
      if(!(src==='plan'&&this.against>0))this.learn(this.pose,src,M?M.inl:0);
      if(src==='plan'||M.inl>=20){let far=true;const c=this.centre(this.pose);for(const k of this.keys)if(rotAng(k.R,this.pose.R)<9*deg&&Math.hypot(...c.map((v,i)=>v-k.c[i]))<11){far=false;break;}if(far){this.keys.push({R:this.pose.R,t:this.pose.t,c,s});if(this.keys.length>48)this.keys.splice(1+(Math.random()*46|0),1);}}
    }else{
      if(!this.locked){if(++this.lostFor>3){this.pose=null;this.good=0;this.state='search';this.map=[];this.cand=[];this.keys=[];}return null;}
      this.lostFor++;this.vel=null;this.state='coast';this.cand=[];
      // nothing to hold on to. Model in the middle of the picture: the person is walking round it, so it keeps its place and turns with the
      // phone. Model at the edge: the person is looking away, so it leaves the picture and comes back with the phone.
      const c=this.proj(a,[0,0,4]),mid=c[2]>1&&c[0]>w*.14&&c[0]<w*.86&&c[1]>h*.14&&c[1]<h*.86;
      if(mid){if(gyro)this.pose={R:ortho(mul(gyro,a.R)),t:a.t};}else this.pose={R:p.R,t:p.t};
    }
    return this.pose;
  }
  turnedScreen(a){ // the phone was turned between upright and sideways: same place, picture turned by a quarter
    const Q=a===90?[0,1,0,-1,0,0,0,0,1]:a===270?[0,-1,0,1,0,0,0,0,1]:[-1,0,0,0,-1,0,0,0,1];if(this.pose)this.pose={R:mul(Q,this.pose.R),t:ap(Q,this.pose.t)};this.mp=null;this.vel=null;this.prevS=null;this.keys=[];this.cand=[];}
  apart(a,b){let m=0;for(const X of [[-13,-16,0],[13,-16,0],[13,16,0],[-13,16,0]]){const p=this.proj(a,X),q=this.proj(b,X);m=Math.max(m,p[2]>1&&q[2]>1?Math.hypot(p[0]-q[0],p[1]-q[1]):0);}return m;}
  found(p){this.pose={R:[...p.R],t:[...p.t]};this.vel=null;this.lostFor=0;if(this.state==='search')this.state='plan';}
}
const g0=v=>v?Math.hypot(v[0],v[1],v[2]):0;
