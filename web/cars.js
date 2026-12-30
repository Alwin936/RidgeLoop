// Car catalogue. Data lives in cars/ (cars.json, one detailed model per car, traffic.glb, thumbs.webp),
// or inline in window.CAR_DATA for the single-file build. Uses the global THREE.
const Cars=(()=>{
const {PI,max,min}=Math;
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
async function get(p){
 if(window.CAR_DATA){const v=CAR_DATA[p];return typeof v=='string'?new Response(new Blob([unb64(v)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():v}
 const r=await fetch('cars/'+p);if(!r.ok)throw Error(p+' '+r.status);return p.endsWith('json')?r.json():r.arrayBuffer()}
const parse=buf=>new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf,'',g=>ok(g.scene),no));
let env=null,npcMat=null;
// reflections fade with the daylight, lamps come on with the dark
const seen=new Set(),track=m=>{m.userData.e=m.envMapIntensity;seen.add(m);return m};let shone='';
const api={info:{},npc:{},ids:[],thumbs:''};

// a small sky for paint and glass to reflect
function sky(ren){const s=new THREE.Scene(),g=new THREE.SphereGeometry(50,32,16),p=g.attributes.position,col=[],zen=new THREE.Color(.22,.38,.75),hor=new THREE.Color(.95,.85,.75),gnd=new THREE.Color(.1,.09,.08),c=new THREE.Color;
 for(let i=0;i<p.count;i++){const y=p.getY(i)/50;y>0?c.copy(hor).lerp(zen,Math.pow(y,.55)):c.copy(hor).lerp(gnd,Math.min(1,-y*5));col.push(c.r,c.g,c.b)}
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));s.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
 const sun=new THREE.Mesh(new THREE.SphereGeometry(4,12,8),new THREE.MeshBasicMaterial({color:new THREE.Color(5,3.8,2.6)}));sun.position.set(42,14,13);s.add(sun);
 const pm=new THREE.PMREMGenerator(ren),t=pm.fromScene(s,.03).texture;pm.dispose();return t}

// the converter names each material by what it is
const LOOK={paint:[.27,.42,.95],gloss:[.22,.2,.7],chrome:[.2,.92,1.1],matte:[.75,.05,.3],glow:[.5,0,.3],lamp:[.25,.05,.5],lens:[.1,.2,1],tex:[.5,.12,.5]};
function restyle(m){
 if(m.name=='win')return track(new THREE.MeshStandardMaterial({name:'win',color:0x070c11,roughness:.04,metalness:.7,transparent:true,opacity:.48,depthWrite:false,side:THREE.DoubleSide,envMap:env,envMapIntensity:1.3}));
 const [r,met,e]=LOOK[m.name]||LOOK[m.map?'tex':'matte'];
 Object.assign(m,{roughness:r,metalness:met,envMap:env,envMapIntensity:e,side:THREE.DoubleSide});
 if(m.name=='glow'){m.emissive=new THREE.Color(.25,.25,.25)}
 if(m.name=='lamp'){m.emissive=new THREE.Color(.45,.45,.45);m.emissiveMap=m.map}       // lamps glow in their own colours
 if(m.name=='lens')m.depthWrite=false;
 m.needsUpdate=true;return track(m)}

api.init=async ren=>{
 env=sky(ren);
 const [info,buf,thumbs]=await Promise.all([get('cars.json'),get('traffic.glb'),get('thumbs.webp').catch(()=>null)]);
 api.info=info;api.ids=Object.keys(info);
 if(thumbs)api.thumbs=URL.createObjectURL(new Blob([thumbs],{type:'image/webp'}));
 npcMat=track(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.33,metalness:.35,envMap:env,envMapIntensity:.75,side:THREE.DoubleSide}));
 shone='';
 const root=await parse(buf);root.updateMatrixWorld(true);
 const byName={};root.traverse(o=>{if(info[o.name])byName[o.name]=o});
 for(const id of api.ids){const [body,wheel]=byName[id].children.map(holder=>{let mesh=null;holder.traverse(o=>{if(o.isMesh)mesh=o});
   // bake the decoding transform of the compressed model into one matrix
   const base=new THREE.Matrix4().copy(mesh.matrix);for(let p=mesh.parent;p&&p!==holder;p=p.parent)base.premultiply(p.matrix);
   return{geo:mesh.geometry,base}});
  api.npc[id]={body,wheel}}
};

/* ---------- the detailed car you drive ---------- */
const loaded=new Map();
api.load=id=>{let p=loaded.get(id);if(!p){p=get(id+'.glb').then(parse).then(scene=>{
  const wheels=[],shell=new THREE.Group();
  scene.traverse(o=>{if(!o.isMesh)return;o.material=restyle(o.material);o.castShadow=true;o.frustumCulled=false;if(o.material.transparent)o.renderOrder=2});
  for(const node of[...scene.children]){const k=/^w([0-3])$/.exec(node.name);
   if(!k){shell.add(node);continue}
   const steer=new THREE.Group(),spin=new THREE.Group();steer.position.copy(node.position);steer.add(spin);spin.add(...node.children);wheels[+k[1]]=[steer,spin]}
  // the same meshes, listed for drawing traffic: where each sits relative to the car, or to its wheel hub
  const list=(root,inv)=>{const out=[];root.traverse(o=>{if(o.isMesh)out.push({geo:o.geometry,mat:o.material,base:inv.clone().multiply(o.matrixWorld)})});return out};
  shell.updateMatrixWorld(true);wheels.forEach(([w])=>w.updateMatrixWorld(true));
  // lamps: the parts they fall on get a glowing version of their material
  const body=list(shell,new THREE.Matrix4),lit=new Map();Lights.split(id,body);const byGeo=new Map(body.filter(p=>p.cp).map(p=>[p.geo,p]));
  shell.traverse(o=>{const p=o.isMesh&&byGeo.get(o.geometry);if(!p)return;let m=lit.get(o.material);if(!m){m=o.material.clone();m.envMap=o.material.envMap;m.envMapIntensity=o.material.userData.e;lit.set(o.material,m);Lights.dress(track(m),id,Lights.mine)}o.material=m;o.geometry=Lights.geometry(p)});
  return{shell,wheels,parts:{body,wheel:wheels.map(([,s])=>list(s,s.matrixWorld.clone().invert()))}}});
 loaded.set(id,p);p.catch(()=>loaded.delete(id))}return p};

/* ---------- traffic ---------- */
// Every car uses the full model. The light version stands in only while the full one is still loading, beyond
// `range` metres, and (invisibly) to cast the shadow, which saves drawing the full model twice.
let fleet=null,where=null,busy=0;const count={},near={},SHADE=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false});api.range=160;
// how special a car is: D older cars, C everyday, B sporty or unusual, A expensive, S supercars
api.tier=id=>(api.info[id]||{}).tier||'C';api.TIERS=['S','A','B','C','D'];
// low cars race; SUVs, trucks and vans do not
api.races=id=>['Sedan','Coupe','Hatchback','Sports car'].includes((api.info[id]||{}).body);
api.fuel=i=>({ev:'Electric',hybrid:'Hybrid'})[i.fuel]||'Gas';
/* What a car's real figures mean on the road. The physics move every car as 1450 kg, so power is scaled by the real
   weight; the pull off the line is then found by trying, until the car needs its real time to 60 mph. */
const CAR=1450,perf=new Map(),sim=(F,P,vmax)=>{const dt=.02,o={t60:99,t100:99,quarter:99,d:0};let v=0,t=0;while(t<60&&(o.t100>98||o.quarter>98)){v+=(min(F,P/max(v,5))*(v>vmax-2?.2:1)-200-.42*v*v)/CAR*dt;t+=dt;o.d+=v*dt;if(v>26.82&&o.t60>98)o.t60=t;if(v>44.7&&o.t100>98)o.t100=t;if(o.d>402&&o.quarter>98)o.quarter=t;if(v>=vmax)v=vmax}return o};
api.perf=id=>{let p=perf.get(id);if(p)return p;const i=api.info[id],vmax=i.mph*.44704,cl=v=>max(.04,min(1,v)),lg=(v,best,worst)=>cl(1-Math.log(v/best)/Math.log(worst/best)*.96);
 let P=max(i.hp*745.7*.86*CAR/i.kg,vmax*(200+.42*vmax*vmax)*1.08);while(sim(46000,P,vmax).t60>i.t60&&P<4e6)P*=1.03;
 let lo=2000,hi=46000;for(let n=0;n<18;n++){const m=(lo+hi)/2;sim(m,P,vmax).t60>i.t60?lo=m:hi=m}
 const r=sim(hi,P,vmax),wt=Math.sqrt(1500/i.kg),mu=1.15*i.g,front=6900,rear=7600;
 p={force:hi,power:P,...r,grip:i.g,brake:CAR*26.82*26.82/2/(i.brk*.3048)-200,
  // what the driven tyres could hold on their own; launch control makes up the rest on a dry road
  launch:max(1,hi*1.03/(mu*(i.drive=='awd'?(front+rear)*.9:(i.drive=='fwd'?front:rear)*1.15))),
  // 0 to 1, for the menu
  top:cl(i.mph/265),accel:cl(.4*lg(r.t60,1.9,12)+.35*lg(r.t100,4,42)+.25*lg(r.quarter,9.3,19)),braking:cl((172-i.brk)/82),handling:cl((i.g*.8+i.g*wt*.2-.62)/.72),muscle:cl(Math.sqrt(i.hp/2300))};perf.set(id,p);return p};
// tyres hold more sideways than real ones, and more the faster the car goes: bends can be taken at speed
api.side=v=>{const t=max(0,min(1,(v-8)/42));return 1.25+.85*t*t*(3-2*t)};
api.sheet=(id,big)=>{const n=api.ids.indexOf(id),rows=Math.ceil(api.ids.length/4);return n<0||!api.thumbs?{}:{backgroundImage:'url('+api.thumbs+')',backgroundSize:'400% '+rows*100+'%',backgroundPosition:(n%4)*100/3+'% '+(rows>1?Math.floor(n/4)*100/(rows-1):0)+'%'}};
api.fleet=(scene,room)=>{fleet={};where=scene;for(const id of api.ids){const cap=room(id),make=(part,n)=>{const im=new THREE.InstancedMesh(part.geo,npcMat,n);im.frustumCulled=false;im.castShadow=true;im.count=0;scene.add(im);return im};
  fleet[id]={body:make(api.npc[id].body,cap),wheel:make(api.npc[id].wheel,cap*4),cap,full:null};
  const s=new THREE.InstancedMesh(api.npc[id].body.geo,SHADE,cap);s.frustumCulled=false;s.castShadow=true;s.count=0;scene.add(s);fleet[id].shade=s}};
function furnish(id){const f=fleet[id];if(f.full||f.wait||busy>1||performance.now()<(f.retry||0))return;f.wait=true;busy++;
 api.load(id).then(m=>{const mats=new Map(),own=x=>{let c=mats.get(x);if(!c){c=x.clone();c.envMap=x.envMap;c.envMapIntensity=x.userData.e;track(c);if(c.name=='win')c.opacity=.48;mats.set(x,c)}return c};
  const brakes=f.brakes=new THREE.InstancedBufferAttribute(new Float32Array(f.cap),1),lamp=new Map(),glow=x=>{let c=lamp.get(x);if(!c){c=x.clone();c.envMap=x.envMap;c.envMapIntensity=x.userData.e;track(c);if(c.name=='win')c.opacity=.48;Lights.dress(c,id,null);lamp.set(x,c)}return c};
  const mesh=n=>p=>{const im=new THREE.InstancedMesh(p.cp?Lights.geometry(p,brakes):p.geo,p.cp?glow(p.mat):own(p.mat),n);im.frustumCulled=false;im.count=0;if(p.mat.transparent)im.renderOrder=2;where.add(im);return[im,p.base]};
  f.full={body:m.parts.body.map(mesh(f.cap)),wheel:m.parts.wheel.map(l=>l.map(mesh(f.cap)))}}).catch(e=>{f.retry=performance.now()+15000;console.warn(id,e)}).then(()=>{f.wait=false;busy--})}
const M=new THREE.Matrix4,W=new THREE.Matrix4,R=new THREE.Matrix4,Ry=new THREE.Matrix4;
api.begin=()=>{for(const id of api.ids)count[id]=near[id]=0};
api.put=(id,matrix,spin,steer,dist=0,brake=0)=>{const f=fleet[id];
 if(dist<api.range){if(!f.full)furnish(id);else{const n=near[id];if(n>=f.cap)return;near[id]=n+1;f.brakes.setX(n,brake);const info=api.info[id].wheels;
  for(const [im,base] of f.full.body)im.setMatrixAt(n,M.multiplyMatrices(matrix,base));
  f.shade.setMatrixAt(n,M.multiplyMatrices(matrix,api.npc[id].body.base));
  for(let k=0;k<4;k++){const w=info[k];W.makeTranslation(w.x,w.y,w.z).premultiply(matrix);if(k<2&&steer)W.multiply(Ry.makeRotationY(steer));W.multiply(R.makeRotationX(spin));
   for(const [im,base] of f.full.wheel[k])im.setMatrixAt(n,M.multiplyMatrices(W,base))}
  return}}
 const n=count[id];if(n>=f.cap)return;count[id]=n+1;const part=api.npc[id],wheels=api.info[id].wheels;
 f.body.setMatrixAt(n,M.multiplyMatrices(matrix,part.body.base));
 for(let k=0;k<4;k++){const w=wheels[k],right=w.x<0;
  // one wheel model: turned round for the right-hand side, scaled if the rear tyres are bigger
  W.makeTranslation(w.x,w.y,w.z).premultiply(matrix);
  W.multiply(Ry.makeRotationY((right?PI:0)+(k<2?steer:0)));W.multiply(R.makeRotationX(right?-spin:spin));
  const s=w.y/wheels[0].y;if(s!==1)W.multiply(R.makeScale(1,s,s));
  f.wheel.setMatrixAt(n*4+k,W.multiply(part.wheel.base))}};
const show=(im,n)=>{im.count=n;im.visible=n>0;if(n)im.instanceMatrix.needsUpdate=true};
api.end=()=>{for(const id of api.ids){const f=fleet[id],n=count[id];
 if(f.full){for(const [im] of f.full.body)show(im,near[id]);for(const l of f.full.wheel)for(const [im] of l)show(im,near[id])}if(f.brakes)f.brakes.needsUpdate=true;show(f.shade,near[id]);f.body.count=n;f.wheel.count=n*4;if(n){f.body.instanceMatrix.needsUpdate=true;f.wheel.instanceMatrix.needsUpdate=true}}};
// how many cars were drawn last frame with the full model, and with the light one
api.shine=(k,on)=>{const key=k.toFixed(2)+on.toFixed(2)+seen.size;if(key==shone)return;shone=key;for(const m of seen){m.envMapIntensity=m.userData.e*k;if(m.name=='lamp'||m.name=='glow')m.emissiveIntensity=.6+on*.7}};
api.stats=()=>({full:api.ids.reduce((n,id)=>n+(near[id]||0),0),light:api.ids.reduce((n,id)=>n+(count[id]||0),0)});
return api})();
