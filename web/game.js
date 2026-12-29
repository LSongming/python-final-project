import {preview,showPreview} from './preview.js';
import {createCombat} from './combat.js';
import * as T from './three.module.min.js';
import {createHand} from './hands.js';
import {createValley} from './world.js';
import {createBossFX} from './boss_fx.js';

const $=s=>document.querySelector(s);
let timer;
function toast(text,ms=1200){
 clearTimeout(timer);$('#toast').textContent=text;$('#toast').style.opacity=1;
 timer=setTimeout(()=>$('#toast').style.opacity=0,ms);
}
window.addEventListener('error',e=>toast(e.message,30000));
window.addEventListener('unhandledrejection',e=>toast(String(e.reason),30000));
const renderer=new T.WebGLRenderer({canvas:$('#view'),antialias:true,alpha:false});
const scene=new T.Scene(), camera=new T.PerspectiveCamera(51,1,.08,240);
const ctx=$('#fx').getContext('2d');
let w,h;
function resize(){
 w=innerWidth;h=innerHeight;renderer.setSize(w,h);camera.aspect=w/h;
 camera.fov=Math.max(51,2*Math.atan(.75/camera.aspect)*180/Math.PI);
 camera.updateProjectionMatrix();ctx.canvas.width=w;ctx.canvas.height=h;
}
resize();window.onresize=resize;
scene.add(new T.HemisphereLight(0xfff7df,0x99b4ba,1.8));
const sun=new T.DirectionalLight(0xffedc7,2.4);sun.position.set(-4,8,3);scene.add(sun);
const valley=await createValley(scene);
const bossFX=createBossFX(T,scene,camera);
const hands={};
for(const side of ['Left','Right']){
 const sign=side==='Right'?1:-1;
 const hand=createHand(T,side);
 // Attach a dedicated 3D conjured fireball hovering above the palm when snapped into hand
 const heldFb=new T.Group();
 const hCore=new T.Mesh(new T.SphereGeometry(.34,24,18),new T.MeshBasicMaterial({color:0xfff6c2}));
 const hShell=new T.Mesh(new T.IcosahedronGeometry(.49,2),new T.MeshBasicMaterial({color:0xff5a18,transparent:true,opacity:.64,depthWrite:false}));
 const hRing=new T.Mesh(new T.TorusGeometry(.52,.05,8,20),new T.MeshBasicMaterial({color:0xffc440,transparent:true,opacity:.85,blending:T.AdditiveBlending,depthWrite:false}));
 hRing.rotation.x=Math.PI*.42;
 const hLight=new T.PointLight(0xff7a22,.075,1.2,1.6);
 heldFb.add(hCore,hShell,hRing,hLight);
 heldFb.position.set(-sign*.37,1.55,.14);
 heldFb.visible=false;
 hand.group.add(heldFb);
 hands[side]={...hand,heldFb,hShell,hRing,sign,x:.5+sign*.24,y:.71,curl:0,charge:0,fireballHeld:false,fireballCharge:0,swing:1,heavySwing:1,throwAnim:1};
 scene.add(hand.group);
}
const effects=[];
let enabled=false, tracking=[], snapArmed=false, holding=false, pose="idle";
let mouse={x:.5,y:.55,down:false,next:0,side:"Right",active:false};
let shake=0,t=0,muted=false,audio;
function unlock(){
 if(!audio)audio=new AudioContext();
 if(audio.state==='suspended')audio.resume();
}
function sound(power,reverse=false){
 if(!audio||muted)return;
 const now=audio.currentTime;
 for(const n of [1,2,4]){
  const o=audio.createOscillator(),g=audio.createGain();
  o.frequency.setValueAtTime(reverse?60*n:210*n,now);
  o.frequency.exponentialRampToValueAtTime(reverse?345*n:32*n,now+.42);
  g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime((.09+.11*power)/n,now+.024);
  g.gain.exponentialRampToValueAtTime(.0001,now+.7);
  o.connect(g).connect(audio.destination);o.start();o.stop(now+.8);
 }
}
function snapIgniteSound(){
 if(!audio||muted)return;
 const now=audio.currentTime;
 // Crisp high finger-snap click + rising flame whoosh
 const click=audio.createOscillator(),cg=audio.createGain();
 click.type='square';
 click.frequency.setValueAtTime(1450,now);
 click.frequency.exponentialRampToValueAtTime(360,now+.045);
 cg.gain.setValueAtTime(.18,now);
 cg.gain.exponentialRampToValueAtTime(.0001,now+.05);
 click.connect(cg).connect(audio.destination);click.start();click.stop(now+.06);

 const whoosh=audio.createOscillator(),wg=audio.createGain();
 whoosh.type='sawtooth';
 whoosh.frequency.setValueAtTime(110,now+.02);
 whoosh.frequency.exponentialRampToValueAtTime(420,now+.26);
 wg.gain.setValueAtTime(.0001,now+.02);
 wg.gain.exponentialRampToValueAtTime(.10,now+.09);
 wg.gain.exponentialRampToValueAtTime(.0001,now+.32);
 whoosh.connect(wg).connect(audio.destination);whoosh.start(now+.02);whoosh.stop(now+.34);
}
function onConjure(side,x,y){
 toast('火球已成 · 右手轻推即可投出',1100);
 effects.push({kind:'conjure',side,x,y,age:0});
 shake=Math.max(shake,.014);
 snapIgniteSound();
}
function explodeSound(power){
 if(!audio||muted)return;
 const now=audio.currentTime;
 // Deep fiery boom + crackle burst
 const o=audio.createOscillator(),g=audio.createGain();
 o.type='triangle';
 o.frequency.setValueAtTime(145+power*45,now);
 o.frequency.exponentialRampToValueAtTime(26,now+.55);
 g.gain.setValueAtTime(.0001,now);
 g.gain.exponentialRampToValueAtTime(.22+.12*power,now+.02);
 g.gain.exponentialRampToValueAtTime(.0001,now+.62);
 o.connect(g).connect(audio.destination);o.start();o.stop(now+.66);
}
function bossCue([event,skill,,,damage]){
 const sword=skill==='swords',nova=skill==='nova';
 if(event==='boss_hit'){
  shake=Math.max(shake,damage?(sword?.029:.058):.015);
  if(!sword)explodeSound(nova?1:.75);
 }
 if(!audio||muted)return;
 function sweep(type,from,to,seconds,level){
  const now=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
  osc.type=type;
  osc.frequency.setValueAtTime(from,now);
  osc.frequency.exponentialRampToValueAtTime(to,now+seconds);
  gain.gain.setValueAtTime(.0001,now);
  gain.gain.exponentialRampToValueAtTime(level,now+seconds*.26);
  gain.gain.exponentialRampToValueAtTime(.0001,now+seconds);
  osc.connect(gain).connect(audio.destination);osc.start();osc.stop(now+seconds);
 }
 if(event==='boss_start'){
  sweep('triangle',sword?124:39,nova?255:sword?720:101,1.84,.12);
  sweep('sawtooth',sword?620:90,nova?880:45,1.32,.023);
 }else if(event==='boss_break'){
  sweep('sine',1470,160,.32,.11);
  sweep('triangle',280,940,.45,.12);
 }else if(event==='boss_hit'&&sword){
  sweep('triangle',960,65,.21,.13);
 }
}
function cast(kind,side,x,y,power,strikes=[]){
 const rage=combat.frenzy>0;
 if(kind==='wave'||kind==='cannon'){
  if(kind==='wave'){
   toast('裂 空 波',510);
   hands.Left.throwAnim=hands.Right.throwAnim=0;
   shake=.027;
  }else{hands.Left.throwAnim=0;shake=.008}
  effects.push({kind,x,y,age:0});
  sound(kind==='wave'?1:.45);
  return;
 }
 if(kind==='fireball'){
  hands[side].throwAnim=0;
  hands[side].swing=1;hands[side].heavySwing=1;
  shake=Math.max(shake,.014);
  sound(.52,true);
  return;
 }
 if(kind==='claw'){
  hands[side].swing=0;
  hands[side].heavySwing=1;
 }else{
  for(const hand of Object.values(hands)){hand.heavySwing=0;hand.swing=1}
  if(kind==='ultimate'){
   x=y=.5;
   toast(rage?'九霄天雷 · 狂暴':'九 霄 天 雷',900);
   explodeSound(1);
  }
 }
 effects.push({kind,x,y,side,rage,strikes,age:0});
 shake=kind==='claw'?.009:.037;
 sound(kind==='claw'?.35:power);
}
function onExplode(_id,x,y,radius,power){
 const rage=combat.frenzy>0;
 effects.push({kind:'explode',x,y,radius,power,rage,age:0});
 shake=Math.max(shake,.028+.024*power);
 explodeSound(power);
}
const combat=createCombat(scene,camera,toast,cast,loss=>{
 if(loss){
  shake=.048;effects.push({kind:'hurt',side:'Right',x:.5,y:.48,age:0});
 }
 sound(.42,!loss);
},onExplode,onConjure);
const fire=combat.push;
function cameraUI(status){
 document.body.classList.toggle('tracking',enabled);
 if(!enabled){document.body.dataset.pose='idle';document.body.classList.remove('armed')}
 $('#camera').classList.toggle('on',enabled);
 $('#camera').textContent=replay?(enabled?'关闭回放':'手势回放'):(enabled?'关闭摄像头':'开启摄像头');
 $('#status').textContent=status;
 $('#hint').textContent=enabled?'双掌竖立护盾 · 仅左掌竖立连射 · 双手横挥攻击波 · 竖掌后下挥天雷 · 右手响指后前推':
 '左键连抓 · 右键重击(破招) · E/中键投范围火球 · F 瞬盾 · 空格 雷煞狂暴';
}
let switching=false, calibration=0, replay=false;
async function request(path,body){
 const res=await fetch(path,{method:'POST',body});
 if(!res.ok)throw Error('本地战斗服务未连接');
 return res.json();
}
async function toggle(){
 if(switching)return;
 switching=true;
 try{
  enabled=!enabled;tracking=[];holding=snapArmed=false;pose="idle";showPreview(enabled);cameraUI(enabled?(replay?'加载回放':'正在连接摄像头'):'鼠标操控');
  await request(enabled?'on':'off');
 }finally{switching=false;}
}
async function tick(){
 // Combat advances only on tick requests. Reading the guide must not cost HP.
 if(!guideModal.hidden||!recordsModal.hidden){setTimeout(tick,50);return}
 try{
  const version=calibration;
  const data=await request('tick',JSON.stringify(combat.pending.splice(0,20)));
  if(data.battle.phase==='lost'||data.battle.phase==='won')mouse.down=false;
  if(data.battle.phase==='ready'){effects.length=0;shake=0}
  if(replay!==!!data.replay){
   replay=!!data.replay;
   cameraUI(enabled?'正在连接':'鼠标操控');
  }
  combat.update(data.battle,replay);
  bossFX.update(data.battle);
  for(const event of data.battle.events)if(event[0].startsWith('boss_'))bossCue(event);
  if(enabled&&!switching&&version===calibration){
   if(data.status==='error'){
    toast('摄像头不可用，请检查连接和权限',2300);await toggle();
   }else if(data.status==='on'){
    tracking=data.hands;snapArmed=data.snapArmed;holding=data.holding;pose=data.pose;
    document.body.dataset.pose=pose;
    document.body.classList.toggle('armed',data.lightningReady);
    const label={lightning:'九霄天雷',held:'右手轻推即可投出',snap:'快速弹开中指',guard:'双掌护盾',cannon:data.poseProgress>=.999?'掌心炮 · 连射中':'左掌启动中',wave:'攻击波',throw:'火球出手'};
    $('#guidance').textContent=data.lightningReady?'天雷就绪 · 双手同时下挥':label[pose]||'举手施法';
    $('#guidance').style.setProperty('--fill',Math.round(data.poseProgress*100)+'%');
    preview(data);
    cameraUI(!data.light?'光线不足':tracking.length?'已识别 '+tracking.length+' 只手':'请举手入镜');
   }
  }
  setTimeout(tick,31);
 }catch(e){console.error(e);toast(e.message,2400);setTimeout(tick,900)}
}
$('#camera').onclick=toggle;
$('#swap').onclick=async()=>{
 if(!enabled||switching)return;
 switching=true;tracking=[];calibration++;
 try{
  await request('swap');
  toast('左右手已互换',800);
 }finally{calibration++;switching=false;}
};
$('#mute').onclick=()=>{muted=!muted;$('#mute').textContent=muted?'音效关':'音效开'};
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
const guideModal=$('#guideModal'), recordsModal=$('#recordsModal');
function closeModals(){guideModal.hidden=true;recordsModal.hidden=true;}
function renderRecords(rows){
 const host=$('#recordsBody');
 host.textContent='';
 if(!rows||!rows.length){
  const p=document.createElement('p');p.className='rankEmpty';
  p.textContent='暂无对局记录，通关或战败后将自动写入本地 SQLite 数据库。';
  host.appendChild(p);return;
 }
 const table=document.createElement('table');table.className='rankTable';
 const thead=document.createElement('thead');const hr=document.createElement('tr');
 for(const h of ['排名','身份','结果','综合评分','耗时','最高连击','波次','记录时间']){
  const th=document.createElement('th');th.textContent=h;hr.appendChild(th);
 }
 thead.appendChild(hr);table.appendChild(thead);
 const tbody=document.createElement('tbody');
 rows.forEach((r,idx)=>{
  const tr=document.createElement('tr');
  const cells=[
   '#'+(idx+1),
   r.playerName||'守山弟子',
   r.bossDefeated?'山河无恙':'山门失守',
   String(r.score),
   (Number(r.durationSec)||0).toFixed(1)+'s',
   String(r.maxCombo),
   '第 '+r.waveReached+' 劫',
   r.createdAt||'-'
  ];
  cells.forEach((txt,ci)=>{
   const td=document.createElement('td');td.textContent=txt;
   if(ci===2)td.className=r.bossDefeated?'tagWin':'tagLoss';
   tr.appendChild(td);
  });
  tbody.appendChild(tr);
 });
 table.appendChild(tbody);host.appendChild(table);
}
async function openRecords(){
 guideModal.hidden=true;recordsModal.hidden=false;mouse.down=false;
 const note=$('#recordsNote');
 note.textContent='';
 $('#recordsBody').textContent='正在读取本地战绩...';
 try{
  const data=await request('records');
  note.classList.toggle('warning',!!data.error);
  note.textContent=data.error||(replay?'演示对局 · 仅显示本次启动期间的战绩':
   data.fallback?'当前战绩保存在 %LOCALAPPDATA%\\XuanFu 用户目录中':'按综合评分排列，显示本机前八名');
  if(data.error&&!data.records.length)$('#recordsBody').textContent='';
  else renderRecords(data.records);
 }catch(_){
  $('#recordsBody').textContent='战绩读取失败，请确认本地战斗服务已运行。';
 }
}
function toggleGuide(){recordsModal.hidden=true;guideModal.hidden=!guideModal.hidden;mouse.down=false;}
$('#guide').onclick=$('#resultGuide').onclick=toggleGuide;
$('#records').onclick=openRecords;
$('#resultRecords').onclick=openRecords;
for(const el of [guideModal,recordsModal]){
 el.addEventListener('click',e=>{if(e.target===el||e.target.hasAttribute('data-close'))closeModals();});
}
window.addEventListener('pointerdown',unlock);
const canvas=$('#view');
canvas.oncontextmenu=e=>e.preventDefault();
function point(e){
 mouse.x=T.MathUtils.clamp(e.clientX/w,0,1);mouse.y=T.MathUtils.clamp(e.clientY/h,0,1);mouse.active=true;
}
canvas.onpointermove=point;
function claw(){
 fire('claw',mouse.side,mouse.x,mouse.y,1);
 mouse.side=mouse.side==='Right'?'Left':'Right';
 mouse.next=performance.now()+(combat.frenzy?130:260);
}
canvas.onpointerdown=e=>{
 point(e);canvas.setPointerCapture(e.pointerId);
 if(e.button===1){e.preventDefault();fire('fireball','Right',mouse.x,mouse.y,.9)}
 if(e.button===2)fire('heavy','Right',mouse.x,mouse.y,1);
 if(e.button===0){mouse.down=true;claw()}
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=window.onblur=()=>{mouse.down=false};
$('#fireball').onclick=()=>{unlock();fire('fireball','Right',mouse.x,mouse.y,.9)};
window.onkeydown=e=>{
 if(e.repeat)return;
 unlock();
 if(e.code==='Escape'){closeModals();return}
 if(e.code==='KeyH'){toggleGuide();return}
 if(!guideModal.hidden||!recordsModal.hidden)return;
 if(e.code==='KeyR'){mouse.down=false;fire('reset')}
 if(e.code==='KeyE')fire('fireball','Right',mouse.x,mouse.y,.9);
 if(e.code==='KeyF')fire('guard');
 if(e.code==='Space'){e.preventDefault();fire('ultimate')}
};
function bolt(x,y,u,v){
 ctx.beginPath();ctx.moveTo(x,y);
 for(let j=1;j<12;j++)ctx.lineTo(x+(u-x)*j/12+(Math.random()-.5)*32,y+(v-y)*j/12+(Math.random()-.5)*22);
 ctx.lineTo(u,v);ctx.strokeStyle='#f5daff';ctx.lineWidth=2;ctx.stroke();
}
function edge(color,strength){
 const g=ctx.createRadialGradient(w/2,h/2,h*.27,w/2,h/2,w*.55);
 g.addColorStop(0,'transparent');g.addColorStop(1,color);
 ctx.save();ctx.globalAlpha=strength;ctx.fillStyle=g;ctx.fillRect(0,0,w,h);ctx.restore();
}
function drawEffects(dt){
 ctx.clearRect(0,0,w,h);
 bossFX.draw(ctx,w,h);
 if(combat.frenzy){
  edge('#9227ff',.42+.14*Math.sin(t*12));
  ctx.save();ctx.shadowBlur=13;ctx.shadowColor='#a338ff';
  for(const x of [14,w-14])bolt(x,h*.18,x,h*.81);
  ctx.restore();
 }
 for(let i=effects.length-1;i>=0;i--){
  const e=effects[i];e.age+=dt;
  const hurt=e.kind==='hurt',heavy=e.kind==='heavy',storm=e.kind==='ultimate',boom=e.kind==='explode',conj=e.kind==='conjure';
  const a=e.age/(storm?1.04:boom?.62:hurt?.58:heavy?.46:conj?.36:.31);
  if(a>=1){effects.splice(i,1);continue}
  if(hurt)edge('#e60009',1-a);
  ctx.save();ctx.globalAlpha=(1-a)**1.3;
  ctx.translate(e.x*w,e.y*h);
  if(e.kind==='cannon'||e.kind==='wave'){
   const wave=e.kind==='wave';
   ctx.shadowColor=wave?'#76cfff':'#06e9c8';ctx.shadowBlur=18;
   if(wave){
    for(let k=0;k<3;k++){
     const radius=(a+.13)*w*(1.18-.12*k);
     ctx.strokeStyle=['#fff4ba','#8dfaff','#559aff'][k];
     ctx.lineWidth=11-3*k;
     ctx.beginPath();ctx.ellipse(0,0,radius,radius*.42,0,0,Math.PI*2);ctx.stroke();
    }
   }else{
    const start=hands.Left.group.position.clone().project(camera);
    const dx=(start.x+1)*w/2-e.x*w,dy=(1-start.y)*h/2-e.y*h;
    for(const [size,color] of [[24,'#00eac588'],[10,'#24ffce'],[4,'#fffad7']]){
     ctx.strokeStyle=color;ctx.lineWidth=size;ctx.beginPath();
     ctx.moveTo(dx*(1-a),dy*(1-a));ctx.lineTo(0,0);ctx.stroke();
    }
    ctx.beginPath();ctx.arc(0,0,8+a*64,0,Math.PI*2);ctx.stroke();
   }
   ctx.restore();continue;
  }
  if(conj){
   const r=h*(.04+.16*Math.sqrt(a));
   const g=ctx.createRadialGradient(0,0,0,0,0,r);
   g.addColorStop(0,'#fffbe0');g.addColorStop(.45,'#ff8a22cc');g.addColorStop(1,'#ff2a0000');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
   ctx.strokeStyle='#ffe28a';ctx.lineWidth=4*(1-a);ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();
   ctx.restore();continue;
  }
  if(boom){
   // Fiery AoE explosion matching authoritative blast radius (horizontal elliptic scale 1/0.72)
   const rx=w*(e.radius/.72)*(.28+.76*Math.sqrt(a));
   const ry=h*(e.radius/.95)*(.28+.76*Math.sqrt(a));
   ctx.save();ctx.scale(rx,ry);
   const g=ctx.createRadialGradient(0,0,0,0,0,1);
   g.addColorStop(0,'#fffad2');
   g.addColorStop(.32,e.rage?'#ea5cffcc':'#ff7b1acc');
   g.addColorStop(.72,e.rage?'#8e1dff55':'#dd240066');
   g.addColorStop(1,'#ff220000');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();
   ctx.restore();
   ctx.strokeStyle=e.rage?'#f3a3ff':'#ffd66b';ctx.lineWidth=7*(1-a);
   ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.stroke();
   ctx.fillStyle=e.rage?'#f2a8ff':'#ffba42';
   for(let j=0;j<36;j++){
    const ang=j*2.39996,dist=Math.sqrt(a)*(1+j%3*.28);
    ctx.fillRect(Math.cos(ang)*rx*dist,Math.sin(ang)*ry*dist+a*a*70,7*(1-a)+2,4);
   }
   ctx.restore();continue;
  }
  const color=hurt?'#ff1729':heavy?'#ff651d':e.rage?'#ad45ff':'#00ecdd';
  ctx.shadowColor=color;ctx.shadowBlur=14;
  if(storm){
   // Background arcs span the valley. Branches end at the original hit
   // positions, including monsters already removed by the lethal strike.
   ctx.shadowColor='#8052ff';ctx.shadowBlur=24;
   ctx.fillStyle='rgba(87,54,192,.22)';ctx.fillRect(-w/2,-h/2,w,h);
   for(let j=-4;j<=4;j++){
    const sx=j*w/9;
    bolt(sx,-h*.51,sx+Math.sin(j*13)*42,h*.51);
   }
   for(const [px,py] of e.strikes){
    const u=(px-.5)*w,v=(py-.5)*h;
    const path=new Path2D();path.moveTo(u+45,-h*.51);
    for(let j=1;j<14;j++){
     const x1=u+Math.sin(j*43+Math.floor(a*12))*34;
     const y1=-h*.51+(v+h*.51)*j/14;
     path.lineTo(x1,y1);
     if(j%4===0)bolt(x1,y1,x1+(j===8?88:-86),y1+52);
    }
    path.lineTo(u,v);
    for(const [size,ink] of [[17,'#9f6cff66'],[8,'#84deff'],[3,'#ffffff']]){
     ctx.strokeStyle=ink;ctx.lineWidth=size;ctx.stroke(path);
    }
    ctx.strokeStyle='#ffe692';ctx.lineWidth=4;
    ctx.beginPath();ctx.ellipse(u,v,16+a*135,8+a*58,0,0,Math.PI*2);ctx.stroke();
   }
  }else{
   const r=h*(heavy?.31:hurt?.34:.19)*(.7+.4*Math.min(1,a*5));
   for(const sign of heavy?[1,-1]:[e.side==='Right'?1:-1]){
    ctx.save();ctx.scale(sign,1);
    for(let j=-1;j<=1;j++){
     const shift=j*r*.14;
     ctx.beginPath();ctx.moveTo(r+shift,-r);
     ctx.quadraticCurveTo(-r*.25+shift,-r*.18,-r+shift,r);
     ctx.quadraticCurveTo(-r*.08+shift,-r*.10,r+shift,-r);
     ctx.fillStyle=hurt?'#ab0017':heavy?'#ffcd57':e.rage?'#ffda87':'#bcfff7';
     ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    }
    ctx.restore();
   }
  }
  if(heavy||storm){
   ctx.beginPath();ctx.arc(0,0,h*(.05+.48*Math.sqrt(a)),0,Math.PI*2);
   ctx.strokeStyle='#ffe58f';ctx.lineWidth=6*(1-a);ctx.stroke();
  }
  ctx.fillStyle=hurt?'#ee2333':'#ffdf79';
  for(let j=0;j<22;j++){ctx.rotate(2.4);ctx.fillRect(h*(.05+a*.4)*(1+j%3*.32),0,6+j*.45,2)}
  ctx.restore();
 }
 for(const hand of Object.values(hands)){
  const p=hand.group.position.clone().project(camera);
  const sx=(p.x+1)*w/2,sy=(1-p.y)*h/2;
  if(hand.charge>=.02){
   ctx.strokeStyle='#ffe389';ctx.lineWidth=4;ctx.beginPath();
   ctx.arc(sx,sy,h*.115,-Math.PI/2,Math.PI*(2*hand.charge-.5));ctx.stroke();
  }
  if(hand.fireballHeld){
   const center=hand.heldFb.getWorldPosition(new T.Vector3()).project(camera);
   const sx=(center.x+1)*w/2,sy=(1-center.y)*h/2;
   combat.setOrigin(sx/w,sy/h);
   const pulse=1+Math.sin(t*22)*.14;
   const r=h*(.065+.035*pulse);
   const g=ctx.createRadialGradient(sx,sy,0,sx,sy,r);
   g.addColorStop(0,'#fff8c4');g.addColorStop(.48,'#ff6a18cc');g.addColorStop(1,'#ff260000');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,sy,r,0,Math.PI*2);ctx.fill();
   ctx.strokeStyle='#ffb347';ctx.lineWidth=3;ctx.beginPath();
   for(let i=0;i<18;i++){
    const a=t*2+i*2.4,d=r*(.43+.18*Math.sin(t*4+i));
    ctx.fillStyle=i%2?'#fff4a2':'#ff9633';
    ctx.fillRect(sx+d*Math.cos(a),sy+d*Math.sin(a)-r*((i*.173+t*.68)%1),3,4);
   }
  }
 }
 const right=tracking.find(hand=>hand.side==='Right');
 if(snapArmed&&right?.points.length===21){
  const [x,y]=right.points[4];
  const [u,v]=right.points[12];
  const rx=(x+u)*w/2,ry=(y+v)*h/2,r=h*(.047+.007*Math.sin(t*15));
  const g=ctx.createRadialGradient(rx,ry,0,rx,ry,r);
  g.addColorStop(0,'#fff6b8');g.addColorStop(.55,'#ff771acc');g.addColorStop(1,'#ff280000');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(rx,ry,r,0,Math.PI*2);ctx.fill();
 }
 ctx.globalCompositeOperation='source-over';
}
let prev=performance.now();
let lastForm=0;
function frame(now){
 const dt=Math.min(.08,(now-prev)/1000);prev=now;t+=dt;
 if(mouse.down&&now>=mouse.next)claw();
 const form=combat.transformation;
 if(lastForm<.34&&form>=.34&&form<1){
  shake=.023;sound(.64,true);
 }
 if(lastForm<.725&&form>=.725&&form<1){
  shake=.032;explodeSound(.63);
 }
 lastForm=form;
 shake*=Math.exp(-dt*9);
 camera.rotation.set(-.011+Math.sin(t*.61)*.006+shake*Math.sin(t*93),.014*Math.sin(t*.31)+shake*Math.cos(t*84),0);
 camera.position.x=Math.sin(t*.42)*.26;
 camera.updateMatrixWorld();
 valley.update(t,dt,T.MathUtils.smoothstep(form,.04,.59));
 for(const [side,hand] of Object.entries(hands)){
  const input=tracking.find(a=>a.side===side);
  const useMouse=side==='Right'&&mouse.active&&!input;
  const charge=side==="Left"&&pose==="cannon"?.38:0;
  const fbHeld=side==="Right"&&holding;
  const fbCharge=input?.fireballCharge??0;
  const x=input?.x??(fbHeld?hand.x:useMouse?mouse.x:.5+hand.sign*.24);
  const y=input?.y??(fbHeld?hand.y:useMouse?mouse.y:.71);
  const k=1-Math.exp(-dt*15);
  hand.x+=(x-hand.x)*k;hand.y+=(y-hand.y)*k;
  hand.charge=charge;hand.fireballHeld=fbHeld;hand.fireballCharge=fbCharge;
  hand.heldFb.visible=fbHeld;
  if(fbHeld){
   hand.hShell.rotation.set(t*7,t*11,t*5);
   hand.hRing.rotation.z=t*13;
   hand.heldFb.scale.setScalar(.95+.14*Math.sin(t*20));
  }
  const fast=combat.frenzy?1.5:1;
  hand.swing=Math.min(1,hand.swing+dt*fast/.32);
  hand.heavySwing=Math.min(1,hand.heavySwing+dt*fast/.44);
  hand.throwAnim=Math.min(1,hand.throwAnim+dt*fast/.36);
  const pulse=(a,center,width)=>Math.exp(-(((a-center)/width)**2))*Math.sin(a*Math.PI);
  const lift=pulse(hand.swing,.16,.16)+1.65*pulse(hand.heavySwing,.24,.18)+.85*pulse(hand.throwAnim,.18,.15);
  const swipe=pulse(hand.swing,.50,.24),slam=pulse(hand.heavySwing,.59,.20);
  const toss=pulse(hand.throwAnim,.55,.22);
  hand.curl+=((fbHeld?.57:input?.fist?1:input?.upright?0:.16)-hand.curl)*k;
  hand.update(Math.max(hand.curl,.68*swipe,.85*slam)*(1-.75*toss),fbHeld?0:Math.max(charge,fbCharge,combat.frenzy?.83:0),t);
  const sign=hand.sign;
  const reach=swipe+slam+toss*.95;
  const baseX=sign*Math.max(.18,sign*(hand.x-.5)*1.19+.26);
  const baseY=T.MathUtils.clamp(1-hand.y*1.58-.55,-.77,.16);
  const u=baseX*(1-reach)+sign*(.26*lift-.21*swipe-.27*slam-.08*toss);
  const v=baseY*(1-reach)+.58*lift+.18*swipe-.36*slam+.28*toss;
  const p=new T.Vector3(u,v,.5).unproject(camera);
  hand.group.position.copy(p.sub(camera.position).multiplyScalar((1.55+.26*reach+.22*toss)/.16).add(camera.position));
  hand.group.scale.setScalar(.235);
  hand.group.rotation.set(-.23-.61*reach-.32*toss,.36*sign+sign*swipe*.55,
    sign*((input?.upright?.06:.24)-.32*lift+1.06*swipe+.92*slam-.25*toss)+.04*Math.sin(t*2));
 }
 combat.position(t,dt);
 bossFX.position(t,dt);
 renderer.render(scene,camera);drawEffects(dt);
 combat.hud(ctx,w,h,dt,enabled?tracking.filter(a=>a.side===(holding?'Right':'Left')):[mouse]);
 for(const hand of tracking){
  ctx.beginPath();ctx.arc(hand.x*w,hand.y*h,15,0,Math.PI*2);
  ctx.lineWidth=3;ctx.strokeStyle=hand.side==="Right"?'#ffcf54':'#62fbe6';ctx.stroke();
 }
 document.body.dataset.ready='yes';
 requestAnimationFrame(frame);
}
toast('守住山门　击退妖灵',1600);tick();requestAnimationFrame(frame);

