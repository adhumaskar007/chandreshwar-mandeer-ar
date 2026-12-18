// raw.glb + ktx2 pictures -> site/model/temple.glb (meshopt compressed)
import {NodeIO,Document} from '@gltf-transform/core';import * as X from '@gltf-transform/extensions';import {reorder} from '@gltf-transform/functions';import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';import fs from 'fs';
await MeshoptEncoder.ready;const b=fs.readFileSync('raw.glb'),jl=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+jl)),bin=b.subarray(28+jl);
const io=new NodeIO().registerExtensions(X.ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const res={};j.images.forEach(i=>{res[i.uri]=new Uint8Array(fs.readFileSync(`tex/${i.name.toLowerCase()}-day.ktx2`));i.mimeType='image/ktx2';});j.buffers[0].uri='b.bin';res['b.bin']=new Uint8Array(bin);
const doc=await io.readJSON({json:j,resources:res});doc.getRoot().listTextures().forEach(t=>t.setMimeType('image/ktx2').setURI(''));
doc.createExtension(X.KHRTextureBasisu).setRequired(true);await doc.transform(reorder({encoder:MeshoptEncoder,target:'size'}));
doc.createExtension(X.EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:X.EXTMeshoptCompression.EncoderMethod.QUANTIZE});
await io.write('site/model/temple.glb',doc);const t=['temple','roof','walls','ground'];for(const n of t)fs.copyFileSync(`tex/${n}-night.ktx2`,`site/model/${n}-night.ktx2`);
const sz=f=>fs.statSync('site/model/'+f).size,day=sz('temple.glb');fs.writeFileSync('site/model/sizes.json',JSON.stringify({day,night:t.reduce((a,n)=>a+sz(n+'-night.ktx2'),0)}));console.log('temple.glb',(day/1e6).toFixed(2),'MB, night',t.map(n=>(sz(n+'-night.ktx2')/1e6).toFixed(2)).join(' '));
