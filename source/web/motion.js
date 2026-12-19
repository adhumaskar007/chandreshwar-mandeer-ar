// How the phone has turned since the last camera frame, from its motion sensor.
import * as THREE from 'three';
const buf=[],e=new THREE.Euler(),q1=new THREE.Quaternion(-Math.SQRT1_2,0,0,Math.SQRT1_2),q0=new THREE.Quaternion(),Z=new THREE.Vector3(0,0,1),m=new THREE.Matrix4(),LAG=45; // pictures arrive a little later than sensor readings
let last=null,on=false;
function read(ev){if(ev.alpha===null||ev.beta===null||ev.gamma===null)return;const d=Math.PI/180,a=(screen.orientation?.angle??window.orientation??0)*d,q=new THREE.Quaternion().setFromEuler(e.set(ev.beta*d,ev.alpha*d,-ev.gamma*d,'YXZ')).multiply(q1).multiply(q0.setFromAxisAngle(Z,-a));buf.push({t:performance.now(),q,a});if(buf.length>40)buf.shift();}
// two camera orientations (camera to world, y up, looking along -z) -> turn from the first camera to the second, for x right, y down, z forward
export function turn(a,b){const g=m.makeRotationFromQuaternion(b.clone().invert().multiply(a)).elements;return [g[0],-g[4],-g[8],-g[1],g[5],g[9],-g[2],g[6],g[10]];}
export const motion={
  async start(){last=null;buf.length=0;try{if(typeof DeviceOrientationEvent!=='undefined'&&DeviceOrientationEvent.requestPermission)await DeviceOrientationEvent.requestPermission();}catch{}if(!on){on=true;addEventListener('deviceorientation',read);}},
  stop(){on=false;removeEventListener('deviceorientation',read);},
  delta(){const n=performance.now();if(buf.length<3||n-buf[buf.length-1].t>250){last=null;return null;}const want=n-LAG;let i=buf.length-1;while(i>0&&buf[i].t>want)i--;const A=buf[i],B=buf[Math.min(i+1,buf.length-1)],k=B.t>A.t?Math.max(0,Math.min(1,(want-A.t)/(B.t-A.t))):0,q=A.q.clone().slerp(B.q,k),p=last;last={q,a:A.a};return p&&p.a===A.a?turn(p.q,q):null;}
};
