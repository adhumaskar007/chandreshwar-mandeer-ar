// Follows the printed plan from frame to frame with sub-pixel accuracy.
// MindAR only has to find the plan once; from then on small patches of the plan are aligned in every frame
// (Lucas-Kanade, coarse to fine) and the camera pose is solved from them.
const N=9, NN=N*N, HALF=(N-1)/2;

export function grayPyramid(data,w,h,out,levels=3){
  // data: RGBA bytes or one-channel floats
  let L=out||[];
  if(!L[0]||L[0].w!==w||L[0].h!==h){L.length=0;let a=w,b=h;for(let i=0;i<levels;i++){L.push({w:a,h:b,d:new Uint8ClampedArray(a*b)});a>>=1;b>>=1;}}
  const g=L[0].d,n=w*h;
  if(data.length===n*4){for(let i=0,j=0;i<n;i++,j+=4)g[i]=(data[j]*77+data[j+1]*150+data[j+2]*29)>>8;}else g.set(data);
  for(let k=1;k<L.length;k++){const s=L[k-1],t=L[k];for(let y=0;y<t.h;y++){let a=2*y*s.w,b=a+s.w,o=y*t.w;for(let x=0;x<t.w;x++,a+=2,b+=2)t.d[o+x]=(s.d[a]+s.d[a+1]+s.d[b]+s.d[b+1]+2)>>2;}}
  return L;
}
export const bil=(im,x,y)=>{const w=im.w,X=x|0,Y=y|0,a=x-X,b=y-Y,i=Y*w+X,d=im.d;return (d[i]*(1-a)+d[i+1]*a)*(1-b)+(d[i+w]*(1-a)+d[i+w+1]*a)*b;};

export function solve(A,b,n){ // symmetric positive definite, in place
  for(let i=0;i<n;i++){let p=A[i*n+i];if(p<1e-12)return false;for(let j=i+1;j<n;j++){const f=A[j*n+i]/p;if(!f)continue;for(let k=i;k<n;k++)A[j*n+k]-=f*A[i*n+k];b[j]-=f*b[i];}}
  for(let i=n-1;i>=0;i--){let s=b[i];for(let k=i+1;k<n;k++)s-=A[i*n+k]*b[k];b[i]=s/A[i*n+i];}
  return true;
}
export const rod=(x,y,z)=>{const t=Math.hypot(x,y,z),a=t<1e-9?1:Math.sin(t)/t,b=t<1e-9?.5:(1-Math.cos(t))/(t*t);return [1-b*(y*y+z*z),b*x*y-a*z,b*x*z+a*y,b*x*y+a*z,1-b*(x*x+z*z),b*y*z-a*x,b*x*z-a*y,b*y*z+a*x,1-b*(x*x+y*y)];};
export const mul=(A,B)=>{const C=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)C[i*3+j]=A[i*3]*B[j]+A[i*3+1]*B[3+j]+A[i*3+2]*B[6+j];return C;};
export const ortho=R=>{let x=[R[0],R[3],R[6]],y=[R[1],R[4],R[7]];const n=v=>{const l=Math.hypot(...v);return v.map(c=>c/l);};x=n(x);const d=x[0]*y[0]+x[1]*y[1]+x[2]*y[2];y=n(y.map((c,i)=>c-d*x[i]));const z=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];return [x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]];};

export class PlanTracker{
  // ref: {w,h,d} grey plan image; meta: {k: pixels per metre, x0, y1: metres at the left and top edge, points:[[x,y]...] per level}
  constructor(ref,meta){
    this.meta=meta;this.ref=grayPyramid(ref.d,ref.w,ref.h,null,4);
    this.pts=meta.points.map((P,l)=>P.map(([x,y])=>this.template(x,y,l)).filter(Boolean));
    this.f=0;this.pose=null;this.I=new Float32Array(NN);
  }
  template(x,y,l){ // x,y in full-size plan pixels
    const im=this.ref[l],s=1<<l,cx=(x+.5)/s-.5,cy=(y+.5)/s-.5;if(cx<HALF+2||cy<HALF+2||cx>im.w-HALF-3||cy>im.h-HALF-3)return null;
    const T=new Float32Array(NN),gx=new Float32Array(NN),gy=new Float32Array(NN);let m=0;
    for(let j=0,i=0;j<N;j++)for(let q=0;q<N;q++,i++){const u=cx+q-HALF,v=cy+j-HALF;T[i]=bil(im,u,v);gx[i]=(bil(im,u+1,v)-bil(im,u-1,v))/2;gy[i]=(bil(im,u,v+1)-bil(im,u,v-1))/2;m+=T[i];}
    m/=NN;let sd=0,a=0,b=0,c=0;for(let i=0;i<NN;i++){T[i]-=m;sd+=T[i]*T[i];a+=gx[i]*gx[i];b+=gx[i]*gy[i];c+=gy[i]*gy[i];}
    sd=Math.sqrt(sd);const det=a*c-b*b;if(sd<25||det<1e3)return null;
    const {k,x0,y1}=this.meta;return {x,y,X:x0+(x+.5)/k,Y:y1-(y+.5)/k,s,T,gx,gy,sd,ia:c/det,ib:-b/det,ic:a/det,u:0,v:0,ok:false};
  }
  // pose: R (3x3, row major) and t take metres (x right, y to the back, z up) to the camera (x right, y down, z forward)
  setFromMindAR(M){
    const {k,x0,y1}=this.meta,R=[M[0][0],-M[0][1],-M[0][2],M[1][0],-M[1][1],-M[1][2],M[2][0],-M[2][1],-M[2][2]],n=Math.hypot(M[0][0],M[1][0],M[2][0]),t=[0,1,2].map(i=>(M[i][0]*-x0+M[i][1]*y1+M[i][3]/k)/n);
    this.pose={R:ortho(R),t};this.vel=null;this.lost=0;
  }
  project(p,X,Y){const {R,t}=p,z=R[6]*X+R[7]*Y+t[2];return [this.f*(R[0]*X+R[1]*Y+t[0])/z+this.cx,this.f*(R[3]*X+R[4]*Y+t[1])/z+this.cy,z];}
  align(pt,p,pyr,lf){ // finds where the patch really is, returns its correlation
    const im=pyr[lf],sc=1/(1<<lf),{k}=this.meta,{R,t}=p,f=this.f,I=this.I;let dx=0,dy=0,cor=0;
    for(let it=0;it<7;it++){
      let m=0;
      for(let j=0,i=0;j<N;j++)for(let q=0;q<N;q++,i++){
        const X=pt.X+((q-HALF)*pt.s+dx)/k,Y=pt.Y-((j-HALF)*pt.s+dy)/k,z=R[6]*X+R[7]*Y+t[2],u=((f*(R[0]*X+R[1]*Y+t[0])/z+this.cx)+.5)*sc-.5,v=((f*(R[3]*X+R[4]*Y+t[1])/z+this.cy)+.5)*sc-.5;
        if(!(u>=0&&v>=0&&u<im.w-1.001&&v<im.h-1.001))return -1;
        m+=(I[i]=bil(im,u,v));
      }
      m/=NN;let sd=0,c=0;for(let i=0;i<NN;i++){I[i]-=m;sd+=I[i]*I[i];c+=I[i]*pt.T[i];}
      sd=Math.sqrt(sd);if(sd<12)return -1;cor=c/(sd*pt.sd);const g=pt.sd/sd;let a=0,b=0;
      for(let i=0;i<NN;i++){const e=I[i]*g-pt.T[i];a+=pt.gx[i]*e;b+=pt.gy[i]*e;}
      const ux=pt.ia*a+pt.ib*b,uy=pt.ib*a+pt.ic*b;dx-=ux*pt.s;dy-=uy*pt.s;
      if(Math.abs(dx)>6*pt.s||Math.abs(dy)>6*pt.s)return -1;
      if(ux*ux+uy*uy<4e-4)break;
    }
    const X=pt.X+dx/k,Y=pt.Y-dy/k,q=this.project(p,X,Y);pt.u=q[0];pt.v=q[1];return cor;
  }
  refine(p,P,scale,solveF){ // robust Gauss-Newton on the pose, and slowly on the focal length
    let {R,t}=p,n=solveF?7:6,f=this.f,err=0,inl=0;
    for(let it=0;it<8;it++){
      const A=new Float64Array(n*n),b=new Float64Array(n),lim=(it<3?6:3.2)*scale,J=new Float64Array(2*n);err=0;inl=0;let W=0;
      for(const q of P){
        const Z=q.Z||0,x=R[0]*q.X+R[1]*q.Y+R[2]*Z+t[0],y=R[3]*q.X+R[4]*q.Y+R[5]*Z+t[1],z=R[6]*q.X+R[7]*q.Y+R[8]*Z+t[2];if(z<.2)continue;const u=x/z,v=y/z,eu=q.u-(f*u+this.cx),ev=q.v-(f*v+this.cy),r=Math.hypot(eu,ev)/lim;if(r>=1)continue;
        const w=(1-r*r)**2*q.w,rx=x-t[0],ry=y-t[1],rz=z-t[2],fz=f/z;err+=w*(eu*eu+ev*ev);W+=w;inl++;
        // d(point)=omega x (R X) + dt
        J[0]=fz*(-u*ry);J[1]=fz*(rz+u*rx);J[2]=fz*(-ry);J[3]=fz;J[4]=0;J[5]=-fz*u;
        J[n]=fz*(-rz-v*ry);J[n+1]=fz*(v*rx);J[n+2]=fz*rx;J[n+3]=0;J[n+4]=fz;J[n+5]=-fz*v;
        if(solveF){J[6]=f*u;J[n+6]=f*v;}
        for(let i=0;i<n;i++){b[i]+=w*(J[i]*eu+J[n+i]*ev);for(let j=i;j<n;j++)A[i*n+j]+=w*(J[i]*J[j]+J[n+i]*J[n+j]);}
      }
      if(inl<8)return null;
      for(let i=0;i<n;i++){for(let j=0;j<i;j++)A[i*n+j]=A[j*n+i];A[i*n+i]*=1+1e-6;A[i*n+i]+=1e-9;}
      if(solveF)A[48]+=W*f*f*2e-4; // weak pull towards the current focal length
      if(!solve(A,b,n))return null;
      R=mul(rod(b[0],b[1],b[2]),R);t=[t[0]+b[3],t[1]+b[4],t[2]+b[5]];if(solveF)f*=Math.exp(Math.max(-.05,Math.min(.05,b[6])));
      err/=W;if(Math.abs(b[0])+Math.abs(b[1])+Math.abs(b[2])<1e-6&&it>3)break;
    }
    return {R:ortho(R),t,f,inl,err:Math.sqrt(err)};
  }
  // data: RGBA of a w x h frame. Returns the pose, or null when the plan is lost.
  begin(data,w,h){if(!this.f)this.f=.82*Math.max(w,h);this.cx=w/2-.5;this.cy=h/2-.5;this.pyr=grayPyramid(data,w,h,this.pyr&&this.pyr[0].w===w&&this.pyr[0].h===h?this.pyr:null,4);return this.pyr;}
  track(data,w,h,guess){
    if(guess){this.pose=guess;this.vel=null;this.lost=0;}
    if(!this.pose)return null;
    const pyr=data?this.begin(data,w,h):this.pyr;if(!data){w=pyr[0].w;h=pyr[0].h;}
    let p=this.pose;
    if(this.vel){const v=this.vel;p={R:ortho(mul(rod(v[0],v[1],v[2]),p.R)),t:[p.t[0]+v[3],p.t[1]+v[4],p.t[2]+v[5]]};}
    const a=this.project(p,0,0),b=this.project(p,1,0),c=this.project(p,0,1),px=Math.sqrt(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])))/this.meta.k; // frame pixels per plan pixel
    if(!(px>.08)||a[2]<=0)return this.drop();
    const base=Math.max(0,Math.min(3,Math.round(Math.log2(1/px)))),lf0=Math.max(0,Math.round(Math.log2(px*(1<<base))));
    let res=null;
    for(let l=Math.min(3,base+2);l>=base;l--){
      const lf=Math.min(3,Math.max(0,lf0+l-base)),P=[];let seen=0;
      for(const q of this.pts[l]){const co=this.align(q,p,pyr,lf);if(co!==-1)seen++;if(co>(l===base?.62:.55)){q.w=co*co;P.push(q);}}
      const r=P.length>=8?this.refine(p,P,(1<<lf)*(l===base?1:1.6),false):null;
      if(r){p=r;res={...r,n:P.length,seen,l};}else if(l===base)return this.drop();
    }
    if(!res||res.l!==base||res.inl<10||res.inl<.3*res.seen||p.t[2]<=0)return this.drop();
    // focal length: only visible when the plan is seen at an angle
    const tilt=Math.abs(p.R[8]);if(tilt<.88&&tilt>.25&&res.inl>30&&res.err<1.2){const P=this.pts[base].filter(q=>q.w),r=this.refine(p,P,1,true);if(r&&r.inl>30){const m=Math.max(w,h),nf=Math.max(.6*m,Math.min(1.25*m,r.f));this.f+=(nf-this.f)*.06;const r2=this.refine(p,P,1,false);if(r2)p=r2;}}
    for(const q of this.pts[base])q.w=0;
    const o=this.pose;if(o){const D=mul(p.R,[o.R[0],o.R[3],o.R[6],o.R[1],o.R[4],o.R[7],o.R[2],o.R[5],o.R[8]]),g=.75;this.vel=[(D[7]-D[5])/2*g,(D[2]-D[6])/2*g,(D[3]-D[1])/2*g,(p.t[0]-o.t[0])*g,(p.t[1]-o.t[1])*g,(p.t[2]-o.t[2])*g];}
    this.pose={R:p.R,t:p.t};this.lost=0;this.info=res;return this.pose;
  }
  drop(){this.vel=null;if(++this.lost>3)this.pose=null;return null;}
}
