import * as T from './three.module.min.js';

import {createLake} from './lake.js';
import {addAtmosphere} from './atmosphere.js';
import {addValleyLife} from './valley_life.js';

const vertex = `
attribute vec3 tint,chunk;
uniform float burst,clock,storm;
varying vec3 rgb;
float rand(vec3 p){return fract(sin(dot(p,vec3(28.71,83.3,42.6)))*43758.545);}
void main(){
 vec3 p=position;
 // Wind stays local to the high tips of the near bank.
 if(p.z>-7.2 && p.y<0.){
  float tip=smoothstep(-2.98,-2.28,p.y);
  p.x+=tip*(.042+.031*storm)*sin(clock*1.68+2.2*p.x+.82*p.z);
 }
 float b=burst;
 if(b>0.){
  vec3 v=vec3(rand(chunk),rand(chunk.yzx+7.),rand(chunk.zxy+4.));
  vec3 c=(chunk+.5)/1.4*vec3(1.,1.,-1.);
  float a=b*v.x*16.;
  mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
  p-=c; p.xy=spin*p.xy; p.xz=spin*p.xz;
  p=p*(1.-smoothstep(.47,1.,b))+c;
  p+=(v-vec3(.5,.0,.6))*b*21.;
  p.y-=b*b*30.;
 }
 vec4 eye=modelViewMatrix*vec4(p,1.);
 float depth=-eye.z;
 float mist=smoothstep(10.,118.,depth);
 float low=exp(-abs(p.y+2.)*.19)*smoothstep(14.,55.,depth);
 float shore=(1.-smoothstep(-5.,.5,p.y))*smoothstep(32.,63.,depth);
 float fog=clamp(.76*mist+.37*low,0.,.89);
 vec3 rock=tint;
 float ridge=smoothstep(27.,56.,depth);
 rock=mix(rock,rock*vec3(.42,.82,1.04)+vec3(.024,.12,.182),ridge);
 vec3 haze=mix(vec3(.87,.951,.996),vec3(.61,.833,.965),smoothstep(-2.,16.,p.y));
 rgb=mix(rock,haze,fog);
 rgb=mix(rgb,vec3(.78,.93,.97),shore*.87);
 if(storm>0.){
  float altitude=max(0.,eye.y/max(1.,depth));
  vec3 dusk=mix(vec3(.87,.41,.33),vec3(.30,.23,.48),smoothstep(.0,.28,altitude));
  vec3 stone=rock*vec3(.59,.44,.69)+vec3(.048,.022,.095);
  float gold=smoothstep(.18,.65,tint.r-tint.b)*smoothstep(.50,.92,tint.r);
  stone+=vec3(.43,.178,.009)*gold;
  vec3 sunset=mix(mix(stone,dusk,fog),vec3(.77,.32,.36),shore*.86);
  rgb=mix(rgb,sunset,storm);
 }
 rgb+=vec3(.5,.38,.21)*sin(min(1.,b*4.)*3.14159);
 gl_Position=projectionMatrix*eye;
}`;

export async function createValley(scene){
 const clock={value:0},storm={value:0};
 const data=await (await fetch('scene')).arrayBuffer(), view=new DataView(data);
 const targets=[];
 for(let offset=0;offset<data.byteLength;){
   const size=view.getUint32(offset,true),center=new T.Vector3().fromArray(new Float32Array(data,offset+4,3));
   const buffer=new T.InterleavedBuffer(new Float32Array(data,offset+16,size*9),9);
   const geo=new T.BufferGeometry();
   ['position','tint','chunk'].forEach((name,i)=>geo.setAttribute(name,new T.InterleavedBufferAttribute(buffer,3,i*3)));
   const burst={value:0};
   const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{burst,clock,storm},vertexShader:vertex,
     fragmentShader:'varying vec3 rgb; void main(){gl_FragColor=vec4(rgb,1.);}'});
   const mesh=new T.Mesh(geo,material); scene.add(mesh);
   if(offset) targets.push({mesh,burst,center,broken:false});
   offset+=16+size*36;
 }
 scene.add(createLake(T,clock,storm));
 addAtmosphere(T,scene,clock,storm,targets);
 addValleyLife(T,scene,clock,storm);
 const leaf=new T.BufferGeometry();
 leaf.setAttribute('position',new T.Float32BufferAttribute([
  -.035,0,0, -.012,.01,.024, .015,.014,.02, .038,.018,.008,
  .031,.013,0, .038,.018,-.008, .015,.014,-.02, -.012,.01,-.024, 0,0,0
 ],3));
 leaf.setIndex([0,1,8,1,2,8,2,3,8,3,4,8,4,5,8,5,6,8,6,7,8,7,0,8]);
 const petals=new T.InstancedMesh(leaf,new T.MeshBasicMaterial({color:0xffd86b,side:T.DoubleSide}),180);
 const sunlight=petals.material.color.clone(),ember=new T.Color(0xff723f);
 const dummy=new T.Object3D();
 petals.frustumCulled=false;scene.add(petals);
 return {targets, update(t,dt,rage=0){
  clock.value=t;
  storm.value=T.MathUtils.clamp(rage,0,1);
  petals.material.color.lerpColors(sunlight,ember,storm.value);
  targets.forEach(o=>{
    o.burst.value=T.MathUtils.clamp(o.burst.value+dt*(o.broken?.92:-.85),0,1);
    o.mesh.visible=o.burst.value<1;
  });
  for(let i=0;i<petals.count;i++){
    dummy.position.set((i*7.87+t*.53)%26-13+.51*Math.sin(i+t),6-(i*3.72+t*.58)%11,-4-(i*7.17)%22+Math.sin(t+i));
    dummy.rotation.set(i+t,i,t*2.2+i);dummy.scale.setScalar(1.32+.38*Math.sin(i));dummy.updateMatrix();
    petals.setMatrixAt(i,dummy.matrix);
  }
  petals.instanceMatrix.needsUpdate=true;
 }};
}

