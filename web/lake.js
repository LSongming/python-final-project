// One lake surface. Shared uniforms keep the light path in step with the sky.
export function createLake(T,clock,storm){
 const lake=new T.Mesh(new T.PlaneGeometry(220,160),new T.ShaderMaterial({
  uniforms:{clock,storm},
  vertexShader:`
   varying vec3 world;
   void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }`,
  fragmentShader:`
   varying vec3 world;
   uniform float clock,storm;
   float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
   }
   float noise(vec2 p){
    vec2 g=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(g),hash(g+vec2(1.,0.)),f.x),
               mix(hash(g+vec2(0.,1.)),hash(g+1.),f.x),f.y);
   }
   // Reflect the view ray at the waterline, intersect the stone spans at z=-20.
   // The arches match Mesh.bridge in landscape.py, including the sloping deck.
   float bridge(vec2 q){
    float x=abs(q.x), span=x<3.?3.:2.;
    float u=(x<3.?x:x-5.)/span;
    float arch=-5.3+(.6*span+.33)*sqrt(max(0.,1.-u*u));
    float deck=-2.55-.021*x*x;
    float stone=smoothstep(arch-.055,arch+.055,q.y)
               *(1.-smoothstep(deck-.07,deck+.085,q.y))*(1.-smoothstep(6.9,7.1,x));
    float pier=(1.-smoothstep(.31,.42,abs(x-3.)))*(1.-smoothstep(deck,deck+.12,q.y));
    float rail=.45*(1.-smoothstep(.015,.092,abs(q.y-deck-.325)))*step(x,6.8);
    return max(max(stone,pier),rail);
   }
   void main(){
    vec3 ray=world-cameraPosition;
    float depth=max(-ray.z,1.);
    vec2 p=vec2(world.x,-world.z);
    // Long swells bend the shorter moving wind streaks. Fade narrow crests
    // before their projected width drops below a pixel near the horizon.
    float swell=noise(p*vec2(.36,.72)+clock*vec2(-.16,.22))-.5;
    vec2 lane=p*vec2(1.12,3.6)+vec2(.14*p.y,swell*.95);
    float wind=noise(lane+clock*vec2(.56,-.82))-.5;
    float detail=1.-smoothstep(.22,1.1,fwidth(lane.y));
    float ripple=detail*(noise(lane*vec2(1.97,2.28)+vec2(swell,wind)-clock*vec2(.91,.57))-.5);
    float crest=.57*wind+.76*ripple;
    float glint=smoothstep(.30,.47,crest)*detail;
    vec2 slope=vec2(swell+.71*ripple,wind+ripple*.52);

    float horizon=smoothstep(12.,55.,depth);
    vec3 jade=mix(vec3(.048,.42,.53),vec3(.20,.73,.77),smoothstep(7.,23.,depth));
    vec3 day=mix(jade,vec3(.78,.93,.97),horizon);
    vec3 dusk=mix(vec3(.11,.115,.30),vec3(.77,.32,.36),smoothstep(12.,46.,depth));
    vec3 color=mix(day,dusk,storm);
    color+=mix(vec3(.09,.17,.14),vec3(.12,.08,.13),storm)
           *(.55*swell+.66*wind+.44*ripple)*(1.-horizon);

    vec2 mirror=vec2(cameraPosition.x,2.*world.y-cameraPosition.y)
                +vec2(ray.x,-ray.y)*(20.+cameraPosition.z)/depth;
    mirror+=slope*vec2(.40,.37);
    float shade=bridge(mirror)*(1.-smoothstep(19.4,20.,depth));
    color=mix(color,mix(vec3(.025,.26,.38),vec3(.06,.045,.165),storm),shade*.72);
    // The path widens into short gold flecks around the sun or crescent.
    float axis=(ray.x/depth+.26)+.063*slope.x+.082*wind;
    float shine=1.-smoothstep(0.,.16,abs(axis));
    float sparks=smoothstep(.06,.34,crest+.18*swell);
    float path=shine*(.20+.6*sparks)*(1.-.84*shade)*(1.-.6*horizon);
    color=mix(color,mix(vec3(1.,.975,.76),vec3(1.,.56,.23),storm),path);
    color=mix(color,mix(vec3(.88,1.,1.),vec3(1.,.71,.55),storm),
              glint*(.46+.54*shine)*(1.-shade*.5));
    gl_FragColor=vec4(color,1.);
   }`
 }));
 lake.rotation.x=-Math.PI/2;
 lake.position.set(0,-5,-55);
 return lake;
}
