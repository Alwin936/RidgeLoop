// City module: connector roads, terrain hooks, asset cache, chunk streaming, LOD, collisions.
// Data: map.json (layout + radii), registry.json (asset IDs), chunks.json.
// Uses the game's globals: T (THREE), scene, cam, maples, flatG, card, fit.
const City=(()=>{
const {min,max,abs,hypot,floor,PI,sin,cos,sqrt}=Math,cl=(v,a,b)=>max(a,min(b,v)),sm=t=>{t=cl(t,0,1);return t*t*(3-2*t)};
const RW=14,NEAR=170,chunks=new Map(),cache=new Map(),links=[],api={posts:[],boxes:[],links,houses:[],stats:{built:0,dropped:0}};
let cfg,reg,CS,W,H,X0,Z0,Y,P,SL,M,G,ready=false,tick=0,clock=0;

/* ---------- geometry of the map (used by physics and terrain) ---------- */
const key=(x,z)=>floor((x-X0)/CS)+'_'+floor((z-Z0)/CS),has=(i,j)=>!!cfg.districts[i+'_'+j];
// distance to the nearest street or block of the (irregular) city, up to about 500 m
const rims=new Map();
function rim(ci,cj){const k=ci+'_'+cj;let r=rims.get(k);if(r)return r;r=[];if(ci>-6&&cj>-6&&ci<W+6&&cj<H+6)for(let i=ci-5;i<=ci+5;i++)for(let j=cj-5;j<=cj+5;j++)if(has(i,j)&&!(has(i-1,j)&&has(i+1,j)&&has(i,j-1)&&has(i,j+1)))r.push([X0+i*CS,Z0+j*CS]);rims.set(k,r);return r}
function cityD(x,z){const i=floor((x-X0)/CS),j=floor((z-Z0)/CS);if(has(i,j))return 0;let b=1e9;for(const [a,c] of rim(i,j)){const dx=max(a-x,0,x-a-CS-RW),dz=max(c-z,0,z-c-CS-RW),d=dx*dx+dz*dz;if(d<b)b=d}return b<1e9?sqrt(b):1e9}
api.distance=(x,z)=>ready?cityD(x,z):1e9;
// height of the main road surface near sample k0, and the sideways distance from its centre
function roadAt(x,z,k0){const n=P.length;let best=1e18,k=0;for(let o=-40;o<=40;o++){const i=(k0+o+n)%n,d=(P[i].x-x)**2+(P[i].z-z)**2;if(d<best){best=d;k=i}}
 const p=P[k],dx=x-p.x,dz=z-p.z,f=(dx*p.tx+dz*p.tz)/SL[k],lat=dx*p.tz-dz*p.tx;return{y:p.y+(P[(k+1)%n].y-p.y)*f+cl(lat,-9,9)*p.bank,lat:abs(lat)}}
// side roads come from map.json as centre lines [x, z, height]; at each end they flow into the road they meet
const profile=(l,s)=>{const n=l.pts.length-1,i=cl(floor(s/l.L*n),0,n-1);let k=i;while(k<n-1&&l.pts[k+1][2]<s)k++;while(k>0&&l.pts[k][2]>s)k--;const a=l.pts[k],b=l.pts[k+1];return a[3]+(b[3]-a[3])*cl((s-a[2])/(b[2]-a[2]||1),0,1)};
function meet(e,x,z){if(e.main!==undefined)return roadAt(x,z,e.main).y;const l=links[e.road],n=near(x,z,60,l);return n?profile(l,n.s):null}
function linkY(l,x,z,s){let y=profile(l,s);for(const [e,d] of[[l.a,s],[l.b,l.L-s]])if(d<40&&!e.city){const r=meet(e,x,z);if(r!==null)y=r+(y-r)*sm(d/40)}return y}
function makeLink(r){let s=0;const pts=r.pts.map((p,i)=>{if(i)s+=hypot(p[0]-r.pts[i-1][0],p[1]-r.pts[i-1][1]);return[p[0],p[1],s,p[2]]});return{name:r.name,kind:r.kind,a:r.a,b:r.b,pts,L:s,y0:pts[0][3]}}
// every piece of side road, filed by 64 m square
const segs=new Map(),SQ=64;
function file(l,n){for(let i=1;i<l.pts.length;i++){const a=l.pts[i-1],b=l.pts[i],k=floor((a[0]+b[0])/2/SQ)*4096+floor((a[1]+b[1])/2/SQ);(segs.get(k)||segs.set(k,[]).get(k)).push([l,i])}}
// nearest side road within `reach` metres: {e: distance, s: distance along, l, dx, dz}; `only` limits it to one road
function near(x,z,reach,only,skip){let best=null,e=reach;const R=Math.ceil((reach+4)/SQ),ci=floor(x/SQ),cj=floor(z/SQ);
 for(let u=-R;u<=R;u++)for(let v=-R;v<=R;v++){const list=segs.get((ci+u)*4096+cj+v);if(list)for(const [l,i] of list){if(only&&l!==only||skip&&l===skip.l&&abs(l.pts[i][2]-skip.s)<skip.gap)continue;
  const a=l.pts[i-1],c=l.pts[i],vx=c[0]-a[0],vz=c[1]-a[1],len=vx*vx+vz*vz;if(!len)continue;const t=cl(((x-a[0])*vx+(z-a[1])*vz)/len,0,1),ex=x-a[0]-vx*t,ez=z-a[1]-vz*t,d2=ex*ex+ez*ez;
  if(d2<e*e){const d=sqrt(d2);e=d;best={e:d,s:a[2]+(c[2]-a[2])*t,l,dx:vx/sqrt(len),dz:vz/sqrt(len),x:a[0]+vx*t,z:a[1]+vz*t}}}}
 return best}
// level ground under each house
const pads=new Map();
function pad(x,z){let b=null,e=30;const i=floor(x/SQ),j=floor(z/SQ);for(let u=-1;u<2;u++)for(let v=-1;v<2;v++)for(const p of pads.get((i+u)+','+(j+v))||[]){const d=hypot(p[1]-x,p[2]-z);if(d<e){e=d;b=p}}return b&&[b[3],e]}
// terrain shaping: flat under the city, graded beside connectors, untouched under the mountain road
api.flat=(x,z,h,dRoad)=>{if(!ready)return h;const d=cityD(x,z);
 if(d<420)h+=(Y-.6-h)*(d<16?1:(1-sm((d-16)/400))*sm((dRoad-20)/70));
 if(dRoad>18){const n=near(x,z,200);if(n){let b=linkY(n.l,x,z,n.s)-.8;
  if(n.e>13){const o=near(x,z,min(200,n.e*3.2),null,{l:n.l,s:n.s,gap:n.e*2+60});if(o){const p=n.e**-3,q=o.e**-3;b=(b*p+(linkY(o.l,x,z,o.s)-.8)*q)/(p+q)}}   // between two roads: share the slope
  h=b+(h-b)*sm((n.e-13)/cl(abs(h-b)*1.5,60,185))}
  const p=pad(x,z);if(p&&(!n||n.e>12))h=p[0]+(h-p[0])*sm((p[1]-12)/14)}return h};
api.blocked=(x,z)=>{if(!ready)return false;if(cityD(x,z)<18||near(x,z,14))return true;const p=pad(x,z);return !!p&&p[1]<13};
api.ground=(x,z)=>{if(!ready)return null;const i=floor((x-X0)/CS),j=floor((z-Z0)/CS);
 if(has(i,j)){const lx=(x-X0)-i*CS,lz=(z-Z0)-j*CS;return lx<RW||lz<RW?Y:Y+.15*cl(min(lx-RW,lz-RW,CS-lx,CS-lz)/.4,0,1)}
 const d=cityD(x,z);if(!d)return Y;
 const n=near(x,z,12);
 if(n)for(const [e,s] of[[n.l.a,n.s],[n.l.b,n.l.L-n.s]])if(s<40&&e.main!==undefined&&roadAt(x,z,e.main).lat<=7.6)return null;   // the main road owns its own surface
 if(n)return linkY(n.l,x,z,n.s)-max(0,n.e-7)*.14;
 return d<14?Y-.6*d/14:null};
api.paved=(x,z)=>ready&&(!!near(x,z,7.5)||(!cityD(x,z)&&!['park','country'].includes(cfg.districts[key(x,z)])||onStreet(x,z)));
const onStreet=(x,z)=>{if(cityD(x,z))return false;const i=floor((x-X0)/CS),j=floor((z-Z0)/CS);return !has(i,j)||x-X0-i*CS<RW||z-Z0-j*CS<RW};
api.name=(x,z)=>{if(!ready)return'';if(!cityD(x,z)){const d=cfg.districts[key(x,z)];return d=='country'?'Outskirts':d||''}const n=near(x,z,30);return n?n.l.name:''};

/* ---------- asset loading and caching ---------- */
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer;
async function get(p){if(window.CITY_DATA){const v=CITY_DATA[p];return typeof v=='string'?new Response(new Blob([bytes(v)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():v}
 const r=await fetch('city/'+p);if(!r.ok)throw Error(p+' '+r.status);return p.endsWith('json')?r.json():r.arrayBuffer()}
const once=(k,make)=>{let p=cache.get(k);if(!p)cache.set(k,p=make());return p};
function canvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return t}
const image=url=>once(url,async()=>{const buf=await get(url),img=new Image();img.src=URL.createObjectURL(new Blob([buf],{type:'image/webp'}));await img.decode();
 const t=new THREE.Texture(img);t.encoding=THREE.sRGBEncoding;t.anisotropy=4;t.needsUpdate=true;return t});
const gltf=url=>once(url,()=>get(url).then(buf=>new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf,'',g=>{
 g.scene.traverse(o=>{if(o.isLine||o.isPoints)o.visible=false;if(!o.isMesh)return;const a=o.geometry.attributes;for(const k in a)if(!a[k])o.geometry.deleteAttribute(k);
  o.geometry.deleteAttribute('tangent');const m=o.material;m.normalMap=null;m.vertexTangents=false;if(!a.normal)m.flatShading=true;if(a.color)m.vertexColors=true;m.metalness=min(m.metalness,.3);m.roughness=max(m.roughness,.55);m.side=THREE.DoubleSide;m.needsUpdate=true});
 const plain=new Map();g.scene.traverse(o=>{if(!o.isMesh)return;let m=o.material;if(m.isGLTFSpecularGlossinessMaterial){if(!plain.has(m))plain.set(m,std(m.color.getHex(),{name:m.name,map:m.map,flatShading:m.flatShading,vertexColors:m.vertexColors,side:THREE.DoubleSide,alphaTest:m.alphaTest,transparent:m.transparent,opacity:m.opacity}));m=o.material=plain.get(m)}Sky.building(m)});ok(g.scene)},no))));

/* ---------- procedural materials and props ---------- */
function speckle(g,w,h,base,n){g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<n;i++){g.fillStyle=Math.random()<.5?'#00000014':'#ffffff0a';g.fillRect(Math.random()*w,Math.random()*h,2,2)}}
// one block of street, 14 x 114 m: worn tar, tyre tracks, double yellow line, zebra crossings, stop lines and turn arrows
const roadTex=(cross,junction)=>canvas(256,2048,g=>{speckle(g,256,2048,'#46484c',26000);const X=256/14,Z=2048/114,R=(x,z,w,l,c)=>{g.fillStyle=c;g.fillRect(x*X,z*Z,w*X,l*Z)};
 for(const x of[2.2,4.3,9,11.1]){const s=g.createLinearGradient((x-.5)*X,0,(x+.5)*X,0);s.addColorStop(0,'#0000');s.addColorStop(.5,'#00000030');s.addColorStop(1,'#0000');g.fillStyle=s;g.fillRect((x-.5)*X,0,X,2048)}   // darker where the tyres run
 for(let i=0;i<16;i++){const w=1+Math.random()*2.6,l=1.5+Math.random()*7;R(Math.random()*(13-w)+.5,Math.random()*106,w,l,Math.random()<.5?'#2f313455':'#5a5c6044')}                       // repairs
 g.strokeStyle='#1d1e20aa';for(let i=0;i<26;i++){g.lineWidth=1+Math.random();g.beginPath();let x=Math.random()*256,y=Math.random()*2048;g.moveTo(x,y);for(let k=0;k<9;k++){x+=(Math.random()-.5)*26;y+=Math.random()*34;g.lineTo(x,y)}g.stroke()}
 for(let i=0;i<5;i++){const x=(i%2?3.4:10.4)*X,y=(12+i*20+Math.random()*8)*Z;g.fillStyle='#2b2c2e';g.beginPath();g.ellipse(x,y,.36*X,.36*Z,0,0,7);g.fill();g.strokeStyle='#6a6c70';g.lineWidth=2;g.stroke()}   // manholes
 const W='#dcdcd8',Q='#d9a32a',top=cross?7.6:0,end=cross?106.4:114;R(.75,top,.13,end-top,W);R(13.12,top,.13,end-top,W);R(6.72,top,.13,end-top,Q);R(7.15,top,.13,end-top,Q);
 if(cross){for(const z of[1.2,109.8])for(let x=.9;x<13;x+=1.12)R(x,z,.56,3,W);R(7.4,5.6,5.6,.5,W);R(.9,107.9,5.7,.5,W);
  const arrow=(x,z,d)=>{g.save();g.translate(x*X,z*Z);g.scale(X*.9,Z*d*.9);g.fillStyle=W;g.beginPath();g.rect(-.11,0,.22,2.6);g.moveTo(-.42,.1);g.lineTo(0,-1.3);g.lineTo(.42,.1);g.rect(.1,1.2,.75,.2);g.moveTo(.8,.75);g.lineTo(1.4,1.3);g.lineTo(.8,1.85);g.fill();g.restore()};
  arrow(10.1,13,1);arrow(3.7,101,-1)}
 g.globalAlpha=.2;for(let i=0;i<9000;i++){g.fillStyle='#46484c';g.fillRect(Math.random()*256,Math.random()*2048,3,3)}g.globalAlpha=1});
const std=(color,o)=>new THREE.MeshStandardMaterial(Object.assign({color,roughness:.85},o));
const shoulder=(c,o)=>Sky.dust(flat(c,o)),flat=(color,o)=>std(color,Object.assign({side:THREE.DoubleSide},o));
function setup(){
 const rib=canvas(256,64,g=>{speckle(g,256,64,'#c4c4c4',500);g.fillStyle='#8a8a8a';for(let x=0;x<256;x+=8)g.fillRect(x,0,3,64)});
 const paving=canvas(512,512,g=>{speckle(g,512,512,'#a9a7a2',6000);g.fillStyle='#0003';for(let i=0;i<512;i+=12){g.fillRect(i,0,1,512);g.fillRect(0,i,512,1)}});
 const under=canvas(256,256,g=>{g.fillStyle='#807e79';g.fillRect(0,0,256,256);g.fillStyle='#46484c';g.fillRect(0,0,256,28);g.fillRect(0,0,28,256);g.fillStyle='#d9a829';g.fillRect(28,13,228,2);g.fillRect(13,28,2,228)});
 under.wrapS=under.wrapT=THREE.RepeatWrapping;
 const over=(m,u)=>Object.assign(m,{polygonOffset:true,polygonOffsetFactor:-u,polygonOffsetUnits:-u});
 M={road:over(Sky.road(std(0xffffff,{map:roadTex(true)})),1),lane:over(Sky.road(std(0xffffff,{map:roadTex(false)})),1),link:over(Sky.road(flat(0xffffff,{map:roadTex(false)})),4),cross:over(Sky.road(std(0xffffff,{map:canvas(256,256,g=>{speckle(g,256,256,'#46484c',4000);g.strokeStyle='#1d1e2099';for(let i=0;i<7;i++){g.beginPath();g.moveTo(Math.random()*256,Math.random()*256);g.lineTo(Math.random()*256,Math.random()*256);g.stroke()}})})),1),dirt:shoulder(0x1f1a10,{roughness:1}),
  under:Sky.road(std(0xffffff,{map:under}),.6),walk:Sky.road(std(0xffffff,{map:paving}),.45),kerb:std(0x9b9a95),
  plaza:over(Sky.road(std(0xffffff,{map:canvas(256,256,g=>speckle(g,256,256,'#74726d',5000))}),.7),2),yard:over(Sky.road(std(0xffffff,{map:canvas(256,256,g=>speckle(g,256,256,'#55575a',5000))})),2),
  lawn:over(std(0xc4d0b0,{roughness:1,map:(()=>{const t=gAlbedo.clone();t.encoding=THREE.sRGBEncoding;t.repeat.set(26,26);t.needsUpdate=true;return t})()}),2),water:over(std(0x2f5f72,{roughness:.08,metalness:.65}),3),path:over(std(0xffffff,{map:paving}),3),
  metal:std(0x454b52,{metalness:.7,roughness:.4}),pole:std(0x8d9499,{metalness:.55,roughness:.45}),house:std(0x15171a,{roughness:.55}),plate:std(0xd8a81c,{roughness:.6}),wood:std(0x7a4f2b),shed:std(0xffffff,{map:rib}),roof:std(0x60666d),tank:std(0xffffff,{metalness:.4,roughness:.5}),
  stone:std(0xcfc8b8),brick:std(0x9a5a45),stripe:std(0xb8352a),glass:std(0x9fc4d4,{metalness:.6,roughness:.15,transparent:true,opacity:.45}),
  lamp:std(0xfff4d0,{emissive:0xffe9a8}),walkman:std(0x000000,{emissive:0xffffff,emissiveIntensity:.8,toneMapped:false}),
  // signal lamps skip tone mapping so their colours stay strong
  ...Object.fromEntries([0,1].flatMap(k=>[['r'+k,0xff1408],['a'+k,0xffa000],['g'+k,0x00e85a]].map(([n,c])=>[n,std(0x000000,{emissive:c,toneMapped:false})])))};
 G={box:new THREE.BoxGeometry(1,1,1).translate(0,.5,0),cyl:new THREE.CylinderGeometry(.5,.5,1,12).translate(0,.5,0),
  disc:new THREE.CylinderGeometry(.5,.5,1,14).rotateX(PI/2).translate(0,.5,0),cone:new THREE.CylinderGeometry(.08,.5,1,4).translate(0,.5,0),plane:new THREE.PlaneGeometry(1,1).rotateX(-PI/2)};}
// merge primitives that share a material, so each prop costs as few draw calls as possible
function prop(list){const by=new Map();for(const [m,w,h,d,x,y,z,g] of list){const geo=(g||G.box).clone().toNonIndexed().scale(w,h,d).translate(x,y,z);(by.get(m)||by.set(m,[]).get(m)).push(geo)}
 return[...by].map(([m,gs])=>{const out=new THREE.BufferGeometry();for(const n of['position','normal','uv']){const size=gs[0].attributes[n].itemSize,v=new Float32Array(gs.reduce((s,g)=>s+g.attributes[n].count*size,0));let o=0;for(const g of gs){v.set(g.attributes[n].array,o);o+=g.attributes[n].array.length}out.setAttribute(n,new THREE.BufferAttribute(v,size))}return[out,m]})}
function procedural(id,r){const t=r&&r.type;
 if(t=='warehouse')return prop([[M.shed,44,9,26,0,0,0],[M.roof,45,2,27,0,9,0],[M.metal,6,5,.3,-10,0,13],[M.metal,6,5,.3,8,0,13],[M.lamp,1,.3,.2,-1,5.4,13.1]]);
 if(t=='tank')return prop([[M.tank,10,13,10,0,0,0,G.cyl],[M.roof,8,1,8,0,13,0,G.cyl],[M.metal,.3,13,.3,5.1,0,0]]);
 if(t=='chimney')return prop([[M.brick,6,55,6,0,0,0,G.cyl],[M.stripe,6.2,4,6.2,0,44,0,G.cyl],[M.stripe,6.2,4,6.2,0,51,0,G.cyl]]);
 if(t=='monument')return prop([[M.stone,14,1.2,14,0,0,0],[M.stone,10,1.2,10,0,1.2,0],[M.stone,6,4,6,0,2.4,0],[M.stone,4.5,52,4.5,0,6.4,0,G.cone],[M.lamp,.6,1.4,.6,0,58.4,0]]);
 if(id=='signal0'||id=='signal1'){const k=id.slice(6),h=.3,L=[];
  // three lamps with hoods in a black housing on a yellow plate, seen from the front (+z) at x,y,z
  const head=(x,y,z)=>{L.push([M.plate,.62,1.42,.03,x,y-.71,z-.17],[M.house,.42,1.2,.26,x,y-.6,z-.02]);['r','a','g'].forEach((c,n)=>{const v=y+.38-n*.38;L.push([M[c+k],h,h,.04,x,v-h/2,z+.12,G.disc],[M.house,.36,.035,.24,x,v+.16,z+.22],[M.house,.03,.2,.2,x-.17,v-.04,z+.2],[M.house,.03,.2,.2,x+.17,v-.04,z+.2])})};
  // galvanised pole on the far right corner, a long arm over the road with two heads, one more on the pole, and lights for people on foot
  L.push([M.pole,.42,.5,.42,0,0,0,G.cyl],[M.pole,.24,6.6,.24,0,0,0,G.cyl],[M.pole,6.2,.16,.16,-3.1,6.05,0],[M.pole,2.6,.07,.07,-1.3,6.75,0],[M.house,.36,.42,.24,.02,2.45,.28],[M.walkman,.2,.26,.03,.02,2.53,.41]);head(-5.7,6.13,.14);head(-2.7,6.13,.14);head(0,4,.3);return prop(L)}
 if(id=='hydrant')return prop([[M.stripe,.32,.7,.32,0,0,0,G.cyl],[M.stripe,.55,.16,.18,0,.4,0],[M.stripe,.24,.18,.24,0,.7,0,G.cyl]]);
 if(id=='busstop')return prop([[M.metal,4,.12,1.6,0,2.5,0],[M.metal,.1,2.5,.1,-1.9,0,-.7],[M.metal,.1,2.5,.1,1.9,0,-.7],[M.glass,3.8,2,.05,0,.35,-.72],[M.wood,2.6,.1,.4,0,.5,-.45]]);
 const text=id.slice(5),plate=std(0xffffff,{map:canvas(512,128,g=>{g.fillStyle='#14523a';g.fillRect(0,0,512,128);g.strokeStyle='#fff';g.lineWidth=6;g.strokeRect(8,8,496,112);g.fillStyle='#fff';g.textAlign='center';g.font='bold 52px system-ui';g.fillText(text,256,82,470)})});
 return prop([[M.metal,.12,3,.12,0,0,0],[plate,3.4,.85,.08,0,2.55,0]])}
// the handful of boxes that follow a building's outline, wrapped in the five pictures baked from the full model
function impostor(r,map){const [w,h,d]=r.size,pos=[],nor=[],uv=[],ix=[],face=(q,n,t)=>{const i=pos.length/3;q.forEach((p,k)=>{pos.push(...p);nor.push(...n);uv.push(...t[k])});ix.push(i,i+1,i+2,i,i+2,i+3)};
 const cell=(c,u,y)=>[(c+cl(u,.004,.996))/4,1/3+cl(y,.003,.997)*2/3],roof=(x,z)=>[cl(x/w+.5,.01,.99)/4,cl(.5-z/d,.01,.99)/3];
 if(r.gable){const [x0,z0,x1,z1,y0,y1]=r.gable,m=(z0+z1)/2,q=[[x1,y0,z1],[x1,y0,z0],[x1,y1,m]],p=[[x0,y0,z0],[x0,y0,z1],[x0,y1,m]];   // pitched roof
  face([...q,q[2]],[1,0,0],[...q,q[2]].map(([,y,z])=>cell(0,.5-z/d,y/h)));face([...p,p[2]],[-1,0,0],[...p,p[2]].map(([,y,z])=>cell(1,.5+z/d,y/h)));
  face([[x0,y0,z1],[x1,y0,z1],[x1,y1,m],[x0,y1,m]],[0,.8,.6],[[x0,z1],[x1,z1],[x1,m],[x0,m]].map(([x,z])=>roof(x,z)));face([[x1,y0,z0],[x0,y0,z0],[x0,y1,m],[x1,y1,m]],[0,.8,-.6],[[x1,z0],[x0,z0],[x0,m],[x1,m]].map(([x,z])=>roof(x,z)))}
 for(const [x0,z0,x1,z1,y0,y1] of r.hull){if(r.gable&&y1>r.gable[4]+.1&&y0<r.gable[5]-.5)continue;const a=y0/h,b=y1/h;
  face([[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],[1,0,0],[[z1,a],[z0,a],[z0,b],[z1,b]].map(([z,y])=>cell(0,.5-z/d,y)));
  face([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],[-1,0,0],[[z0,a],[z1,a],[z1,b],[z0,b]].map(([z,y])=>cell(1,.5+z/d,y)));
  face([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1],[[x0,a],[x1,a],[x1,b],[x0,b]].map(([x,y])=>cell(2,.5+x/w,y)));
  face([[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1],[[x1,a],[x0,a],[x0,b],[x1,b]].map(([x,y])=>cell(3,.5-x/w,y)));
  face([[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],[0,1,0],[[x0,z1],[x1,z1],[x1,z0],[x0,z0]].map(([x,z])=>roof(x,z)))}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(ix);
 return[[geo,Sky.building(std(0xffffff,{map})),new THREE.Matrix4]]}
const LAMP=new THREE.Vector3(0,7,0);let bulb=null;
const I=new THREE.Matrix4,fixed=[];                       // fixed: posts of the signs outside the city
// what is drawn far away (cheap) and, separately, close up
const farAsset=id=>once('far:'+id,async()=>{const r=reg[id];
 if(r.far)return{size:r.size,parts:impostor(r,await image(r.far))};
 if(r.type=='round'){const [w,h]=r.size,R=w/2,wall=new THREE.CylinderGeometry(R,R,h,24,1,true).translate(0,h/2,0),roof=new THREE.CircleGeometry(R,24).rotateX(-PI/2).translate(0,h,0);
  return{size:r.size,parts:[[wall,Sky.building(std(0xffffff,{map:await image(r.map),side:THREE.DoubleSide})),I],[roof,M.roof,I],...prop([[M.roof,9,3,9,0,h,0,G.cyl]]).map(([g,m])=>[g,m,I])]}}
 if(r.type)return{size:r.size,parts:procedural(id,r).map(([g,m])=>[g,m,I])};
 // either a named model inside a shared file, or a whole file scaled to the given height
 const root=await gltf(r.url),node=r.node?root.getObjectByName(r.node).clone():fit(root.clone(),r.height,0,'y');if(r.node)node.position.set(0,0,0);node.updateMatrixWorld(true);const parts=[];
 node.traverse(o=>{if(o.isMesh&&o.visible)parts.push([o.geometry,o.material,o.matrixWorld.clone()])});return{size:r.size,parts}});
// the full model of a building, for close up
const model=id=>once('near:'+id,async()=>{const r=reg[id];if(!r.far)return null;const file=await gltf(r.url),parts=[];let root;
 if(r.node){root=file.getObjectByName(r.node).clone();root.updateMatrixWorld(true)}else{root=fit(file.clone(),r.height,0,'y');root.updateMatrixWorld(true)}
 let tris=0;root.traverse(o=>{if(!o.isMesh||!o.visible)return;if(!r.node){const b=new THREE.Box3().setFromObject(o);if(b.max.y-b.min.y<=.3)return}parts.push([o.geometry,o.material,o.matrixWorld.clone()]);tris+=(o.geometry.index||o.geometry.attributes.position).count/3});return{parts,tris}});
const asset=id=>once('prop:'+id,async()=>{
 if(id=='tree'){const leaf=Sky.leaf(new THREE.MeshBasicMaterial({map:card.map,side:THREE.DoubleSide,alphaTest:.4,toneMapped:false}));
  return{hi:maples.map(([im,base])=>[im.geometry,Sky.dust(im.material.clone()),base]),lo:[[flatG,leaf,I]]}}
 if(id=='bush')return{hi:bushParts};                    // only drawn in nearby blocks
 if(id=='lamp'||id=='bench'||id=='bin'){const node=(await gltf('assets/props.glb')).getObjectByName(id).clone(),parts=[];node.position.set(0,0,0);
  if(id=='lamp')node.rotation.y=PI;                    // the arm reaches over the street
  node.updateMatrixWorld(true);node.traverse(o=>{if(!o.isMesh)return;if(o.material.name=='lamp_light'){o.material.emissive.set(0xffe9a8);bulb=o.material;const b=new THREE.Box3().setFromObject(o);b.getCenter(LAMP)}parts.push([o.geometry,o.material,o.matrixWorld.clone()])});
  return id=='lamp'?{detail:parts}:{hi:parts}}         // benches and bins only in nearby blocks
 return{detail:procedural(id).map(([g,m])=>[g,m,I])}});

/* ---------- chunks ---------- */
const o3=new THREE.Object3D,m4=new THREE.Matrix4,col=new THREE.Color,ZERO=new THREE.Matrix4().makeScale(0,0,0);
const place=([,x,z,r,s],ox,oz,y)=>{o3.position.set(ox+x,y,oz+z);o3.rotation.set(0,r*PI/180,0);o3.scale.setScalar(s);o3.updateMatrix();return o3.matrix};
function instances(group,[geo,m,base],list,ox,oz,y){const im=new THREE.InstancedMesh(geo,m,list.length);
 list.forEach((it,k)=>{im.setMatrixAt(k,m4.multiplyMatrices(place(it,ox,oz,y),base));im.setColorAt(k,col.set(it[5]||'#ffffff'))});
 im.frustumCulled=false;im.receiveShadow=true;group.add(im)}
function slab(group,m,w,d,x,y,z,turn){const me=new THREE.Mesh(G.plane,m);me.scale.set(w,1,d);me.rotation.y=turn?PI/2:0;me.position.set(x,y,z);me.receiveShadow=true;group.add(me)}
async function build(c){
 const data=(await once('chunks',()=>get('chunks.json')))[c.i+'_'+c.j],ids=[...new Set(data.items.map(a=>a[0]))],assets=await Promise.all(ids.map(asset));if(c.dead)return;c.lamps=[];
 const {i,j}=c,ox=X0+i*CS,oz=Z0+j*CS,g=new THREE.Group(),block=CS-RW,mid=RW+block/2,d=data.district,quiet=d=='country';
 const [main,hi,lo,detail]=[0,1,2,3].map(()=>{const n=new THREE.Group();g.add(n);return n});
 // every street and junction is drawn once, by the first block that touches it
 const plain=(a,b)=>[a,b].every(q=>!q||q=='country'),D=(a,b)=>cfg.districts[a+'_'+b],road=(x,z,turn,p)=>slab(g,p?M.lane:M.road,RW,block,ox+x,Y+.02,oz+z,turn),node=(x,z)=>slab(g,M.cross,RW,RW,ox+x,Y+.02,oz+z);
 road(7,mid,false,plain(d,D(i-1,j)));road(mid,7,true,plain(d,D(i,j-1)));node(7,7);
 if(!has(i+1,j))road(CS+7,mid,false,quiet);if(!has(i,j+1))road(mid,CS+7,true,quiet);
 if(!has(i+1,j)&&!has(i+1,j-1))node(CS+7,7);if(!has(i,j+1)&&!has(i-1,j+1))node(7,CS+7);if(!has(i+1,j+1)&&!has(i+1,j)&&!has(i,j+1))node(CS+7,CS+7);
 slab(g,quiet?M.lawn:M.walk,block,block,ox+mid,Y+.15,oz+mid);
 if(!quiet)slab(g,d=='park'||d=='residential'?M.lawn:d=='industrial'?M.yard:M.plaza,block-8,block-8,ox+mid,Y+.16,oz+mid);
 if(d=='park'){slab(g,M.path,6,block-8,ox+71,Y+.17,oz+mid);slab(g,M.path,block-8,6,ox+mid,Y+.17,oz+71);
  if(!cfg.skyline.some(a=>a[0]==i&&a[1]==j&&a[2]=='monument'))slab(g,M.water,30,22,ox+44,Y+.18,oz+96)}
 if(!quiet)for(const [a,b,w,dd] of[[mid,RW+.1,block,.3],[mid,CS-.1,block,.3],[RW+.1,mid,.3,block],[CS-.1,mid,.3,block]]){const k=new THREE.Mesh(G.box,M.kerb);k.scale.set(w,.165,dd);k.position.set(ox+a,Y,oz+b);g.add(k)}
 ids.forEach((id,n)=>{const a=assets[n],list=data.items.filter(it=>it[0]==id);
  for(const [parts,group] of[[a.hi,hi],[a.lo,lo],[a.detail,detail]])if(parts)for(const p of parts)instances(group,p,list,ox,oz,Y+.14);
  for(const [,x,z,r,s] of list){const wx=ox+x,wz=oz+z;
   if(id=='tree')c.posts.push([wx,Y,wz,s]);else if(id=='bush')c.posts.push([wx,Y,wz,s*1.7]);else if(id=='lamp'||id.startsWith('signal')||id.startsWith('sign:')||id=='hydrant')c.posts.push([wx,Y,wz,.5]);
   if(id=='lamp'){const a=r*PI/180;c.lamps.push([wx+LAMP.x*cos(a)+LAMP.z*sin(a),Y+.14+LAMP.y,wz-LAMP.x*sin(a)+LAMP.z*cos(a),Y])}
   if(id=='bin')c.posts.push([wx,Y,wz,.95]);else if(id=='bench'||id=='busstop'){const a=r*PI/180,cs=cos(a),sn=sin(a),b=id=='bench';   // both ends (and the middle) of the bench, both legs of the shelter
    for(const [u,v] of b?[[-.75,0],[0,0],[.75,0]]:[[-1.9,-.7],[1.9,-.7]])c.posts.push([wx+u*cs+v*sn,Y,wz-u*sn+v*cs,b?.8:.5])}}});
 scene.add(g);Object.assign(c,{group:g,hi,lo,detail,sphere:new THREE.Sphere(new THREE.Vector3(ox+CS/2,Y+80,oz+CS/2),175)});
 api.stats.built++}
function drop(k,c){c.dead=true;api.stats.dropped++;chunks.delete(k);if(!c.group)return;scene.remove(c.group);c.group.traverse(o=>{if(o.isInstancedMesh)o.dispose()})}

/* ---------- buildings and houses: all of them always visible, the closest ones as full models ---------- */
const kinds=new Map(),all=[];let poolAt=null,poolT=0;
function survey(){for(const [i,j,...it] of cfg.skyline)all.push({it,x:X0+i*CS+it[1],z:Z0+j*CS+it[2],y:Y+.14});for(const [id,x,z,y,r,s,tint] of cfg.houses)all.push({it:[id,x,z,r,s,tint],x,z,y,house:1});
 for(const b of all){const [id,,,r,s]=b.it,R=reg[id],a=r*PI/180;b.id=id;b.s=s;b.r=r;b.reach=hypot(R.size[0],R.size[2])*s/2;b.cos=cos(a);b.sin=sin(a);b.near=false;
  const walls=R.walls||(R.round?[[-R.size[0]/2,-R.size[0]/2,R.size[0]/2,R.size[0]/2]]:R.hull?R.hull.filter(h=>h[4]<1&&h[5]>1):[[-R.size[0]/2,-R.size[2]/2,R.size[0]/2,R.size[2]/2]]);
  b.boxes=walls.map(w=>({x:b.x,z:b.z,cos:b.cos,sin:b.sin,w:w.slice(0,4).map(v=>v*s*(R.walls?1:.97)),top:b.y+(w[5]&&R.hull&&!R.walls?R.size[1]:R.size[1])*s,R:R.round?R.size[0]*s*.47:0,reach:b.reach}))}}
const spot=b=>{o3.position.set(b.x,b.y,b.z);o3.rotation.set(0,b.r*PI/180,0);o3.scale.setScalar(b.s);o3.updateMatrix();return o3.matrix};
async function skyline(){for(const b of all){let k=kinds.get(b.id);if(!k)kinds.set(b.id,k={list:[],far:[],near:null,on:[]});b.n=k.list.length;k.list.push(b)}
 for(const [id,k] of kinds){const a=await farAsset(id);for(const [geo,m,base] of a.parts){const im=new THREE.InstancedMesh(geo,m,k.list.length);im.frustumCulled=false;im.receiveShadow=true;
   k.list.forEach((b,n)=>{im.setMatrixAt(n,b.near?ZERO:m4.multiplyMatrices(spot(b),base));im.setColorAt(n,col.set(b.it[5]||'#ffffff'))});scene.add(im);k.far.push([im,base])}}}
const CAP=30,BUDGET=[90e3,320e3,520e3,900e3];                // triangles of full models at each graphics setting
function pool(x,z){if(poolAt&&hypot(x-poolAt[0],z-poolAt[1])<7&&poolT>0)return;poolAt=[x,z];poolT=1.5;
 const want=[];for(const b of all){const d=max(0,hypot(b.x-x,b.z-z)-b.reach);if(d<(b.near?NEAR+15:NEAR)&&reg[b.id].far)want.push([d,b])}want.sort((a,b)=>a[0]-b[0]);
 let left=BUDGET[save.q];const next=new Set(),touched=new Set(),used={};
 for(const [d,b] of want){const k=kinds.get(b.id);if(!k)continue;if(!k.near){if(!k.wait&&left>0){k.wait=true;model(b.id).then(m=>{k.near=m.parts.map(([geo,mat,base])=>{const im=new THREE.InstancedMesh(geo,mat,CAP);im.frustumCulled=false;im.castShadow=im.receiveShadow=true;im.setColorAt(0,col.set('#fff'));im.count=0;scene.add(im);return[im,base]});k.tris=m.tris;poolT=0}).catch(e=>{console.error('Building: '+(e.stack||e));setTimeout(()=>k.wait=false,15000)})}continue}
  if(left<k.tris&&d>25||(used[b.id]||0)>=CAP)continue;left-=k.tris;used[b.id]=(used[b.id]||0)+1;next.add(b)}
 for(const b of all)if(b.near!==next.has(b)){b.near=!b.near;const k=kinds.get(b.id);touched.add(k);for(const [im,base] of k.far){im.setMatrixAt(b.n,b.near?ZERO:m4.multiplyMatrices(spot(b),base));im.instanceMatrix.needsUpdate=true}}
 for(const k of touched){const on=k.list.filter(b=>b.near);for(const [im,base] of k.near){on.forEach((b,n)=>{im.setMatrixAt(n,m4.multiplyMatrices(spot(b),base));im.setColorAt(n,col.set(b.it[5]||'#ffffff'))});im.count=on.length;im.visible=on.length>0;im.instanceMatrix.needsUpdate=im.instanceColor.needsUpdate=true}}
 api.stats.near=next.size;api.stats.tris=BUDGET[save.q]-left}

/* ---------- fixed scenery: connector roads, ground under the grid, edges ---------- */
function ribbon(rows,m,uvOf){const v=[],uv=[],ix=[],w=rows[0].length;rows.forEach((row,i)=>row.forEach((p,k)=>{v.push(...p);uv.push(...uvOf(i,k))}));
 for(let i=0;i<rows.length-1;i++)for(let k=0;k<w-1;k++){const a=i*w+k;ix.push(a,a+w,a+1,a+1,a+w,a+w+1)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();
 const me=new THREE.Mesh(g,m);me.receiveShadow=true;scene.add(me)}
function scenery(){
 M.link.map.wrapT=THREE.RepeatWrapping;
 for(const l of links){const n=l.pts.length,side=l.pts.map((p,i)=>{const a=l.pts[max(i-1,0)],b=l.pts[min(i+1,n-1)];let dx=b[0]-a[0],dz=b[1]-a[1];
   if(!i&&l.a.d)[dx,dz]=l.a.d;if(i==n-1&&l.b.d)[dx,dz]=[-l.b.d[0],-l.b.d[1]];                    // square to the road it meets
   const q=hypot(dx,dz);return[-dz/q,dx/q]});
  const row=(offs,from,to)=>{const out=[];for(let i=from;i<=to;i++){const p=l.pts[i],[sx,sz]=side[i];out.push(offs.map(o=>{const x=p[0]+sx*o,z=p[1]+sz*o;return[x,linkY(l,x,z,p[2])-max(0,abs(o)-7)*.14+.02,z]}))}return out};
  for(let i=0;i<n-1;i+=60){const e=min(n-1,i+60);ribbon(row([-7,-3.5,0,3.5,7],i,e),M.link,(k,c)=>[c/4,l.pts[i+k][2]/114]);
   for(const s of[-1,1])ribbon(row([7*s,12*s],i,e),M.dirt,()=>[0,0])}
  // signs where it leaves a main or country road
  for(const [e,k,o] of[[l.a,3,1],[l.b,n-4,-1]]){if(e.city)continue;const p=l.pts[k],[sx,sz]=side[k],town=(o>0?l.b:l.a).city,text=town?'CITY '+(l.L/1000).toFixed(1)+' km':l.name.toUpperCase();
   const post=new THREE.Group(),face=new THREE.Mesh(new THREE.PlaneGeometry(5,1.6),new THREE.MeshStandardMaterial({roughness:.6,map:canvas(512,164,g=>{g.fillStyle='#14523a';g.fillRect(0,0,512,164);g.strokeStyle='#fff';g.lineWidth=5;g.strokeRect(7,7,498,150);g.fillStyle='#fff';g.font='bold 74px system-ui';g.textAlign='center';g.fillText(text,256,108,470)})}));
   // two faces back to back so the text reads correctly from both directions, on two legs
   const back=face.clone();face.position.z=.02;back.position.z=-.02;back.rotation.y=PI;post.add(face,back);
   for(const x of[-2,2]){const leg=new THREE.Mesh(G.box,M.metal);leg.scale.set(.16,3.2,.16);leg.position.set(x,-4,0);post.add(leg)}
   const x=p[0]+sx*11,z=p[1]+sz*11,y=linkY(l,p[0],p[1],p[2]);post.position.set(x,y+3,z);post.rotation.y=Math.atan2(sx,sz)+PI/2;scene.add(post);
   for(const a of[-2,2])fixed.push([x+cos(post.rotation.y)*a,y,z-sin(post.rotation.y)*a,.6])}}
 // streets and pavements of blocks that are not loaded, and a sloped verge so the city's edge never shows a step
 const cells=Object.keys(cfg.districts).map(k=>k.split('_').map(Number)),size=CS+RW,geo=new THREE.PlaneGeometry(size,size).rotateX(-PI/2).translate(size/2,0,size/2),uv=geo.attributes.uv,f=size/CS;
 for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*f,1-(1-uv.getY(i))*f);
 const base=new THREE.InstancedMesh(geo,M.under,cells.length);cells.forEach(([i,j],n)=>base.setMatrixAt(n,m4.makeTranslation(X0+i*CS,Y-.12,Z0+j*CS)));base.frustumCulled=false;base.receiveShadow=true;scene.add(base);
 const v=[],ix=[],quad=(...q)=>{const k=v.length/3;for(const p of q)v.push(...p);ix.push(k,k+1,k+2,k,k+2,k+3)};
 for(const [i,j] of cells){const x=X0+i*CS,z=Z0+j*CS,e=CS+RW,L=Y-.62,w=14;
  if(!has(i-1,j))quad([x,Y,z-w],[x-w,L,z-w],[x-w,L,z+e+w],[x,Y,z+e+w]);if(!has(i+1,j))quad([x+e,Y,z-w],[x+e,Y,z+e+w],[x+e+w,L,z+e+w],[x+e+w,L,z-w]);
  if(!has(i,j-1))quad([x-w,Y,z],[x+e+w,Y,z],[x+e+w,L,z-w],[x-w,L,z-w]);if(!has(i,j+1))quad([x-w,Y,z+e],[x-w,L,z+e+w],[x+e+w,L,z+e+w],[x+e+w,Y,z+e])}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v.map((q,i)=>i%3==1?q-.03:q),3));g.setIndex(ix);g.computeVertexNormals();const verge=new THREE.Mesh(g,flat(0x1d2c0d,{roughness:1}));verge.receiveShadow=true;scene.add(verge)}

api.init=async(road,lengths,onReady)=>{P=road;SL=lengths;try{
 [cfg,reg]=await Promise.all([get('map.json'),get('registry.json')]);
 CS=cfg.chunk;W=cfg.w;H=cfg.h;[X0,Z0]=cfg.origin;Y=cfg.y;setup();
 links.push(...cfg.roads.map(makeLink));links.forEach(file);for(const h of cfg.houses){const k=floor(h[1]/SQ)+','+floor(h[2]/SQ);(pads.get(k)||pads.set(k,[]).get(k)).push(h)}survey();scenery();ready=true;onReady()}catch(e){console.error('City failed to load: '+(e.stack||e))}};

const frustum=new THREE.Frustum,vp=new THREE.Matrix4;let skyStarted=false;
api.update=(dt,x,z)=>{if(!ready||!maples.length)return;clock+=dt;poolT-=dt;
 if(!skyStarted){skyStarted=true;skyline().catch(e=>console.error('Skyline: '+(e.stack||e)))}
 for(const k of[0,1]){const l=Traffic.signal(k);M['r'+k].emissiveIntensity=l=='r'?1.25:.06;M['a'+k].emissiveIntensity=l=='y'?1.25:.06;M['g'+k].emissiveIntensity=l=='g'?1.25:.06}
 const on=Sky.lampsOn||0;if(bulb)bulb.emissiveIntensity=.15+on*2.4;M.lamp.emissiveIntensity=.15+on*1.6;pool(x,z);
 const dist=(i,j)=>hypot(X0+(i+.5)*CS-x,Z0+(j+.5)*CS-z);
 if((tick-=dt)<=0){tick=.2;let started=0;
  for(const [k,c] of chunks)if(dist(c.i,c.j)>cfg.unloadRadius)drop(k,c);
  const want=[];{const a=floor((x-X0)/CS),b=floor((z-Z0)/CS);for(let i=a-4;i<=a+4;i++)for(let j=b-4;j<=b+4;j++)if(has(i,j)&&!chunks.has(i+'_'+j)&&dist(i,j)<cfg.loadRadius)want.push([dist(i,j),i,j])}
  for(const [,i,j] of want.sort((a,b)=>a[0]-b[0])){if(started++==2)break;const c={i,j,posts:[]};chunks.set(i+'_'+j,c);build(c).catch(e=>console.error('Chunk: '+(e.stack||e)))}}
 frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
 api.posts.length=0;api.boxes.length=0;
 for(const p of fixed)if(abs(p[0]-x)<25&&abs(p[2]-z)<25)api.posts.push(p);
 for(const c of chunks.values()){if(!c.group)continue;const d=dist(c.i,c.j);
  c.isHi=d<(c.isHi?165:140);c.isDetail=d<(c.isDetail?290:250);c.hi.visible=c.isHi;c.lo.visible=!c.isHi;c.detail.visible=c.isDetail;
  const shade=d<135;if(shade!==c.shade){c.shade=shade;c.group.traverse(o=>{if(o.isInstancedMesh)o.castShadow=shade})}
  c.group.visible=d<150||frustum.intersectsSphere(c.sphere);
  if(d<180){for(const p of c.posts)if(abs(p[0]-x)<25&&abs(p[2]-z)<25)api.posts.push(p)}}
 for(const b of all)if(abs(b.x-x)<60&&abs(b.z-z)<60)api.boxes.push(...b.boxes)};
// street lamps that are lit nearby: [x, y, z, ground]
api.lamps=()=>{const out=[];for(const c of chunks.values())if(c.detail&&c.detail.visible)out.push(...c.lamps);return out};
api.loaded=()=>[...chunks.values()].filter(c=>c.group).length;
// building outlines for the map
api.footprints=()=>all.map(b=>{const q=b.r%180==90,s=reg[b.id].size,w=s[q?2:0]*b.s/2,d=s[q?0:2]*b.s/2;return[b.x-w,b.z-d,b.x+w,b.z+d]});
api.near=near;api.linkY=linkY;
// street grid for traffic and the map
api.grid=()=>ready?{x0:X0,z0:Z0,cs:CS,w:W,h:H,y:Y,districts:cfg.districts,has}:null;

/* ---------- player interaction ---------- */
// two circles (nose and tail) against building footprints
api.collide=(S,bump)=>{const e=S.hl-.95,r=min(S.hw,1.05)-.05;for(const f of e>1.5?[e,0,-e]:[e,-e])for(const b of api.boxes){if(S.h>b.top)continue;const s=sin(S.yaw),c=cos(S.yaw),gx=S.x+s*f-b.x,gz=S.z+c*f-b.z;if(abs(gx)>b.reach+3||abs(gz)>b.reach+3)continue;
 const px=gx*b.cos-gz*b.sin,pz=gx*b.sin+gz*b.cos,[x0,z0,x1,z1]=b.w,R=b.R;                      // into the building's own directions
 if(px<x0-r-.05||px>x1+r+.05||pz<z0-r-.05||pz>z1+r+.05)continue;
 let nx,nz,pen;
 if(R){nx=px;nz=pz;const d=hypot(nx,nz)||1;pen=R+r-d;nx/=d;nz/=d}
 else{nx=px-cl(px,x0,x1);nz=pz-cl(pz,z0,z1);const d=hypot(nx,nz);pen=r-d;
  if(!d){const e=[px-x0,x1-px,pz-z0,z1-pz],m=min(...e),q=e.indexOf(m);nx=[-1,1,0,0][q];nz=[0,0,-1,1][q];pen=m+r}else{nx/=d;nz/=d}}
 if(pen<=0)continue;[nx,nz]=[nx*b.cos+nz*b.sin,-nx*b.sin+nz*b.cos];S.x+=nx*pen;S.z+=nz*pen;let wx=s*S.vx+c*S.vy,wz=c*S.vx-s*S.vy;const vn=wx*nx+wz*nz;
 if(vn<0){wx-=1.25*vn*nx;wz-=1.25*vn*nz;S.vx=wx*s+wz*c;S.vy=wx*c-wz*s;S.r-=f*(nx*c-nz*s)*vn*.07;bump(-vn)}}};
api.clip=(p,g)=>{const inside=()=>api.boxes.some(b=>{if(p.y>b.top)return false;const gx=p.x-b.x,gz=p.z-b.z,x=gx*b.cos-gz*b.sin,z=gx*b.sin+gz*b.cos,w=b.w;return x>w[0]-.4&&x<w[2]+.4&&z>w[1]-.4&&z<w[3]+.4});for(let k=0;k<6&&inside();k++)p.lerp(g,.22)};
api.teleport=S=>{if(!ready)return;const q=links[0].b.city;S.x=X0+q[0]*CS+20;S.z=Z0+q[1]*CS+10.5;S.yaw=PI/2;S.vx=S.vy=S.r=0;S.h=null;S.i=0};
// reset onto the nearest city street or connector instead of the mountain road
api.reset=S=>{if(!ready)return false;
 if(cityD(S.x,S.z)<=20){let best=1e9,to=null;const a=floor((S.x-X0)/CS),b=floor((S.z-Z0)/CS);
  for(let i=a-1;i<=a+2;i++)for(let j=b-1;j<=b+2;j++)for(const t of[0,1]){if(!(has(i,j)||(t?has(i-1,j):has(i,j-1))))continue;   // the street from junction (i,j), eastwards or southwards
   const jx=X0+i*CS+7,jz=Z0+j*CS+7,x=t?jx:cl(S.x,jx,jx+CS),z=t?cl(S.z,jz,jz+CS):jz,d=hypot(x-S.x,z-S.z);if(d<best){best=d;to=t?[x-3.5,z,0]:[x,z+3.5,PI/2]}}
  if(!to)return false;[S.x,S.z,S.yaw]=to}
 else{const n=near(S.x,S.z,60);if(!n||min(n.s,n.l.L-n.s)<14&&!(n.l.a.city||n.l.b.city))return false;S.x=n.x-n.dz*3.5;S.z=n.z+n.dx*3.5;S.yaw=Math.atan2(n.dx,n.dz)}
 S.vx=S.vy=S.r=0;S.h=null;return true};
return api})();
