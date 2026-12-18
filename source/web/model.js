// The temple: baked day and night pictures, wind, lamps, glass and gold.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

// shared by every material
export const U={night:{value:0},time:{value:0},px:{value:1}};
const WIND=`uniform float time;
const vec2 D=vec2(.94,-.34); // wind direction in the model's x and z
float gust(vec2 p){ float a=dot(p,D)*.55-time*1.35; return .5+.28*sin(a)+.16*sin(a*2.3+p.x*.4+1.7)+.06*sin(a*5.1+p.y); }
`;
const picture=(day,night,extra={})=>new THREE.ShaderMaterial({uniforms:{...U,day:{value:day},dark:{value:night||day},...extra},
  vertexShader:'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader:'uniform sampler2D day,dark; uniform float night; varying vec2 u; void main(){ gl_FragColor=vec4(mix(texture2D(day,u).rgb,texture2D(dark,u).rgb,night),1.); }'});

function plants(){return new THREE.ShaderMaterial({uniforms:U,side:THREE.DoubleSide,
  vertexShader:WIND+`attribute vec3 color; attribute vec4 _night; attribute vec4 _sway; varying vec3 c; uniform float night;
  void main(){ vec3 p=position*.001; float h=pow(_sway.x,1.6), g=gust(p.xz), f=_sway.y*6.283;
    float lean=_sway.w*_sway.w; vec2 w=D*h*lean*.34*(g+.30*sin(time*1.9+f*.15+p.x*.8));
    p.xz+=w; p.y-=dot(w,w)*.25;
    float q=sin(time*(5.2+_sway.y*5.)+f*6.5)*_sway.z*(.35+g)*_sway.w; p+=vec3(sin(f),.8,cos(f))*q*.045;
    c=mix(color,_night.rgb,night); gl_Position=projectionMatrix*modelViewMatrix*vec4(p*1000.,1.); }`,
  fragmentShader:'varying vec3 c; void main(){ gl_FragColor=vec4(c,1.); }'});}

// same waves as the flag in the Blender file
function flag(day,night,len,start,wave,phase){return new THREE.ShaderMaterial({uniforms:{...U,day:{value:day},dark:{value:night},F:{value:new THREE.Vector4(len,start,wave,phase)}},side:THREE.DoubleSide,
  vertexShader:`uniform float time; uniform vec4 F; varying vec2 u; varying float s; const float P=6.28318;
  float wv(float a,float k,float cyc,float zk,float ph,float z){ return a*P*k-time*P*cyc/60.+z*zk/F.x+F.w+ph; }
  void main(){ vec3 p=position*.001; float a=clamp((p.x-F.y)/F.x,0.,1.), z=p.y, e=pow(max(a,1e-4),.75), g=1.+.26*sin(time*P*7./60.+.4)+.16*sin(time*P*17./60.+2.1);
    float A=wv(a,1.15,64.,1.7,0.,z),B=wv(a,2.1,113.,-2.4,1.3,z),C=wv(a,3.6,170.,3.4,2.4,z);
    float y=(.60*sin(A)+.34*sin(B)+.13*sin(C))*e*F.z*g; s=(.60*1.15*cos(A)+.34*2.1*cos(B)+.13*3.6*cos(C))*P*e*F.z*g/F.x;
    p.x+=(.016*sin(wv(a,2.3,128.,0.,.6,z))-.075)*a*F.x; p.y+=(pow(max(a,1e-4),1.7)*(-.10+.045*sin(time*P*11./60.+1.))+.034*sin(wv(a,1.15,64.,0.,1.9,z))*a)*F.x; p.z-=y;
    u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(p*1000.,1.); }`,
  fragmentShader:'uniform sampler2D day,dark; uniform float night; varying vec2 u; varying float s; void main(){ vec3 c=mix(texture2D(day,u).rgb,texture2D(dark,u).rgb,night); float k=s/sqrt(1.+s*s); c=max(mix(vec3(dot(c,vec3(.3,.59,.11))),c,mix(1.45,1.12,night)),0.); gl_FragColor=vec4(c*(1.02+.24*k-.10*k*k),1.); }'});}

const ENV=`uniform sampler2D envDay,envDark; uniform float night; varying vec3 n,w; uniform vec3 eye;
vec3 env(vec3 d,float l){ vec2 q=vec2(atan(d.x,-d.z)/6.28318+.5,asin(clamp(d.y,-1.,1.))/3.14159+.5); return mix(textureLod(envDay,q,l).rgb,textureLod(envDark,q,l).rgb,night); }
`;
const REFL='varying vec3 n,w; varying vec2 u; void main(){ u=uv; n=normal; w=position*.001; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
function glass(e){return new THREE.ShaderMaterial({uniforms:{...U,...e},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
  vertexShader:REFL,fragmentShader:ENV+`void main(){ vec3 N=normalize(n),V=normalize(w-eye); if(dot(N,V)>0.) discard; float c=-dot(N,V), F=clamp(.07+1.15*pow(1.-c,4.),0.,1.); gl_FragColor=vec4(env(reflect(V,N),1.)*F+mix(vec3(.02),vec3(.085,.045,.0),night),1.-(1.-F)*mix(.70,.93,night)); }`});}
function gold(day,night,e){return new THREE.ShaderMaterial({uniforms:{...U,...e,day:{value:day},dark:{value:night}},
  vertexShader:REFL,fragmentShader:ENV+`uniform sampler2D day,dark; varying vec2 u; void main(){ vec3 N=normalize(n),V=normalize(w-eye),b=mix(texture2D(day,u).rgb,texture2D(dark,u).rgb,night); float c=abs(dot(N,V));
    vec3 r=env(reflect(V,N),3.); vec3 H=normalize(vec3(-.42,.757,.50)-V); float s=pow(max(dot(N,H),0.),60.)*(1.-night); vec3 t=mix(vec3(1.,.74,.34),vec3(1.,.93,.78),pow(1.-c,4.));
    gl_FragColor=vec4(b*mix(vec3(.62),vec3(.74,.52,.24),night)+r*t*mix(.62,.40,night)+s*vec3(1.,.86,.55)*.8,1.); }`});}
function lit(flame){return new THREE.ShaderMaterial({uniforms:U,
  vertexShader:`uniform float time,night; attribute vec3 color; attribute vec4 _night; varying vec3 c; void main(){ vec3 p=position; float k=1.; ${flame?'float f=fract(sin(dot(floor(p.xz*.04),vec2(12.9,78.2)))*43758.5); k=.84+.16*sin(time*(9.+f*7.)+f*40.);':''} c=mix(color,_night.rgb*k,night); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
  fragmentShader:`varying vec3 c; uniform float night; void main(){ ${flame?'if(night<.04) discard;':''} gl_FragColor=vec4(c,1.); }`});}
function glow(){return new THREE.ShaderMaterial({uniforms:U,transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
  vertexShader:`uniform float time,night,px; attribute vec4 _glow; varying vec3 c; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*q; float f=_glow.w, k=1.-f*.18+f*.18*sin(time*(8.+fract(position.x*.0073)*6.)+position.z*.03); gl_PointSize=clamp(px*length(modelViewMatrix[0].xyz)*500.*_glow.x/-q.z,0.,256.); c=vec3(1.,_glow.y,_glow.z)*night*k; }`,
  fragmentShader:'varying vec3 c; void main(){ vec2 d=gl_PointCoord*2.-1.; float r=dot(d,d); if(r>1.) discard; float g=1.-sqrt(r); gl_FragColor=vec4(c*(g*g*.42+exp(-r*26.)*.5),0.); }'});}

export async function loadTemple(renderer,onProgress){
  const ktx=new KTX2Loader().setTranscoderPath('basis/').setWorkerLimit(2).detectSupport(renderer);
  const sizes=await fetch('model/sizes.json').then(r=>r.json());let got={};const total=sizes.day;
  const bytes=async(u,count)=>{const r=await fetch(u);if(!r.ok)throw Error(u+' '+r.status);const rd=r.body.getReader(),parts=[];let n=0;for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;if(count){got[u]=n;onProgress(Math.min(1,Object.values(got).reduce((a,b)=>a+b,0)/total));}}const o=new Uint8Array(n);let k=0;for(const p of parts){o.set(p,k);k+=p.length;}return o.buffer;};
  const maxA=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const prep=t=>{t.colorSpace=THREE.NoColorSpace;t.flipY=false;t.anisotropy=maxA;t.needsUpdate=true;return t;};
  const tex=async(u,count)=>{const b=await bytes(u,count);return prep(await new Promise((ok,no)=>ktx.parse(b,ok,no)));};
  const env=u=>new THREE.TextureLoader().loadAsync(u).then(t=>{t.colorSpace=THREE.NoColorSpace;t.wrapS=THREE.RepeatWrapping;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.needsUpdate=true;return t;});
  const loader=new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  const [gltf,eD,eN]=await Promise.all([bytes('model/temple.glb',true).then(b=>loader.parseAsync(b,'')),env('model/env-day.jpg'),env('model/env-night.jpg')]);
  const E={envDay:{value:eD},envDark:{value:eN},eye:{value:new THREE.Vector3(0,10,40)}},root=gltf.scene,by={},mats=[];
  root.traverse(o=>{if(o.isMesh||o.isPoints)by[o.name]=o;});
  const T={};for(const k of ['Temple','Roof','Walls','Ground'])T[k]=prep(by[k].material.map);
  const set=(o,m)=>{if(!o)return;o.material=m;o.frustumCulled=false;if(m.uniforms.dark)mats.push(m);};
  for(const k of ['Temple','Roof','Walls','Ground'])set(by[k],Object.assign(picture(T[k],T[k]),{set:k}));
  set(by.Plants,plants());set(by.Glass,glass(E));by.Glass.renderOrder=5;set(by.GoldTemple,Object.assign(gold(T.Temple,T.Temple,E),{set:'Temple'}));set(by.GoldYard,Object.assign(gold(T.Walls,T.Walls,E),{set:'Walls'}));
  set(by.Lamps,lit(false));set(by.Flames,lit(true));set(by.Glow,glow());by.Glow.renderOrder=9;
  for(const n in by)if(n.startsWith('Flag')){const f=by[n].userData;set(by[n],Object.assign(flag(T.Temple,T.Temple,f.len,f.start,f.wave,f.phase),{set:'Temple'}));}
  const temple={root,E,nightReady:false,
    night:(async()=>{const N={};await Promise.all(['Temple','Roof','Walls','Ground'].map(async k=>{N[k]=await tex(`model/${k.toLowerCase()}-night.ktx2`);}));for(const m of mats)if(m.set)m.uniforms.dark.value=N[m.set];for(const t of Object.values(N))renderer.initTexture(t);temple.nightReady=true;})()};
  return temple;
}
