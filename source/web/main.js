import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Controller} from 'mind-ar/dist/mindar-image.prod.js';
import {PlanTracker} from './tracker.js';
import {loadTemple,U} from './model.js';

const $=id=>document.getElementById(id),body=document.body,video=$('video'),frame=$('frame'),fx=frame.getContext('2d',{alpha:false});
const renderer=new THREE.WebGLRenderer({canvas:$('view'),antialias:true,alpha:true,powerPreference:'high-performance'});
renderer.setClearColor(0,0);renderer.toneMapping=THREE.NoToneMapping;renderer.outputColorSpace=THREE.LinearSRGBColorSpace; // the pictures already hold final colours
const scene=new THREE.Scene(),holder=new THREE.Group();scene.add(holder);
const homeCam=new THREE.PerspectiveCamera(32,1,2,600),arCam=new THREE.Camera();let temple=null,mode='home',wantNight=false,rise=0,riseT=0;
const orbit=new OrbitControls(homeCam,$('view'));Object.assign(orbit,{enableDamping:true,enablePan:false,autoRotate:!matchMedia('(prefers-reduced-motion: reduce)').matches,autoRotateSpeed:.7,minDistance:14,maxDistance:210,maxPolarAngle:1.43,minPolarAngle:.15});orbit.addEventListener('start',()=>orbit.autoRotate=false);
let dpr=Math.min(2,devicePixelRatio||1);
function size(){const w=innerWidth,h=innerHeight;renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);homeCam.aspect=w/h;const need=Math.max(1,1.18/(w/h));homeCam.fov=32;homeCam.updateProjectionMatrix();if(!size.done||size.p!==w<h){size.done=1;size.p=w<h;const d=62*need;homeCam.position.set(-.50*d,.42*d,.76*d);orbit.target.set(0,w<h?-3:-1.5,0);orbit.update();}}
addEventListener('resize',size);size();

// ---- day and night
function setNight(on){wantNight=on;$('day').setAttribute('aria-pressed',!on);$('night').setAttribute('aria-pressed',on);body.classList.toggle('is-night',on);}
$('day').onclick=()=>setNight(false);$('night').onclick=()=>setNight(true);

const ready=loadTemple(renderer,p=>{$('bar').style.transform=`scaleX(${p})`;}).then(t=>{temple=t;holder.add(t.root);body.classList.add('loaded');if(mode==='home'){rise=0;riseT=0;}return t;});
ready.catch(e=>{console.error(e);say('The model could not be loaded. Check your connection and reload the page.');});

function say(t){$('note').textContent=t||'';}
function tick(dt,now){
  U.time.value=now/1000;const goal=wantNight&&temple?.nightReady?1:0,n=U.night.value;U.night.value=Math.abs(goal-n)<.004?goal:n+(goal-n)*Math.min(1,dt*3.2);
  body.classList.toggle('night-wait',wantNight&&!!temple&&!temple.nightReady);
  riseT+=dt;const x=Math.min(1,Math.max(0,(riseT-.15)/1.5));rise=1-Math.pow(1-x,3);holder.scale.y=Math.max(.002,rise);
}
const eye=new THREE.Vector3(),inv=new THREE.Matrix4();
function draw(cam,fovScale){if(!temple)return;holder.updateMatrixWorld(true);inv.copy(holder.matrixWorld).invert();eye.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv);temple.E.eye.value.copy(eye);U.px.value=fovScale*renderer.domElement.height;renderer.render(scene,cam);}

// ---- camera and tracking
let track=null,finder=null,stream=null,running=false,small=null,sx=null,seen=0,missed=0,shown=null,lostAt=0,slow=0;
const planReady=Promise.all([fetch('plan/plan.json').then(r=>r.json()),new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src='plan/plan.png';}),fetch('plan/plan.mind').then(r=>r.arrayBuffer())]);planReady.catch(()=>{});
async function openCamera(){
  stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}}});
  video.srcObject=stream;await video.play();while(!video.videoWidth)await new Promise(r=>setTimeout(r,30));
  const t=stream.getVideoTracks()[0];try{if(t.getCapabilities?.().focusMode?.includes('continuous'))await t.applyConstraints({advanced:[{focusMode:'continuous'}]});}catch{}
}
async function prepare(){ // also runs again when the phone is turned
  const [meta,img,mind]=await planReady,vw=video.videoWidth,vh=video.videoHeight,s=Math.min(1,800/Math.max(vw,vh)),w=Math.round(vw*s/2)*2,h=Math.round(vh*s/2)*2;
  frame.width=vw;frame.height=vh;small=Object.assign(document.createElement('canvas'),{width:w,height:h});sx=small.getContext('2d',{willReadFrequently:true,alpha:false});
  const c=Object.assign(document.createElement('canvas'),{width:meta.w,height:meta.h}),g=c.getContext('2d');g.drawImage(img,0,0);const a=g.getImageData(0,0,meta.w,meta.h).data,d=new Uint8ClampedArray(meta.w*meta.h);for(let i=0;i<d.length;i++)d[i]=a[i*4];
  const f=track?.f?track.f/track.max*Math.max(w,h):.82*Math.max(w,h);track=new PlanTracker({w:meta.w,h:meta.h,d},meta);track.f=f;track.max=Math.max(w,h);
  finder?.ctl.dispose();const ctl=new Controller({inputWidth:w,inputHeight:h,maxTrack:1});ctl.projectionTransform[0][0]=ctl.projectionTransform[1][1]=f;ctl.addImageTargetsFromBuffer(mind.slice(0));ctl.dummyRun(small);
  finder={ctl,busy:false,w,h,vw,vh,still:document.createElement('canvas')};finder.still.width=w;finder.still.height=h;finder.sx=finder.still.getContext('2d',{willReadFrequently:true,alpha:false});seen=0;shown=null;
}
async function find(){ // looks for the plan in one still frame
  const F=finder;F.busy=true;F.sx.drawImage(video,0,0,F.w,F.h);const px=F.sx.getImageData(0,0,F.w,F.h).data,t=F.ctl.inputLoader.loadInput(F.still);
  try{const r=await F.ctl._detectAndMatch(t,[0]);if(r.targetIndex===0&&F===finder&&running&&!track.pose){track.setFromMindAR(r.modelViewTransform);if(!track.track(px,F.w,F.h)&&!track.track(px,F.w,F.h))track.pose=null;else track.vel=null;}}
  finally{t.dispose();F.busy=false;}
}
const same=(a,b)=>{let m=0;for(const [X,Y] of [[-13,-16],[13,-16],[13,16],[-13,16]]){const p=track.project(a,X,Y),q=track.project(b,X,Y);m=Math.max(m,Math.hypot(p[0]-q[0],p[1]-q[1]));}return m;};
function settle(p){ // steadies tiny shakes, never lags behind a real movement
  if(!shown)return shown={R:[...p.R],t:[...p.t]};const m=same(shown,p),k=Math.min(1,.22+Math.max(0,m-.35)*.5);
  const A=new THREE.Matrix4().set(...shown.R.slice(0,3),0,...shown.R.slice(3,6),0,...shown.R.slice(6),0,0,0,0,1),B=new THREE.Matrix4().set(...p.R.slice(0,3),0,...p.R.slice(3,6),0,...p.R.slice(6),0,0,0,0,1),q=new THREE.Quaternion().setFromRotationMatrix(A).slerp(new THREE.Quaternion().setFromRotationMatrix(B),k),e=A.makeRotationFromQuaternion(q).elements;
  return shown={R:[e[0],e[4],e[8],e[1],e[5],e[9],e[2],e[6],e[10]],t:p.t.map((v,i)=>shown.t[i]+(v-shown.t[i])*k)};
}
const V=new THREE.Matrix4();
function place(p){ // pose of the plan -> model matrix and lens
  const {R,t}=p,F=finder,s=Math.max(innerWidth/F.w,innerHeight/F.h),f=track.f,n=.5,r=600,P=arCam.projectionMatrix;
  P.set(2*f*s/innerWidth,0,0,0,0,2*f*s/innerHeight,0,0,0,0,-(r+n)/(r-n),-2*r*n/(r-n),0,0,-1,0);arCam.projectionMatrixInverse.copy(P).invert();
  // plan x,y,z = model x,-z,y
  V.set(R[0],R[2],-R[1],t[0],-R[3],-R[5],R[4],-t[1],-R[6],-R[8],R[7],-t[2],0,0,0,1);holder.matrixAutoUpdate=false;holder.matrix.copy(V).scale(new THREE.Vector3(1,holder.scale.y,1));holder.matrixWorldNeedsUpdate=true;return f*s/innerHeight;
}
let last=performance.now();
function step(now){
  const dt=Math.min(.1,(now-last)/1000);last=now;const F=finder;
  if(F.vw!==video.videoWidth||F.vh!==video.videoHeight){finder.busy=true;show(false);return prepare().catch(fail);}
  let p=null;
  if(track.pose){sx.drawImage(video,0,0,F.w,F.h);p=track.track(sx.getImageData(0,0,F.w,F.h).data,F.w,F.h);}
  if(p){
    missed=0;if(++seen===2&&(!lostAt||now-lostAt>1500)){riseT=0;}
    tick(dt,now);if(seen>=2){fx.drawImage(video,0,0);const k=place(settle(p));draw(arCam,2*k);show(true);}
  }else{missed++;tick(dt,now);if(missed===1&&seen)lostAt=now;if(missed>2){seen=0;shown=null;show(false);}else if(seen)lostAt=now;if(!track.pose&&!F.busy)find().catch(e=>{console.error(e);});}
}
let visible=false;function show(v){if(v!==visible){visible=v;body.classList.toggle('found',v);}}
function loop(){if(!running)return;const go=now=>{if(!running)return;try{if(!document.hidden&&video.readyState>=2&&finder)step(performance.now());slow=0;}catch(e){console.error(e);if(++slow>8)return fail(e);}loop();};let done=false;const once=()=>{if(!done){done=true;go();}};if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(once);else requestAnimationFrame(once);setTimeout(once,150);}
const why=e=>!isSecureContext||!navigator.mediaDevices?'The camera only works on an https:// address.':e?.name==='NotAllowedError'?'Camera access is blocked. Allow it for this page in your browser settings, then try again.':e?.name==='NotFoundError'||e?.name==='OverconstrainedError'?'No camera was found on this device. You can still turn the model here.':e?.name==='NotReadableError'?'Another app is using the camera. Close it, then try again.':'The camera view could not start. Reload the page and try again.';
function fail(e){console.error(e);leave();say(why(e));}
async function enter(){
  say('');$('start').disabled=true;$('start').textContent='Starting…';
  try{await openCamera();await Promise.all([ready,planReady]);await prepare();mode='ar';body.classList.add('ar');running=true;visible=false;renderer.clear();last=performance.now();lostAt=0;loop();}
  catch(e){stop();say(why(e));console.error(e);}
  $('start').disabled=false;$('start').textContent='Start camera';
}
function stop(){running=false;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;}
function leave(){stop();mode='home';body.classList.remove('ar','found');visible=false;holder.matrixAutoUpdate=true;holder.position.set(0,0,0);holder.quaternion.identity();riseT=9;size.done=0;size();}
$('start').onclick=enter;$('close').onclick=leave;
document.addEventListener('visibilitychange',async()=>{if(document.hidden||!running)return;const t=stream?.getVideoTracks()[0];try{if(!t||t.readyState==='ended')await openCamera();else await video.play();}catch(e){fail(e);}});

// ---- the model on the first screen
let hl=performance.now(),acc=0,cnt=0;
function home(now){requestAnimationFrame(home);const dt=Math.min(.1,(now-hl)/1000);hl=now;if(mode!=='home'||document.hidden||window.__hold)return;tick(dt,now);orbit.update();draw(homeCam,1/Math.tan(homeCam.fov*Math.PI/360));
  acc+=dt;if(++cnt===40){if(acc/cnt>.034&&dpr>1){dpr=Math.max(1,dpr-.35);size();}acc=cnt=0;}}
requestAnimationFrame(home);
window.__app={get track(){return track;},get temple(){return temple;},renderer,homeCam,orbit,scene,holder,draw,tick,U,setNight};
