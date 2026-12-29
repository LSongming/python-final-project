// Render-only. Timing, hits and counters all come from the combat snapshot.
const tau = Math.PI * 2;
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x*x*(3-2*x);
const colors = {swords:'#7546ff', eclipse:'#ff6024', nova:'#dd1f94'};
// Offset the orb from the demon's raised claw in viewport-height units.
const orbOffset = .315;

// A double-edged blade, faceted fuller, winged guard and pommel, in one draw.
function swordGeometry(T){
 const points=[], colors=[];
 function facet(a,b,c,hex) {
  const color=new T.Color(hex);
  for(const p of [a,b,c]){
   points.push(...p);
   colors.push(color.r,color.g,color.b);
  }
 }
 function gem(x,y,rx,ry,rz,base,light){
  const rim=[[x-rx,y,0],[x,y+ry,0],[x+rx,y,0],[x,y-ry,0]];
  for(let i=0;i<4;i++)for(const sign of [-1,1])
   facet(rim[i],rim[(i+1)%4],[x,y,sign*rz],i===0||i===3?light:base);
 }
 const tip=[0,-1.12,0];
 for(const s of [-1,1]){
  const edge=[s*.138,.35,0], inner=[s*.1,.355,.033];
  for(const f of [-1,1]){
   const ridge=[0,.31,.086*f], lower=[0,-.75,.05*f];
   inner[2]=.033*f;
   facet(tip,edge,inner,0xf3e3ff);
   facet(tip,inner,lower,0x9d50ff);
   facet(ridge,inner,lower,s===1?0x4611bd:0x9352ff);
   facet([s*.022,.27,.096*f],ridge,[0,-.86,.055*f],0xfff8ff);
   const spur=[s*.31,.22,0], jewel=[0,.37,.114*f];
   facet(jewel,spur,[s*.14,.45,0],0xffc461);
   facet(jewel,spur,[s*.1,.29,.01*f],0x8b471c);
  }
 }
 gem(0,.55,.043,.24,.044,0x472763,0xffda99);
 gem(0,.77,.082,.11,.08,0x762fc0,0xffdca1);
 gem(0,.35,.105,.15,.138,0x6720ca,0xa4faff);
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 return geometry;
}

// Single rotating gilded seal with diamonds, split arc segments and radial ticks.
function sealGeometry(T){
 const vertices=[];
 function point(a,r) {return [r*Math.cos(a),r*Math.sin(a),0]}
 function quad(a,b,c,d){vertices.push(...a,...b,...c,...c,...d,...a)}
 for(let i=0;i<144;i++){
  const a=tau*i/144, b=tau*(i+1)/144;
  quad(point(a,.99),point(b,.99),point(b,1),point(a,1));
  if(i%12<9)quad(point(a,.90),point(b,.90),point(b,.913),point(a,.913));
  if(i%12===0){
   quad(point(a,.82),point(a+.043,.96),point(a,1.09),point(a-.043,.96));
  }else if(i%2===0){
   quad(point(a,.93),point(a+.009,.93),point(a+.009,.979),point(a,.979));
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 return geometry;
}

function darkSun(T){
 return new T.Mesh(new T.SphereGeometry(1,48,30),new T.ShaderMaterial({
  uniforms:{time:{value:0}},
  vertexShader:`
    varying vec3 n;
    void main() {
      n=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec3 n;
    uniform float time;
    void main() {
      vec3 p=normalize(n);
      float a=atan(p.y,p.x);
      float flame=sin(a*8.-time*2.+p.z*12.)+sin(a*19.+time*4.-p.z*22.);
      float edge=p.z+.037*flame;
      vec3 col=mix(vec3(.055,.012,.114),vec3(.57,.064,.17),exp(-2.8*edge));
      col+=vec3(.68,.28,.05)*(1.-smoothstep(.28,.46,edge));
      col+=vec3(.6,.72,.46)*(1.-smoothstep(.13,.27,edge));
      gl_FragColor=vec4(col,1.);
    }`
 }));
}

export function createBossFX(T,scene,camera){
 // Reuse the same small mesh pool across waves and retries. All transforms
 // are in camera space so the tells stay aligned while the camera shakes.
 const root=new T.Group();
 root.visible=false;
 scene.add(root);
 const blade=swordGeometry(T);
 const steel=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const swords=Array.from({length:5},()=>new T.Mesh(blade,steel));
 const seal=sealGeometry(T);
 const rings=[0xffcb70,0xff6377,0xe1baff].map(color=>
  new T.Mesh(seal,new T.MeshBasicMaterial({color,side:T.DoubleSide})));
 const sun=darkSun(T);
 root.add(...swords,...rings,sun);
 let boss=null, time=0, elapsed=0, charge=0, flight=0;
 const hits=[];
 function update(battle){
  boss=battle.boss;
  elapsed=0;
  if(battle.phase!=='fight'){
   hits.length=0;
   boss=null;
   return;
  }
  for(const [kind,skill,x,y,damage,index] of battle.events){
   if(kind!=='boss_hit'&&kind!=='boss_break')continue;
   const broken=kind==='boss_break';
   hits.push({skill,x,y,index,broken,color:broken?'#ffd445':damage?colors[skill]:'#33eadf',
              age:0,duration:broken?.65:skill==='swords'?.33:.71});
  }
 }
 function position(t,dt){
  time=t;
  for(let i=hits.length-1;i>=0;i--){
   hits[i].age+=dt;
   if(hits[i].age>=hits[i].duration)hits.splice(i,1);
  }
  root.visible=boss?.stage==='cast';
  if(!root.visible)return;
  const {skill,x,y,z,index,count,duration,remaining}=boss;
  elapsed=Math.min(.06,elapsed+dt);
  const left=Math.max(0,remaining-elapsed);
  charge=clamp(1-left/duration);
  const zoom=2*Math.tan(camera.fov*Math.PI/360);
  function place(mesh,u,v,depth,size){
   const h=zoom*depth;
   mesh.visible=true;
   mesh.position.set((u-.5)*camera.aspect*h,(.5-v)*h,-depth);
   mesh.scale.setScalar(h*size);
  }
  root.position.copy(camera.position);
  root.quaternion.copy(camera.quaternion);
  for(const m of root.children)m.visible=false;
  const far=Math.max(7,z)+1.6;
  if(skill==='swords'){
   // The first blade shares the long windup. Later blades use a short
   // overlapping release, travelling a curved path down to the camera.
   const open=index?1:ease(clamp(charge*3));
   for(let i=index;i<count;i++){
    const s=swords[i], lane=(i%2?-1:1)*Math.ceil(i/2);
    const fly=i===index?ease(clamp(1-left/.29)):0;
    const arc=Math.sin(Math.PI*fly);
    const dx=lane*((boss.rage?.24:.22)*open+.026*arc);
    const dy=Math.min(.222,y-.216)-.059*lane*lane+.009*Math.sin(t*4+i);
    const u=x+dx/Math.max(1.2,camera.aspect);
    // The awakened wings sit well in front of the seal. Launch the swords
    // from a shallower plane so all five blades remain readable.
    const launch=4.6;
    place(s,u+(.5-u)*fly,y-dy*open+(.54-y+dy*open)*fly-.05*arc,
          launch-(launch-.76)*fly,(lane?.112:.076)*open*(1+1.45*fly));
    s.rotation.set(-.36-1.11*fly,.65*Math.sin(t*2+i),-lane*.43*(1-fly)+fly*.33);
   }
   place(rings[2],x,y,far+.35,.202*open);
   rings[2].rotation.set(.2,.03,t*.65);
  }else if(skill==='eclipse'){
   flight=ease(clamp(1-left/.32));
   const size=(.042+.133*ease(charge))*(1+1.75*flight);
   const u=x+(.5-x)*flight-orbOffset*(1-flight)/camera.aspect;
   const v=y-(1-flight)*.075+(.5-y)*flight;
   const depth=far-(far-1.24)*flight;
   place(sun,u,v,depth,size);
   sun.material.uniforms.time.value=t;
   place(rings[0],u,v,depth,size*1.18);
   rings[0].rotation.set(.18,.14,-t*1.22);
   place(rings[1],u,v,depth,size*1.43);
   rings[1].rotation.set(1.11,.58,t*1.6);
  }else if(skill==='nova'){
   const size=.14+.12*ease(charge);
   place(rings[1],x,y,far,size);
   rings[1].rotation.set(.09,.24,t*1.65);
   place(rings[2],x,y+.14,far-1.3,size*1.45);
   rings[2].rotation.set(1.34,.14,-t*2.1);
  }
 }
 // Canvas coordinates below are fractions of the viewport height.
 function stroke(ctx,color,width){
  ctx.strokeStyle=color+'3f';ctx.lineWidth=width*6;ctx.stroke();
  ctx.strokeStyle=color;ctx.lineWidth=width*2.6;ctx.stroke();
  ctx.strokeStyle='#fff5fa';ctx.lineWidth=width;ctx.stroke();
 }
 function thunder(ctx,x,y,u,v,seed,color){
  ctx.beginPath();ctx.moveTo(x,y);
  const span=Math.hypot(u-x,v-y);
  for(let i=1;i<17;i++){
   const p=i/17,a=i*73.7+seed+Math.floor(time*11);
   const jitter=(Math.sin(a)+.45*Math.cos(a*2.61))*.053*span;
   const px=x+(u-x)*p+jitter, py=y+(v-y)*p+.55*jitter;
   ctx.lineTo(px,py);
   if(i%6===0){
    ctx.lineTo(px+jitter*2,py+.04);ctx.lineTo(px+jitter*3,py+.05);
    ctx.moveTo(px,py);
   }
  }
  ctx.lineTo(u,v);stroke(ctx,color,.0026);
 }
 function draw(ctx,w,h){
  if(!root.visible&&!hits.length)return;
  const aspect=w/h;
  ctx.save();
  ctx.scale(h,h);
  ctx.lineCap='round';
  ctx.lineJoin='round';
  if(root.visible){
   const {skill}=boss,x=boss.x*aspect,y=boss.y, color=colors[skill];
   const vignette=ctx.createRadialGradient(x,y,.085,x,y,.80);
   vignette.addColorStop(0,'#10043300');
   vignette.addColorStop(.35,skill==='eclipse'?'#47031899':'#21065093');
   vignette.addColorStop(1,'#130a27f5');
   ctx.globalAlpha=.42+.52*charge;
   ctx.fillStyle=vignette;ctx.fillRect(0,0,aspect,1);
   if(skill==='swords'){
    const blade=swords[boss.index];
    const h3=blade.scale.x;
    const unit=-2*blade.position.z*Math.tan(camera.fov*Math.PI/360);
    const sx=aspect*.5+blade.position.x/unit,sy=.5-blade.position.y/unit;
    const aura=ctx.createRadialGradient(sx,sy,0,sx,sy,.91*h3/unit+.001);
    aura.addColorStop(0,'#c89dff88');aura.addColorStop(.38,'#9424ff48');aura.addColorStop(1,'#5300ff00');
    ctx.fillStyle=aura;ctx.fillRect(sx-.3,sy-.3,.6,.6);
    if(charge>.32)thunder(ctx,sx-.047,sy-.08,sx+.018,sy+.06,3,color);
    for(let i=boss.index+1;i<boss.count;i++){
     // Connect each wing to its nearest inner blade, never across the face.
     const inner=Math.max(0,i-2);
     if(inner<boss.index)continue;
     const a=swords[inner].position,b=swords[i].position;
     const k=2*Math.tan(camera.fov*Math.PI/360);
     thunder(ctx,aspect*.5-a.x/(a.z*k),.5+a.y/(a.z*k),
             aspect*.5-b.x/(b.z*k),.5+b.y/(b.z*k),13*i,'#853bff');
    }
   }else if(skill==='nova'){
    const wave=clamp((charge-.33)/.39);
    if(wave>0&&wave<1){
     ctx.save();ctx.translate(x,y-.055);ctx.rotate(-.113);
     ctx.globalAlpha=Math.pow(1-wave,1.5);
     const size=.05+.83*(1-(1-wave)**2);
     ctx.beginPath();ctx.ellipse(0,0,size,size*.41,0,0,tau);
     stroke(ctx,'#ff672d',.009);
     ctx.beginPath();
     for(let j=0;j<64;j++){
      const a=j*2.4, d=size*(.76+.24*Math.sin(j*47));
      ctx.moveTo(Math.cos(a)*d,Math.sin(a)*d*.62);
      ctx.lineTo(Math.cos(a)*(d+.084),Math.sin(a)*(d+.084)*.62);
     }
     stroke(ctx,'#ff9249',.0016);ctx.restore();
    }
    // Ionised columns climb from the foreshortened floor seal.
    const radius=(.14+.12*ease(charge))*1.45;
    for(let i=0;i<12;i++){
     const a=tau*i/12-time*1.8;
     const px=x+radius*Math.cos(a),py=y+.14+.058*Math.sin(a);
     const length=(.16+.26*charge)*(.78+.22*Math.sin(i*3+time*9));
     const plume=ctx.createLinearGradient(px,py,px,py-length);
     plume.addColorStop(0,'#ffc0b7');plume.addColorStop(.12,'#ff218b99');plume.addColorStop(1,'#ff0d6200');
     ctx.fillStyle=plume;ctx.beginPath();ctx.moveTo(px-.026,py);
     ctx.lineTo(px,py-length);ctx.lineTo(px+.026,py);ctx.fill();
    }
    for(const s of [-1,1]){
     const dx=s*(.21+.1*(1-charge));
     thunder(ctx,x+dx*1.55,-.07,x+dx,y+.145,8*s,color);
     if(charge>.32)thunder(ctx,x+dx*.6,.04,x+dx*.62,y-.065,13*s,'#8541ff');
    }
   }else if(skill==='eclipse'){
    const u=x+(aspect*.5-x)*flight-orbOffset*(1-flight),v=y-(1-flight)*.075+(.5-y)*flight;
    const r=(.042+.133*ease(charge))*(1+1.75*flight);
    const halo=ctx.createRadialGradient(u,v,r*.86,u,v,r*1.65);
    halo.addColorStop(0,'#ff420000');halo.addColorStop(.18,'#ff7100ac');halo.addColorStop(1,'#ff300000');
    ctx.fillStyle=halo;ctx.fillRect(0,0,aspect,1);
    ctx.translate(u,v);ctx.beginPath();
    for(let i=0;i<40;i++){
     const a=i*2.4-time*1.6, d=r*(1+((i*.13+time*.42)%1)*.55);
     ctx.moveTo(d*Math.cos(a),d*Math.sin(a));
     ctx.lineTo((d+.021)*Math.cos(a-.08),(d+.021)*Math.sin(a-.08));
    }
    stroke(ctx,'#ff8d20',.0016);
    if(boss.breakable){
     ctx.beginPath();
     for(let i=0;i<4;i++){
      const a=i*tau/4;
      ctx.moveTo(.09*r*Math.cos(a),.09*r*Math.sin(a));
      ctx.lineTo(.52*r*Math.cos(a+.29),.52*r*Math.sin(a+.29));
      ctx.lineTo(.84*r*Math.cos(a),.84*r*Math.sin(a));
     }
     stroke(ctx,'#ff833d',.0028);
    }
    ctx.translate(-u,-v);
   }
  }
  for(const hit of hits){
   const {color,skill,broken}=hit;
   const p=clamp(hit.age/hit.duration),r=.06+.62*(1-(1-p)**2);
   ctx.save();ctx.globalAlpha=(1-p)**1.5;
   ctx.translate(broken?hit.x*aspect:aspect*.5,broken?hit.y:.52);
   if(skill==='nova'&&!broken){
    for(const s of [-1,1])thunder(ctx,s*.65,-.57,s*.14,.21,s*11,color);
   }
   if(skill==='swords'&&!broken){
    ctx.rotate(hit.index%2?.87:-.87);
    ctx.beginPath();ctx.ellipse(0,0,.014,.57,0,0,tau);
    ctx.fillStyle='#f5ebff';ctx.fill();stroke(ctx,color,.006);
   }
   ctx.beginPath();ctx.arc(0,0,r,0,tau);stroke(ctx,color,.005);
   ctx.beginPath();
   for(let i=0;i<36;i++){
    const a=i*2.4,d=(.09+r)*(.5+.5*Math.cos(i*2));
    ctx.moveTo((d+.043)*Math.cos(a),(d+.043)*Math.sin(a));
    ctx.lineTo((d+.12)*Math.cos(a),(d+.12)*Math.sin(a));
   }
   stroke(ctx,color,.0023);
   ctx.restore();
  }
  ctx.restore();
 }
 return {update,position,draw};
}
