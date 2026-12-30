// Gives the planned grid its bends and hills, closes a few streets, and settles every building and street item on the result.
// Run last: python3 gen.py && node roads.mjs && node warp.mjs   -> updates city/map.json and city/chunks.json
import fs from 'fs';import vm from 'vm';
const OUT=fs.existsSync('site/city')?'site/':'./';
const W=vm.runInNewContext(fs.readFileSync(OUT+'warp.js','utf8')+';Warp',{Math,Float64Array}),{hypot,abs,min,max,floor,PI,cos,sin,atan2,sqrt}=Math;
const plan=JSON.parse(fs.readFileSync('plan.json')),map=JSON.parse(fs.readFileSync(OUT+'city/map.json')),reg=JSON.parse(fs.readFileSync(OUT+'city/registry.json')),chunks=JSON.parse(fs.readFileSync(OUT+'city/chunks.json'));
const [X0,Z0]=plan.origin,CS=plan.chunk,RW=14,D=plan.districts,has=(i,j)=>!!D[i+'_'+j];
let seed=4242;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
const nx=plan.w+3,nz=plan.h+3,at=(a,b)=>b*nx+a;       // control (a,b) sits on the junction north-west of block (a-1, b-1)
// how far inside the city each junction is, in blocks: the rim stays exactly on the plan so that the country roads still fit
const inside=(i,j)=>{for(let r=1;r<8;r++)for(let a=-r;a<r;a++)for(let b=-r;b<r;b++)if(!has(i+a,j+b))return r-1;return 7};
const free=new Float64Array(nx*nz);for(let b=0;b<nz;b++)for(let a=0;a<nx;a++){const k=inside(a-1,b-1);free[at(a,b)]=k<3?0:min(1,(k-2)/2)}
const waves=n=>Array.from({length:n},()=>[rnd()*6.283,rnd()*6.283]);
const field=(amp,len,n)=>{const w=waves(n);return(a,b)=>w.reduce((s,[d,p])=>s+sin((a*cos(d)+b*sin(d))*2*PI/len+p),0)*amp/sqrt(n)};
const bx=field(46,7.5,4),bz=field(46,7.5,4),sx=field(22,4.6,3),sz=field(22,4.6,3),hy=field(16,9.5,4),hs=field(5.5,4.8,3);
const cx=[],cz=[],cy=[];for(let b=0;b<nz;b++)for(let a=0;a<nx;a++){const f=free[at(a,b)];cx.push(f*(bx(a,b)+sx(a,b)+(rnd()-.5)*22));cz.push(f*(bz(a,b)+sz(a,b)+(rnd()-.5)*22));cy.push(f*(hy(a,b)+hs(a,b)+(rnd()-.5)*5))}
// ease neighbouring junctions together until no street is too steep, too squeezed or too slanted
const LEVEL=[18,19,20,21,22].flatMap(b=>[18,19,20,21,22].map(a=>at(a+1,b+1))),lift=LEVEL.reduce((s,k)=>s+cy[k],0)/25;       // the works stand on level ground
const pull=(c,p,q,m)=>{const d=c[q]-c[p],o=abs(d)-m;if(o<=0)return;const s=(d>0?1:-1)*o/2,fp=free[p]>0?1:0,fq=free[q]>0?1:0;if(fp+fq==0)return;c[p]+=s*(fp&&fq?1:2*fp);c[q]-=s*(fp&&fq?1:2*fq)};
for(let n=0;n<400;n++){for(let b=0;b<nz;b++)for(let a=0;a<nx;a++){const k=at(a,b);if(a+1<nx){pull(cx,k,k+1,17);pull(cz,k,k+1,31);pull(cy,k,k+1,7.6)}if(b+1<nz){pull(cx,k,k+nx,31);pull(cz,k,k+nx,17);pull(cy,k,k+nx,7.6)}}
 for(const k of LEVEL)cy[k]=lift}
map.warp={nx,nz,x:cx.map(v=>+v.toFixed(2)),z:cz.map(v=>+v.toFixed(2)),y:cy.map(v=>+v.toFixed(2))};W.init(map);
{let g=0,sk=0,lo=9,hi=0,y0=1e9,y1=-1e9,mv=0,turn=0;for(const k in D){const [i,j]=k.split('_').map(Number);for(let s=0;s<CS;s+=16)for(const t of[0,1]){const u=X0+i*CS+7+(t?0:s),v=Z0+j*CS+7+(t?s:0),o=W.at(u,v);const a=hypot(o[3],o[5]),b=hypot(o[4],o[6]);g=max(g,t?abs(o[8])/b:abs(o[7])/a);sk=max(sk,abs(Math.asin((o[3]*o[4]+o[5]*o[6])/a/b)));lo=min(lo,a,b);hi=max(hi,a,b);y0=min(y0,o[2]);y1=max(y1,o[2]);mv=max(mv,hypot(o[0]-u,o[1]-v));turn=max(turn,abs(atan2(o[5],o[3])))}}
 console.log(`streets: up to ${(g*100).toFixed(1)}% steep, heights ${y0.toFixed(0)}..${y1.toFixed(0)} m, moved up to ${mv.toFixed(0)} m, turned up to ${(turn*57.3).toFixed(0)} deg, corners up to ${(sk*57.3).toFixed(0)} deg off square, stretch ${lo.toFixed(2)}..${hi.toFixed(2)}`)}

/* ---------- closed streets: two blocks grow into one, with a footpath between them ---------- */
const closed=[],used=new Set(),urban=(i,j)=>has(i,j)&&D[i+'_'+j]!='country';
const all=[];for(const k in D){const [i,j]=k.split('_').map(Number);for(const t of[0,1]){const A=[i,j],B=t?[i-1,j]:[i,j-1];if(!urban(...B)||!urban(i,j))continue;const e=t?[[i,j],[i,j+1]]:[[i,j],[i+1,j]];if(e.some(([a,b])=>inside(a,b)<3))continue;if([A,B].some(q=>q[0]==13&&q[1]==14||q[0]>=18&&q[0]<=21&&q[1]>=18&&q[1]<=21))continue;all.push([i,j,t,e])}}
for(let n=all.length-1;n>0;n--){const k=floor(rnd()*(n+1));[all[n],all[k]]=[all[k],all[n]]}
for(const [i,j,t,e] of all){if(closed.length>=46)break;if(e.some(([a,b])=>[[0,0],[1,0],[-1,0],[0,1],[0,-1]].some(([x,y])=>used.has((a+x)+'_'+(b+y)))))continue;e.forEach(q=>used.add(q.join('_')));closed.push([i,j,t])}
map.closed=closed;const isClosed=new Set(closed.map(c=>c.join('_')));

/* ---------- buildings: turned to their street, moved clear of the pavement and of each other ---------- */
const TOP=[];for(const [i,j,id,x,z,r,s,tint] of plan.skyline)TOP.push({i,j,id,x,z,r,s,tint});
const block=new Map();for(const b of TOP){const k=b.i+'_'+b.j;(block.get(k)||block.set(k,[]).get(k)).push(b)}
const corners=(b,m=0)=>{const c=cos(b.a),s=sin(b.a);return[[-1,-1],[1,-1],[1,1],[-1,1]].map(([p,q])=>{const X=p*(b.w/2*b.k+m),Z=q*(b.d/2*b.k+m);return[b.X+X*c+Z*s,b.Z-X*s+Z*c]})};
function apart(A,B){let best=1e9,nx=0,nz=0;for(const P of[A,B])for(let i=0;i<2;i++){let x=P[i+1][0]-P[i][0],z=P[i+1][1]-P[i][1];const l=hypot(x,z);x/=l;z/=l;let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;for(const p of A){const d=p[0]*x+p[1]*z;a0=min(a0,d);a1=max(a1,d)}for(const p of B){const d=p[0]*x+p[1]*z;b0=min(b0,d);b1=max(b1,d)}const f=b1-a0,g=a1-b0;if(f<=0||g<=0)return null;if(f<best){best=f;nx=x;nz=z}if(g<best){best=g;nx=-x;nz=-z}}return[nx,nz,best]}
let shrunk=0,gone=0,rise=0;const skyline=[];
for(const [key,list] of block){const [i,j]=key.split('_').map(Number),ou=X0+i*CS,ov=Z0+j*CS;
 for(const b of list){const S=reg[b.id].size;let o=W.at(ou+b.x,ov+b.z);b.X=o[0];b.Z=o[1];b.k=b.s*min(1,sqrt(abs(o[3]*o[6]-o[4]*o[5]))*1.01);
  // the nearest street decides which way it faces
  const e=[b.z,CS+RW-b.x,CS+RW-b.z,b.x],side=e.indexOf(min(...e));const m=side==0?[b.x,RW]:side==1?[CS,b.z]:side==2?[b.x,CS]:[RW,b.z];o=W.at(ou+m[0],ov+m[1]);
  // street running along x: direction (xu, zu); along z: (xv, zv)
  b.a=b.r*PI/180+(side%2?atan2(o[4],o[6]):-atan2(o[5],o[3]));b.w=S[0];b.d=S[2]}
 const fence=b=>{let hit=0;for(const [x,z] of corners(b)){const [u,v]=W.back(x,z),lu=u-ou,lv=v-ov,a=min(18.5,b.x*.5+9),lo=18.6,hi=CS-4.6;const o=W.o;let du=lu<lo?lo-lu:lu>hi?hi-lu:0,dv=lv<lo?lo-lv:lv>hi?hi-lv:0;if(du||dv){hit=max(hit,abs(du),abs(dv));b.X+=(o[3]*du+o[4]*dv)*.6;b.Z+=(o[5]*du+o[6]*dv)*.6}}return hit};
 for(const b of[...list])for(;;){let worst=0;for(let n=0;n<60;n++){worst=0;for(const q of list)worst=max(worst,fence(q));for(let p=0;p<list.length;p++)for(let q=p+1;q<list.length;q++){const A=list[p],B=list[q],h=apart(corners(A,.4),corners(B,.4));if(h){worst=max(worst,h[2]);const m=h[2]*.55;A.X+=h[0]*m;A.Z+=h[1]*m;B.X-=h[0]*m;B.Z-=h[1]*m}}if(worst<.15)break}
  if(worst<.45)break;
  // still too tight: shrink the tightest one a little, and in the end leave it out
  let bad=null,bw=0;for(const A of list){let s=0;for(const B of list)if(A!==B){const h=apart(corners(A,.4),corners(B,.4));if(h)s+=h[2]}s+=fence(A);if(s>bw){bw=s;bad=A}}if(!bad)break;
  if(bad.k>bad.s*.84){bad.k*=.96;shrunk++}else{list.splice(list.indexOf(bad),1);gone++}}
 for(const b of list){const h=[];for(let p=-1;p<=1;p+=.5)for(let q=-1;q<=1;q+=.5){const c=cos(b.a),s=sin(b.a),X=p*b.w/2*b.k,Z=q*b.d/2*b.k;W.back(b.X+X*c+Z*s,b.Z-X*s+Z*c);h.push(W.o[2])}
  const a=min(...h),t=max(...h);b.y=a+(t-a)*.72+.14;rise=max(rise,(t-a)*.72);
  skyline.push([b.id,+b.X.toFixed(2),+b.Z.toFixed(2),+b.y.toFixed(2),+(b.a*180/PI).toFixed(2),+b.k.toFixed(3),b.tint||'#ffffff',b.i,b.j])}}
map.skyline=skyline;console.log(`${skyline.length} buildings settled, ${gone} left out, ${shrunk} shrink steps, foundations up to ${rise.toFixed(1)} m`);

/* ---------- street furniture that a moved building now covers ---------- */
let cut=0;const byBlock=new Map();for(const b of skyline){const k=b[7]+'_'+b[8];(byBlock.get(k)||byBlock.set(k,[]).get(k)).push(b)}
const POST=/^(lamp|signal|bench|bin|hydrant|busstop|sign)/;
for(const k in chunks){const [i,j]=k.split('_').map(Number),L=byBlock.get(k)||[];
 chunks[k].items=chunks[k].items.filter(([id,x,z])=>{const o=W.at(X0+i*CS+x,Z0+j*CS+z),X=o[0],Z=o[1],m=id=='tree'?2.6:id=='bush'?1.1:.8;
  for(const b of L){const S=reg[b[0]].size,a=b[4]*PI/180,dx=X-b[1],dz=Z-b[2],lx=dx*cos(a)-dz*sin(a),lz=dx*sin(a)+dz*cos(a);if(abs(lx)<S[0]*b[5]/2+m&&abs(lz)<S[2]*b[5]/2+m){cut++;return false}}return true})}
console.log(cut,'trees, bushes and posts removed under buildings;',closed.length,'streets closed');
// a row of trees, benches and bushes down the middle of each closed street
for(const [i,j,t] of closed){const L=chunks[i+'_'+j].items;for(let s=22;s<=CS-8;s+=9){const p=(id,o,r,k,c)=>L.push([id,t?o:+s.toFixed(1),t?+s.toFixed(1):o,r,k,...(c?[c]:[])]);if((s-22)%18==0)p('tree',7,floor(rnd()*360),.62);else{p('bush',7,floor(rnd()*360),1,'#e6ffd6');p('bench',t?4.6:4.6,t?90:0,1)}}}
fs.writeFileSync(OUT+'city/map.json',JSON.stringify(map));fs.writeFileSync(OUT+'city/chunks.json',JSON.stringify(chunks));
console.log((fs.statSync(OUT+'city/map.json').size/1000|0)+' kB map');
