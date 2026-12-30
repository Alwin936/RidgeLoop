// Spray from the tyres on wet roads, powder in the snow, and raindrops bursting on the ground around the car.
const Spray=(()=>{
const {random,min,max,sin,cos,hypot,abs}=Math,N=1500,sm=(a,b,v)=>{const t=max(0,min(1,(v-a)/(b-a)));return t*t*(3-2*t)};
let pts,mat,next=0,due=new Map(),drops=0;const pos=new Float32Array(N*3),look=new Float32Array(N*4),vel=new Float32Array(N*3),life=new Float32Array(N),span=new Float32Array(N).fill(1),size=new Float32Array(N),grow=new Float32Array(N),fall=new Float32Array(N),dense=new Float32Array(N);
const api={count:0};
api.init=scene=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('look',new THREE.BufferAttribute(look,4));      // look: size, opacity, brightness, picture
 mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uH:{value:720},uCol:{value:new THREE.Color},uNoise:Sky.U.uNoise},
  vertexShader:'attribute vec4 look;varying vec4 l;uniform float uH;void main(){l=look;vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;float d=max(-v.z,.3);l.y*=smoothstep(.6,3.,d);gl_PointSize=min(look.x*uH/d,260.);if(look.y<.004)gl_Position=vec4(2.,2.,2.,1.);}',
  fragmentShader:'uniform sampler2D uNoise;uniform vec3 uCol;varying vec4 l;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float n=texture2D(uNoise,p*.34+l.w).r,a;if(l.w>1.)a=smoothstep(1.,.55,r)*smoothstep(.2,.7,r);else a=smoothstep(1.,.1,r+(.5-n)*.9);a*=l.y;if(a<.004)discard;gl_FragColor=vec4(uCol*l.z,a);}'});
 pts=new THREE.Points(g,mat);pts.frustumCulled=false;pts.renderOrder=18;scene.add(pts)};
function put(x,y,z,vx,vy,vz,secs,s,g,f,a,b,ring){const i=next;next=(next+1)%N;pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;vel[i*3]=vx;vel[i*3+1]=vy;vel[i*3+2]=vz;life[i]=span[i]=secs;size[i]=s;grow[i]=g;fall[i]=f;dense[i]=a;look[i*4+2]=b;look[i*4+3]=ring?1.5:random()}
// c: a car as {x,y,z,yaw,v,hl,hw,uid}; n: how much of the budget it gets
function wheels(c,dt,k,own){const v=abs(c.v),white=sm(Sky.snowLine+20,Sky.snowLine+110,c.y),wet=Sky.wet*(1-white),m=wet>white?wet*sm(5,24,v):white*sm(3,18,v);if(m<.03)return;
 let d=(due.get(c.uid)||0)+dt*k*m*(own?170:60)*(.5+v/36);const s=sin(c.yaw),q=cos(c.yaw),back=c.v<0?-1:1;
 for(;d>=1;d--){const side=random()<.5?-1:1,front=random()<.3,along=(front?.55:-.62)*c.hl*back,x=c.x+s*along+q*side*c.hw*.82,z=c.z+q*along-s*side*c.hw*.82,t=random(),snow=white>wet;
  // wet: a fine mist drawn along behind and heavier drops thrown up; snow: powder that hangs
  if(!snow&&t<.36){const u=v*(.1+random()*.25);put(x,c.y+.15,z,s*u*back+q*side*(1+random()*2.2),1.6+random()*2.6,q*u*back-s*side*(1+random()*2.2),.35+random()*.35,.05+random()*.07,.05,9,.5,1.25)}
  else{const u=v*(.42+random()*.3);put(x,c.y+.12+random()*.2,z,s*u*back+q*side*random()*1.3+(random()-.5),(snow?1.1:.7)+random()*(snow?1.9:1.3),q*u*back-s*side*random()*1.3+(random()-.5),(snow?.8:.5)+random()*.7,.3+random()*.35,snow?2.8:3.2,snow?1.5:.8,(snow?.5:.24)*min(1,v/26+.25)*(own?1:.85),snow?1.35:1.05)}}
 due.set(c.uid,d)}
const EMPTY=[];
api.update=(dt,cam,me,cars,ground,h)=>{if(!pts)return;const q=save.q;let any=false;
 if(dt>0&&q>0){wheels({x:me.x,y:me.h,z:me.z,yaw:me.yaw,v:me.air>.1?0:me.vx,hl:me.hl,hw:me.hw,uid:'me'},dt,q>1?1:.6,true);
  const near=Sky.wet>.03||me.h>Sky.snowLine-60?cars.filter(c=>hypot(c.x-me.x,c.z-me.z)<85).slice(0,q>1?16:8):EMPTY;for(const c of near)wheels({x:c.x,y:c.y,z:c.z,yaw:c.yaw,v:c.v||0,hl:c.hl,hw:c.hw,uid:c.uid??c.sid},dt,q>1?1:.6,false);if(due.size>200)due.clear();
  // raindrops hitting the ground ahead of the camera
  const r=Sky.rain*(1-sm(400,500,me.h));if(r>.05){drops=min(20,drops+dt*r*(q>1?330:170));for(;drops>=1;drops--){const a=me.yaw+(random()-.5)*2.6,d=2.5+random()*random()*24,x=me.x+sin(a)*d,z=me.z+cos(a)*d;put(x,ground(x,z)+.04,z,0,.25,0,.14+random()*.08,.03,.34,0,.3,1.2,true)}}}
 for(let i=0;i<N;i++){if(life[i]<=0){look[i*4+1]=0;continue}any=true;life[i]-=dt;const t=1-max(0,life[i])/span[i],k=Math.exp(-dt*(fall[i]>5?.8:2.6));vel[i*3]*=k;vel[i*3+2]*=k;vel[i*3+1]=vel[i*3+1]*k-fall[i]*dt;
  for(let a=0;a<3;a++)pos[i*3+a]+=vel[i*3+a]*dt;look[i*4]=size[i]+grow[i]*t;look[i*4+1]=dense[i]*(1-t)*min(1,t*12+.2)}
 pts.visible=any;if(any){pts.geometry.attributes.position.needsUpdate=pts.geometry.attributes.look.needsUpdate=true;mat.uniforms.uH.value=h/1.27;mat.uniforms.uCol.value.copy(Sky.U.uHor.value).lerp(new THREE.Color(1,1,1),.1).multiplyScalar(1+.5*Lights.on.value)}};
return api})();
