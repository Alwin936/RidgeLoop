// Plans the side roads (city connectors, country lanes, mountain passes) and the houses along them.
// Run after gen.py: node roads.mjs   -> writes city/map.json
import fs from 'fs';import vm from 'vm';
const OUT=fs.existsSync('site/city')?'site/':'./';
const W=vm.runInNewContext(fs.readFileSync(OUT+'world.js','utf8')+';World'),{P,N,wild,nearest,EXT,sm}=W,{hypot,abs,min,max,floor,PI,cos,sin,atan2,sqrt}=Math;
const plan=JSON.parse(fs.readFileSync('plan.json')),[X0,Z0]=plan.origin,CS=plan.chunk,Y=plan.y,D=plan.districts,has=(i,j)=>!!D[i+'_'+j];
const cityD=(x,z)=>{let b=1e9;const ci=floor((x-X0)/CS),cj=floor((z-Z0)/CS);for(let i=ci-3;i<=ci+3;i++)for(let j=cj-3;j<=cj+3;j++)if(has(i,j)){const ax=X0+i*CS,az=Z0+j*CS;b=min(b,hypot(max(ax-x,0,x-ax-CS-14),max(az-z,0,z-az-CS-14)))}return b};
// race circuits: other roads keep clear of them, and a short access road reaches each one beside its start line
const TRACKS=JSON.parse(fs.readFileSync(OUT+'race/tracks.json'));
const DIR=[[1,0],[0,1],[-1,0],[0,-1]];
// a street that can be carried on out of town from a junction at the edge
const usedStub=new Set();
function stub(d,target,other){const [a,b]=DIR[d];let best=null,bd=1e9;for(let i=0;i<=plan.w;i++)for(let j=0;j<=plan.h;j++){
  if(!(has(i,j)||has(i-1,j)||has(i,j-1)||has(i-1,j-1)))continue;let ok=true;
  for(let n=1;n<=3&&ok;n++){const ii=a>0?i+n-1:a<0?i-n:i,jj=b>0?j+n-1:b<0?j-n:j;if(a?(has(ii,j)||has(ii,j-1)):(has(i,jj)||has(i-1,jj)))ok=false}
  const x=X0+7+i*CS,z=Z0+7+j*CS,t=abs((a?z:x)-target);if(ok&&t<bd&&!usedStub.has(i+'_'+j)){bd=t;best={city:[i,j,d],x:x+a*7,z:z+b*7,dx:a,dz:b,y:Y,flat:135}}}
 usedStub.add(best.city[0]+'_'+best.city[1]);return best}
const loop=(ang,side)=>{let k=0,b=9;for(let i=0;i<N;i++){const e=abs(atan2(sin(i/N*2*PI-ang),cos(i/N*2*PI-ang)))+abs(W.CV[i])*8;if(e<b){b=e;k=i}}   // a fairly straight spot near that angle
 const p=P[k],r=hypot(p.x,p.z),s=(p.tz*p.x-p.tx*p.z)/r*side>0?1:-1,dx=s*p.tz,dz=-s*p.tx;return{main:k,x:p.x+dx*7.4,z:p.z+dz*7.4,dx,dz,y:p.y+s*7.4*p.bank,flat:32}};
const roads=[];
const tee=(r,f,side)=>{const q=roads[r].pts,i=floor(q.length*f),a=q[i-1],b=q[i+1],l=hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/l,tz=(b[1]-a[1])/l,dx=side*tz,dz=-side*tx;return{road:r,at:i,x:q[i][0]+dx*7,z:q[i][1]+dz*7,dx,dz,y:q[i][2],flat:32}};
/* ---------- route finding ---------- */
const G=50,GW=Math.ceil((EXT.x1-EXT.x0)/G),GH=Math.ceil((EXT.z1-EXT.z0)/G),gy=new Float32Array(GW*GH),px=i=>EXT.x0+(i+.5)*G,pz=j=>EXT.z0+(j+.5)*G,cell=(x,z)=>[floor((x-EXT.x0)/G),floor((z-EXT.z0)/G)];
for(let j=0;j<GH;j++)for(let i=0;i<GW;i++){let s=0;for(const [a,b] of[[0,0],[35,0],[-35,0],[0,35],[0,-35]])s+=wild(px(i)+a,pz(j)+b)/5;gy[j*GW+i]=s}
const base=new Uint8Array(GW*GH);for(let j=0;j<GH;j++)for(let i=0;i<GW;i++)if(nearest(px(i),pz(j)).d<95||cityD(px(i),pz(j))<70||i<2||j<2||i>GW-3||j>GH-3)base[j*GW+i]=1;
const ST=[];for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)if(max(abs(a),abs(b))==1||abs(a*b)==2)ST.push([a,b,hypot(a,b)*G,atan2(b,a)]);
function route(A,B,limit){const [ai,aj]=cell(A[0],A[1]),[bi,bj]=cell(B[0],B[1]),n=GW*GH,S=n*ST.length,cost=new Float32Array(S).fill(1e12),from=new Int32Array(S).fill(-1),heap=[];
 const push=(f,s)=>{heap.push([f,s]);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}},pop=()=>{const r=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[i][0]<=heap[c][0])break;[heap[c],heap[i]]=[heap[i],heap[c]];i=c}}return r};
 const open=(i,j)=>!block[j*GW+i]||hypot(i-ai,j-aj)<2.3||hypot(i-bi,j-bj)<2.3;
 ST.forEach((s,k)=>{const t=abs(atan2(sin(s[3]-A[2]),cos(s[3]-A[2])));if(t<.9){cost[(aj*GW+ai)*ST.length+k]=t*50;push(0,(aj*GW+ai)*ST.length+k)}});
 while(heap.length){const [,s]=pop(),c=floor(s/ST.length),k=s%ST.length,i=c%GW,j=floor(c/GW);
  if(i==bi&&j==bj&&abs(atan2(sin(ST[k][3]-B[2]),cos(ST[k][3]-B[2])))<.9){const out=[];let q=s;while(q>=0){const e=floor(q/ST.length);out.push([px(e%GW),pz(floor(e/GW))]);q=from[q]}return out.reverse()}
  ST.forEach(([a,b,l,h],m)=>{const t=abs(atan2(sin(h-ST[k][3]),cos(h-ST[k][3])));if(t>.95)return;const x=i+a,z=j+b;if(x<0||z<0||x>=GW||z>=GH||!open(x,z))return;const g=abs(gy[z*GW+x]-gy[c])/l,e=(z*GW+x)*ST.length+m,over=max(0,g-limit*.8)/limit;
   const v=cost[s]+l*(1+g*3+over*over*160+over*6)+t*t*90;if(v<cost[e]-.01){cost[e]=v;from[e]=s;push(v+hypot(px(x)-B[0],pz(z)-B[1]),e)}})}
 return null}
for(const t of TRACKS)for(const q of t.pts){const [i,j]=cell(q[0],q[1]);for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)if(hypot(a,b)<2.3)base[(j+b)*GW+i+a]=1}
// the track's edge near its start (sample k), on the side away from the infield
const paddock=(id,k)=>{const t=TRACKS.find(t=>t.id==id),n=t.pts.length,p=t.pts[(k+n)%n],a=t.pts[(k-1+n)%n],b=t.pts[(k+1+n)%n],l=hypot(b[0]-a[0],b[1]-a[1]),nx=(b[1]-a[1])/l,nz=-(b[0]-a[0])/l;let area=0;t.pts.forEach((q,i)=>{const r=t.pts[(i+1)%n];area+=q[0]*r[1]-r[0]*q[1]});const s=area>0?1:-1,o=t.w/2+.2;   // outward normal
 return{free:1,track:id,x:p[0]+nx*s*o,z:p[1]+nz*s*o,dx:nx*s,dz:nz*s,y:p[2]+s*o*p[3],flat:18}};
let block;
function build(name,kind,A,B,via=[],limit=.1){block=base.slice();
 for(const r of roads)for(const q of r.pts){const [i,j]=cell(q[0],q[1]);for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)if(hypot(a,b)<2.5){const c=(j+b)*GW+i+a;if(c>=0&&c<block.length)block[c]=1}}
 const la=A.city?170:85,lb=B.city?170:85,a=[A.x+A.dx*la,A.z+A.dz*la],b=[B.x+B.dx*lb,B.z+B.dz*lb],stops=[a,...via,b];let path=[];
 for(let k=0;k<stops.length-1;k++){const p=stops[k],q=stops[k+1],h=atan2(q[1]-p[1],q[0]-p[0]),last=path.length>1?atan2(path.at(-1)[1]-path.at(-2)[1],path.at(-1)[0]-path.at(-2)[0]):atan2(A.dz,A.dx),end=k==stops.length-2?atan2(-B.dz,-B.dx):atan2(stops[k+2][1]-p[1],stops[k+2][0]-p[0]);
  const r=route([...p,last],[...q,end],limit);if(!r){console.log(name,'no route on leg',k);return null}path.push(...(k?r.slice(1):r))}
 // straight out of each junction, then the route, smoothed
 const line=(E,l)=>{const o=[];for(let s=0;s<=l;s+=12)o.push([E.x+E.dx*s,E.z+E.dz*s]);return o};
 let pts=[...line(A,la-35),...path.slice(1,-1),...line(B,lb-35).reverse()];
 const resample=(p,step)=>{const o=[p[0]];let acc=0;for(let i=1;i<p.length;i++){let [x,z]=p[i-1];const [u,v]=p[i];let l=hypot(u-x,v-z);while(acc+l>=step){const t=(step-acc)/l;x+=(u-x)*t;z+=(v-z)*t;o.push([x,z]);l=hypot(u-x,v-z);acc=0}acc+=l}o.push(p.at(-1));return o};
 pts=resample(pts,10);const fa=Math.ceil(A.flat/10),fb=Math.ceil(B.flat/10);
 for(let it=0;it<260;it++){const o=pts.map(p=>p.slice());for(let i=fa;i<pts.length-fb;i++)for(let k=0;k<2;k++)pts[i][k]=o[i][k]*.4+(o[i-1][k]+o[i+1][k])*.3}
 // bend like a steel ruler: no kinks, not even where the straight pieces at the junctions begin
 const ruler=(n,fa,fb)=>{for(let it=0;it<n;it++){const o=pts.map(p=>p.slice());for(let i=max(2,fa);i<pts.length-max(2,fb);i++)for(let k=0;k<2;k++)pts[i][k]=o[i][k]-.055*(o[i-2][k]-4*o[i-1][k]+6*o[i][k]-4*o[i+1][k]+o[i+2][k])}};ruler(1500,fa,fb);
 const end=pts.at(-1);pts=resample(pts,6);if(hypot(pts.at(-1)[0]-pts.at(-2)[0],pts.at(-1)[1]-pts.at(-2)[1])<3)pts.splice(-2,1);
 ruler(600,Math.ceil(A.flat/6),Math.ceil(B.flat/6));
 const s=[0];for(let i=1;i<pts.length;i++)s.push(s[i-1]+hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));const L=s.at(-1);
 // height: follow the ground, but never steeper than the limit and level at the junctions
 let y=pts.map(p=>wild(p[0],p[1]));for(let it=0;it<140;it++){const o=y.slice();for(let i=1;i<y.length-1;i++)y[i]=o[i]*.4+(o[i-1]+o[i+1])*.3}
 const fix=y.map((v,i)=>s[i]<=(A.city?128:12)?A.y:L-s[i]<=(B.city?128:12)?B.y:null),pin=()=>fix.forEach((v,i)=>{if(v!==null)y[i]=v});
 pin();for(let it=0;it<400;it++){for(let i=1;i<y.length;i++){const m=limit*(s[i]-s[i-1]);if(fix[i]===null)y[i]=max(y[i-1]-m,min(y[i-1]+m,y[i]))}for(let i=y.length-2;i>=0;i--){const m=limit*(s[i+1]-s[i]);if(fix[i]===null)y[i]=max(y[i+1]-m,min(y[i+1]+m,y[i]))}}
 for(let it=0;it<30;it++){const o=y.slice();for(let i=1;i<y.length-1;i++)y[i]=o[i]*.4+(o[i-1]+o[i+1])*.3;pin()}
 let g=0,R=1e9,cut=0;for(let i=1;i<y.length-1;i++){g=max(g,abs(y[i+1]-y[i])/(s[i+1]-s[i]));const h1=atan2(pts[i][1]-pts[i-1][1],pts[i][0]-pts[i-1][0]),h2=atan2(pts[i+1][1]-pts[i][1],pts[i+1][0]-pts[i][0]),t=abs(atan2(sin(h2-h1),cos(h2-h1)));if(t>1e-4)R=min(R,(s[i+1]-s[i])/t);cut=max(cut,abs(y[i]-wild(pts[i][0],pts[i][1])))}
 // places where another stretch of road runs close by at a very different height
 let clash=0;for(let i=8;i<pts.length-8;i+=2){const test=(x,z,h)=>{const d=hypot(x-pts[i][0],z-pts[i][1]);if(d<170&&abs(h-y[i])>max(1.5,(d-26)*.75))clash++};for(let k=0;k<pts.length;k+=2)if(abs(k-i)*6>90)test(pts[k][0],pts[k][1],y[k]);for(const r of roads)for(let k=0;k<r.pts.length;k+=2)if(hypot(r.pts[k][0]-pts[0][0],r.pts[k][1]-pts[0][1])>90&&hypot(r.pts[k][0]-pts.at(-1)[0],r.pts[k][1]-pts.at(-1)[1])>90)test(...r.pts[k])}
 const strip=E=>E.free?{free:1,...(E.track?{track:E.track}:{}),d:[E.dx,E.dz].map(v=>+v.toFixed(4))}:E.city?{city:E.city}:E.road!==undefined?{road:E.road,at:E.at,d:[E.dx,E.dz].map(v=>+v.toFixed(4))}:{main:E.main,d:[E.dx,E.dz].map(v=>+v.toFixed(4))};
 roads.push({name,kind,cut:cut+clash*3,a:strip(A),b:strip(B),pts:pts.map((p,i)=>[+p[0].toFixed(1),+p[1].toFixed(1),+y[i].toFixed(2)])});
 console.log(name.padEnd(18),kind,(L/1000).toFixed(2)+' km','height',min(...y).toFixed(0),'-',max(...y).toFixed(0),'steepest',(g*100).toFixed(0)+'%','tightest bend',R.toFixed(0)+' m','deepest cut',cut.toFixed(0)+' m','clashes',clash);return roads.length-1}
const r0=build('City Road','country',loop(-.06,1),stub(2,-300));
const r1=build('Harbour Road','country',loop(.13,1),stub(2,520));
const r2=build('North Lane','country',loop(-.62,1),stub(3,6000));
const r3=build('South Lane','country',loop(.78,1),stub(1,6300));
const r4=build('Orchard Way','country',stub(3,7300),stub(0,-500),[[8700,-1900]]);
const r5=build('East Farm Road','country',stub(0,900),stub(1,7400),[[9200,1300],[8700,2900]]);
const r6=build('High Fields','country',tee(r2,.45,1),tee(r4,.4,1),[[5600,-3700],[7300,-3400]])??build('High Fields','country',tee(r2,.45,-1),tee(r4,.4,1),[[5600,-3700],[7300,-3400]]);
// tries the possible sides of a junction and keeps the version with the shallowest cuttings
function best(name,kind,ends,via,limit){let b=null;for(const [A,B] of ends){const n=build(name,kind,A,B,via,limit);if(n===null)continue;const r=roads.pop();if(!b||r.cut+r.pts.length/40<b.cut+b.pts.length/40)b=r}if(!b)return null;console.log('   kept',name,b.cut.toFixed(0)+' m');roads.push(b);return roads.length-1}
const sides=(a,fa,b,fb)=>[1,-1].flatMap(s=>[1,-1].map(t=>[tee(a,fa,s),tee(b,fb,t)]));
const r7=best('Mill Lane','country',sides(r3,.4,r5,.75),[[6300,3300]]);
const r8=build('Eagle Pass','mountain',loop(-1.0,-1),loop(-2.25,-1),[],.12);
const r9=build('Raven Pass','mountain',loop(1.15,-1),loop(2.6,-1),[],.12);
const r10=best('Summit Road','mountain',[[.25,.3],[.3,.6],[.45,.45],[.55,.7],[.7,.75],[.8,.55],[.15,.2]].flatMap(([a,b])=>sides(r8,a,r9,b)),[],.12);
const r11=build('Back Valley','mountain',loop(2.95,1),loop(-2.75,1),[],.12);
// the raceway: one road from town past the three northern circuits, one south to the other two, and a spur to each start line
const end=(x,z,dx,dz)=>({free:1,x,z,dx,dz,y:wild(x,z),flat:30});
const r12=best('Raceway Road','country',[1,-1].flatMap(s=>[.4,.55].map(f=>[tee(r7,f,s),end(-1100,7000,1,0)])),[[5000,6500],[2600,6850]],.12);
const road=(n,x,z)=>{const q=roads[n].pts;let b=1e9,k=0;q.forEach((p,i)=>{const d=hypot(p[0]-x,p[1]-z);if(d<b){b=d;k=i}});return[k/q.length,b]};
// a spur joins its circuit wherever a fairly straight stretch comes closest to the road
const pick=(name,id,from)=>{const t=TRACKS.find(t=>t.id==id),n=t.pts.length,c=[];for(let k=40;k<n-40;k+=5){let a=1;const [p,q,r]=[-12,0,12].map(o=>t.pts[(k+o+n)%n]),h1=atan2(q[1]-p[1],q[0]-p[0]),h2=atan2(r[1]-q[1],r[0]-q[0]);if(abs(atan2(sin(h2-h1),cos(h2-h1)))>.25)continue;const P0=paddock(id,k),[f,d]=road(from,P0.x+P0.dx*150,P0.z+P0.dz*150);c.push([d+abs(P0.y-wild(P0.x,P0.z))*12,k,P0,f])}
 c.sort((a,b)=>a[0]-b[0]);const tr=[];for(const e of c)if(tr.length<4&&tr.every(o=>abs(o[1]-e[1])>25))tr.push(e);let b=null;
 for(const [,k,P0,f] of tr)for(const s of[1,-1]){if(f<.02||f>.98)continue;const m=build(name,'spur',P0,tee(from,f,s),[],.09);if(m===null)continue;const r=roads.pop();r.a.k=k;if(!b||r.cut*4+r.pts.length*.6<b.cut*4+b.pts.length*.6)b=r}
 if(!b){console.log('NO SPUR',name);return null}roads.push(b);console.log('   kept',name,(b.pts.length*6)+' m');return roads.length-1};
const r13=best('Basin Road','country',[1,-1].flatMap(s=>[4300,5000].map(x=>[tee(r12,road(r12,x,6700)[0],s),end(-1300,10000,1,0)])),[[4500,9000],[2400,9900]],.125);
const r14=best('Brook Lane','country',[1,-1].map(s=>[tee(r13,road(r13,4700,9000)[0],s),end(7300,11450,-1,0)]),[[5700,9700],[5800,11200]],.09);
pick('Willow Vale Circuit','heritage',r12);pick('Timberline Circuit','timber',r12);pick('Highland GP Circuit','highland',r12);
pick('Silver Basin Circuit','basin',r13);pick('Meadowbrook Circuit','meadow',r14);
{for(const t of TRACKS)for(const r of roads){if(r.kind=='spur')continue;let m=1e9;for(const q of t.pts)for(const p of r.pts)m=min(m,hypot(p[0]-q[0],p[1]-q[1]));if(m<40)console.log('ROAD TOO CLOSE',r.name,t.name,m.toFixed(0))}}
/* ---------- houses along the way ---------- */
let seed=5;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const houses=[],near=(x,z)=>{let b=1e9;for(const r of roads)for(const q of r.pts)b=min(b,hypot(q[0]-x,q[1]-z));for(const t of TRACKS)for(const q of t.pts)b=min(b,hypot(q[0]-x,q[1]-z)-20);return min(b,nearest(x,z).d)};
const TINT=['#ffffff','#ffd9c4','#d3e2f7','#dbeed2','#f3e3e3','#e6e6e6','#ffb9a0'];
function line(pts,step,villa){let next=160+rnd()*step;let s=0;for(let i=1;i<pts.length-1;i++){s+=hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);if(s<next)continue;next=s+step*(.4+rnd()*1.2);
  for(const side of rnd()<.5?[1,-1]:[-1,1]){const a=pts[i-1],b=pts[i+1],l=hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/l,tz=(b[1]-a[1])/l,o=25+rnd()*7,x=pts[i][0]+side*tz*o,z=pts[i][1]-side*tx*o;
   if(near(x,z)<o-1.5||cityD(x,z)<45||houses.some(h=>hypot(h[1]-x,h[2]-z)<34))continue;
   houses.push([rnd()<villa?'villa':'village',+x.toFixed(1),+z.toFixed(1),+(pts[i][2]-.55).toFixed(2),Math.round(atan2(-side*tz,side*tx)*180/PI),+(.95+rnd()*.15).toFixed(2),TINT[floor(rnd()*TINT.length)]]);if(rnd()<.75)break}}}
for(const r of roads)if(r.kind!='spur')line(r.pts,r.kind=='country'?105:700,r.kind=='country'?.12:0);
const main=P.filter((_,i)=>i%2==0).map(p=>[p.x,p.z,p.y]);line(main,900,0);
console.log(roads.length,'roads',(roads.reduce((s,r)=>s+r.pts.length*6,0)/1000).toFixed(1),'km,',houses.length,'houses');
fs.writeFileSync(OUT+'city/map.json',JSON.stringify({...plan,roads:roads.map(({cut,...r})=>r),houses}));console.log((fs.statSync(OUT+'city/map.json').size/1000|0)+' kB');
