// City module: connector roads, terrain hooks, asset cache, chunk streaming, LOD, collisions.
// Data: map.json (layout, bends and hills, buildings, roads), registry.json (asset IDs), chunks.json (street items).
// Blocks are described on a square plan; warp.js says where a point of the plan lies in the world.
// Uses the game's globals: T (THREE), scene, cam, maples, flatG, card, fit.
const City=(()=>{
const {min,max,abs,hypot,floor,PI,sin,cos,sqrt}=Math,cl=(v,a,b)=>max(a,min(b,v)),sm=t=>{t=cl(t,0,1);return t*t*(3-2*t)};
const RW=14,NEAR=170,chunks=new Map(),cache=new Map(),links=[],api={solids:[],bushes:[],links,houses:[],stats:{built:0,dropped:0}};
let cfg,reg,CS,W,H,X0,Z0,Y,P,SL,M,G,ready=false,tick=0,clock=0;

/* ---------- geometry of the map (used by physics and terrain) ---------- */
const has=(i,j)=>!!cfg.districts[i+'_'+j];
// distance to the nearest street or block of the (irregular) city, up to about 500 m
const rims=new Map();
function rim(ci,cj){const k=ci+'_'+cj;let r=rims.get(k);if(r)return r;r=[];if(ci>-6&&cj>-6&&ci<W+6&&cj<H+6)for(let i=ci-5;i<=ci+5;i++)for(let j=cj-5;j<=cj+5;j++)if(has(i,j)&&!(has(i-1,j)&&has(i+1,j)&&has(i,j-1)&&has(i,j+1)))r.push([X0+i*CS,Z0+j*CS]);rims.set(k,r);return r}
function cityD(x,z){const i=floor((x-X0)/CS),j=floor((z-Z0)/CS);if(has(i,j))return 0;let b=1e9;for(const [a,c] of rim(i,j)){const dx=max(a-x,0,x-a-CS-RW),dz=max(c-z,0,z-c-CS-RW),d=dx*dx+dz*dz;if(d<b)b=d}return b<1e9?sqrt(b):1e9}
api.distance=(x,z)=>ready?cityD(x,z):1e9;
// streets that were closed to join two blocks: [i, j, 0 along x / 1 along z] from junction (i,j)
let shut=new Set;const closed=(i,j,t)=>shut.has(i+'_'+j+'_'+t);
// which block a point inside the city belongs to, and where in it; Warp.o then holds the height there
const cellAt={i:0,j:0,x:0,z:0};
function locate(x,z){const p=Warp.back(x,z),i=floor((p[0]-X0)/CS),j=floor((p[1]-Z0)/CS);cellAt.i=i;cellAt.j=j;cellAt.x=p[0]-X0-i*CS;cellAt.z=p[1]-Z0-j*CS;return cellAt}
const strip=c=>c.x<RW&&c.z>=RW?closed(c.i,c.j,1):c.z<RW&&c.x>=RW&&closed(c.i,c.j,0);       // on a closed street
const mids=new Map(),centre=(i,j)=>{const k=i*999+j;let m=mids.get(k);if(!m){const o=Warp.at(X0+(i+.5)*CS,Z0+(j+.5)*CS);mids.set(k,m=[o[0],o[1],o[2]])}return m};
// height of the main road surface near sample k0, and the sideways distance from its centre
function roadAt(x,z,k0){const n=P.length;let best=1e18,k=0;for(let o=-40;o<=40;o++){const i=(k0+o+n)%n,d=(P[i].x-x)**2+(P[i].z-z)**2;if(d<best){best=d;k=i}}
 const p=P[k],dx=x-p.x,dz=z-p.z,f=(dx*p.tx+dz*p.tz)/SL[k],lat=dx*p.tz-dz*p.tx;return{y:p.y+(P[(k+1)%n].y-p.y)*f+cl(lat,-9,9)*p.bank,lat:abs(lat)}}
// side roads come from map.json as centre lines [x, z, height]; at each end they flow into the road they meet
const profile=(l,s)=>{const n=l.pts.length-1,i=cl(floor(s/l.L*n),0,n-1);let k=i;while(k<n-1&&l.pts[k+1][2]<s)k++;while(k>0&&l.pts[k][2]>s)k--;const a=l.pts[k],b=l.pts[k+1];return a[3]+(b[3]-a[3])*cl((s-a[2])/(b[2]-a[2]||1),0,1)};
function meet(e,x,z){if(e.free){const o=e.track&&Tracks.near(x,z,60,Tracks.byId[e.track]);return o?o.y+cl(o.lat,-o.t.half,o.t.half)*o.bank:null}if(e.main!==undefined)return roadAt(x,z,e.main).y;const l=links[e.road],n=near(x,z,60,l);return n?profile(l,n.s):null}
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
api.flat=(x,z,h,dRoad)=>{if(!ready)return h;const d=cityD(x,z);if(!d){Warp.back(x,z);return Warp.o[2]-.95}
 if(d<420)h+=(Y-.6-h)*(d<16?1:(1-sm((d-16)/400))*sm((dRoad-20)/70));
 h=Tracks.flat(x,z,h);
 if(dRoad>18){const n=near(x,z,200);if(n){let b=linkY(n.l,x,z,n.s)-.8;
  if(n.e>13){const o=near(x,z,min(200,n.e*3.2),null,{l:n.l,s:n.s,gap:n.e*2+60});if(o){const p=n.e**-3,q=o.e**-3;b=(b*p+(linkY(o.l,x,z,o.s)-.8)*q)/(p+q)}}   // between two roads: share the slope
  h=b+(h-b)*sm((n.e-13)/cl(abs(h-b)*1.5,60,185))}
  const p=pad(x,z);if(p&&(!n||n.e>12))h=p[0]+(h-p[0])*sm((p[1]-12)/14)}return Tracks.core(x,z)??h};
api.blocked=(x,z)=>{if(!ready)return false;if(cityD(x,z)<18||near(x,z,14)||Tracks.blocked(x,z))return true;const p=pad(x,z);return !!p&&p[1]<13};
// metres to the nearest road, circuit, street or house, 0 when on it
api.clear=(x,z)=>{let c=min(24,World.nearest(x,z).d-11);if(!ready||c<=0)return max(0,c);c=min(c,cityD(x,z)-15);if(c<=0)return 0;const n=near(x,z,38);if(n)c=min(c,n.e-13);const o=Tracks.near(x,z,80);if(o)c=min(c,o.d-o.t.wide[o.i]+4);const p=pad(x,z);if(p)c=min(c,p[1]-14);return max(0,c)};
api.ground=(x,z)=>{if(!ready)return null;const i=floor((x-X0)/CS),j=floor((z-Z0)/CS);
 if(has(i,j)||!cityD(x,z)){const c=locate(x,z),y=Warp.o[2],k=has(c.i,c.j);let e=0;
  if(c.x<RW||c.z<RW||!k){if(strip(c))e=c.x<RW?min(c.z-RW,CS-c.z):min(c.x-RW,CS-c.x);else return y}
  else e=min(closed(c.i,c.j,1)?9:c.x-RW,closed(c.i,c.j,0)?9:c.z-RW,closed(c.i+1,c.j,1)?9:CS-c.x,closed(c.i,c.j+1,0)?9:CS-c.z);
  return y+.15*cl(e/.4,0,1)}
 const d=cityD(x,z);
 const n=near(x,z,12);
 if(n)for(const [e,s] of[[n.l.a,n.s],[n.l.b,n.l.L-n.s]])if(s<40&&e.main!==undefined&&roadAt(x,z,e.main).lat<=7.6)return null;   // the main road owns its own surface
 const track=Tracks.ground(x,z);
 if(n)return max(linkY(n.l,x,z,n.s)-max(0,n.e-7)*.14,track??-1e9);
 if(track!==null)return track;
 return d<14?Y-.6*d/14:null};
api.paved=(x,z)=>ready&&(!!near(x,z,7.5)||Tracks.paved(x,z)||(!cityD(x,z)&&!['park','country'].includes(cfg.districts[here(x,z)])||onStreet(x,z)));
const here=(x,z)=>{const c=locate(x,z);return c.i+'_'+c.j},onStreet=(x,z)=>{if(cityD(x,z))return false;const c=locate(x,z);return !has(c.i,c.j)||c.x<RW||c.z<RW};
api.name=(x,z)=>{if(!ready)return'';if(!cityD(x,z)){const d=cfg.districts[here(x,z)];return d=='country'?'Outskirts':d||''}const o=Tracks.near(x,z,45);if(o)return o.t.name;const n=near(x,z,30);return n?n.l.name:''};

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
 g.strokeStyle='#1d1e2077';for(let i=0;i<22;i++){g.lineWidth=.5+Math.random()*.7;g.beginPath();let x=Math.random()*256,y=Math.random()*2048;g.moveTo(x,y);for(let k=0;k<9;k++){x+=(Math.random()-.5)*15;y+=Math.random()*17;g.lineTo(x,y)}g.stroke()}
 for(let i=0;i<5;i++){const x=(i%2?3.4:10.4)*X,y=(12+i*20+Math.random()*8)*Z;g.fillStyle='#2b2c2e';g.beginPath();g.ellipse(x,y,.36*X,.36*Z,0,0,7);g.fill();g.strokeStyle='#6a6c70';g.lineWidth=2;g.stroke()}   // manholes
 const W='#dcdcd8',Q='#d9a32a',top=cross?7.6:0,end=cross?106.4:114;R(.75,top,.13,end-top,W);R(13.12,top,.13,end-top,W);R(6.72,top,.13,end-top,Q);R(7.15,top,.13,end-top,Q);
 if(cross){for(const z of[1.2,109.8])for(let x=.9;x<13;x+=1.12)R(x,z,.56,3,W);R(7.4,5.6,5.6,.5,W);R(.9,107.9,5.7,.5,W);
  const arrow=(x,z,d)=>{g.save();g.translate(x*X,z*Z);g.scale(X*.9,Z*d*.9);g.fillStyle=W;g.beginPath();g.rect(-.11,0,.22,2.6);g.moveTo(-.42,.1);g.lineTo(0,-1.3);g.lineTo(.42,.1);g.rect(.1,1.2,.75,.2);g.moveTo(.8,.75);g.lineTo(1.4,1.3);g.lineTo(.8,1.85);g.fill();g.restore()};
  arrow(10.1,13,1);arrow(3.7,101,-1)}
 g.globalAlpha=.2;for(let i=0;i<9000;i++){g.fillStyle='#46484c';g.fillRect(Math.random()*256,Math.random()*2048,3,3)}g.globalAlpha=1});
const pic=(n,k,raw)=>{const t=Tex[n].clone();if(!raw)t.encoding=THREE.sRGBEncoding;t.repeat.set(k,k);t.needsUpdate=true;return t};
// our detail pictures keep a height where a normal map has its third direction
const detail=m=>{m.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_maps>',THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale;mapN.z=1.;'))};m.customProgramCacheKey=()=>'detail';return m};
const std=(color,o)=>new THREE.MeshStandardMaterial(Object.assign({color,roughness:.85},o));
const shoulder=(c,o)=>Sky.dust(flat(c,o)),flat=(color,o)=>std(color,Object.assign({side:THREE.DoubleSide},o));
function setup(){
 const rib=canvas(256,64,g=>{speckle(g,256,64,'#c4c4c4',500);g.fillStyle='#8a8a8a';for(let x=0;x<256;x+=8)g.fillRect(x,0,3,64)});
 const paving=canvas(512,512,g=>{speckle(g,512,512,'#a9a7a2',6000);g.fillStyle='#0003';for(let i=0;i<512;i+=12){g.fillRect(i,0,1,512);g.fillRect(0,i,512,1)}});
 paving.wrapS=paving.wrapT=THREE.RepeatWrapping;
 const under=canvas(256,256,g=>{g.fillStyle='#807e79';g.fillRect(0,0,256,256);g.fillStyle='#46484c';g.fillRect(0,0,256,28);g.fillRect(0,0,28,256);g.fillStyle='#d9a829';g.fillRect(28,13,228,2);g.fillRect(13,28,2,228)});
 under.wrapS=under.wrapT=THREE.RepeatWrapping;
 const over=(m,u)=>Object.assign(m,{polygonOffset:true,polygonOffsetFactor:-u,polygonOffsetUnits:-u});
 M={road:over(Sky.road(std(0xffffff,{map:roadTex(true)})),1),lane:over(Sky.road(std(0xffffff,{map:roadTex(false)})),1),link:over(Sky.road(flat(0xffffff,{map:roadTex(false)})),4),cross:over(Sky.road(std(0xffffff,{map:canvas(256,256,g=>{speckle(g,256,256,'#46484c',4000);g.strokeStyle='#1d1e2099';for(let i=0;i<7;i++){g.beginPath();g.moveTo(Math.random()*256,Math.random()*256);g.lineTo(Math.random()*256,Math.random()*256);g.stroke()}})})),1),dirt:shoulder(0x1f1a10,{roughness:1}),
  under:Sky.road(std(0xffffff,{map:under}),.6),walk:Sky.road(std(0xffffff,{map:paving}),.45),kerb:std(0x9b9a95,{side:THREE.DoubleSide}),base:std(0x9a978f,{side:THREE.DoubleSide,roughness:.95,map:canvas(256,256,g=>{speckle(g,256,256,'#b3b0a8',9000);g.fillStyle='#0002';for(let i=0;i<4;i++)g.fillRect(0,i*64,256,2);for(let i=0;i<2;i++)g.fillRect(i*128,0,2,256);for(let i=0;i<14;i++){g.fillStyle='#0000000d';g.fillRect(Math.random()*256,0,3+Math.random()*9,256)}})}),
  plaza:over(Sky.road(std(0xffffff,{map:canvas(256,256,g=>speckle(g,256,256,'#74726d',5000))}),.7),2),yard:over(Sky.road(std(0xffffff,{map:canvas(256,256,g=>speckle(g,256,256,'#55575a',5000))})),2),
  lawn:over(detail(std(0xe4ecd2,{roughness:1,map:pic('grass_c',26),normalMap:pic('grass_n',26,1)})),2),mulch:over(detail(std(0xffffff,{roughness:.95,map:pic('mulch_c',1),normalMap:pic('mulch_n',1,1)})),4),hydrant:std(0xb5241c,{roughness:.38,metalness:.15}),brass:std(0xc9cdd0,{roughness:.35,metalness:.7}),water:over(std(0x2f5f72,{roughness:.08,metalness:.65}),3),path:over(std(0xffffff,{map:paving}),3),
  metal:std(0x454b52,{metalness:.7,roughness:.4}),pole:std(0x8d9499,{metalness:.55,roughness:.45}),house:std(0x15171a,{roughness:.55}),plate:std(0xd8a81c,{roughness:.6}),wood:std(0x7a4f2b),shed:std(0xffffff,{map:rib}),roof:std(0x60666d),tank:std(0xffffff,{metalness:.4,roughness:.5}),
  stone:std(0xcfc8b8),brick:std(0x9a5a45),stripe:std(0xb8352a),glass:std(0x9fc4d4,{metalness:.6,roughness:.15,transparent:true,opacity:.45}),
  lamp:std(0xfff4d0,{emissive:0xffe9a8}),walkman:std(0x000000,{emissive:0xffffff,emissiveIntensity:.8,toneMapped:false}),
  // signal lamps skip tone mapping so their colours stay strong
  ...Object.fromEntries([0,1].flatMap(k=>[['r'+k,0xff1408],['a'+k,0xffa000],['g'+k,0x00e85a]].map(([n,c])=>[n,std(0x000000,{emissive:c,toneMapped:false})])))};
 G={box:new THREE.BoxGeometry(1,1,1).translate(0,.5,0),cyl:new THREE.CylinderGeometry(.5,.5,1,12).translate(0,.5,0),
  disc:new THREE.CylinderGeometry(.5,.5,1,14).rotateX(PI/2).translate(0,.5,0),cone:new THREE.CylinderGeometry(.08,.5,1,4).translate(0,.5,0),plane:new THREE.PlaneGeometry(1,1).rotateX(-PI/2),mound:mound()};}
// merge primitives that share a material, so each prop costs as few draw calls as possible
function prop(list){const by=new Map();for(const [m,w,h,d,x,y,z,g] of list){const geo=(g||G.box).clone().toNonIndexed().scale(w,h,d).translate(x,y,z);(by.get(m)||by.set(m,[]).get(m)).push(geo)}
 return[...by].map(([m,gs])=>{const out=new THREE.BufferGeometry();for(const n of['position','normal','uv']){const size=gs[0].attributes[n].itemSize,v=new Float32Array(gs.reduce((s,g)=>s+g.attributes[n].count*size,0));let o=0;for(const g of gs){v.set(g.attributes[n].array,o);o+=g.attributes[n].array.length}out.setAttribute(n,new THREE.BufferAttribute(v,size))}return[out,m]})}
// a cast-iron fire hydrant, turned on a lathe: foot with bolts, ribbed barrel, bonnet, three capped outlets
function hydrant(){const L=[],lathe=(p,n=32)=>new THREE.LatheGeometry(p.map(([r,y])=>new THREE.Vector2(r,y)),n),round=(a,b,y0,n=5)=>Array.from({length:n+1},(_,k)=>{const t=k/n*PI/2;return[a+(b-a)*(1-cos(t)),y0[0]+(y0[1]-y0[0])*sin(t)]});
 const put=(m,g,x=0,y=0,z=0)=>L.push([m,1,1,1,x,y,z,g]),H=M.hydrant,B=M.brass,hex=(r,h,n=6)=>new THREE.CylinderGeometry(r,r,h,n);
 put(H,lathe([[0,0],[.19,0],[.2,.012],[.2,.04],[.19,.052],[.135,.055],[.125,.075],[.118,.11],[.116,.2],[.114,.4],[.118,.425],[.132,.432],[.137,.445],[.137,.46],[.13,.472],[.12,.478],[.122,.56],[.125,.585],[.155,.592],[.163,.602],[.163,.632],[.156,.642],[.142,.648],...round(.142,.05,[.648,.752],9),[.05,.76],[.046,.775],[0,.778]],40));
 for(let k=0;k<8;k++){const a=k*PI/4+.2;put(B,hex(.014,.022),cos(a)*.168,.062,sin(a)*.168);put(B,hex(.012,.02),cos(a)*.148,.652,sin(a)*.148)}
 put(B,hex(.028,.05,5),0,.8,0);
 for(let k=0;k<12;k++){const a=k*PI/6,g=new THREE.CylinderGeometry(.008,.008,.27,8);put(H,g,cos(a)*.117,.265,sin(a)*.117)}                    // ribs
 // outlets: neck, flange, cap with lugs and a nut; two to the sides and a wide one towards the street
 for(const [ang,r,y,l] of[[0,.055,.5,.115],[PI,.055,.5,.115],[PI/2,.078,.49,.12]]){const turn=g=>g.rotateZ(-PI/2).translate(l,0,0).rotateY(-ang);
  put(H,turn(lathe([[r*.86,-.05],[r*.86,.03],[r*1.18,.034],[r*1.24,.042],[r*1.24,.058],[r*1.16,.064],[r*1.1,.066],[r*1.1,.1],[r*1.02,.112],[r*.7,.12],[r*.34,.124],[0,.125]],28)),0,y,0);
  put(B,turn(hex(r*.27,.034,5).translate(0,.14,0)),0,y,0);for(let k=0;k<4;k++)put(H,turn(new THREE.BoxGeometry(r*.3,.028,r*.42).rotateY(0).translate(r*1.14,.084,0).rotateY(k*PI/2+PI/4)),0,y,0)}
 // the caps hang on chains
 for(const s of[-1,1])for(let k=0;k<9;k++){const t=k/8,g=new THREE.TorusGeometry(.0085,.0026,6,10);if(k%2)g.rotateY(PI/2);put(B,g,s*(.2-.075*t),.44-.055*sin(t*PI)-.012*t,.075*t)}
 return prop(L)}
// bark mulch heaped round the foot of a plant: a low, uneven mound
function mound(){const n=22,p=[],uv=[],ix=[],R=[0,.45,.8,1],Y=[.085,.075,.04,-.05];for(let r=0;r<4;r++)for(let k=0;k<n;k++){const a=k/n*2*PI,w=r?1+.09*sin(a*3+1)+.07*sin(a*5+2.2)+.04*sin(a*9):1,q=R[r]*(r==3?w:1+(w-1)*.6);p.push(cos(a)*q,Y[r]+(r<3?.012*sin(a*4+r*2):0),sin(a)*q);uv.push(cos(a)*q*.8,sin(a)*q*.8)}
 for(let r=0;r<3;r++)for(let k=0;k<n;k++){const a=r*n+k,b=r*n+(k+1)%n;ix.push(a,b,a+n,b,b+n,a+n)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g}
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
 if(id=='hydrant')return hydrant();
 if(id=='busstop')return prop([[M.metal,4,.12,1.6,0,2.5,0],[M.metal,.1,2.5,.1,-1.9,0,-.7],[M.metal,.1,2.5,.1,1.9,0,-.7],[M.glass,3.8,2,.05,0,.35,-.72],[M.wood,2.6,.1,.4,0,.5,-.45]]);
 const text=id.slice(5),plate=std(0xffffff,{map:canvas(512,128,g=>{g.fillStyle='#14523a';g.fillRect(0,0,512,128);g.strokeStyle='#fff';g.lineWidth=6;g.strokeRect(8,8,496,112);g.fillStyle='#fff';g.textAlign='center';g.font='bold 52px system-ui';g.fillText(text,256,82,470)})});
 return prop([[M.metal,.12,3,.12,0,0,0],[plate,3.4,.85,.08,0,2.55,0]])}
// the lowest slices of a building are carried on down into the ground as a concrete foundation, so nothing hangs in the
// air on a slope, or where the model itself starts above street level
const DEEP=7,lows=h=>{let m=1e9;for(const a of h)m=min(m,a[0]);const l=m<.95?.95:m+.1;return h.filter(a=>a[0]<l)};
function foundation(h){const pos=[],nor=[],uv=[];for(const a of lows(h)){const hang=a[0]>.3,y=hang?a[0]+.02:.05,out=hang?.12:.04,n=(a.length-2)/2,p=[];let mx=0,mz=0;for(let i=0;i<n;i++){mx+=a[2+i*2]/n;mz+=a[3+i*2]/n}
   for(let i=0;i<n;i++){const dx=a[2+i*2]-mx,dz=a[3+i*2]-mz,l=hypot(dx,dz)||1;p.push([a[2+i*2]+dx/l*out*1.4,a[3+i*2]+dz/l*out*1.4])}
   let run=0;for(let i=0;i<n;i++){const q=p[i],r=p[(i+1)%n],l=hypot(r[0]-q[0],r[1]-q[1]);if(l<1e-4)continue;let nx=(r[1]-q[1])/l,nz=(q[0]-r[0])/l;if(nx*(q[0]-mx)+nz*(q[1]-mz)<0){nx=-nx;nz=-nz}
    const v=[[q,y,run],[r,y,run+l],[r,-DEEP,run+l],[q,y,run],[r,-DEEP,run+l],[q,-DEEP,run]];for(const [c,Y,u] of v){pos.push(c[0],Y,c[1]);nor.push(nx,0,nz);uv.push(u/4,Y/4)}run+=l}
   if(hang)for(let i=1;i<n-1;i++)for(const c of[p[0],p[i],p[i+1]]){pos.push(c[0],y,c[1]);nor.push(0,1,0);uv.push(c[0]/4,c[1]/4)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g}
// the handful of boxes that follow a building's outline, wrapped in the five pictures baked from the full model
function impostor(r,map){const [w,h,d]=r.size,pos=[],nor=[],uv=[],ix=[],face=(q,n,t)=>{const i=pos.length/3;q.forEach((p,k)=>{pos.push(...p);nor.push(...n);uv.push(...t[k])});ix.push(i,i+1,i+2,i,i+2,i+3)};
 const cell=(c,u,y)=>[(c+cl(u,.004,.996))/4,1/3+cl(y,.003,.997)*2/3],roof=(x,z)=>[cl(x/w+.5,.01,.99)/4,cl(.5-z/d,.01,.99)/3];
 if(r.gable){const [x0,z0,x1,z1,y0,y1]=r.gable,m=(z0+z1)/2,q=[[x1,y0,z1],[x1,y0,z0],[x1,y1,m]],p=[[x0,y0,z0],[x0,y0,z1],[x0,y1,m]];   // pitched roof
  face([...q,q[2]],[1,0,0],[...q,q[2]].map(([,y,z])=>cell(0,.5-z/d,y/h)));face([...p,p[2]],[-1,0,0],[...p,p[2]].map(([,y,z])=>cell(1,.5+z/d,y/h)));
  face([[x0,y0,z1],[x1,y0,z1],[x1,y1,m],[x0,y1,m]],[0,.8,.6],[[x0,z1],[x1,z1],[x1,m],[x0,m]].map(([x,z])=>roof(x,z)));face([[x1,y0,z0],[x0,y0,z0],[x0,y1,m],[x1,y1,m]],[0,.8,-.6],[[x1,z0],[x0,z0],[x0,m],[x1,m]].map(([x,z])=>roof(x,z)))}
 for(const [x0,z0,x1,z1,y0,y1] of r.hull){if(r.gable&&y1>r.gable[4]+.1&&y0<r.gable[5]-.5)continue;const a=y0/h,b=y1/h;
  if(y0<2.4){const q=max(a,.02),L=-DEEP;face([[x1,L,z1],[x1,L,z0],[x1,y0,z0],[x1,y0,z1]],[1,0,0],[z1,z0,z0,z1].map(z=>cell(0,.5-z/d,q)));face([[x0,L,z0],[x0,L,z1],[x0,y0,z1],[x0,y0,z0]],[-1,0,0],[z0,z1,z1,z0].map(z=>cell(1,.5+z/d,q)));
   face([[x0,L,z1],[x1,L,z1],[x1,y0,z1],[x0,y0,z1]],[0,0,1],[x0,x1,x1,x0].map(x=>cell(2,.5+x/w,q)));face([[x1,L,z0],[x0,L,z0],[x0,y0,z0],[x1,y0,z0]],[0,0,-1],[x1,x0,x0,x1].map(x=>cell(3,.5-x/w,q)))}
  face([[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],[1,0,0],[[z1,a],[z0,a],[z0,b],[z1,b]].map(([z,y])=>cell(0,.5-z/d,y)));
  face([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],[-1,0,0],[[z0,a],[z1,a],[z1,b],[z0,b]].map(([z,y])=>cell(1,.5+z/d,y)));
  face([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1],[[x0,a],[x1,a],[x1,b],[x0,b]].map(([x,y])=>cell(2,.5+x/w,y)));
  face([[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1],[[x1,a],[x0,a],[x0,b],[x1,b]].map(([x,y])=>cell(3,.5-x/w,y)));
  face([[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],[0,1,0],[[x0,z1],[x1,z1],[x1,z0],[x0,z0]].map(([x,z])=>roof(x,z)))}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(ix);
 return[[geo,Sky.building(std(0xffffff,{map})),new THREE.Matrix4]]}
const LAMP=new THREE.Vector3(0,7,0);let bulb=null;
const I=new THREE.Matrix4,fixed=[];                       // fixed: shapes of the signs outside the city
// what is drawn far away (cheap) and, separately, close up
const farAsset=id=>once('far:'+id,async()=>{const r=reg[id];
 if(r.far)return{size:r.size,parts:impostor(r,await image(r.far))};
 if(r.type=='round'){const [w,h]=r.size,R=w/2,wall=new THREE.CylinderGeometry(R,R,h,24,1,true).translate(0,h/2,0),roof=new THREE.CircleGeometry(R,24).rotateX(-PI/2).translate(0,h,0);
  return{size:r.size,parts:[[wall,Sky.building(std(0xffffff,{map:await image(r.map),side:THREE.DoubleSide})),I],[roof,M.roof,I],...prop([[M.roof,9,3,9,0,h,0,G.cyl],[M.base,w+.1,DEEP,w+.1,0,-DEEP,0,G.cyl]]).map(([g,m])=>[g,m,I])]}}
 if(r.type)return{size:r.size,parts:procedural(id,r).concat(prop([[M.base,r.size[0]+.1,DEEP+.05,r.size[2]+.1,0,-DEEP,0,r.round?G.cyl:G.box]])).map(([g,m])=>[g,m,I])};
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
 return{[id=='hydrant'?'hi':'detail']:procedural(id).map(([g,m])=>[g,m,I])}});

/* ---------- collision shapes ---------- */
// buildings were measured beforehand (hits.json); street furniture and the simple shapes are measured when first used
const BANDS=[.02,.35,.9,1.6,2.6,4,6,9,14],tall=h=>{const b=BANDS.filter(v=>v<h-.2);b.push(h+.1);return b};
const measure=(parts,keep,o)=>{const t=Solid.soup(parts,keep);let h=0;for(let i=1;i<t.length;i+=3)h=max(h,t[i]);return Solid.wrap(t,tall(h),o)};
const shape=id=>id=='bush'?null:id=='tree'?api.trunk():once('hit:'+(id.startsWith('sign:')?'sign':id),async()=>{const a=await asset(id);return measure(a.hi||a.detail||a.lo,null,{cell:.08,tol:.012})});
let trunk=null;api.trunk=()=>{if(!trunk&&maples.length){const t=Solid.soup(maples.map(([im,b])=>[im.geometry,im.material,b]),(g,m)=>BARK(m));trunk=Solid.wrap(t,[.02,.8,1.8,3],{cell:.06,tol:.02})}return trunk||[]};
const sink=h=>{const l=new Set(lows(h));return h.map(a=>l.has(a)?[-DEEP,...a.slice(1)]:a)},sunk=new Map();
const known=new Map(),outline=id=>{if(hits[id]){if(!sunk.has(id))sunk.set(id,sink(hits[id]));return sunk.get(id)}if(!known.has(id)){known.set(id,null);farAsset(id).then(a=>known.set(id,measure(a.parts,null,{cell:id=='roundtower'?.4:.15,tol:.05})))}return known.get(id)};
let hits={};
// a bush at part of its size: 0 while it is gone
const grow=(c,b,k)=>{for(const [im,base] of c.greens){im.setMatrixAt(b.n,k?m4.multiplyMatrices(place(b.it,X0+c.i*CS,Z0+c.j*CS,.14,b.s*k),base):ZERO);im.instanceMatrix.needsUpdate=true}};
api.bush=(k,s)=>{for(const c of chunks.values())for(const b of c.bushes)if(b.k==k)grow(c,b,s)};
api.outline=outline;api.parts=async id=>((await model(id))||(await farAsset(id))).parts;api.kinds=()=>Object.keys(reg);api.shape=shape;

/* ---------- chunks ---------- */
const UP=new THREE.Vector3(0,1,0),up3=new THREE.Vector3,spin=new THREE.Quaternion,o3=new THREE.Object3D,m4=new THREE.Matrix4,col=new THREE.Color,ZERO=new THREE.Matrix4().makeScale(0,0,0);
// where a street item stands: it keeps its place on the plan and turns with the street it belongs to
const turn=(x,z)=>{const e=[z,CS+RW-x,CS+RW-z,x],k=e.indexOf(min(...e)),o=Warp.o;return k%2?Math.atan2(o[4],o[6]):-Math.atan2(o[5],o[3])};
const pose=(it,ox,oz)=>{const [,x,z,r,s]=it,o=Warp.at(ox+x,oz+z);return[o[0],o[2],o[1],r*PI/180+turn(x,z),s]};
const place=(it,ox,oz,up,s)=>{const p=pose(it,ox,oz);o3.position.set(p[0],p[1]+up,p[2]);o3.rotation.set(0,p[3],0);o3.scale.setScalar(s??p[4]);o3.updateMatrix();return o3.matrix};
function instances(group,[geo,m,base],list,ox,oz,up){const im=new THREE.InstancedMesh(geo,m,list.length);
 list.forEach((it,k)=>{im.setMatrixAt(k,m4.multiplyMatrices(place(it,ox,oz,up),base));im.setColorAt(k,col.set(it[5]||'#ffffff'))});
 im.frustumCulled=false;im.receiveShadow=true;group.add(im);return[im,base]}
// pieces of ground, bent with the plan and collected into one mesh per material
const LINES=(a,b,o,step)=>{const l=[a];for(let q=o+RW-2*step;q<b-.5;q+=step)if(q>a+.5)l.push(q);l.push(b);return l};
class Sheets{constructor(){this.by=new Map()}
 get(m){let g=this.by.get(m);if(!g)this.by.set(m,g={p:[],n:[],t:[],i:[]});return g}
 // a rectangle of the plan, `up` metres above the ground; the picture is turned with streets that run along x
 add(m,u0,v0,u1,v1,up,ox,oz,side,step=7.125,tile){const g=this.get(m),U=LINES(u0,u1,ox,step),V=LINES(v0,v1,oz,step),k=g.p.length/3;
  for(const v of V)for(const u of U){const o=Warp.at(u,v),a=(u-u0)/(u1-u0),b=(v-v0)/(v1-v0);g.p.push(o[0],o[2]+up,o[1]);let nx=o[5]*o[8]-o[7]*o[6],ny=o[3]*o[6]-o[4]*o[5],nz=o[7]*o[4]-o[3]*o[8];const l=hypot(nx,ny,nz);g.n.push(nx/l,ny/l,nz/l);
   if(tile)g.t.push((u-ox)/tile,1-(v-oz)/tile);else side?g.t.push(1-b,1-a):g.t.push(a,1-b)}
  const w=U.length;for(let b=0;b<V.length-1;b++)for(let a=0;a<w-1;a++){const q=k+b*w+a;g.i.push(q,q+w,q+1,q+1,q+w,q+w+1)}}
 // an upright strip along a line of the plan
 wall(m,u0,v0,u1,v1,lo,hi,ox,oz){const g=this.get(m),along=u1>u0,L=along?LINES(u0,u1,ox,7.125):LINES(v0,v1,oz,7.125),k=g.p.length/3;
  for(const q of L){const o=Warp.at(along?q:u0,along?v0:q);for(const y of[lo,hi]){g.p.push(o[0],o[2]+y,o[1]);along?g.n.push(0,0,1):g.n.push(1,0,0);g.t.push(0,0)}}
  for(let a=0;a<L.length-1;a++){const q=k+a*2;g.i.push(q,q+2,q+1,q+1,q+2,q+3)}}
 into(group){for(const [m,g] of this.by){const b=new THREE.BufferGeometry();b.setAttribute('position',new THREE.Float32BufferAttribute(g.p,3));b.setAttribute('normal',new THREE.Float32BufferAttribute(g.n,3));b.setAttribute('uv',new THREE.Float32BufferAttribute(g.t,2));b.setIndex(g.i);const me=new THREE.Mesh(b,m);me.receiveShadow=true;me.frustumCulled=false;me.userData.sheet=true;group.add(me)}}}
async function build(c){
 const data=(await once('chunks',()=>get('chunks.json')))[c.i+'_'+c.j],ids=[...new Set(data.items.map(a=>a[0]))],assets=await Promise.all(ids.map(asset));if(c.dead)return;c.lamps=[];const hits=await Promise.all(ids.map(shape));if(c.dead)return;
 const {i,j}=c,ox=X0+i*CS,oz=Z0+j*CS,g=new THREE.Group(),block=CS-RW,mid=RW+block/2,d=data.district,quiet=d=='country';
 const [main,hi,lo,detail]=[0,1,2,3].map(()=>{const n=new THREE.Group();g.add(n);return n});
 // every street and junction is drawn once, by the first block that touches it
 const G2=new Sheets,sheet=(m,x0,z0,x1,z1,up,side,tile)=>G2.add(m,ox+x0,oz+z0,ox+x1,oz+z1,up,ox,oz,side,undefined,tile),E=CS+RW;
 const plain=(a,b)=>[a,b].every(q=>!q||q=='country'),D=(a,b)=>cfg.districts[a+'_'+b],node=(x,z)=>sheet(M.cross,x,z,x+RW,z+RW,.02);
 // closed streets become a footpath with grass on both sides
 const road=(x,z,t,p,shutUp)=>{const q=t?[RW,z,CS,z+RW]:[x,RW,x+RW,CS];if(!shutUp)return sheet(p?M.lane:M.road,...q,.02,t);sheet(M.walk,...q,.15,t,12);for(const k of[1.2,8.2])t?sheet(M.lawn,RW+4,z+k,CS-4,z+k+4.6,.17,t,RW*4):sheet(M.lawn,x+k,RW+4,x+k+4.6,CS-4,.17,t,RW*4);
  for(const e of[RW,CS])t?rim(e,z,e,z+RW,e==RW?1:-1):rim(x,e,x+RW,e,e==RW?1:-1)};
 // kerbs: a flat top and a face towards the street
 const rim=(x0,z0,x1,z1,s)=>{const a=.25*s,b=-.05*s;x1>x0?(sheet(M.kerb,x0,min(z0+a,z0+b),x1,max(z0+a,z0+b),.166),G2.wall(M.kerb,ox+x0,oz+z0+b,ox+x1,oz+z0+b,-.1,.166,ox,oz)):(sheet(M.kerb,min(x0+a,x0+b),z0,max(x0+a,x0+b),z1,.166),G2.wall(M.kerb,ox+x0+b,oz+z0,ox+x0+b,oz+z1,-.1,.166,ox,oz))};
 road(0,0,false,plain(d,D(i-1,j)),closed(i,j,1));road(0,0,true,plain(d,D(i,j-1)),closed(i,j,0));node(0,0);
 if(!has(i+1,j))road(CS,0,false,quiet);if(!has(i,j+1))road(0,CS,true,quiet);
 if(!has(i+1,j)&&!has(i+1,j-1))node(CS,0);if(!has(i,j+1)&&!has(i-1,j+1))node(0,CS);if(!has(i+1,j+1)&&!has(i+1,j)&&!has(i,j+1))node(CS,CS);
 sheet(quiet?M.lawn:M.walk,RW,RW,CS,CS,.15);
 if(!quiet)sheet(d=='park'||d=='residential'?M.lawn:d=='industrial'?M.yard:M.plaza,RW+4,RW+4,CS-4,CS-4,.17);
 if(d=='park'){sheet(M.path,68,RW+4,74,CS-4,.19);sheet(M.path,RW+4,68,CS-4,74,.19);
  if(!cfg.skyline.some(a=>a[7]==i&&a[8]==j&&a[0]=='monument'))sheet(M.water,29,85,59,107,.21)}
 if(!quiet){if(!closed(i,j,0))rim(RW,RW,CS,RW,1);if(!closed(i,j+1,0))rim(RW,CS,CS,CS,-1);if(!closed(i,j,1))rim(RW,RW,RW,CS,1);if(!closed(i+1,j,1))rim(CS,RW,CS,CS,-1)}
 G2.into(g);
 ids.forEach((id,n)=>{const a=assets[n],list=data.items.filter(it=>it[0]==id);
  for(const [parts,group] of[[a.hi,hi],[a.lo,lo],[a.detail,detail]])if(parts)for(const p of parts){const im=instances(group,p,list,ox,oz,.14);if(id=='bush')c.greens.push(im)}
  list.forEach((it,n)=>{const [wx,y0,wz,a,s]=pose(it,ox,oz),up=y0+.14;
   if(id=='bush'){const k=Leaves.key(wx,wz);c.bushes.push({x:wx,y:up,z:wz,s,k,n,it:list[n]});if(Leaves.scale(k)<1)grow(c,c.bushes[c.bushes.length-1],Leaves.scale(k));return}
   if(hits[ids.indexOf(id)])c.solids.push(...Solid.place(hits[ids.indexOf(id)],wx,up,wz,a,s));
   if(id=='lamp'){const lx=wx+LAMP.x*cos(a)+LAMP.z*sin(a),lz=wz-LAMP.x*sin(a)+LAMP.z*cos(a);c.lamps.push([lx,up+LAMP.y,lz,api.ground(lx,lz)??y0])}})});
 // mulch under everything that grows in a bed or a tree pit
 if(!quiet){const L=data.items.filter(it=>it[0]=='bush'||it[0]=='tree');if(L.length){const im=new THREE.InstancedMesh(G.mound,M.mulch,L.length);L.forEach((it,k)=>{const p=pose(it,ox,oz),o=Warp.o,D=o[3]*o[6]-o[4]*o[5],w=(it[0]=='bush'?.95:1.5)*it[4];
   up3.set((o[5]*o[8]-o[7]*o[6])/D,1,(o[7]*o[4]-o[3]*o[8])/D).normalize();o3.position.set(p[0],p[1]+.17,p[2]);o3.quaternion.setFromUnitVectors(UP,up3).multiply(spin.setFromAxisAngle(UP,p[3]));o3.scale.set(w,1,w);o3.updateMatrix();im.setMatrixAt(k,o3.matrix)});im.frustumCulled=false;im.receiveShadow=true;detail.add(im)}}
 scene.add(g);Object.assign(c,{group:g,hi,lo,detail,sphere:new THREE.Sphere(new THREE.Vector3(centre(i,j)[0],centre(i,j)[2]+80,centre(i,j)[1]),185)});
 api.stats.built++}
function drop(k,c){c.dead=true;api.stats.dropped++;chunks.delete(k);if(!c.group)return;scene.remove(c.group);c.group.traverse(o=>{if(o.isInstancedMesh)o.dispose();else if(o.userData.sheet)o.geometry.dispose()})}

/* ---------- buildings and houses: all of them always visible, the closest ones as full models ---------- */
const kinds=new Map(),all=[];let poolAt=null,poolT=0;
function survey(){for(const [list,house] of[[cfg.skyline,0],[cfg.houses,1]])for(const [id,x,z,y,r,s,tint] of list)all.push({it:[id,x,z,r,s,tint],x,z,y,house});
 for(const b of all){const [id,,,r,s]=b.it,R=reg[id],a=r*PI/180;b.id=id;b.s=s;b.r=r;b.reach=hypot(R.size[0],R.size[2])*s/2;b.cos=cos(a);b.sin=sin(a);b.near=false;
 }}
const spot=b=>{o3.position.set(b.x,b.y,b.z);o3.rotation.set(0,b.r*PI/180,0);o3.scale.setScalar(b.s);o3.updateMatrix();return o3.matrix};
async function skyline(){for(const b of all){let k=kinds.get(b.id);if(!k)kinds.set(b.id,k={list:[],far:[],near:null,on:[]});b.n=k.list.length;k.list.push(b)}
 for(const [id,k] of kinds){const a=await farAsset(id);for(const [geo,m,base] of a.parts){const im=new THREE.InstancedMesh(geo,m,k.list.length);im.frustumCulled=false;im.receiveShadow=true;
   k.list.forEach((b,n)=>{im.setMatrixAt(n,b.near?ZERO:m4.multiplyMatrices(spot(b),base));im.setColorAt(n,col.set(b.it[5]||'#ffffff'))});scene.add(im);k.far.push([im,base])}}}
const CAP=30,BUDGET=[90e3,320e3,520e3,900e3];                // triangles of full models at each graphics setting
function pool(x,z){if(poolAt&&hypot(x-poolAt[0],z-poolAt[1])<7&&poolT>0)return;poolAt=[x,z];poolT=1.5;
 const want=[];for(const b of all){const d=max(0,hypot(b.x-x,b.z-z)-b.reach);if(d<(b.near?NEAR+15:NEAR)&&reg[b.id].far)want.push([d,b])}want.sort((a,b)=>a[0]-b[0]);
 let left=BUDGET[save.q];const next=new Set(),touched=new Set(),used={};
 for(const [d,b] of want){const k=kinds.get(b.id);if(!k)continue;if(!k.near){if(!k.wait&&left>0){k.wait=true;model(b.id).then(m=>{k.near=m.parts.map(([geo,mat,base])=>{const im=new THREE.InstancedMesh(geo,mat,CAP);im.frustumCulled=false;im.castShadow=im.receiveShadow=true;im.setColorAt(0,col.set('#fff'));im.count=0;scene.add(im);return[im,base]});if(hits[b.id]){const im=new THREE.InstancedMesh(foundation(hits[b.id]),M.base,CAP);im.frustumCulled=false;im.receiveShadow=true;im.setColorAt(0,col.set('#fff'));im.count=0;scene.add(im);k.near.push([im,I])}k.tris=m.tris;poolT=0}).catch(e=>{console.error('Building: '+(e.stack||e));setTimeout(()=>k.wait=false,15000)})}continue}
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
   post.updateMatrixWorld(true);{const L=[];post.traverse(o=>{if(o.isMesh)L.push([o.geometry,null,o.matrixWorld])});const t=Solid.soup(L);let a=1e9,b=-1e9;for(let i=1;i<t.length;i+=3){a=min(a,t[i]);b=max(b,t[i])}fixed.push(...Solid.place(Solid.wrap(t,[a,y+2.1,b+.1],{cell:.08}),0,0,0))}}}
 // streets and pavements of blocks that are not loaded, and a sloped verge so the city's edge never shows a step
 const cells=Object.keys(cfg.districts).map(k=>k.split('_').map(Number)),under=new Sheets,row=new Map();
 // neighbouring blocks are drawn as one strip, sampled every 16 m
 for(const [i,j] of cells)(row.get(j)||row.set(j,[]).get(j)).push(i);
 for(const [j,is] of row){is.sort((a,b)=>a-b);for(let a=0;a<is.length;){let b=a;while(is[b+1]===is[b]+1)b++;for(let i=is[a];i<=is[b];i++){const u=X0+i*CS,v=Z0+j*CS;under.add(M.under,u,v,u+CS+(i==is[b]?RW:0),v+CS+(has(i,j+1)?0:RW),-.14,u,v,0,16,CS)}a=b+1}}
 {const g=new THREE.Group();under.into(g);scene.add(g)}
 const v=[],ix=[],quad=(...q)=>{const k=v.length/3;for(const p of q)v.push(...p);ix.push(k,k+1,k+2,k,k+2,k+3)};
 for(const [i,j] of cells){const x=X0+i*CS,z=Z0+j*CS,e=CS+RW,L=Y-.62,w=14;
  if(!has(i-1,j))quad([x,Y,z-w],[x-w,L,z-w],[x-w,L,z+e+w],[x,Y,z+e+w]);if(!has(i+1,j))quad([x+e,Y,z-w],[x+e,Y,z+e+w],[x+e+w,L,z+e+w],[x+e+w,L,z-w]);
  if(!has(i,j-1))quad([x-w,Y,z],[x+e+w,Y,z],[x+e+w,L,z-w],[x-w,L,z-w]);if(!has(i,j+1))quad([x-w,Y,z+e],[x-w,L,z+e+w],[x+e+w,L,z+e+w],[x+e+w,Y,z+e])}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v.map((q,i)=>i%3==1?q-.03:q),3));g.setIndex(ix);g.computeVertexNormals();const verge=new THREE.Mesh(g,flat(0x1d2c0d,{roughness:1}));verge.receiveShadow=true;scene.add(verge)}

api.init=async(road,lengths,onReady)=>{P=road;SL=lengths;try{
 [cfg,reg,hits]=await Promise.all([get('map.json'),get('registry.json'),get('hits.json').catch(()=>({})),Tex.ready,Tracks.load()]);
 CS=cfg.chunk;W=cfg.w;H=cfg.h;[X0,Z0]=cfg.origin;Y=cfg.y;Warp.init(cfg);shut=new Set((cfg.closed||[]).map(c=>c.join('_')));setup();
 links.push(...cfg.roads.map(makeLink));links.forEach(file);for(const h of cfg.houses){const k=floor(h[1]/SQ)+','+floor(h[2]/SQ);(pads.get(k)||pads.set(k,[]).get(k)).push(h)}survey();scenery();Tracks.build(scene,cfg.roads);ready=true;onReady()}catch(e){console.error('City failed to load: '+(e.stack||e))}};

const frustum=new THREE.Frustum,vp=new THREE.Matrix4;let skyStarted=false;
api.update=(dt,x,z)=>{if(!ready||!maples.length)return;clock+=dt;poolT-=dt;
 if(!skyStarted){skyStarted=true;skyline().catch(e=>console.error('Skyline: '+(e.stack||e)))}
 for(const k of[0,1]){const l=Traffic.signal(k);M['r'+k].emissiveIntensity=l=='r'?1.25:.06;M['a'+k].emissiveIntensity=l=='y'?1.25:.06;M['g'+k].emissiveIntensity=l=='g'?1.25:.06}
 const on=Sky.lampsOn||0;if(bulb)bulb.emissiveIntensity=.15+on*2.4;M.lamp.emissiveIntensity=.15+on*1.6;pool(x,z);
 const dist=(i,j)=>{const m=centre(i,j);return hypot(m[0]-x,m[1]-z)};
 if((tick-=dt)<=0){tick=.2;let started=0;
  for(const [k,c] of chunks)if(dist(c.i,c.j)>cfg.unloadRadius)drop(k,c);
  const want=[];{const p=Warp.back(x,z),a=floor((p[0]-X0)/CS),b=floor((p[1]-Z0)/CS);for(let i=a-4;i<=a+4;i++)for(let j=b-4;j<=b+4;j++)if(has(i,j)&&!chunks.has(i+'_'+j)&&dist(i,j)<cfg.loadRadius)want.push([dist(i,j),i,j])}
  for(const [,i,j] of want.sort((a,b)=>a[0]-b[0])){if(started++==2)break;const c={i,j,solids:[],bushes:[],greens:[]};chunks.set(i+'_'+j,c);build(c).catch(e=>console.error('Chunk: '+(e.stack||e)))}}
 frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
 api.solids.length=api.bushes.length=0;const close=b=>b.x0<x+REACH&&b.x1>x-REACH&&b.z0<z+REACH&&b.z1>z-REACH;for(const b of fixed)if(close(b))api.solids.push(b);Tracks.solids(x,z,REACH,api.solids);Tracks.update(x,z);
 for(const c of chunks.values()){if(!c.group)continue;const d=dist(c.i,c.j);
  c.isHi=d<(c.isHi?165:140);c.isDetail=d<(c.isDetail?290:250);c.hi.visible=c.isHi;c.lo.visible=!c.isHi;c.detail.visible=c.isDetail;
  const shade=d<135;if(shade!==c.shade){c.shade=shade;c.group.traverse(o=>{if(o.isInstancedMesh)o.castShadow=shade})}
  c.group.visible=d<150||frustum.intersectsSphere(c.sphere);
  if(d<180){for(const b of c.solids)if(close(b))api.solids.push(b);for(const b of c.bushes)if(abs(b.x-x)<REACH&&abs(b.z-z)<REACH)api.bushes.push(b)}}
 for(const b of all)if(abs(b.x-x)<b.reach+REACH&&abs(b.z-z)<b.reach+REACH){if(!b.solids){const s=outline(b.id);if(!s)continue;b.solids=Solid.place(s,b.x,b.y,b.z,b.r*PI/180,b.s)}for(const q of b.solids)if(close(q))api.solids.push(q)}};
const REACH=26;
// street lamps that are lit nearby: [x, y, z, ground]
api.lamps=()=>{const out=[];for(const c of chunks.values())if(c.detail&&c.detail.visible)out.push(...c.lamps);return out.concat(Tracks.lamps(cam.position.x,cam.position.z))};
api.loaded=()=>[...chunks.values()].filter(c=>c.group).length;
// building outlines for the map
api.footprints=()=>all.map(b=>{const s=reg[b.id].size,w=s[0]*b.s/2,d=s[2]*b.s/2;return[[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,z])=>[b.x+x*b.cos+z*b.sin,b.z-x*b.sin+z*b.cos])});
// a point of the plan in the world: [x, z, height]
api.world=(u,v)=>{const o=Warp.at(u,v);return[o[0],o[1],o[2]]};
api.near=near;api.linkY=linkY;
// street grid for traffic and the map
api.grid=()=>ready?{x0:X0,z0:Z0,cs:CS,w:W,h:H,y:Y,districts:cfg.districts,has,closed}:null;

/* ---------- player interaction ---------- */
api.teleport=S=>{if(!ready)return;const q=links[0].b.city;const o=Warp.at(X0+q[0]*CS+20,Z0+q[1]*CS+10.5);S.x=o[0];S.z=o[1];S.yaw=Warp.yaw(PI/2);S.vx=S.vy=S.r=0;S.h=null;S.i=0};
// reset onto the nearest city street or connector instead of the mountain road
api.reset=S=>{if(!ready)return false;if(Tracks.reset(S))return true;
 if(cityD(S.x,S.z)<=20){let best=1e9,to=null;const p=Warp.back(S.x,S.z),u=p[0],v=p[1],a=floor((u-X0)/CS),b=floor((v-Z0)/CS);
  for(let i=a-1;i<=a+2;i++)for(let j=b-1;j<=b+2;j++)for(const t of[0,1]){if(!(has(i,j)||(t?has(i-1,j):has(i,j-1)))||closed(i,j,t))continue;   // the street from junction (i,j), eastwards or southwards
   const jx=X0+i*CS+7,jz=Z0+j*CS+7,x=t?jx:cl(u,jx,jx+CS),z=t?cl(v,jz,jz+CS):jz,d=hypot(x-u,z-v);if(d<best){best=d;to=t?[x-3.5,z,0]:[x,z+3.5,PI/2]}}
  if(!to)return false;const o=Warp.at(to[0],to[1]);S.x=o[0];S.z=o[1];S.yaw=Warp.yaw(to[2])}
 else{const n=near(S.x,S.z,60);if(!n||min(n.s,n.l.L-n.s)<14&&!(n.l.a.city||n.l.b.city))return false;S.x=n.x-n.dz*3.5;S.z=n.z+n.dx*3.5;S.yaw=Math.atan2(n.dx,n.dz)}
 S.vx=S.vy=S.r=0;S.h=null;return true};
return api})();
