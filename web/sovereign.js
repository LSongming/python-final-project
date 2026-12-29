// A jointed demon king. Each moving piece is a single geometry batch,
// including its bevels, inlays and back faces. The two palettes share topology.
const cache=new WeakMap();
const PI=Math.PI;
function ramp(a,b,x){
 const t=Math.min(1,Math.max(0,(x-a)/(b-a)));
 return t*t*(3-2*t);
}
export function transformation(boss){
 if(!boss?.rage)return 0;
 if(boss.stage==='cast'&&boss.skill==='nova')return 1-boss.remaining/boss.duration;
 return 1;
}

// Pigments are authored in display space. Hot lines glow without a blur pass.
const ink=[0x100e26,0x10091b], iron=[0x283362,0x301433], steel=[0x515b91,0x69244b],
 gold=[0xe5a341,0xd95a28], gilt=[0xffe899,0xffc15c], light=[0xfffad4,0xffefa5,1],
 blood=[0x871831,0xa31238], silk=[0xe04344,0xff244a], bone=[0xfff1cc,0xffc887],
 plum=[0x6547af,0x970f40], fire=[0x77f8ff,0xff3c19,1], flare=[0x9d7bff,0xff2254,1];
function rgb(n,k){
 return [(n>>16)*k/255,((n>>8)&255)*k/255,(n&255)*k/255];
}
function forge(T){
 const pos=[],base=[],rage=[],heat=[];
 function face(a,b,c,paint,value=1){
  for(const v of [a,b,c]){
   pos.push(...v);
   base.push(...rgb(paint[0],value));rage.push(...rgb(paint[1],value));
   heat.push(paint[2]||0);
  }
 }
 function quad(a,b,c,d,m,k){face(a,b,c,m,k);face(a,c,d,m,k)}
 // Sweep a diamond cross-section along an armour rib, horn, finger or feather.
 // Stations are x,y,z,half-width and depth. Their axes follow the local tangent.
 function rib(path,m,edge=m){
  let last;
  for(let i=0;i<path.length;i++){
   const [x,y,z,w,d=w]=path[i],a=path[Math.max(i-1,0)],b=path[Math.min(i+1,path.length-1)];
   const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),u=Math.sin(angle)*w,v=-Math.cos(angle)*w;
   const row=[[x-u,y-v,z],[x,y,z+d],[x+u,y+v,z],[x,y,z-d]];
   if(last)for(let j=0;j<4;j++){
    const k=(j+1)%4;
    quad(last[j],row[j],row[k],last[k],j===0?edge:m,[1,.84,.48,.56][j]);
   }
   if(i===0||i===path.length-1)quad(...row,m,.74);
   last=row;
  }
 }
 function plate(outline,z,rise,m){
  const cx=outline.reduce((n,p)=>n+p[0],0)/outline.length;
  const cy=outline.reduce((n,p)=>n+p[1],0)/outline.length;
  for(let i=0;i<outline.length;i++){
   const [x,y]=outline[i],[u,v]=outline[(i+1)%outline.length];
   face([x,y,z],[u,v,z],[cx,cy,z+rise],m,(y+v)/2>cy?1:.77);
   face([x,y,z],[u,v,z],[cx,cy,z-.07],ink);
  }
 }
 function jewel(x,y,z,w,h,m){
  plate([[x,y+h],[x+w,y],[x,y-h],[x-w,y]],z,w*.62,m);
 }
 function ring(x,y,z,r,w,m,n=48){
  const at=(i,d)=>[x+d*Math.cos(2*PI*i/n),y+d*Math.sin(2*PI*i/n),z];
  for(let i=0;i<n;i++)quad(at(i,r),at(i+1,r),at(i+1,r-w),at(i,r-w),m);
 }
 function bake(){
  const g=new T.BufferGeometry();
  for(const [key,arr] of Object.entries({position:pos,paint:base,awakened:rage,heat})){
   g.setAttribute(key,new T.Float32BufferAttribute(arr,key==='heat'?1:3));
  }
  g.computeVertexNormals();
  return g;
 }
 return {rib,plate,jewel,ring,bake};
}

function equipment(T){
 if(cache.has(T))return cache.get(T);
 const gear={};
 function piece(name,build){
  const batch=forge(T);build(batch);gear[name]=batch.bake();
 }
 piece('body',({rib,plate,jewel,ring})=>{
  rib([[0,-.46,0,.23,.15],[0,-.18,0,.25,.22],[0,.2,0,.54,.27],[0,.38,0,.32,.16]],ink,iron);
  for(let i=0;i<3;i++){
   const y=-.14-i*.112;
   plate([[-.29,y+.09],[.29,y+.09],[.22,y-.04],[0,y-.13],[-.22,y-.04]],.16,.093,i===2?gold:steel);
  }
  for(const s of [-1,1]){
   rib([[s*.025,-.27,.25,.014],[s*.32,.04,.19,.15,.092],[s*.49,.33,.08,.14,.08],[s*.62,.5,.01,0]],iron,steel);
   rib([[s*.05,-.25,.29,0],[s*.3,-.014,.27,.025],[s*.43,.24,.2,.044],[s*.56,.43,.16,0]],gold,gilt);
   rib([[s*.07,.05,.29,.04],[s*.26,.21,.3,.094,.05],[s*.53,.32,.17,0]],plum,blood);
   rib([[s*.14,.12,.36,0],[s*.31,.19,.34,.015],[s*.49,.29,.23,0]],light);
  }
  jewel(0,.025,.286,.256,.314,gold);
  jewel(0,.025,.332,.221,.266,ink);
  ring(0,.03,.402,.183,.019,gilt,12);
  ring(0,.03,.408,.147,.012,flare,12);
  jewel(0,-.4,.258,.09,.121,ink);jewel(0,-.4,.323,.048,.079,fire);
 });
 piece('heart',({jewel,ring})=>{
  ring(0,0,0,.119,.018,gold,8);
  jewel(0,0,.01,.088,.148,fire);
  jewel(0,0,.061,.037,.102,light);
  jewel(0,0,.088,.018,.065,ink);
 });
 piece('helm',({rib,plate,jewel})=>{
  plate([[-.265,.07],[-.18,.23],[0,.32],[.18,.23],[.265,.07],[.19,-.14],[0,-.28],[-.19,-.14]],.02,.2,iron);
  jewel(0,0,.17,.221,.253,ink);
  for(const s of [-1,1]){
   rib([[s*.012,.09,.245,.015],[s*.17,.134,.19,.082],[s*.36,.26,.01,0]],gold,gilt);
   rib([[s*.024,.018,.29,.012],[s*.115,.047,.276,.031],[s*.21,.104,.201,0]],fire,light);
   rib([[s*.21,.03,.179,.035],[s*.156,-.09,.23,.066],[s*.065,-.204,.223,0]],iron,steel);
   rib([[s*.21,.015,.197,.01],[s*.145,-.084,.297,.027],[s*.12,-.185,.311,0]],gilt,bone);
   rib([[s*.082,-.089,.25,.026],[s*.03,-.186,.276,.017],[0,-.24,.257,0]],gold);
   rib([[s*.16,.13,-.028,.068],[s*.32,-.08,-.064,.11],[s*.41,-.295,-.063,0]],blood,silk);
  }
  jewel(0,.155,.237,.069,.174,gold);
  jewel(0,.159,.284,.029,.082,fire);
 });
 // Two separate porcelain mask halves fly off to reveal the dark visor.
 piece('mask',({plate,rib})=>{
  plate([[.009,.075],[.22,.126],[.19,-.048],[.025,-.202]],.3,.036,bone);
  rib([[.025,.045,.343,.015],[.123,.063,.348,.046],[.224,.109,.326,0]],ink);
  rib([[.043,.043,.374,0],[.133,.069,.387,.016],[.193,.091,.359,0]],fire);
  rib([[.18,.006,.333,0],[.11,-.065,.344,.02],[.03,-.148,.327,0]],blood,silk);
 });
 piece('antler',({rib})=>{
  rib([[0,0,0,.088],[.153,.073,-.05,.09],[.269,.189,-.105,.072],[.3,.34,-.078,.043],[.244,.51,.024,0]],gold,gilt);
  rib([[.134,.041,0,.034],[.25,.126,-.01,.043],[.47,.165,-.05,.02],[.563,.316,-.04,0]],iron,gold);
  rib([[.171,.052,.032,0],[.282,.18,-.022,.026],[.289,.332,-.019,.017],[.244,.51,.024,0]],fire);
 });
 piece('chin',({rib})=>{
  for(const s of [-1,1]){
   rib([[0,-.147,.24,.022],[s*.116,-.078,.246,.058],[s*.185,.023,.219,0]],steel,iron);
   rib([[s*.066,-.146,.283,.03],[s*.08,-.046,.31,0]],bone);
  }
 });
 piece('shoulder',({rib,plate,jewel})=>{
  plate([[-.21,.08],[.14,.16],[.41,.07],[.31,-.17],[.07,-.26],[-.15,-.11]],.11,.133,steel);
  for(let i=0;i<3;i++){
   const y=.11-i*.1;
   rib([[-.14,y,.18,0],[.09,y-.012,.21,.078,.055],[.32,y+.056,.092,.079],[.5-i*.061,y+.19,.008,0]],i===0?gold:iron,i===0?gilt:steel);
  }
  jewel(.109,.016,.24,.135,.142,gold);
  jewel(.109,.016,.293,.116,.114,ink);
  jewel(.109,.016,.338,.045,.08,fire);
 });
 piece('claw',({rib,jewel})=>{
  rib([[0,.02,0,.088],[.056,-.18,.04,.169,.12],[.015,-.37,.16,.125,.084]],iron,steel);
  rib([[.059,-.34,.18,.04],[.175,-.16,.134,.064],[.296,.103,.058,0]],gold,gilt);
  jewel(.044,-.21,.178,.104,.156,gold);jewel(.044,-.21,.238,.078,.126,blood);
  jewel(.044,-.21,.287,.026,.093,fire);
  for(let i=0;i<4;i++){
   const x=(i-1.5)*.072,y=-.6+.044*Math.abs(i-1.45);
   rib([[x,-.32,.169,.04],[x*1.3,-.43,.245,.037],[x*1.41,y,.32,.021],[x*1.2-.057,y-.066,.382,0]],gold,bone);
  }
  rib([[-.108,-.287,.14,.044],[-.207,-.359,.25,.048],[-.208,-.484,.343,0]],gold,bone);
 });
 piece('skirt',({rib,jewel})=>{
  rib([[0,0,0,.121],[.041,-.27,.042,.178,.057],[.156,-.589,.064,.111,.072],[.096,-.888,.136,0]],blood,iron);
  for(let i=0;i<4;i++){
   const y=-.098-i*.129, x=.05*i;
   rib([[x-.11,y+.062,.094,.014],[x,y,.143,.061,.031],[x+.195,y+.086,.069,0]],steel,gold);
  }
  jewel(.148,-.597,.142,.031,.109,gilt);
 });
 piece('mantle',({rib})=>{
  rib([[0,0,0,.074],[.23,-.286,-.156,.191,.055],[.513,-.66,-.098,.17,.038],[.611,-.837,.015,.087,.028],[.779,-1.116,.18,0]],blood,silk);
  rib([[.207,-.2,-.084,0],[.45,-.64,-.042,.017],[.59,-.872,.07,.012],[.779,-1.116,.18,0]],gold,gilt);
 });

 // Segmented pinions. A recurved spine, gold cutting edge and smaller
 // overlapping vanes give each wing a different profile in side view.
 piece('pinion',({rib,jewel})=>{
  rib([[0,0,0,.054],[.44,.066,0,.154,.126],[.955,.114,-.083,.166,.069],
       [1.43,.218,-.158,.12,.054],[1.957,.494,-.13,0]],iron,steel);
  rib([[0,0,.05,0],[.535,.161,.067,.055],[1.12,.256,-.05,.064],
       [1.481,.335,-.11,.046],[1.957,.494,-.13,0]],gold,gilt);
  for(let i=0;i<4;i++){
   const x=i*.286+.311,y=.062+.022*i*i,z=.137-i*.046;
   rib([[x,y,z,.036],[x+.195,y-.13,z,.124,.047],[x+.42,y-.17,z-.04,.071],[x+.62,y-.082,z-.111,0]],plum,iron);
   rib([[x+.022,y,z+.024,0],[x+.21,y-.145,z+.064,.019],[x+.451,y-.195,z+.014,.022],[x+.62,y-.082,z-.11,0]],flare);
  }
  rib([[.113,.004,.165,.044],[.442,.06,.146,.068],[.827,.09,.079,.025],[1.25,.223,.007,0]],gold,gilt);
  jewel(.398,.038,.202,.169,.102,ink);jewel(.398,.038,.236,.098,.055,fire);
 });
 piece('wheel',({ring,jewel,rib})=>{
  ring(0,0,0,.83,.029,gold,64);
  ring(0,0,.008,.776,.008,light,64);
  for(let i=0;i<16;i++){
   const a=i*PI/8,u=Math.cos(a),v=Math.sin(a);
   if(i%2===0){
    rib([[.72*u,.72*v,0,.007],[.877*u,.877*v,.013,.079],[1.047*u,1.047*v,0,0]],gold,gilt);
    jewel(.877*u,.877*v,.094,.034,.045,fire);
   }else rib([[.78*u,.78*v,0,.024],[.922*u,.922*v,0,0]],flare);
  }
 });
 piece('shard',({jewel})=>jewel(0,0,0,.066,.202,gilt));
 const material=new T.ShaderMaterial({
  side:T.DoubleSide,uniforms:{rage:{value:0},pulse:{value:0}},
  vertexShader:`
   attribute vec3 paint,awakened;
   attribute float heat;
   uniform float rage;
   varying vec3 n,pigment;
   varying float hot;
   void main(){
    n=normalMatrix*normal;
    pigment=mix(paint,awakened,rage);
    hot=heat;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 n,pigment;
   varying float hot;
   uniform float pulse,rage;
   void main(){
    vec3 N=n*inversesqrt(max(dot(n,n),.000001));
    if(N.z<0.) N=-N;
    float sun=dot(N,normalize(vec3(-.46,.77,.54)));
    float gloss=smoothstep(.908,.975,dot(N,normalize(vec3(-.2,.45,.87))));
    vec3 edge=mix(vec3(.5,.52,1.),vec3(1.,.16,.045),rage);
    vec3 shade=pigment*(.65+.47*smoothstep(.09,.18,sun));
    shade+=edge*(.34*pow(1.-clamp(N.z,0.,1.),3.)+.21*gloss+pulse*.085);
    gl_FragColor=vec4(mix(shade,pigment*(1.15+pulse*.51),hot),1.);
   }`
 });
 // The eye flare follows the head joint, including recoil and the bow before the reveal.
 const radiance=new T.ShaderMaterial({
  uniforms:material.uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  vertexShader:`varying vec2 v;
   void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 v;uniform float rage,pulse;
   void main(){
    float core=exp(-5.*dot(v,v));
    float streak=exp(-abs(v.y)*26.-abs(v.x)*3.);
    gl_FragColor=vec4(1.,.145,.038,rage*(core*.68+streak)*(.83+.51*pulse));
   }`
 });
 const assets={gear,material,radiance,plane:new T.PlaneGeometry(1,1)};
 cache.set(T,assets);return assets;
}

export function createSovereign(T){
 const {gear,material,radiance,plane}=equipment(T);
 const group=new T.Group();
 group.name='玄煞妖王';
 function mount(parent,name,x=0,y=0,z=0){
  const node=name?new T.Mesh(gear[name],material):new T.Group();
  node.position.set(x,y,z);parent.add(node);return node;
 }
 const body=mount(group,'body'),head=mount(body,'helm',0,.498,.084);
 const chin=mount(head,'chin'),core=mount(body,'heart',0,.029,.439);
 const wheel=mount(body,'wheel',0,.175,-.392);
 const sides=[-1,1].map(sign=>{
  const half=mount(body),face=mount(head);
  half.scale.x=face.scale.x=sign;
  const shoulder=mount(half,'shoulder',.393,.211,.056);
  const elbow=mount(shoulder,'claw',.126,-.091,.174);
  const glare=new T.Mesh(plane,radiance);
  glare.position.set(.119,.046,.334);glare.scale.set(.76,.205,1);
  glare.rotation.z=.112;face.add(glare);
  return {sign,shoulder,elbow,mask:mount(face,'mask'),horn:mount(face,'antler',.155,.117,-.014),
   mantle:mount(half,'mantle',.19,-.055,-.19),
   skirt:mount(half,'skirt',.09,-.33,.104),
   wings:[0,1,2].map(i=>mount(half,'pinion',.228,.221-i*.136,-.231-i*.106))};
 });
 const shards=Array.from({length:24},()=>mount(group,'shard'));
 function update(time,dt,boss){
  const p=transformation(boss);
  // Wind up, shatter the ivory mask, fan the wings and thrust forward.
  const coil=ramp(0,.26,p)*(1-ramp(.30,.48,p));
  const tear=ramp(.305,.61,p);
  const open=ramp(.32,.74,p);
  const surge=ramp(.57,.77,p)*(1-ramp(.805,1,p));
  const burst=Math.sin(PI*ramp(.27,.51,p));
  const stunned=boss?.stage==='stun',casting=boss?.stage==='cast';
  const charge=casting&&boss.skill!=='nova'?1-boss.remaining/boss.duration:0;
  const aim=casting&&boss.skill==='swords'?(boss.index?1:ramp(0,.5,charge)):0;
  const orb=casting&&boss.skill==='eclipse'?ramp(0,.44,charge):0;
  const breath=Math.sin(time*2.25);
  material.uniforms.rage.value=ramp(.23,.52,p);
  material.uniforms.pulse.value=burst*3+surge+charge*.63;
  body.position.y=.028*breath-.102*coil+.053*burst-(stunned?.127:0);
  body.rotation.x=stunned?.41:.38*coil-.22*burst+.116*surge;
  head.rotation.x=coil*.43-burst*.32+.1*open;
  head.rotation.y=.085*Math.sin(time*1.7)*(1-coil);
  chin.position.y=-.049*open-.081*surge;
  wheel.rotation.z+=dt*(.32+.28*open+2.76*coil+4.95*burst+charge*.92);
  wheel.scale.setScalar(.9-.24*coil+.235*open+.16*burst);
  core.scale.setScalar(1+.26*open+.065*Math.sin(time*6)+.59*burst+charge*.18);
  for(const {sign,shoulder,elbow,mask,horn,mantle,skirt,wings} of sides){
   mask.visible=tear<1;
   mask.position.set(.742*tear,-.34*tear+.21*Math.sin(tear*PI),.55*tear);
   mask.rotation.set(tear,3.9*tear,-1.8*tear);
   mask.scale.setScalar(1-ramp(.64,1,tear));
   horn.rotation.z=-.38*open+.23*coil;
   horn.scale.set(1+open*.41,1+.16*open,1);
   shoulder.position.x=.393+.102*open;
   shoulder.rotation.z=.036*breath+.156*open+.24*surge-.25*coil;
   const lead=boss?.index%2 ? -1 : 1;
   const swipe=aim&&sign===lead?ramp(0,.28,.28-boss.remaining):0;
   const reach=(sign<0?orb:0)+aim*(sign===lead ? .74 : .28)-.67*swipe;
   elbow.position.z=.174+.41*swipe;
   elbow.rotation.z=.16*open-.93*coil+.96*burst+.39*surge+.073*breath+reach*1.02;
   elbow.rotation.x=-.51*surge-.28*open+.17*coil-reach*.65;
   elbow.scale.setScalar(1+.22*open);
   mantle.rotation.z=.115*Math.sin(time*2.6+sign)+.48*open+.29*surge;
   skirt.rotation.z=.127+.062*breath+open*.158;
   for(let i=0;i<wings.length;i++){
    const wing=wings[i];
    const fan=ramp(.28+.065*i,.56+.075*i,p);
    const swoop=Math.sin(time*2.7-i*.68);
    wing.scale.set(.58+fan*(.54-i*.088),.76+.37*fan,1);
    wing.rotation.y=.52-.49*fan+.54*coil+.15*swoop-.23*surge;
    wing.rotation.z=-.29-.345*i+(.059+fan*.043)*swoop+fan*(.484-.02*i)-.45*coil+.07*aim-(stunned?.31:0);
   }
  }
  for(let i=0;i<shards.length;i++){
   const shard=shards[i],q=ramp(.31+(i%5)*.01,.72+(i%4)*.046,p);
   shard.visible=q>0&&q<1;
   if(!shard.visible)continue;
   const a=i*2.4+.32*q,r=.12+q*(1.18+(i%7)*.27);
   shard.position.set(r*Math.cos(a),.54+r*Math.sin(a)-q*q*.87,.3+q*(i%4));
   shard.rotation.set(q*6,i+q*8,a-1.57+q*3);
   shard.scale.setScalar((1-q)*(.39+(i%4)*.19));
  }
 }
 update(0,0,null);
 return {group,update};
}

