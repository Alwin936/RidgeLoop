// The raceway: five circuits south of the loop road (designed by tracks.mjs, stored in race/tracks.json).
// Shapes the land under them, draws them, and answers where on a circuit a point is.
const Tracks=(()=>{
const {hypot,abs,min,max,floor,PI,sqrt,sin,cos,atan2}=Math,cl=(v,a,b)=>max(a,min(b,v)),sm=t=>(t=cl(t,0,1),t*t*(3-2*t));
const api={list:[],byId:{},ready:false},SQ=64,cells=new Map(),walls=new Map(),DROP=.5,LOW=.65;
let box=null,scene=null;const key=(x,z)=>floor(x/SQ)*8192+floor(z/SQ);
const cellOf=(m,x,z)=>m.get(key(x,z))||m.set(key(x,z),[]).get(key(x,z));
api.load=async()=>{const data=window.RACE_DATA||await(await fetch('race/tracks.json')).json();
 for(const d of data){const n=d.pts.length,t={...d,n,half:d.w/2,step:d.len/n,wide:new Float32Array(n),K:new Float32Array(n)};api.list.push(t);api.byId[d.id]=t;
  t.p=d.pts.map((q,i)=>{const a=d.pts[(i-1+n)%n],b=d.pts[(i+1)%n],l=hypot(b[0]-a[0],b[1]-a[1]);return{x:q[0],z:q[1],y:q[2],bank:q[3],e:q[4],tx:(b[0]-a[0])/l,tz:(b[1]-a[1])/l,i,t}});
  let area=0;for(let i=0;i<n;i++){const a=t.p[i],b=t.p[(i+1)%n],h=t.p[(i+3)%n],g=t.p[(i-3+n)%n];area+=a.x*b.z-b.x*a.z;t.K[i]=atan2(g.tz*h.tx-g.tx*h.tz,g.tx*h.tx+g.tz*h.tz)/(6*t.step);   // + bends to the left (+x when driving +z)
   const f=min(i,n-i);t.wide[i]=t.half+14+32*sm(1-(f-26)/14)}
  t.out=area>0?1:-1;                                                   // side of the track that faces away from the infield
  for(const q of t.p){cellOf(cells,q.x,q.z).push(q);if(!box)box=[1e9,1e9,-1e9,-1e9];box=[min(box[0],q.x-170),min(box[1],q.z-170),max(box[2],q.x+170),max(box[3],q.z+170)]}}
 api.ready=true};
const off=(x,z)=>!box||x<box[0]||z<box[1]||x>box[2]||z>box[3];
// the closest point of any circuit within `reach`: {t, i, f, s, lat, d, y, bank, tx, tz}; lat > 0 is left
api.near=(x,z,reach=40,only)=>{if(off(x,z))return null;let b=null,e=(reach+4)**2;const R=Math.ceil((reach+4)/SQ);
 for(let u=-R;u<=R;u++)for(let v=-R;v<=R;v++){const l=cells.get(key(x+u*SQ,z+v*SQ));if(l)for(const q of l){if(only&&q.t!==only)continue;const d=(q.x-x)**2+(q.z-z)**2;if(d<e){e=d;b=q}}}
 return b&&on(b.t,b.i,x,z,reach)};
function on(t,i,x,z,reach=1e9){const n=t.n;let q=t.p[i];if((x-q.x)*q.tx+(z-q.z)*q.tz<0){i=(i-1+n)%n;q=t.p[i]}const r=t.p[(i+1)%n],vx=r.x-q.x,vz=r.z-q.z,f=cl(((x-q.x)*vx+(z-q.z)*vz)/(vx*vx+vz*vz),0,1);
 let tx=q.tx+(r.tx-q.tx)*f,tz=q.tz+(r.tz-q.tz)*f;const l=hypot(tx,tz);tx/=l;tz/=l;const dx=x-q.x-vx*f,dz=z-q.z-vz*f,lat=dx*tz-dz*tx,d=hypot(dx,dz);
 return d>reach?null:{t,i,f,s:(i+f)*t.step,lat,d,y:q.y+(r.y-q.y)*f,bank:q.bank+(r.bank-q.bank)*f,e:q.e+(r.e-q.e)*f,tx,tz}}
// the same, searching only around sample `i` of circuit `t` (cheap, for cars that move along it)
api.along=(t,i,x,z,span=6)=>{let b=i,e=1e18;for(let k=-span;k<=span;k++){const j=(i+k+t.n)%t.n,q=t.p[j],d=(q.x-x)**2+(q.z-z)**2;if(d<e){e=d;b=j}}return on(t,b,x,z)};
// a point s metres round the circuit and lat metres left of the middle
api.at=(t,s,lat=0)=>{const u=((s/t.step)%t.n+t.n)%t.n,i=floor(u)%t.n,f=u-floor(u),q=t.p[i],r=t.p[(i+1)%t.n],tx=q.tx+(r.tx-q.tx)*f,tz=q.tz+(r.tz-q.tz)*f,l=hypot(tx,tz),bank=q.bank+(r.bank-q.bank)*f;
 return{i,f,x:q.x+(r.x-q.x)*f+tz/l*lat,z:q.z+(r.z-q.z)*f-tx/l*lat,y:q.y+(r.y-q.y)*f+lat*bank,yaw:atan2(tx,tz),bank,e:q.e+(r.e-q.e)*f,grade:(r.y-q.y)/t.step}};
const surf=(o,lat)=>o.y+cl(lat,-o.t.half-6,o.t.half+6)*o.bank;
/* ---------- land ---------- */
api.flat=(x,z,h)=>{if(off(x,z))return h;let d2=1e9,b=null,sw=0,sy=0;for(let u=-3;u<=3;u++)for(let v=-3;v<=3;v++){const l=cells.get(key(x+u*SQ,z+v*SQ));if(l)for(const q of l){const e=(q.x-x)**2+(q.z-z)**2+1;if(e<d2){d2=e;b=q}if(e<4e4){const w=1/(e*e*e);sw+=w;sy+=w*q.y}}}
 if(!b||d2>166*166)return h;const o=on(b.t,b.i,x,z),F=b.t.wide[b.i],near=surf(o,o.lat)-LOW,y=near+(sy/sw-LOW-near)*sm((o.d-F)/20);return y+(h-y)*sm((o.d-F)/cl(abs(h-y)*1.5,50,162-F))};
// the strip beside the track, whatever else shaped the land there
api.core=(x,z)=>{const o=api.near(x,z,24);return o&&o.d<o.t.half+12?surf(o,o.lat)-LOW:null};
api.ground=(x,z)=>{const o=api.near(x,z,18);if(!o||o.d>o.t.half+7)return null;return surf(o,o.lat)-DROP*sm((abs(o.lat)-o.t.half)/7)};
api.paved=(x,z)=>{const o=api.near(x,z,12);return !!o&&abs(o.lat)<o.t.half+.35};
api.blocked=(x,z)=>{const o=api.near(x,z,52);return !!o&&o.d<o.t.wide[o.i]+3};
api.solids=(x,z,R,to)=>{if(off(x,z))return;for(let u=-1;u<2;u++)for(let v=-1;v<2;v++){const l=walls.get(key(x+u*SQ,z+v*SQ));if(l)for(const b of l)if(b.x0<x+R&&b.x1>x-R&&b.z0<z+R&&b.z1>z-R)to.push(b)}};
// back onto the track, facing the right way
api.reset=S=>{const o=api.near(S.x,S.z,60);if(!o)return false;const q=api.at(o.t,o.s,0);S.x=q.x;S.z=q.z;S.yaw=q.yaw;S.vx=S.vy=S.r=0;S.h=null;return true};
api.lamps=(x,z)=>{const out=[];if(!off(x,z))for(const t of api.list)if(t.show)for(const l of t.lamps)if(abs(l[0]-x)<700&&abs(l[2]-z)<700)out.push(l);return out};
/* ---------- things to see ---------- */
const canvas=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return t};
const std=(o)=>new THREE.MeshStandardMaterial(Object.assign({roughness:.8,side:THREE.DoubleSide},o));
let M=null;
function materials(){const speck=(g,w,h,base,n)=>{g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<n;i++){const v=Math.random();g.fillStyle=v<.5?'#0003':'#ffffff14';g.fillRect(Math.random()*w,Math.random()*h,1+v*2,1+v*2)}};
 M={road:Sky.road(std({map:canvas(512,512,(g,w,h)=>{speck(g,w,h,'#3f4146',9000);
    const r=g.createLinearGradient(0,0,w,0);r.addColorStop(0,'#0000');r.addColorStop(.3,'#0000003a');r.addColorStop(.5,'#00000018');r.addColorStop(.7,'#0000003a');r.addColorStop(1,'#0000');g.fillStyle=r;g.fillRect(0,0,w,h);    // rubber laid down by racing cars
    g.fillStyle='#e8e8e4';g.fillRect(7,0,7,h);g.fillRect(w-14,0,7,h)}),polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),
  side:Sky.dust?std({color:0x4a4334,map:canvas(256,256,(g,w,h)=>speck(g,w,h,'#8f8671',7000)),roughness:1}):0,
  kerb:std({map:canvas(64,128,(g,w,h)=>{g.fillStyle='#c22622';g.fillRect(0,0,w,h/2);g.fillStyle='#e9e6df';g.fillRect(0,h/2,w,h/2)}),roughness:.6,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),
  rail:std({color:0xa9b0b6,metalness:.55,roughness:.45,map:canvas(256,64,(g,w,h)=>{const q=g.createLinearGradient(0,0,0,h);[[0,'#777'],[.18,'#eee'],[.36,'#888'],[.5,'#bbb'],[.64,'#eee'],[.82,'#888'],[1,'#666']].forEach(a=>q.addColorStop(...a));g.fillStyle=q;g.fillRect(0,0,w,h);g.fillStyle='#4448';g.fillRect(0,0,4,h)})}),
  paint:std({map:canvas(512,512,(g,w,h)=>{g.clearRect(0,0,w,h);const n=16;for(let i=0;i<n;i++)for(let j=0;j<4;j++){g.fillStyle=(i+j)%2?'#111':'#f4f4f0';g.fillRect(i*w/n,j*h/4,w/n,h/4)}}),polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),
  white:std({color:0xe8e8e4,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),apron:Sky.road(std({map:canvas(256,256,(g,w,h)=>{speck(g,w,h,'#5c5e60',5000);g.strokeStyle='#3336';g.strokeRect(0,0,w,h)})})),
  steel:std({color:0x7d858c,metalness:.6,roughness:.45}),dark:std({color:0x23272d,roughness:.6}),tyre:std({color:0x17181a,roughness:.95}),band:std({color:0xe4e2dc,roughness:.7}),
  lamp:std({color:0xfff4e0,emissive:0xfff0d0,emissiveIntensity:0}),arrow:std({map:canvas(256,128,(g,w,h)=>{g.fillStyle='#c81e1e';g.fillRect(0,0,w,h);g.fillStyle='#fff';for(const x of[20,100,180]){g.beginPath();g.moveTo(x,14);g.lineTo(x+22,14);g.lineTo(x+56,64);g.lineTo(x+22,114);g.lineTo(x,114);g.lineTo(x+34,64);g.fill()}}),roughness:.5}),
  seats:std({map:canvas(512,256,(g,w,h)=>{g.fillStyle='#39424d';g.fillRect(0,0,w,h);for(let j=0;j<16;j++)for(let i=0;i<64;i++){const full=Math.random()<.55;g.fillStyle=full?['#c9553d','#e0d6c2','#3f6fae','#e3b341','#4d8a57','#9a9fa6','#ddd','#2b2f36'][floor(Math.random()*8)]:'#2f5f9e';g.fillRect(i*8+1,j*16+2,6,11);if(full){g.fillStyle=['#e8b796','#b57f5c','#7a5138'][floor(Math.random()*3)];g.fillRect(i*8+2,j*16+1,4,4)}}})}),
  pits:std({map:canvas(1024,128,(g,w,h)=>{g.fillStyle='#dfe3e6';g.fillRect(0,0,w,h);g.fillStyle='#b3261e';g.fillRect(0,46,w,10);g.fillStyle='#243442';for(let i=0;i<16;i++)g.fillRect(i*64+6,8,52,28);for(let i=0;i<16;i++){g.fillStyle=i%5==1?'#15191d':'#8d979f';g.fillRect(i*64+6,64,52,64);g.strokeStyle='#0004';for(let k=72;k<128;k+=8){g.beginPath();g.moveTo(i*64+6,k);g.lineTo(i*64+58,k);g.stroke()}}}),roughness:.6}),
  red:[0,1,2,3,4].map(()=>new THREE.MeshBasicMaterial({color:0x2a0505,toneMapped:false}))};}
function strip(group,rows,m,uvOf,cast){const v=[],uv=[],ix=[],w=rows[0].length;rows.forEach((r,i)=>r.forEach((p,k)=>{v.push(...p);uv.push(...uvOf(i,k))}));
 for(let i=0;i<rows.length-1;i++)for(let k=0;k<w-1;k++){const a=i*w+k;ix.push(a,a+w,a+1,a+1,a+w,a+w+1)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();
 {const a=g.attributes.normal;let s=0;for(let i=1;i<a.array.length;i+=3)s+=a.array[i];if(s<-1){for(let i=0;i<a.array.length;i++)a.array[i]*=-1;for(let i=0;i<ix.length;i+=3){const q=ix[i];ix[i]=ix[i+1];ix[i+1]=q}g.setIndex(ix)}}
 const me=new THREE.Mesh(g,m);me.receiveShadow=true;me.castShadow=!!cast;group.add(me);return me}
const wall=(p,y0,y1)=>{const b={y0,y1,p,x0:1e9,x1:-1e9,z0:1e9,z1:-1e9};for(let i=0;i<p.length;i+=2){b.x0=min(b.x0,p[i]);b.x1=max(b.x1,p[i]);b.z0=min(b.z0,p[i+1]);b.z1=max(b.z1,p[i+1])}cellOf(walls,(b.x0+b.x1)/2,(b.z0+b.z1)/2).push(b)};
// roads: the access roads that end at a circuit, so that no fence stands in their way
api.build=(sc,roads)=>{scene=sc;materials();for(const t of api.list)draw(t,roads.filter(r=>r.a.track==t.id).map(r=>r.a.k))};
function draw(t,gates){const {n,half:H,p}=t,G=new THREE.Group();scene.add(G);t.group=G;t.lamps=[];
 const pt=(i,o,dy=0)=>{const q=p[(i%n+n)%n];return[q.x+q.tz*o,q.y+cl(o,-H-6,H+6)*q.bank+dy,q.z-q.tx*o]},low=o=>-DROP*sm((abs(o)-H)/7);
 const open=i=>gates.every(g=>{const d=abs(((i-g)%n+n+n/2)%n-n/2);return d>3.2});
 for(let a=0;a<n;a+=80){const m=min(80,n-a),rows=o=>Array.from({length:m+1},(_,i)=>o.map(([x,y])=>pt(a+i,x,y)));
  strip(G,rows([-1,-.5,0,.5,1].map(f=>[f*H,0])),M.road,(i,k)=>[k/4,(a+i)*t.step/12]);
  for(const s of[-1,1])strip(G,rows([0,2,4.5,7].map(o=>[s*(H+o),low(H+o)])),M.side,(i,k)=>[k*.6,(a+i)*t.step/5])}
 // red and white kerbs through every real bend, inside and out; fences, tyres and arrows where cars would run wide
 const run=(test,f)=>{let i=0;const z=[];for(let k=0;k<n;k++)z.push(!!test(k));let s0=z.findIndex((v,k)=>!v&&z[(k+1)%n]);if(z.every(Boolean)){f(0,n);return}if(s0<0)return;for(i=0;i<n;){const k=(s0+1+i)%n;if(!z[k]){i++;continue}let l=0;while(l<n&&z[(k+l)%n])l++;f(s0+1+i,l);i+=l}};
 const K=t.K,big=(i,v,r)=>{for(let k=-r;k<=r;k++)if(abs(K[(i+k+n)%n])>v)return true;return false};
 run(i=>big(i,1/130,2),(a,l)=>{if(l<3)return;for(const s of[-1,1]){const rows=[];for(let i=0;i<=l;i++)rows.push([[H-.75,.012],[H-.1,.05],[H+.35,.02]].map(([o,y])=>pt(a+i,s*o,y)));strip(G,rows,M.kerb,(i,k)=>[k/2,i*t.step/4])}});
 const tyres=[],arrows=[],posts=[];
 const fence=(a,l,s,o=H+9)=>{let i=0;while(i<l){while(i<l&&!open(a+i))i++;let m=0;while(i+m<l&&open(a+i+m))m++;if(m>1){const rows=[];for(let k=0;k<=m-1;k++)rows.push([pt(a+i+k,s*o,-LOW-.1),pt(a+i+k,s*o,.16)]);strip(G,rows,M.rail,(q,k)=>[q*t.step/4,k],true);
    for(let k=0;k<m-1;k++){const A=pt(a+i+k,s*o),B=pt(a+i+k+1,s*o),C=pt(a+i+k+1,s*(o+.35)),D=pt(a+i+k,s*(o+.35));wall([A[0],A[2],B[0],B[2],C[0],C[2],D[0],D[2]],min(A[1],B[1])-2,max(A[1],B[1])+.4);posts.push([...pt(a+i+k,s*(o+.12),-.3)])}}i+=max(m,1)}};
 run(i=>big(i,1/260,6),(a,l)=>{let sum=0;for(let i=0;i<l;i++)sum+=K[(a+i)%n];                       // the outside of a bend, side by side with its turning sense
  let i=0;while(i<l){const s=Math.sign(K[(a+i)%n])||1;let m=1;while(i+m<l&&(Math.sign(K[(a+i+m)%n])||1)==s)m++;if(m>2)fence(a+i,m,-s);i+=m}});
 for(const s of[-1,1])for(const [a,l] of[[-26,52]])if(!big((a+n)%n,1/260,6))fence(a+n,l,s,H+8);
 for(let i=0;i<n;i++){const k=K[i],s=-Math.sign(k);if(!open(i))continue;
  if(abs(k)>1/58){for(let q=0;q<6;q++){const a=pt(i,s*(H+8.2),-LOW),b=pt(i+1,s*(H+8.2),-LOW),f=q/6;tyres.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f])}}
  if(abs(k)>1/75&&i%3==0){const a=pt(i,s*(H+9.6),.95),q=p[i];arrows.push([...a,atan2(-q.tx-q.tz*s*.9,-q.tz+q.tx*s*.9),s])}}
 const o3=new THREE.Object3D(),many=(geo,m,list,f,cast)=>{if(!list.length)return;const im=new THREE.InstancedMesh(geo,m,list.length);list.forEach((a,k)=>{o3.position.set(a[0],a[1],a[2]);o3.rotation.set(0,0,0);o3.scale.set(1,1,1);f&&f(a);o3.updateMatrix();im.setMatrixAt(k,o3.matrix)});im.castShadow=!!cast;im.receiveShadow=true;im.frustumCulled=false;G.add(im);return im};
 const tg=new THREE.CylinderGeometry(.34,.34,.9,10).translate(0,.45,0);many(tg,M.tyre,tyres,null,true);many(new THREE.CylinderGeometry(.35,.35,.2,10,1,true).translate(0,.62,0),M.band,tyres.filter((_,i)=>i%2));
 many(new THREE.BoxGeometry(.1,1.1,.1),M.steel,posts);
 many(new THREE.PlaneGeometry(2.4,1.2),M.arrow,arrows,a=>{o3.rotation.y=a[3];o3.scale.x=a[4]>0?1:-1});many(new THREE.BoxGeometry(.1,1.7,.1).translate(0,-1,0),M.steel,arrows);
 for(const y of tyres)wall([y[0]-.34,y[2]-.34,y[0]+.34,y[2]-.34,y[0]+.34,y[2]+.34,y[0]-.34,y[2]+.34],y[1]-.5,y[1]+.95);
 // floodlights: a mast every 48 m, alternating sides
 const masts=[];for(let i=4;i<n;i+=8){let s=(i>>3)%2?1:-1;if(!open(i)||!open(i+1))continue;const f=min(i,n-i);if(f<27&&s==t.out)s=-s;const b=pt(i,s*(H+(f<27?10:12)),-LOW),l=pt(i,s*(H+4),13);masts.push([...b,atan2(l[0]-b[0],l[2]-b[2]),s]);const g=pt(i,s*(H-3));t.lamps.push([l[0],b[1]+13.2,l[2],g[1]]);wall([b[0]-.2,b[2]-.2,b[0]+.2,b[2]-.2,b[0]+.2,b[2]+.2,b[0]-.2,b[2]+.2],b[1],b[1]+13)}
 const turn=a=>o3.rotation.y=a[3];many(new THREE.CylinderGeometry(.11,.2,13.4,8).translate(0,6.7,0),M.steel,masts,null,true);many(new THREE.BoxGeometry(.12,.12,7).translate(0,13.3,3.4),M.steel,masts,turn);many(new THREE.BoxGeometry(1.5,.16,.7).translate(0,13.22,6.6),M.lamp,masts,turn);
 /* start and finish */
 const line=(s0,s1,m,uv)=>{const rows=[];for(let k=0;k<=4;k++){const s=s0+(s1-s0)*k/4;rows.push([-1,-.5,0,.5,1].map(f=>{const q=api.at(t,s,f*(H-.2));return[q.x,q.y+.012,q.z]}))}strip(G,rows,m,uv)};
 line(-1.2,1.2,M.paint,(i,k)=>[k/4,i/4*.5]);
 // grid boxes behind the line, in the order used by api.grid
 for(let k=0;k<12;k++){const q=api.grid(t,k),c=cos(q.yaw),s=sin(q.yaw),bar=(f0,f1,l0,l1)=>{const rows=[[f0,l0],[f0,l1],[f1,l0],[f1,l1]].map(([f,l])=>[q.x+s*f+c*l,q.y+.014+l*q.bank+f*q.grade,q.z+c*f-s*l]);strip(G,[[rows[0],rows[1]],[rows[2],rows[3]]],M.white,()=>[0,0])};bar(2.6,2.75,-1.3,1.3);bar(1.7,2.7,-1.3,-1.15);bar(1.7,2.7,1.15,1.3)}
 const Q=api.at(t,3,0),gate=new THREE.Group();gate.position.set(Q.x,Q.y,Q.z);gate.rotation.y=Q.yaw;G.add(gate);const span=H+4.6,put=(geo,m,x,y,z,cast=true)=>{const a=new THREE.Mesh(geo,m);a.position.set(x,y,z);a.castShadow=cast;gate.add(a);return a};
 for(const s of[-1,1]){for(const z of[-.6,.6])put(new THREE.BoxGeometry(.22,8.2,.22),M.steel,s*span,3.4,z);for(let k=0;k<6;k++){const b=put(new THREE.BoxGeometry(.08,.08,1.7),M.steel,s*span,.6+k*1.2,0);b.rotation.x=k%2?.8:-.8}const a=api.at(t,3,s*span);wall([a.x-.5,a.z-.5,a.x+.5,a.z-.5,a.x+.5,a.z+.5,a.x-.5,a.z+.5],a.y-2,a.y+7)}
 put(new THREE.BoxGeometry(span*2+.4,1.7,1.3),M.dark,0,7.1,0);
 const sign=std({roughness:.5,emissive:0xffffff,emissiveIntensity:.25,map:canvas(1024,96,(g,w,h)=>{g.fillStyle='#10151c';g.fillRect(0,0,w,h);g.fillStyle='#ffc52e';g.fillRect(0,h-8,w,8);g.fillStyle='#fff';g.font='italic 800 60px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(t.name.toUpperCase()+'   ·   START / FINISH',w/2,h/2-3,w-40)})});sign.emissiveMap=sign.map;
 for(const s of[-1,1]){const f=put(new THREE.PlaneGeometry(span*2,1.5),sign,0,7.1,s*.67,false);f.rotation.y=s>0?0:PI}
 if(!M.disc)M.disc=new THREE.CircleGeometry(.3,20);t.red=[0,1,2,3,4].map(k=>{const f=put(new THREE.BoxGeometry(.8,1,.3),M.dark,(k-2)*1.05,5.75,-.55);const m=new THREE.MeshBasicMaterial({color:0x2a0505,toneMapped:false}),d=put(M.disc,m,(k-2)*1.05,5.75,-.72,false);d.rotation.y=PI;return m});
 // grandstands facing the start line, and the pits on the other side
 const place=(s0,lat)=>{const q=api.at(t,s0,0),i=q.i,o=p[i];return{x:o.x+o.tz*lat,z:o.z-o.tx*lat,y:q.y-LOW,yaw:q.yaw}},slab=(g,sx,sy,sz)=>{const a=[[-1,-1],[1,-1],[1,1],[-1,1]].flatMap(([u,v])=>{const x=u*sx/2,z=v*sz/2,c=cos(g.yaw),s=sin(g.yaw);return[g.x+x*c+z*s,g.z-x*s+z*c]});wall(a,g.y-1,g.y+sy)};
 const o=t.out,seatW=62;for(const s0 of[-66,2,70]){const g=place(s0,o*(H+27)),b=new THREE.Group();b.position.set(g.x,g.y,g.z);b.rotation.y=g.yaw;G.add(b);                // local x = left, z = along the track
  const v=[],uv=[],ix=[],q=(a,b2,c,d,u0,u1,v0,v1)=>{const k=v.length/3;v.push(...a,...b2,...c,...d);uv.push(u0,v0,u1,v0,u1,v1,u0,v1);ix.push(k,k+1,k+2,k,k+2,k+3)},R=10;
  for(let r=0;r<R;r++){const x0=-o*(8-r*1.6),x1=-o*(8-(r+1)*1.6),y=1.6+r*.75,z=seatW/2;q([x0,y-.75,-z],[x0,y-.75,z],[x0,y,z],[x0,y,-z],0,2,r/8,r/8+.09);q([x0,y,-z],[x0,y,z],[x1,y,z],[x1,y,-z],0,2,r/8+.03,r/8+.125)}
  const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.Float32BufferAttribute(v,3));sg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));sg.setIndex(ix);const flatN=sg.toNonIndexed();flatN.computeVertexNormals();const sm0=new THREE.Mesh(flatN,M.seats);sm0.receiveShadow=true;b.add(sm0);
  const add=(geo,m,x,y,z)=>{const a=new THREE.Mesh(geo,m);a.position.set(x,y,z);a.castShadow=true;b.add(a);return a};
  add(new THREE.BoxGeometry(.3,12.5,seatW),M.dark,o*8.2,6.2,0);const roof=add(new THREE.BoxGeometry(16,.25,seatW+2),M.steel,o*1,12.4,0);roof.rotation.z=-o*.09;for(let k=-2;k<=2;k++){add(new THREE.BoxGeometry(.3,12.4,.3),M.steel,o*7.8,6.2,k*seatW/4.2)}for(const e of[-1,1]){const tri=new THREE.Shape();tri.moveTo(-o*8,0);tri.lineTo(-o*8,.9);tri.lineTo(o*8,8.4);tri.lineTo(o*8,0);add(new THREE.ShapeGeometry(tri),M.dark,0,0,e*seatW/2)}
  slab(g,16.5,12,seatW)}
 {const rows=[];for(let i=-22;i<=22;i++)rows.push([pt(i+n,-o*(H+7),-DROP),pt(i+n,-o*(H+14),-LOW+.05),pt(i+n,-o*(H+25),-LOW+.05)]);strip(G,rows,M.apron,(i,k)=>[k*1.6,i*t.step/6]);
  for(const s0 of[-60,60]){const g=place(s0,-o*(H+32)),b=new THREE.Group();b.position.set(g.x,g.y,g.z);b.rotation.y=g.yaw;G.add(b);const body=new THREE.Mesh(new THREE.BoxGeometry(12,8,96),[M.pits,M.pits,M.apron,M.dark,M.dark,M.dark]);body.position.y=3.8;body.castShadow=body.receiveShadow=true;b.add(body);const top=new THREE.Mesh(new THREE.BoxGeometry(17,.3,98),M.steel);top.position.set(o*2.2,8,0);top.castShadow=true;b.add(top);slab(g,12,8,96)}}
 G.updateMatrixWorld(true);G.traverse(m=>{if(m.isMesh&&!m.isInstancedMesh)m.matrixAutoUpdate=false});
 t.mid=[(p.reduce((s,a)=>s+a.x,0))/n,(p.reduce((s,a)=>s+a.z,0))/n];t.r=max(...p.map(a=>hypot(a.x-t.mid[0],a.z-t.mid[1])));G.visible=false;t.show=false}
// place k on the starting grid (0 = pole): two columns, 9 m apart, staggered
api.grid=(t,k)=>api.at(t,-7-k*8,(k%2?-1:1)*(t.half*.42));
api.lights=(t,on,go)=>t.red.forEach((m,k)=>m.color.setHex(go?0x18e03a:k<on?0xff1a10:0x2a0505));
api.update=(x,z)=>{if(!M)return;for(const t of api.list){const s=hypot(x-t.mid[0],z-t.mid[1])<t.r+1100;if(s!==t.show){t.show=t.group.visible=s}}M.lamp.emissiveIntensity=(Sky.lampsOn||0)*2.6};
return api})();
