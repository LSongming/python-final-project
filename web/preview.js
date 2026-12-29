// Draw landmarks and the mirrored image from the same Python snapshot.
const panel=document.querySelector('#preview'), canvas=panel.querySelector('canvas');
const ctx=canvas.getContext('2d');
const poses={open_palm:'张掌',fist:'握拳',pinch:'捏合',peace:'剪刀手',
  sword_finger:'剑指',thumb_up:'点赞',none:'未定'};
const spells={cannon:'掌心炮',wave:'攻击波',heavy:'重击',claw:'轻抓',fireball:'烈焰火球',ultimate:'雷煞狂暴',guard:'护盾'};
const chains=[[0,5,9,13,17,0],[0,1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
let skeletonOnly=false, generation=0, stamp=null, lastAction='',until=0;

function drawHand(hand){
 if(hand.points.length!==21)return;
 const points=hand.points.map(([x,y])=>[x*canvas.width,y*canvas.height]);
 const color=hand.side==='Right'?'#ffce63':'#44ffdb';
 ctx.lineJoin='round';ctx.lineCap='round';
 ctx.beginPath();
 for(const [start,...rest] of chains){
  ctx.moveTo(...points[start]);for(const j of rest)ctx.lineTo(...points[j]);
 }
 ctx.lineWidth=7;ctx.strokeStyle='#06202fbd';ctx.stroke();
 ctx.lineWidth=3.4;ctx.strokeStyle=color;ctx.stroke();
 for(let j=0;j<21;j++){
  ctx.beginPath();ctx.arc(...points[j],j&&j%4===0?6:4,0,Math.PI*2);
  ctx.fillStyle=j&&j%4===0?'white':color;ctx.fill();
  ctx.lineWidth=1.6;ctx.strokeStyle='#0f2836';ctx.stroke();
 }
 ctx.lineWidth=3;ctx.strokeStyle=color;ctx.beginPath();
 ctx.arc(hand.x*canvas.width,hand.y*canvas.height,12,0,Math.PI*2);ctx.stroke();
}

export function showPreview(on){
 generation++;stamp=null;panel.hidden=!on;until=0;
 panel.querySelector('button').hidden=false;
 ctx.clearRect(0,0,canvas.width,canvas.height);
 panel.querySelector('small').textContent='连接中';
 for(const el of panel.querySelectorAll('[data-side]'))el.textContent=el.dataset.side==='Right'?'右手 —':'左手 —';
 panel.querySelector('output').textContent='将手掌放入镜头';
}

export function preview(data){
 const info=panel.querySelector('output');
 for(const [type,skill,side] of data.battle.events){
  if(type==='guard'||type==='cast'||type==='conjure'){
   lastAction=type==='guard'?'护盾开启':type==='conjure'?'右手响指 · 火球已成！':skill==='ultimate'?'九霄天雷':(side==='Right'?'右手':'左手')+' · '+spells[skill];
   until=performance.now()+780;
  }
 }
 const fbAim=data.holding;
 info.textContent=performance.now()<until?lastAction:
   fbAim?'火球在手 · 轻推即可投出':
   data.snapArmed?'右手拇指与中指快速弹开！':
   data.pose==='cannon'&&data.poseProgress>=.999?'掌心炮 · 持续连射':
   data.pose==='cannon'?'左掌启动 '+Math.round(data.poseProgress*100)+'%':
   data.lightningReady?'双手同时下挥召雷':
   data.battle.shield>0?'护盾生效中':
   data.battle.guard>0?'护盾冷却 '+Math.ceil(data.battle.guard)+' 秒':
   data.guardProgress>0?'双掌护盾 '+Math.round(data.guardProgress*100)+'%':
   data.hands.length?'掌心圆环对准妖灵':'请将手举至镜头前';
 if(data.stamp===stamp)return;
 stamp=data.stamp;
 const token=generation;
 const paint=image=>{
  if(panel.hidden||token!==generation||data.stamp!==stamp)return;
  panel.querySelector('small').textContent=data.replay?'关键点回放':data.fps+' FPS';
  panel.querySelector('button').hidden=!!data.replay;
  ctx.fillStyle='#061923';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(image&&!skeletonOnly)ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const hand of data.hands)drawHand(hand);
  for(const el of panel.querySelectorAll('[data-side]')){
   const h=data.hands.find(x=>x.side===el.dataset.side);
   const side=el.dataset.side==='Left'?'左手':'右手';
   el.textContent=side+' '+(h?(h.upright?'竖掌':poses[h.gesture]||'未定')+(h.fireballHeld?' 🔥持火球':h.charge?' '+Math.round(h.charge*100)+'%':''):'—');
  }
 };
 if(skeletonOnly||!data.frame)return paint(null);
 const image=new Image();
 image.onload=()=>paint(image);image.onerror=()=>paint(null);
 image.src='data:image/jpeg;base64,'+data.frame;
}
panel.querySelector('button').onclick=e=>{
 skeletonOnly=!skeletonOnly;
 e.target.textContent=skeletonOnly?'显示实景':'只看骨骼';
 stamp=null;
};
