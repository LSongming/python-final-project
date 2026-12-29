// Small silhouettes occupy the sky and the lake margins, leaving the arena open.
export function addValleyLife(T,scene,clock,storm){
 const geometry=new T.BufferGeometry(),points=[],wing=[];
 function triangle(a,b,c,side=0){
  points.push(...a,...b,...c);wing.push(side,side,side);
 }
 // Long neck, trailing legs and two hinged primaries on each wing.
 triangle([-.58,.04,0],[.23,.069,0],[.32,-.058,0]);
 triangle([-.14,-.035,0],[.29,.046,0],[.71,-.12,0]);
 triangle([-.33,-.018,0],[-.88,.18,0],[-.64,.19,0]);
 triangle([-.32,.028,0],[-.28,-.044,0],[-.75,.18,0]);
 for(const side of [-1,1]){
  const tip=[.19,.045,1.04*side],joint=[-.14,.186,.57*side],rear=[.34,.099,.56*side];
  triangle([-.23,0,0],[.22,0,0],joint,side);
  triangle([.22,0,0],rear,joint,side);
  triangle(joint,rear,tip,side);
 }
 geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
 geometry.setAttribute('wing',new T.Float32BufferAttribute(wing,1));
 const birds=new T.InstancedMesh(geometry,new T.ShaderMaterial({
  side:T.DoubleSide,uniforms:{clock,storm},
  vertexShader:`
   attribute float wing;
   uniform float clock;
   void main(){
    vec3 p=position;
    float a=clock*3.42+float(gl_InstanceID)*1.7;
    if(wing!=0.){
     float turn=.65*sin(a)-.24*sin(a-.7)*smoothstep(.5,1.,abs(p.z));
     p.y+=abs(p.z)*sin(turn);
     p.z*=cos(turn);
    }
    vec4 v=instanceMatrix*vec4(p,1.);
    v.x=mod(v.x+36.-clock*1.24,72.)-36.;
    v.y+=.4*sin(clock*.46+float(gl_InstanceID)*.7);
    gl_Position=projectionMatrix*viewMatrix*v;
   }`,
  fragmentShader:`
   uniform float storm;
   void main(){gl_FragColor=vec4(mix(vec3(.257,.36,.459),vec3(.127,.08,.209),storm),1.);}`
 }),7);
 const dummy=new T.Object3D();
 for(let i=0;i<birds.count;i++){
  const offset=Math.ceil(i/2);
  dummy.position.set(-4+offset*1.41,7.3+(i%2?.48:-.32)*offset,-37+i*.19);
  dummy.rotation.y=-.61+.13*Math.sin(i);
  dummy.scale.setScalar(.54+.08*Math.sin(i*2));
  dummy.updateMatrix();birds.setMatrixAt(i,dummy.matrix);
 }
 birds.frustumCulled=false;scene.add(birds);

 // Pair of fixed lamps on the bridge and paper lanterns rising over the water.
 const lamps=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
  uniforms:{clock,storm},transparent:true,depthWrite:false,
  vertexShader:`
   uniform float clock;
   varying vec2 v;
   flat varying float seed;
   void main(){
    v=uv*2.-1.;
    seed=float(gl_InstanceID);
    vec4 p=instanceMatrix*vec4(position,1.);
    if(seed>1.){
     p.y+=mod(seed*4.107+clock*(.18+.07*sin(seed)),13.);
     p.x+=.46*sin(seed*3.5+clock*.45);
    }
    gl_Position=projectionMatrix*viewMatrix*p;
   }`,
  fragmentShader:`
   uniform float storm,clock;
   varying vec2 v;
   flat varying float seed;
   void main(){
    float glow=exp(-dot(v,v)*5.3);
    vec3 amber=vec3(1.,.47,.106);
    float flame=.82+.09*sin(clock*4.+seed*2.5);
    float alpha=glow*flame*(.27+storm*.47);
    vec3 c=mix(amber,vec3(1.,.893,.358),glow*.82);
    if(seed>1.){
     vec2 q=v*vec2(7.,5.);
     float body=1.-smoothstep(.79,1.08,max(abs(q.x)-q.y*.1,abs(q.y)));
     c=mix(c,mix(vec3(1.,1.,.77),vec3(1.,.286,.067),smoothstep(-.73,.79,q.y)),body);
     alpha=max(body,alpha)*storm;
    }
    gl_FragColor=vec4(c,alpha);
   }`
 }),24);
 dummy.rotation.set(0,0,0);
 for(let i=0;i<lamps.count;i++){
  const sign=i%2?-1:1;
  if(i<2){
   dummy.position.set(sign*3,-1.54,-19.26);dummy.scale.setScalar(1.86);
  }else{
   const depth=24+i*3.24%14;
   dummy.position.set(sign*depth*(.249+(i*.618034%1)*.43),-4.88,-depth);
   dummy.scale.setScalar(1.25+.55*Math.sin(i*3.86));
  }
  dummy.updateMatrix();lamps.setMatrixAt(i,dummy.matrix);
 }
 lamps.frustumCulled=false;scene.add(lamps);
}

