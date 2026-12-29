import * as T from './three.module.min.js';
import {createMonster} from './monsters.js';
import {transformation} from './sovereign.js';

const $=s=>document.querySelector(s);
const mobs=new Map(), fireballs=new Map(), sparks=[], trails=[];
const names={imp:'赤角妖',wraith:'幽冥使',boss:'玄煞妖王'};
let state=null;
const spells={swords:'紫电剑阵',eclipse:'蚀日焚天',nova:'赤霄雷劫'};
function duelHUD({boss:b,shield,guard}){
 const panel=$('#duel');
 panel.hidden=!b;
 document.body.classList.toggle('dueling',!!b);
 if(!b)return;
 const gesture=document.body.classList.contains('tracking');
 panel.dataset.rage=b.rage;
 $('#royalPhase').textContent=b.rage?(b.stage==='cast'&&b.skill==='nova'?'贰 · 破封':'贰 · 狂暴'):'壹 · 镇守';
 $('#royalHp').textContent=Math.ceil(100*b.hp/b.maxHp)+'%';
 $('#royal span').style.width=100*b.hp/b.maxHp+'%';
 let name=spells[b.skill],hint,ink;
 if(b.stage==='stun'){
  name='蚀日已破';hint='追击伤害 × 1.6';ink='#89ffca';
 }else if(b.stage==='rest'){
  name='乘隙进攻';hint='下一招 · '+spells[b.nextSkill];ink='#ffe3a7';
 }else if(b.skill==='eclipse'){
  ink=b.breakable?'#83ffcf':'#ffac68';
  hint=b.breakable?(gesture?'快横挥或下挥天雷':'立即右键重击破招'):'无视护盾 · 等待破招';
 }else{
  const blades=b.skill==='swords';
  if(blades)name+=' '+(b.index+1)+'/'+b.count;
  ink=blades?'#d3b7ff':'#ff8baf';
  if(shield>=b.remaining)hint=gesture?'保持双掌竖立':'护盾生效';
  else if(gesture)hint='双掌竖起 · 保持';
  else if(guard>b.remaining)hint='护盾冷却中';
  else if(b.remaining>(b.count===5?.45:.65))hint='准备按 F 格挡';
  else {hint='现在按 F 格挡';ink='#ffdc72'}
 }
 if(gesture&&document.body.dataset.pose==='held'&&b.stage==='cast')hint='先前推扔出火球';
 panel.style.setProperty('--ink',ink);
 $('#spell').textContent=name;
 $('#counterMove').textContent=hint;
 $('#omen time').textContent=(Math.ceil(b.remaining*10)/10).toFixed(1)+'s';
 $('#casting span').style.transform='scaleX('+b.remaining/b.duration+')';
}
export function createCombat(scene,camera,toast,cast,hurt,onExplode,onConjure){
 const pending=[];
 let origin=null;
 function setOrigin(x,y){origin={x,y,time:performance.now()}}
 let goldFlash=0;
 const push=(kind,side='Right',x=.5,y=.5,power=1)=>pending.push([kind,side,x,y,power]);
 // Shared geometries and materials for 3D flying fireballs
 const fbCoreGeo=new T.SphereGeometry(.22,14,12);
 const fbShellGeo=new T.IcosahedronGeometry(.34,1);
 const fbRingGeo=new T.TorusGeometry(.42,.045,8,20);
 const fbCoreMat=new T.MeshBasicMaterial({color:0xfff4bd});
 const fbShellMat=new T.MeshBasicMaterial({color:0xff5a18,transparent:true,opacity:.78,blending:T.AdditiveBlending,depthWrite:false});
 const fbRingMat=new T.MeshBasicMaterial({color:0xffbe3b,transparent:true,opacity:.85,blending:T.AdditiveBlending,depthWrite:false});
 const fbRageMat=new T.MeshBasicMaterial({color:0xc952ff,transparent:true,opacity:.82,blending:T.AdditiveBlending,depthWrite:false});
 function makeFireballMesh(frenzy){
  const g=new T.Group();
  g.add(new T.Mesh(fbCoreGeo,fbCoreMat));
  const shell=new T.Mesh(fbShellGeo,frenzy?fbRageMat:fbShellMat);
  const ring=new T.Mesh(fbRingGeo,fbRingMat);
  ring.rotation.x=Math.PI*.4;
  g.add(shell,ring);
  return {group:g,shell,ring};
 }
 function remove(id){
  const mob=mobs.get(id);
  scene.remove(mob.group);mobs.delete(id);
  // Geometry and materials belong to the shared monster cache.
 }
 function removeFireball(id){
  const fb=fireballs.get(id);
  if(!fb)return;
  scene.remove(fb.group);fireballs.delete(id);
 }
 function update(data,replay=false){
  duelHUD(data);
  if(data.phase==='ready'&&state?.phase!=='ready'){
   sparks.length=trails.length=0;goldFlash=0;
  }
  if(data.phase!==state?.phase){
   if(data.phase==='next')toast('妖阵已破　·　气血恢复');
   if(data.phase==='fight'&&state?.phase==='next'&&!data.boss)toast(data.name);
   const done=['lost','won'].includes(data.phase);
   $('#result').hidden=!done;
   if(done){
    $('#verdict').textContent=data.phase==='won'?'山河无恙':'山门失守';
    $('#summary').textContent='第 '+data.wave+' 劫　·　击败 '+data.kills+' 只妖灵';
    const rec=data.record;
    $('#finalScore').textContent=rec?.score??'—';
    $('#finalTime').textContent=rec?rec.durationSec.toFixed(1)+' s':'—';
    $('#finalCombo').textContent=rec?.maxCombo??'—';
   }
  }
  // Opening the leaderboard can retry a failed write without changing the phase.
  if(data.record && data.record.saveStatus!==state?.record?.saveStatus){
   const status=$('#saveStatus'), saved=data.record.saveStatus;
   status.dataset.state=saved;
   status.textContent=saved==='failed'?'战绩未保存，请在再战前打开战绩榜重试':
    replay?'演示对局 · 战绩仅保留至本窗口关闭':
    saved==='fallback'?'游戏目录不可写，战绩已保存到当前用户目录':'战绩已保存到本机';
  }
  state=data;
  document.body.dataset.battle=data.phase;
  $('#score').textContent=data.name;
  $('#waveIndex').textContent='第 '+['一','二','三'][data.wave-1]+' 劫';
  $('#mana').textContent=data.energy;
  $('#counter').textContent='斩妖 '+data.kills+' / 10';
  $('#health').style.width=data.hp+'%';
  $('#hp').textContent=data.hp;
  $('#energy').style.width=data.energy+'%';
  $('#ultimate').textContent=data.frenzy>0?'雷煞狂暴 '+data.frenzy.toFixed(1)+'s':'雷煞狂暴 '+(data.energy===100?'就绪':data.energy+'%')+'　空格';
  $('#ultimate').classList.toggle('raging',data.frenzy>0);
  $('#ultimate').classList.toggle('ready',data.energy===100);
  $('#guard').textContent=data.shield?'护盾生效':data.guard?'冷却 '+Math.ceil(data.guard)+'s':'护盾 F';
  const fbBtn=$('#fireball');
  if(fbBtn){
   const fcd=data.fireballCd||0;
   fbBtn.textContent=fcd>0?'火球 '+fcd.toFixed(1)+'s':'火球 E';
   fbBtn.classList.toggle('ready',fcd<=0);
  }
  for(const event of data.events){
   const [kind,...args]=event;
   if(kind==='cast'){
    const strikes=args[0]==='ultimate'?data.events.filter(e=>e[0]==='damage').map(e=>[e[2],e[3]]):[];
    cast(...args,strikes);
   }
   if(kind==='conjure'&&onConjure)onConjure(...args);
   if(kind==='explode'&&onExplode)onExplode(...args);
   if(kind==='empty')toast('命中妖灵积攒灵力',700);
   if(kind==='guard')toast('金 刚 护 体',650);
   if(kind==='boss_break'){
    goldFlash=.29;
    toast('蚀日破碎 · 追击！',750);
   }
   if(kind==='interrupt'||kind==='parry'){
    goldFlash=.26;
    toast(kind==='parry'?'完 美 格 挡！':'破 招！',720);
   }
   if(kind==='hurt'){
    hurt(args[0]);sparks.push({x:args[1],y:args[2],text:args[0]?'-'+args[0]:'格挡',red:true,age:0});
   }
   if(kind==='damage'){
    const [id,x,y,amount,dead]=args;
    sparks.push({x,y,text:dead?'破　'+amount:'−'+amount,dead,age:0});
    if(mobs.has(id))mobs.get(id).flash=.19;
   }
  }
  for(const id of mobs.keys())if(!data.mobs.some(m=>m.id===id))remove(id);
  for(const info of data.mobs){
   if(!mobs.has(info.id)){
    const m=createMonster(T,info.kind);
    scene.add(m.group);mobs.set(info.id,{...m,flash:0});
   }
   mobs.get(info.id).info=info;
  }
  const activeFbs=data.fireballs||[];
  for(const id of fireballs.keys())if(!activeFbs.some(f=>f.id===id))removeFireball(id);
  for(const info of activeFbs){
   if(!fireballs.has(info.id)){
    const fb=makeFireballMesh(info.frenzy);
    const start=origin&&performance.now()-origin.time<350?origin:null;
    scene.add(fb.group);fireballs.set(info.id,{...fb,info,start,initialized:false});
    origin=null;
   }else{
    fireballs.get(info.id).info=info;
   }
  }
 }
 function position(t,dt){
  for(const m of mobs.values()){
   const {x,y,z,kind,windup}=m.info;
   const king=kind==='boss';
   m.flash=Math.max(0,m.flash-dt);
   m.update(t,dt,king?state.boss:null);
   const pos=new T.Vector3(x*2-1,1-y*2,.5).unproject(camera);
   const p=king?transformation(state.boss):0;
   const step=T.MathUtils.smoothstep;
   const fold=step(p,0,.25)*(1-step(p,.26,.49));
   const rush=step(p,.54,.76)*(1-step(p,.81,1));
   // Advance along the camera ray without changing the authoritative aim point.
   const distance=king?z*(1+.13*fold-.215*step(p,.32,.68)-.093*rush):Math.max(5.8,z-windup*.7);
   const rayDepth=king?4*camera.near*camera.far/(camera.far+3*camera.near):.159947;
   const target=pos.sub(camera.position).multiplyScalar(distance/rayDepth).add(camera.position);
   if(m.initialized)m.group.position.lerp(target,1-Math.exp(-dt*20));
   else {m.group.position.copy(target);m.initialized=true;}
   m.group.rotation.y=(.5-x)*1.1+Math.sin(m.flash*35)*(king?.065:.28);
   m.group.rotation.z=m.flash*(king?.28:1.3);
   m.group.scale.setScalar(king?1.14*(1-.16*m.flash):1.17*(1+.1*windup-m.flash*.8));
  }
  for(const fb of fireballs.values()){
   const {z,power,frenzy,progress}=fb.info;
   const x=fb.info.x+(fb.start?(fb.start.x-.72)*(1-progress):0);
   const y=fb.info.y+(fb.start?(fb.start.y-.74)*(1-progress):0);
   const pos=new T.Vector3(x*2-1,1-y*2,.5).unproject(camera);
   const target=pos.sub(camera.position).multiplyScalar(Math.max(1.4,z)/.159947).add(camera.position);
   if(fb.initialized)fb.group.position.lerp(target,1-Math.exp(-dt*26));
   else {fb.group.position.copy(target);fb.initialized=true;}
   fb.shell.rotation.set(t*9,t*13,t*7);
   fb.ring.rotation.z=t*15;
   const pulse=1+Math.sin(t*28)*.12;
   fb.group.scale.setScalar((.72+.55*power)*(frenzy?1.2:1)*pulse);
   if(trails.length<120)trails.push({x,y,r:10+power*14,age:0,frenzy});
  }
 }
 function hud(ctx,w,h,dt,aims){
  if(!state)return;
  goldFlash=Math.max(0,goldFlash-dt);
  if(goldFlash){ctx.fillStyle='rgba(255,220,105,'+goldFlash+')';ctx.fillRect(0,0,w,h)}
  const locked=new Set();
  for(const aim of aims){
   const heavy=aim.charge>=.45;
   let direct=null,nearest=null,best=Infinity,limit=aim.side?(aim.fireballHeld?.42:.53):heavy?.50:.44;
   for(const {info:m} of mobs.values()){
    const d=Math.hypot((m.x-aim.x)*.72,(m.y-aim.y)*.95);
    const reach=(heavy?.38:state.frenzy?.42:.30)+(m.kind==='boss'?(heavy?.10:.08):0);
    if(!aim.side&&d<=reach&&d<best){best=d;direct=m}
    if(d<limit){limit=d;nearest=m}
   }
   if(direct||nearest)locked.add((direct||nearest).id);
  }
  ctx.save();ctx.textAlign='center';ctx.font='bold 15px Microsoft YaHei';
  for(const m of mobs.values()){
   const {kind,hp,maxHp,windup}=m.info;
   const p=m.group.position.clone().project(camera),x=(p.x+1)*w/2,y=(1-p.y)*h/2;
   const r=h*m.group.scale.x/m.group.position.distanceTo(camera.position);
   if(locked.has(m.info.id)&&kind!=='boss'){
    const a=r*.83;
    ctx.save();ctx.translate(x,y);ctx.beginPath();
    for(const i of [-1,1])for(const j of [-1,1]){
     ctx.moveTo(i*a*.60,j*a);ctx.lineTo(i*a,j*a);ctx.lineTo(i*a,j*a*.60);
    }
    ctx.strokeStyle='#502c19';ctx.lineWidth=6;ctx.stroke();
    ctx.strokeStyle='#ffdf66';ctx.lineWidth=3;ctx.stroke();ctx.restore();
   }
   if(kind==='boss')continue; // Boss life and telegraphs live in the fixed top panel.
   const bw=windup?192:90,top=Math.max(106,y-r*1.32);
   ctx.fillStyle='#0b1627d9';ctx.beginPath();ctx.roundRect(x-bw/2-6,top-24,bw+12,35,6);ctx.fill();
   ctx.fillStyle=windup?'#ffb998':'#fff2cb';
   ctx.fillText(windup?'即将扑击 · 开盾或攻击波':names[kind],x,top-7);
   ctx.fillStyle='#663335';ctx.fillRect(x-bw/2,top,bw,5);
   ctx.fillStyle=windup?'#ff452b':'#f78a56';ctx.fillRect(x-bw/2,top,bw*hp/maxHp,5);
   if(windup||m.flash){
    if(windup){
     ctx.beginPath();ctx.arc(x,y,r*1.17,0,Math.PI*2);
     ctx.fillStyle='rgba(255,35,15,'+(.08+.16*windup)+')';ctx.fill();
     ctx.strokeStyle='#ff3e2a99';ctx.lineWidth=3;ctx.stroke();
    }
    ctx.strokeStyle=windup?'#ff4725':'#fff5a0';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(x,y,r*(1.35-windup*.38),-Math.PI/2,Math.PI*(2*(windup||1)-.5));ctx.stroke();
   }
  }
  if(state.shield){
   const g=ctx.createRadialGradient(w/2,h/2,h*.25,w/2,h/2,w*.55);
   g.addColorStop(0,'#46ffee00');g.addColorStop(1,'#19f3df99');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  }
  for(let i=trails.length-1;i>=0;i--){
   const tr=trails[i];tr.age+=dt;
   if(tr.age>.28){trails.splice(i,1);continue}
   const k=1-tr.age/.28;
   ctx.save();ctx.globalAlpha=k*.75;
   const g=ctx.createRadialGradient(tr.x*w,tr.y*h,0,tr.x*w,tr.y*h,tr.r*k);
   g.addColorStop(0,'#fff8c7');g.addColorStop(.45,tr.frenzy?'#d858ff':'#ff6618');g.addColorStop(1,'#ff280000');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(tr.x*w,tr.y*h,tr.r*k,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  for(let i=sparks.length-1;i>=0;i--){
   const s=sparks[i];s.age+=dt;
   if(s.age>.76){sparks.splice(i,1);continue}
   ctx.globalAlpha=1-s.age/.76;
   ctx.fillStyle=s.red?'#ff6341':'#fff6af';ctx.strokeStyle='#422022';
   const x=s.x*w,y=s.y*h;
   ctx.font='bold 32px KaiTi';ctx.lineWidth=4;ctx.strokeText(s.text,x,y-s.age*140);ctx.fillText(s.text,x,y-s.age*140);
   if(s.dead)for(let j=0;j<32;j++){
    const r=s.age*(120+5*j);
    ctx.fillRect(x+r*Math.cos(j*2.4),y+r*Math.sin(j*2.4)+220*s.age*s.age,5,6);
   }
  }
  ctx.restore();
 }
 $('#guard').onclick=()=>push('guard');$('#ultimate').onclick=()=>push('ultimate');
 $('#retry').onclick=()=>push('reset');
 return {setOrigin,push,position,hud,update,pending,get frenzy(){return state?.frenzy||0},
  get transformation(){return transformation(state?.boss)}};
}

