// Bushes do not stop the car: they burst into leaves, which settle in a pile and fade. The bush grows back after a minute.
const Leaves=(()=>{
const {sin,cos,min,max,hypot,random,PI,exp,floor}=Math,BACK=60,GROW=1.4,MAX=1500,REST=4.5;
const api={near:[],city:[],bursts:0},gone=new Map();let im=null,n=0,size=[.6,1];const leaf=[],o=new THREE.Object3D,col=new THREE.Color,ZERO=new THREE.Matrix4().makeScale(0,0,0);
api.key=(x,z)=>x.toFixed(1)+','+z.toFixed(1);
// how big a bush should be drawn now: 0 while it is gone, growing to 1
api.scale=k=>{const g=gone.get(k);if(!g)return 1;const t=(g.t-BACK)/GROW;return t<=0?0:1-(1-t)**3};
api.busy=()=>{for(const g of gone.values())if(g.t>BACK)return true;return false};
api.init=(scene,parts)=>{const b=new THREE.Box3;for(const [geo,,m] of parts){geo.computeBoundingBox();b.union(geo.boundingBox.clone().applyMatrix4(m))}size=[(b.max.x-b.min.x+b.max.z-b.min.z)/4*.82,b.max.y];
 const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle='#fff';g.beginPath();g.moveTo(32,2);g.bezierCurveTo(58,18,54,46,32,62);g.bezierCurveTo(10,46,6,18,32,2);g.fill();g.strokeStyle='#0004';g.lineWidth=2;g.beginPath();g.moveTo(32,6);g.lineTo(32,60);g.stroke();
 const m=Sky.leaf(new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),alphaTest:.4,side:THREE.DoubleSide,toneMapped:false}));
 im=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1.5),m,MAX);im.frustumCulled=false;im.setColorAt(0,col.set('#fff'));im.count=0;scene.add(im)};
const GREEN=['#4f7a26','#6b9632','#3c6420','#87a83c','#a39a3a','#5b8a2c'];
function burst(b,vx,vz,sound){api.bursts++;const R=size[0]*b.s,H=size[1]*b.s,count=floor(min(150,70+50*b.s)),v=hypot(vx,vz);
 for(let k=0;k<count;k++){const a=random()*PI*2,r=R*Math.sqrt(random()),fly=random()<.32?1:.22,kick=fly*(1+min(v,40)*.09)*(.4+random());
  leaf[n]={x:b.x+cos(a)*r,y:b.y+.15+random()*H,z:b.z+sin(a)*r,vx:cos(a)*kick*1.5+vx*.3*fly*random(),vy:.8+random()*(1.6+min(v,40)*.1)*(fly+.3),vz:sin(a)*kick*1.5+vz*.3*fly*random(),a:random()*6,b:random()*6,c:random()*6,w:(random()-.5)*14,s:.1+random()*.11,t:0,rest:0,ox:b.x,oz:b.z,oy:b.y};
  im.setColorAt(n,col.set(GREEN[floor(random()*GREEN.length)]).convertSRGBToLinear().multiplyScalar(.8+random()*.5));n=(n+1)%MAX}
 im.instanceColor.needsUpdate=true;if(sound)sound(v)}
const inside=(p,x,z,r)=>{let w=0;const m=p.length;for(let i=0;i<m;i+=2){const j=(i+2)%m;w+=p[i]*p[j+1]-p[j]*p[i+1]}const s=w>0?1:-1;for(let i=0;i<m;i+=2){const j=(i+2)%m,ex=p[j]-p[i],ez=p[j+1]-p[i+1];if(s*(ex*(z-p[i+1])-ez*(x-p[i]))<-r*hypot(ex,ez))return false}return true};
// cars: everyone who can hit a bush, as {id,x,y,z,yaw,hl,v}
api.update=(dt,cars,ground,sound,changed)=>{if(!im)return;
 for(const c of cars){const hit=(Cars.info[c.id]||{}).hit;if(!hit)continue;let own=null;
  for(const L of[api.near,api.city])for(const b of L){const r=size[0]*b.s;if(Math.abs(b.x-c.x)>c.hl+r||Math.abs(b.z-c.z)>c.hl+r||c.y>b.y+size[1]*b.s||c.y+1.2<b.y||gone.has(b.k))continue;
   own=own||Solid.place(hit.slice(0,1),c.x,c.y,c.z,c.yaw)[0].p;if(!inside(own,b.x,b.z,r*.8))continue;gone.set(b.k,{t:0,x:b.x,z:b.z,b});burst(b,sin(c.yaw)*c.v,cos(c.yaw)*c.v,sound);changed(b.k)}}
 for(const [k,g] of gone){const was=g.t;g.t+=dt;if(g.t>=BACK&&was<BACK&&cars.some(c=>hypot(c.x-g.x,c.z-g.z)<c.hl+1.5)){g.t=BACK-.5;continue}   // not underneath a car
  if(g.t>BACK){if(g.t>BACK+GROW)gone.delete(k);changed(k)}}
 let last=0;const drag=exp(-2.1*dt);for(let i=0;i<leaf.length;i++){const l=leaf[i];if(!l){continue}
  l.t+=dt;if(!l.rest){l.vx*=drag;l.vz*=drag;l.vy=max(l.vy-7*dt,-1.5-l.s*3);const sway=l.vy<0?1:.2;l.x+=(l.vx+sin(l.t*5+l.a)*.7*sway)*dt;l.z+=(l.vz+cos(l.t*4+l.b)*.7*sway)*dt;l.y+=l.vy*dt;l.a+=l.w*dt*.6;l.b+=l.w*dt;
   if(l.vy<0&&l.y<l.oy+1.2){const y=ground(l.x,l.z)+.03+max(0,1-hypot(l.x-l.ox,l.z-l.oz)/1.3)*.26*((i*7919%97)/97);if(l.y<=y){l.y=y;l.rest=.001;l.a=-PI/2+(random()-.5)*.7;l.b=random()*6;l.c=(random()-.5)*.5}}}
  else l.rest+=dt;
  const fade=l.rest?cl(1-(l.rest-REST-(i%13)*.08)/1.1):l.t>14?0:1;if(!fade){leaf[i]=null;im.setMatrixAt(i,ZERO);continue}
  last=i+1;o.position.set(l.x,l.y,l.z);o.rotation.set(l.a,l.b,l.c,'YXZ');o.scale.setScalar(l.s*fade*1.15);o.updateMatrix();im.setMatrixAt(i,o.matrix)}
 im.visible=last>0;im.count=last;if(last)im.instanceMatrix.needsUpdate=true};
const cl=v=>max(0,min(1,v));
return api})();
