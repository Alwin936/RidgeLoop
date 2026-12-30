// Lamps: the head and tail lamps of every car glow in their own glass, beams that hang in the air, light on the road.
const Lights=(()=>{
const {sin,cos,abs,min,max,hypot,PI}=Math,u=value=>({value}),v3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),sm=(a,b,v)=>{const t=max(0,min(1,(v-a)/(b-a)));return t*t*(3-2*t)};
/* Where the lamps sit on each car, seen straight on: [x, y, half width, half height, slant, roundness 0-1, strength, look]
   in metres from the middle of the car and the ground, mirrored left and right.
   look: 0 the lamp's normal colour, 1 only the parts that are already red, 2 the part's own colour, 3 only parts made of lamp material */
const AT={
 p1:{h:[[.72,.57,.14,.07,.2,.6,.5],[.775,.578,.055,.025,0,.3,2.4]],t:[[.56,.62,.36,.2,0,0,1.6,3]]},
 civic:{h:[[.63,.66,.19,.055,.3,.2,1.5],[.73,.365,.035,.03,0,1,.6]],t:[[.68,.91,.16,.15,0,.2,1.2,1],[.1,1.075,.12,.015,0,0,1.2,1]]},
 camry:{h:[[.64,.71,.2,.055,.3,.2,.9],[.7,.735,.035,.03,0,1,2.2]],t:[[.58,.87,.27,.06,0,.3,1.2]]},
 crv:{h:[[.665,.895,.165,.055,.25,0,1.6]],t:[[.79,1.17,.07,.13,0,0,1.3,1],[.52,1.1,.26,.05,0,0,1.3,1]]},
 cross:{h:[[.62,.845,.22,.055,.15,.1,.9],[.75,.8,.04,.035,0,1,2.2]],t:[[.58,1.005,.28,.065,-.05,.2,1.2]]},
 civicsi:{h:[[.57,.615,.21,.085,.05,.5,1.3]],t:[[.56,.79,.22,.08,0,.1,1.2,1]]},
 camaro:{h:[[.612,.615,.095,.095,0,1,1.5],[.432,.612,.05,.05,0,1,.4]],t:[[.57,.63,.125,.033,0,0,1.4]]},
 db5:{h:[[.664,.72,.092,.092,0,1,1.5]],t:[[.63,.677,.044,.044,0,1,1.8],[.63,.39,.02,.02,0,1,1]]},
 gto:{h:[[.784,.74,.078,.078,0,1,1.4],[.784,.576,.078,.078,0,1,1.4]],t:[[.76,.695,.145,.038,0,0,1.5]]},
 csl:{h:[[.443,.578,.085,.085,0,1,1.2],[.638,.578,.085,.085,0,1,1.4]],t:[[.5,.575,.11,.033,0,0,1.4],[.255,.575,.04,.033,0,0,1.2]]},
 p959:{h:[[.63,.628,.105,.105,0,1,1.4]],t:[[.28,.635,.285,.042,0,0,1.3],[.6,.635,.042,.042,0,0,1.2]]},
 p918:{h:[[.735,.655,.11,.1,0,.6,.35],[.735,.655,.065,.06,0,.3,2]],t:[[.47,.715,.47,.048,0,0,1.3,1]]},
 gemera:{h:[[.71,.64,.185,.075,.25,.3,1.2]],t:[[.745,.85,.16,.038,0,.2,1.7],[.82,.615,.055,.018,0,0,1]]},
 chiron:{h:[[.705,.61,.2,.05,.08,.1,1.6]],t:[[.66,.67,.185,.055,0,.4,1.3,1],[.25,.672,.25,.016,0,0,1.6]]},
 crv01:{h:[[.62,.77,.18,.085,0,.2,1.2]],t:[[.67,1.33,.1,.21,0,0,1.4,1]]},
 odyssey:{h:[[.66,.8,.21,.055,.22,.1,1.5]],t:[[.69,1.01,.24,.11,0,.2,1.2,1]]},
 gt3rs:{h:[[.69,.66,.115,.115,0,1,.45],[.69,.66,.045,.035,0,.2,2.4]],t:[[.4,.715,.43,.016,0,0,1.7],[.65,.69,.16,.032,0,0,.9]]},
 corolla:{h:[[.55,.69,.26,.07,.2,.1,1.3]],t:[[.57,.91,.2,.065,-.08,.2,1.3,1]]},
 volvo:{h:[[.64,.7,.095,.095,0,1,1.4]],t:[[.59,.715,.1,.045,0,1,1.5],[.555,.55,.04,.04,0,1,1]]},
 cayman:{h:[[.68,.68,.13,.085,.3,1,.45],[.69,.675,.045,.045,0,1,2.4],[.632,.418,.125,.013,0,0,2]],t:[[.655,.735,.16,.05,0,.6,.5],[.68,.735,.13,.02,0,0,1.6]]},
 bentley:{h:[[.73,.71,.12,.07,0,1,1.3]],t:[[.605,.855,.235,.042,0,.9,1.2],[.7,.45,.16,.02,.1,0,1,1]]},
 countach:{h:[[.75,.61,.16,.055,.08,0,1.4]],t:[[.877,.79,.078,.043,0,.5,1.1],[.695,.79,.078,.043,0,.5,1.1],[.508,.79,.078,.043,0,.5,1.1]]},
 supra:{h:[[.6,.58,.23,.06,.2,.2,1.1]],t:[[.54,.735,.2,.045,0,.3,1.3]]},
 lt765:{h:[[.74,.58,.15,.045,.15,.2,.9],[.72,.505,.11,.025,.1,0,1.4]],t:[[.62,.765,.24,.022,.05,0,1.5]]},
 trx:{h:[[.73,1.175,.055,.03,0,0,2],[.895,1.175,.055,.03,0,0,2],[.87,1.105,.1,.02,0,0,1.6],[.88,.73,.05,.025,0,0,1]],t:[[.9,1.12,.078,.15,0,0,1.2]]},
 tacoma:{h:[[.61,.92,.12,.08,0,.2,1.3]],t:[[.735,.87,.055,.07,0,0,1.3]]},
 rav4:{h:[[.68,.92,.14,.06,.3,.2,1.2]],t:[[.62,1.14,.24,.055,0,.2,1.2,1]]},
 armada:{h:[[.84,1.03,.05,.025,0,.3,2.2],[.84,.955,.05,.025,0,.3,2.2],[.77,1.17,.13,.045,.1,0,1.2],[.89,1.04,.02,.12,0,0,1.2]],t:[[.83,1.12,.07,.13,0,0,1.2]]},
 frontier:{h:[[.67,1.0,.11,.08,0,.2,1.1],[.81,1.02,.03,.085,0,0,1.6]],t:[[.82,1.11,.06,.07,0,0,1.2],[.82,.925,.06,.055,0,0,1]]},
 accord:{h:[[.66,.69,.2,.05,.25,.2,1.2]],t:[[.58,.845,.24,.1,0,.2,1.3,1]]},
 accord98:{h:[[.6,.685,.2,.05,0,.2,1.2]],t:[[.54,.795,.33,.075,0,0,1.2]]},
 mazda6:{h:[[.58,.705,.042,.042,0,1,1.7],[.76,.705,.045,.045,0,1,1.7]],t:[[.72,.92,.055,.055,0,1,1.5,1],[.47,.92,.06,.06,0,1,1.5,1]]},
 forte:{h:[[.63,.715,.16,.05,.3,.2,1.4]],t:[[.55,.9,.22,.065,0,.2,1.4]]},
 jetta:{h:[[.68,.68,.16,.055,.1,.2,1.3]],t:[[.58,.85,.23,.075,0,.2,1.2,1]]},
 kona:{h:[[.81,.66,.08,.11,0,0,1.2],[.4,.935,.42,.01,0,0,1.5]],t:[[.8,.78,.07,.12,0,0,1.3,1],[.4,1.07,.4,.012,0,0,1.4]]},
 sportage:{h:[[.75,.82,.1,.14,0,.2,1.1]],t:[[.61,1.07,.23,.09,0,.1,1.2,1]]},
 tiguan:{h:[[.7,.8,.16,.055,.1,.2,1.3]],t:[[.62,1.0,.22,.07,0,.2,1.3,1]]},
 cx5:{h:[[.68,.8,.17,.045,.15,.3,1.3]],t:[[.68,1.1,.2,.06,0,.3,1.3]]},
 expedition:{h:[[.72,1.02,.2,.035,0,0,1.3],[.9,1.02,.05,.13,0,0,1.2]],t:[[.88,1.15,.065,.18,0,0,1.2]]},
 brz:{h:[[.67,.62,.09,.06,.2,.5,1.4]],t:[[.68,.77,.08,.075,0,1,1.4,1]]},
 corvette:{h:[[.73,.385,.045,.045,0,1,1.7]],t:[[.55,.61,.048,.048,0,1,1.7],[.42,.61,.048,.048,0,1,1.7]]},
 z28:{h:[[.69,.64,.08,.08,0,1,1.4]],t:[[.68,.67,.15,.06,0,0,1.3,1]]},
 fordgt:{h:[[.73,.635,.16,.07,.1,.3,1.2]],t:[[.75,.675,.1,.1,0,1,1.5,1]]},
 huayra:{all:1,h:[[.65,.65,.038,.038,0,1,2.2],[.77,.66,.038,.038,0,1,2.2],[.65,.58,.026,.022,0,1,.7],[.765,.585,.026,.022,0,1,.6,2]],t:[[.82,.82,.055,.055,0,1,1.3],[.703,.807,.055,.055,0,1,1.3],[.833,.705,.055,.055,0,1,1.3]]},
 fxx:{h:[[.7,.585,.11,.1,.2,.9,.4],[.72,.625,.04,.04,0,1,2.6]],t:[[.66,.77,.08,.082,0,1,1.7]]},
 sf90:{h:[[.74,.59,.17,.04,.18,.3,1.6]],t:[[.742,.79,.066,.045,0,.5,1.5],[.58,.8,.066,.045,0,.5,1.5]]},
 elantra:{h:[[.69,.64,.16,.05,.22,.3,1.2],[.25,.638,.25,.009,0,0,1.6]],t:[[.68,.86,.12,.075,-.05,.2,1],[.3,.862,.3,.016,0,0,1.6]]},
 fortuner:{h:[[.66,1.03,.15,.045,.2,.3,.7],[.72,1.027,.038,.032,0,1,2.4]],t:[[.62,1.155,.24,.065,.02,.3,1.2]]},
 blazer:{h:[[.68,.92,.17,.024,.25,0,1.3],[.775,.72,.07,.055,0,.3,1.6]],t:[[.655,1.065,.205,.075,.05,.4,1.2]]},
 a200:{h:[[.7,.67,.15,.07,.28,.3,1.3]],t:[[.585,.85,.225,.085,.08,.3,1.2],[.55,.555,.14,.016,0,0,.8]]},
 santafe:{h:[[.74,.927,.145,.075,0,0,1.3]],t:[[.61,.777,.26,.053,0,0,1.1]]},
 palisade:{h:[[.845,.87,.075,.165,0,0,1.2],[.685,.95,.055,.022,0,0,2.2],[.685,.815,.055,.022,0,0,2.2]],t:[[.78,.92,.075,.185,0,.2,1.3]]},
 cybertruck:{h:[[.46,.995,.47,.014,.03,0,2.4],[.62,.652,.22,.028,0,0,1.5]],t:[[.45,1.222,.47,.014,0,0,1.8],[.79,.69,.075,.016,0,0,1.3]]},
 model3:{h:[[.67,.675,.175,.055,.25,.4,1.2]],t:[[.62,.895,.2,.07,.0,.3,1.2]]},
 models:{h:[[.69,.69,.18,.06,.25,.4,1.2]],t:[[.645,.88,.225,.07,.0,.3,2]]},
 jeep:{h:[[.645,.912,.165,.052,.05,.1,1.3]],t:[[.6,1.08,.215,.052,0,.1,1.3]]},
 pacifica:{h:[[.775,.72,.055,.022,0,0,2.4],[.775,.65,.055,.022,0,0,2.4],[.78,.81,.075,.1,0,.2,.6]],t:[[.8,1.1,.06,.075,0,.6,1.2],[.4,1.048,.4,.016,0,0,1.4]]},
 raptor:{h:[[.75,1.14,.05,.03,0,.2,2.4],[.73,.96,.05,.03,0,.2,2.4],[.74,1.05,.13,.145,0,.1,.7,2]],t:[[.855,1.08,.058,.17,0,.1,1.2]]},
 aventador:{h:[[.7,.58,.145,.07,.3,.5,.55],[.72,.565,.05,.042,0,.8,2.2]],t:[[.61,.74,.245,.048,.02,.2,1.4]]},
 svt:{h:[[.74,.96,.11,.075,0,.2,1.7],[.685,.82,.065,.05,0,.2,.7,2]],t:[[.885,.99,.058,.17,0,.2,1.2]]}};
const N=6,shapes={},on=u(0),mine=u(0),api={on,AT,volume:0};
const shape=id=>{if(shapes[id])return shapes[id];const i=Cars.info[id]||{len:4.4},a=AT[id]||{h:[],t:[]},A=[],B=[],C=[];
 for(const [L,k] of[[a.h,0],[a.t,1]])for(const s of L){A.push(new THREE.Vector4(...s));B.push(new THREE.Vector4(s[4],s[5],s[6],k));C.push(s[7]||0)}
 while(A.length<N){A.push(new THREE.Vector4(0,-9,.01,.01));B.push(new THREE.Vector4);C.push(0)}
 return shapes[id]={A:u(A),B:u(B),C:u(C),Z:u(new THREE.Vector2(i.len/2-1.15,1-i.len/2)),a}};
const HEAD=`uniform vec4 uLA[${N}],uLB[${N}];uniform float uLC[${N}],uLOn,uLM;uniform vec2 uLZ;varying vec3 vCar;varying float vBrk;\n`;
// make a material glow inside the lamp shapes; `brake` is a uniform, or null when every copy of the car carries its own
api.dress=(m,id,brake)=>{const s=shape(id);m.userData.lamp=id;m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{uLA:s.A,uLB:s.B,uLC:s.C,uLZ:s.Z,uLOn:on,uLM:u(m.name=='lamp'?1:0),uBrk:brake||u(0)});
  sh.vertexShader='attribute vec3 cp;varying vec3 vCar;varying float vBrk;\n'+(brake?'uniform float uBrk;\n':'attribute float aB;\n')+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\n vCar=cp;vBrk=${brake?'uBrk':'aB'};`);
  sh.fragmentShader=HEAD+sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 {vec3 base=diffuseColor.rgb;float lum=dot(base,vec3(.3,.6,.1)),red=max(0.,base.r-max(base.g,base.b)*1.6),lit=0.;vec3 g=vec3(0.);
 for(int i=0;i<${N};i++){vec4 a=uLA[i],b=uLB[i];if(uLC[i]>2.5&&uLM<.5)continue;if(b.w<.5?vCar.z<uLZ.x:vCar.z>uLZ.y)continue;
  vec2 q=vec2(abs(vCar.x),vCar.y)-a.xy;q.y-=b.x*q.x;q=abs(q)/a.zw;float e=mix(max(q.x,q.y),length(q),b.y),k=smoothstep(1.04,.9,e)*b.z;if(k<=0.)continue;
  vec3 c=b.w<.5?vec3(1.,.95,.84)*(.22+1.5*sqrt(lum))*(.1+uLOn*1.5):mix(vec3(1.,.035,.02),vec3(1.,.22,.12),red*.25+vBrk*.25)*(.3+.9*sqrt(lum)+red)*(uLOn*.62+vBrk*1.5);
  if(uLC[i]>1.5&&uLC[i]<2.5)c=base*(uLOn*1.4);else if(uLC[i]>.5&&uLC[i]<1.5)c*=smoothstep(.03,.15,red);
  g=max(g,c*k);}
 totalEmissiveRadiance+=g;}`)};m.customProgramCacheKey=()=>'lamp'+(brake?0:1);m.needsUpdate=true;return m};
// find the parts of a car that a lamp shape falls on, and note where on the car each of their points is
const V=v3();
api.split=(id,parts)=>{const s=shape(id),L=[...s.a.h.map(a=>[a,0]),...s.a.t.map(a=>[a,1])],Z=s.Z.value;
 for(const p of parts){if(p.mat.name=='paint'&&!s.a.all&&!L.some(([a])=>a[7]==1))continue;const at=p.geo.attributes.position,k=at.normalized?at.array.BYTES_PER_ELEMENT==2?1/32767:1/127:1,c=new Float32Array(at.count*3);
  for(let i=0;i<at.count;i++)V.set(at.getX(i)*k,at.getY(i)*k,at.getZ(i)*k).applyMatrix4(p.base).toArray(c,i*3);
  const ix=p.geo.index,n=ix?ix.count:at.count;let hit=false;
  for(let i=0;i<n&&!hit;i+=3){let x0=9,x1=-9,y0=9,y1=-9,z0=9,z1=-9;for(let j=0;j<3;j++){const o=(ix?ix.getX(i+j):i+j)*3,x=c[o],y=c[o+1],z=c[o+2];x0=min(x0,x);x1=max(x1,x);y0=min(y0,y);y1=max(y1,y);z0=min(z0,z);z1=max(z1,z)}
   if(z1<Z.x&&z0>Z.y)continue;for(const [a,t] of L)if((t?z0<Z.y:z1>Z.x)&&y1>a[1]-a[3]&&y0<a[1]+a[3]&&(x1>a[0]-a[2]&&x0<a[0]+a[2]||x0<a[2]-a[0]&&x1>-a[0]-a[2])){hit=true;break}}
  if(hit)p.cp=new THREE.BufferAttribute(c,3)}};
api.geometry=(p,brakes)=>{const g=new THREE.BufferGeometry();g.index=p.geo.index;for(const k in p.geo.attributes)g.setAttribute(k,p.geo.attributes[k]);g.setAttribute('cp',p.cp);if(brakes)g.setAttribute('aB',brakes);g.groups=p.geo.groups;return g};

/* ---------- beams in the air ---------- */
// cones stretched along +z; the haze inside is added up along the line of sight and stops at the ground
const NB=150,PN=440;let beams,ground,far,pools,spot,scene,ren;
const CONE=new THREE.CylinderGeometry(1,.004,1,20,1,false).rotateX(PI/2).translate(0,0,.5);
function init(){
 const g=new THREE.BufferGeometry();g.index=CONE.index;g.setAttribute('position',CONE.attributes.position);ground=new THREE.InstancedBufferAttribute(new Float32Array(NB*4),4);ground.setUsage(THREE.DynamicDrawUsage);g.setAttribute('aG',ground);
 beams=new THREE.InstancedMesh(g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,premultipliedAlpha:true,uniforms:{uNoise:Sky.U.uNoise,uTime:Sky.U.uTime,uAir:u(0)},
  vertexShader:`attribute vec4 aG;varying vec3 vP,vW,vC;varying vec4 vG;varying vec3 vS;void main(){mat4 m=instanceMatrix;vec4 w=m*vec4(position,1.);vW=w.xyz;vP=position;vG=aG;
   vec3 s=vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz)),d=cameraPosition-m[3].xyz;vC=vec3(dot(m[0].xyz,d),dot(m[1].xyz,d),dot(m[2].xyz,d))/s;vS=sqrt(s);gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`uniform sampler2D uNoise;uniform float uTime,uAir;varying vec3 vP,vW,vC,vS;varying vec4 vG;void main(){vec3 D=vP-vC;
   // leave through the far side of the cone, its end, or the ground
   float a=D.x*D.x+D.y*D.y-D.z*D.z,b=vC.x*D.x+vC.y*D.y-vC.z*D.z,c=vC.x*vC.x+vC.y*vC.y-vC.z*vC.z,h=b*b-a*c,t1=1.,away=length(vW-cameraPosition),lim=1.+.35/away;
   if(h>0.&&abs(a)>1e-6){float r=sqrt(h),p=(-b-r)/a,q=(-b+r)/a;p=p>lim?p:1e4;q=q>lim?q:1e4;t1=min(p,q);}else t1=1e4;
   if(D.z>0.)t1=min(t1,(1.-vC.z)/D.z);else if(D.z<0.)t1=min(t1,-vC.z/D.z);
   float dy=vW.y-cameraPosition.y;if(dy<-.001)t1=min(t1,(vG.x-cameraPosition.y)/dy);if(t1<=1.||t1>1e3)discard;
   float len=length(vW-cameraPosition)*(t1-1.),sum=0.,j=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5);
   for(int i=0;i<7;i++){vec3 q=vC+D*mix(1.,t1,(float(i)+j)/7.);float z=max(q.z,.004),e=dot(q.xy,q.xy)/(z*z),k=max(1.-e,0.);vec3 w=cameraPosition+(vW-cameraPosition)*mix(1.,t1,(float(i)+j)/7.);
    float n=texture2D(uNoise,w.xz*.045+vec2(w.y*.06-uTime*.012,uTime*.017)).r;sum+=k*k*(1.-z)*(1.-z)/(.12+z*vG.z)*mix(1.,.35+1.3*n,uAir);}
   float near=smoothstep(.3,2.5,length(vW-cameraPosition));vec3 tint=vG.w>.5?vec3(1.,.8,.52):vec3(1.,.96,.86);
   gl_FragColor=vec4(tint*sum/7.*min(len,9.)*vG.y*near,0.);}`}),NB);
 beams.frustumCulled=false;beams.renderOrder=16;scene.add(beams);
 // lamps too far away to see their glass still show as points of light
 const f=new THREE.BufferGeometry();for(const [k,n] of[['position',3],['color',3],['size',1]])f.setAttribute(k,new THREE.BufferAttribute(new Float32Array(FN*n),n));
 far=new THREE.Points(f,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,premultipliedAlpha:true,uniforms:{uH:u(720)},vertexShader:'attribute float size;attribute vec3 color;varying vec3 c;uniform float uH;void main(){vec4 v=modelViewMatrix*vec4(position,1.);float d=-v.z;c=color*smoothstep(38.,110.,d)*smoothstep(620.,380.,d);v.xyz*=1.-.3/max(d,1.);gl_Position=projectionMatrix*v;gl_PointSize=c.r<.004?0.:clamp(size*uH/max(d,.5),2.,40.);}',
  fragmentShader:'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*pow(max(1.-r,0.),2.2),0.);}'}));far.frustumCulled=false;far.renderOrder=15;scene.add(far);
 // light falling on the road: round under street lamps, long ahead of cars
 pools=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1,4,4).rotateX(-PI/2),new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6,blending:THREE.AdditiveBlending,premultipliedAlpha:true,vertexShader:'varying vec2 q;varying vec3 c;varying float f;void main(){q=uv*2.-1.;vec4 v=viewMatrix*instanceMatrix*vec4(position,1.);c=vec3(1.);\n#ifdef USE_INSTANCING_COLOR\nc=instanceColor;\n#endif\nf=smoothstep(260.,120.,-v.z);gl_Position=projectionMatrix*v;}',
  fragmentShader:'varying vec2 q;varying vec3 c;varying float f;void main(){float r=length(q);float k=max(1.-r,0.);gl_FragColor=vec4(c*k*k*(1.+.6*k)*f*.8,0.);}'}),PN);
 pools.setColorAt(0,cc.set(0));pools.frustumCulled=false;pools.renderOrder=3;scene.add(pools);
 spot=new THREE.SpotLight(0xfff1d8,0,90,.5,.8,1);spot.castShadow=false;scene.add(spot,spot.target)}
const FN=1400,o3=new THREE.Object3D,cc=new THREE.Color,dir=v3(),ZA=v3(0,0,1);
api.init=(s,r)=>{scene=s;ren=r;init()};
api.update=(cam,me,cars,player,night)=>{const lit=on.value=night,air=max(Sky.rain,Sky.flurry||0,Sky.fog||0),strong=.24+.3*air;mine.value=me.braking?1:0;beams.material.uniforms.uAir.value=air;
 let n=0,k=0,b=0;const F=far.geometry.attributes,cx=cam.position.x,cy=cam.position.y,cz=cam.position.z;
 const dot=(x,y,z,r,g,c,s)=>{if(n>=FN)return;F.position.setXYZ(n,x,y,z);F.color.setXYZ(n,r,g,c);F.size.setX(n++,s)};
 const pool=(x,y,z,yaw,pitch,w,l,c,p)=>{if(k>=PN)return;o3.position.set(x,y,z);o3.rotation.set(pitch,yaw,0,'YXZ');o3.scale.set(w,1,l);o3.updateMatrix();pools.setMatrixAt(k,o3.matrix);pools.setColorAt(k++,cc.set(c).multiplyScalar(p))};
 const cone=(x,y,z,dx,dy,dz,r,l,floor,p,fall,warm)=>{if(b>=NB)return;dir.set(dx,dy,dz).normalize();
  // seen from inside there is no outline to draw, so it fades out just before
  const ex=cx-x,ey=cy-y,ez=cz-z,along=ex*dir.x+ey*dir.y+ez*dir.z,off=Math.sqrt(max(0,ex*ex+ey*ey+ez*ez-along*along)),edge=along>-.5&&along<l?sm(0,1.6,off-along*r/l):1;if(p*edge<.004)return;
  o3.position.set(x,y,z);o3.quaternion.setFromUnitVectors(ZA,dir);o3.scale.set(r,r,l);o3.updateMatrix();beams.setMatrixAt(b,o3.matrix);ground.setXYZW(b++,floor,p*edge,fall,warm)};
 const car=(c,own)=>{const s=sin(c.yaw),q=cos(c.yaw),y=own?c.h:c.y,tx=cx-c.x,tz=cz-c.z,d=hypot(tx,tz)||1,f=(tx*s+tz*q)/d;if(d>600)return;const a=AT[c.id];if(!a)return;
  const pick=L=>L.reduce((m,e)=>e[6]*(e[7]==2?0:1)>m[6]?e:m),H=pick(a.h),R=pick(a.t),tp=own?sin(c.pitch||0):-sin(c.pitch||0),brk=(own?c.braking:c.brk)?1:.5;       // the player's pitch counts nose-up, traffic's nose-down
  for(const e of[-1,1]){const hx=q*e*H[0],hz=-s*e*H[0],X=c.x+s*(c.hl-.18)+hx,Z=c.z+q*(c.hl-.18)+hz,Y=y+H[1]+tp*c.hl;
   if(!own&&f>.05)dot(X,Y,Z,lit*f,.94*lit*f,.82*lit*f,1.1);if(!own&&f<-.05)dot(c.x-s*c.hl+q*e*R[0],y+R[1]-tp*c.hl,c.z-q*c.hl-s*e*R[0],brk*lit*-f,.04*brk*lit,.03*brk*lit,.8);
   if(d<(own?1e9:save.q?120:45)&&(!own||player)&&(own||b<70))cone(X,Y,Z,s,tp-.045,q,3.4,24,y+tp*8-.05,strong*lit*(own?.8:.95)*(own?1:sm(120,70,d)),7,0)}
  if(own){for(const [o,w,l,p] of[[8,7,17,.13],[17,11,34,.2]])pool(c.x+s*(c.hl+o),y+tp*(c.hl+o)+.07,c.z+q*(c.hl+o),c.yaw,-Math.asin(tp),w,l,0xffedc8,p*lit)}else if(d<230)pool(c.x+s*(c.hl+7),y+tp*(c.hl+7)+.06,c.z+q*(c.hl+7),c.yaw,-Math.asin(tp),7,17,0xffedc8,.32*lit)};
 if(lit>.01){car(me,true);const near=[];for(const c of cars)near.push([hypot(c.x-cx,c.z-cz),c]);near.sort((p,q)=>p[0]-q[0]);for(const [,c] of near)car(c,false);
  const L=[];for(const p of City.lamps()){const d=hypot(p[0]-cx,p[2]-cz);dot(p[0],p[1],p[2],lit,.8*lit,.52*lit,1.6);if(d<240)pool(p[0],p[3]+.05,p[2],0,0,19,19,0xffd9a0,.5*lit);if(d<(save.q?170:70))L.push([d,p])}
  L.sort((p,q)=>p[0]-q[0]);for(const [d,p] of L)cone(p[0],p[1]+.12,p[2],0,-1,0,5.2,p[1]-p[3]+.6,p[3],strong*1.15*lit*sm(170,110,d),2.4,1)}
 far.geometry.setDrawRange(0,n);for(const a in F)F[a].needsUpdate=true;far.visible=n>0;far.material.uniforms.uH.value=ren.domElement.height/1.2;
 pools.count=k;pools.visible=k>0;pools.instanceMatrix.needsUpdate=true;if(pools.instanceColor)pools.instanceColor.needsUpdate=true;
 beams.count=b;beams.visible=b>0;beams.instanceMatrix.needsUpdate=ground.needsUpdate=true;
 // a real light for what stands ahead of the player; it hangs above the bonnet so that it also reaches the road
 const s=sin(me.yaw),q=cos(me.yaw),tp=sin(me.pitch||0);spot.intensity=2.6*lit;spot.position.set(me.x+s*(me.hl+.3),me.h+1.7,me.z+q*(me.hl+.3));spot.target.position.set(me.x+s*26,me.h+.1+tp*26,me.z+q*26)};
api.mine=mine;
return api})();
