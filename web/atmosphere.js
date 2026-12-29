// One repeatable noise tile drives both the high cloud banks and the low sea of mist.
function noiseTile(T){
 const pixels=new Uint8Array(256*256);
 let seed=75871;
 for(let i=0;i<pixels.length;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  pixels[i]=seed>>>24;
 }
 const map=new T.DataTexture(pixels,256,256,T.RedFormat);
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.magFilter=map.minFilter=T.LinearFilter;
 map.needsUpdate=true;
 return map;
}

const weather=`
 uniform float clock,storm;
 uniform sampler2D grain;
 float n(vec2 p){return texture2D(grain,(p+.5)/256.).r;}
 float cloud(vec2 p){
  mat2 m=mat2(1.68,1.19,-1.19,1.68);
  return .52*n(p)+.27*n(m*p)+.14*n(m*m*p)+.07*n(m*m*m*p);
 }
`;

const sky=weather+`
 varying vec3 ray;
 void main(){
  vec3 r=normalize(ray);
  vec2 p=r.xy/max(.08,-r.z);
  float h=max(0.,r.y);
  vec3 day=mix(vec3(1.,.932,.753),vec3(.44,.818,.961),smoothstep(.01,.237,h));
  day=mix(day,vec3(.107,.387,.81),smoothstep(.16,.54,h));
  vec3 dusk=mix(vec3(1.,.531,.306),vec3(.584,.233,.425),smoothstep(.0,.186,h));
  dusk=mix(dusk,vec3(.095,.081,.247),smoothstep(.09,.46,h));
  vec3 col=mix(day,dusk,storm);

  // The sun and the eclipsed moon share a shaft of light on the lake.
  vec2 sun=p-vec2(-.26,.245);
  float d=length(sun);
  float a=atan(sun.y,sun.x);
  vec3 warm=mix(vec3(1.,.71,.23),vec3(1.,.38,.123),storm);
  float rays=.92+.08*sin(18.*a+clock*.081)+.09*sin(9.*a+clock*.12);
  col+=warm*exp(-d*7.4)*rays*.63;
  float disc=1.-smoothstep(.054,.056,d);
  float shade=1.-smoothstep(.049,.051,length(sun-vec2(.012,.018)));
  col=mix(col,mix(vec3(1.,.989,.805),vec3(.255,.121,.26),shade*storm),disc);
  float ring=1.-smoothstep(.00035,.0017,abs(d-.079));
  col+=vec3(1.,.807,.45)*ring*.52;
  // Low banks have violet undersides. The higher, finer wisps cast golden rims.
  vec2 u=vec2(p.x*5.,p.y*11.)+vec2(clock*.025,61.);
  float f=cloud(u+vec2(.45*sin(9.*p.y),.29*cos(6.*p.x)));
  float cloudiness=smoothstep(.43,.56,f)*smoothstep(.01,.16,h)*smoothstep(.058,.16,d);
  vec3 shadow=mix(vec3(.72,.84,.96),vec3(.245,.176,.373),storm);
  vec3 top=mix(vec3(1.,.994,.97),vec3(.533,.274,.466),storm);
  vec3 vapor=mix(shadow,top,smoothstep(.46,.56,f+.056*sin(42.*p.y)));
  vapor+=warm*(1.-smoothstep(.46,.55,f))*.32;
  col=mix(col,vapor,cloudiness*.87);
  float fine=cloud(vec2(p.x*7.+clock*.063,p.y*47.+4.));
  col+=vec3(.98,.792,.635)*smoothstep(.53,.69,fine)*.21*smoothstep(.05,.16,d);
  gl_FragColor=vec4(col,1.);
 }`;

const sheet=`
 varying vec2 v;
 void main(){
  v=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const mist=weather+`
 varying vec2 v;
 uniform float layer;
 void main(){
  vec2 p=v*vec2(12.,2.3)+vec2(clock*(.058+layer*.021),layer*21.);
  float low=cloud(p);
  float fine=cloud(p*vec2(1.6,3.3)+clock*.018);
  float air=low*.55+fine*.45;
  float y=abs(v.y-.426-.36*(low-.45));
  float opacity=(1.-smoothstep(.03,.43,y))*smoothstep(.29,.64,air);
  vec3 fog=mix(vec3(.96,.982,1.),vec3(1.,.576,.396),storm);
  gl_FragColor=vec4(fog,opacity*(.36+.12*layer));
 }`;

const falls=weather+`
 varying vec2 v;
 void main(){
  float t=1.-v.y;
  float u=v.x+.055*sin(t*9.+clock*1.4)*t;
  float line=n(vec2(u*28.,t*5.-clock*1.94));
  float rush=n(vec2(u*14.,t*22.-clock*6.));
  float ribbon=1.-smoothstep(.22,.43,abs(u-.5)+line*.074);
  float alpha=smoothstep(0.,.044,t)*(1.-smoothstep(.59,1.,t));
  vec3 base=mix(vec3(.34,.82,.94),vec3(.47,.413,.785),storm);
  vec3 foam=mix(vec3(1.),vec3(.962,.679,.733),storm);
  vec3 col=mix(base,foam,clamp(line*.49+smoothstep(.45,.94,rush)*.36+.22,0.,1.));
  gl_FragColor=vec4(col,alpha*ribbon*.83);
 }`;

export function addAtmosphere(T,scene,clock,storm,targets){
 const common={clock,storm,grain:{value:noiseTile(T)}};
 const dome=new T.Mesh(new T.SphereGeometry(180,40,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:common,fragmentShader:sky,
  vertexShader:'varying vec3 ray; void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'}));
 dome.renderOrder=-5;scene.add(dome);
 for(const [layer,depth,y,h] of [[0,26,-1.6,4.3],[1,46,2,6.2],[2,77,10,8.5]]){
  const veil=new T.Mesh(new T.PlaneGeometry(depth*3,h),new T.ShaderMaterial({
   uniforms:{...common,layer:{value:layer}},transparent:true,depthWrite:false,
   vertexShader:sheet,fragmentShader:mist}));
  veil.position.set(0,y,-depth);veil.renderOrder=-4-layer;scene.add(veil);
 }
 const cascade=new T.ShaderMaterial({uniforms:common,vertexShader:sheet,
  fragmentShader:falls,transparent:true,depthWrite:false,side:T.DoubleSide});
 for(const {mesh,center} of targets){
  // Only the high shelves carry streams. A tall lakeside tower can have its
  // centre above the horizon as well, but the foot of its mesh is submerged.
  mesh.geometry.computeBoundingBox();
  if(mesh.geometry.boundingBox.min.y<=-5.)continue;
  const span=center.y+4.8;
  const geo=new T.PlaneGeometry(1,1,5,25);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){
   const t=.5-pos.getY(i),u=pos.getX(i);
   pos.setXYZ(i,center.x+.33+u*(1.63+t*t*.71)+t*.51,
     center.y+.32-span*t,center.z+1.25+2.92*(1.-Math.exp(-t*10))+t*.52);
  }
  mesh.add(new T.Mesh(geo,cascade));
 }
}

