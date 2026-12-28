// Traffic on the mountain road, the country roads and in the city; how much depends on the place. Right-hand traffic, car following, traffic lights,
// yielding at junctions. Every move is checked first, so no traffic car can ever overlap another.
const Traffic=(()=>{
const {min,max,abs,hypot,floor,random,sqrt,sin,cos,atan2,PI,ceil,round}=Math;
const api={cars:[],clock:0,players:[],enabled:true};      // players: other people's cars, filled in by net.js
let P,SL,N,ARC,LEN,grid=null,nodes=new Map(),serial=0,deck=[];
const CRUISE=12;
const model=()=>{if(!deck.length)deck=Cars.ids.map(id=>[random(),id]).sort((a,b)=>a[0]-b[0]).map(a=>a[1]);return deck.pop()};   // every model gets a turn

/* ---------- lights: z-running and x-running streets take turns ---------- */
// axis 1 = traffic driving along z, axis 0 = along x
api.signal=axis=>{const t=(api.clock+(axis?0:12))%24;return t<9?'g':t<11.5?'y':'r'};

/* ---------- shared helpers ---------- */
// smooth car following (intelligent driver model)
function follow(v,v0,gap,lead){const a=2.6,b=3.2,want=2.2+max(0,v*1.2+v*(v-lead)/(2*sqrt(a*b)));return max(-9,a*(1-Math.pow(v/v0,4)-Math.pow(want/max(gap,.3),2)))}
function overlap(a,b,m=.12){const dx=b.x-a.x,dz=b.z-a.z;if(dx*dx+dz*dz>(a.hl+b.hl+1)**2||abs(a.y-b.y)>2.5)return false;
 const A=[sin(a.yaw),cos(a.yaw)],B=[sin(b.yaw),cos(b.yaw)];
 for(const [x,z] of[A,[A[1],-A[0]],B,[B[1],-B[0]]]){const ra=a.hl*abs(x*A[0]+z*A[1])+a.hw*abs(x*A[1]-z*A[0]),rb=b.hl*abs(x*B[0]+z*B[1])+b.hw*abs(x*B[1]-z*B[0]);
  const s=dx*x+dz*z,pen=ra+rb+m-abs(s);if(pen<=0)return false}return true}
api.overlap=overlap;api.roads=()=>roads;
// shortest way out of an overlap between the player and a car: {x,z,d} pointing away from b
function mtv(a,b){const dx=a.x-b.x,dz=a.z-b.z,A=[sin(a.yaw),cos(a.yaw)],B=[sin(b.yaw),cos(b.yaw)];let best=null;
 for(const [x,z] of[A,[A[1],-A[0]],B,[B[1],-B[0]]]){const ra=a.hl*abs(x*A[0]+z*A[1])+a.hw*abs(x*A[1]-z*A[0]),rb=b.hl*abs(x*B[0]+z*B[1])+b.hw*abs(x*B[1]-z*B[0]),s=dx*x+dz*z,d=ra+rb-abs(s);
  if(d<=0)return null;if(!best||d<best.d)best={d,x:s<0?-x:x,z:s<0?-z:z}}return best}
function make(kind){const id=model(),i=Cars.info[id];return{uid:serial++,id,kind,hl:i.len/2,hw:i.wid/2,x:0,y:0,z:0,yaw:0,pitch:0,roll:0,v:0,spin:0,steer:0,still:0,top:0}}

/* ---------- open roads: the main loop (road 0) and every side road ---------- */
// cars per metre of road, both directions together: sparse in the mountains, normal in the country beside the city
const RURAL=.0095,ALPINE=.0009,densityAt=(x,z)=>{const t=max(0,min(1,(x-2700)/1300));return ALPINE+(RURAL-ALPINE)*t*t*(3-2*t)};
const roads=[],crossings=[],stubs=new Map();             // crossings: where one road meets another; stubs: city streets that lead out of town
function addRoad(pts,loop){const n=pts.length,m=loop?n:n-1,arc=new Float64Array(n),len=new Float64Array(n),curve=new Float32Array(n);
 for(let i=0;i<m;i++){const a=pts[i],b=pts[(i+1)%n];len[i]=hypot(b.x-a.x,b.z-a.z);if(i+1<n)arc[i+1]=arc[i]+len[i]}
 const r={id:roads.length,pts,n,loop,arc,len,curve,L:loop?arc[n-1]+len[n-1]:arc[n-1],ends:[null,null]};roads.push(r);return r}
function addSides(){for(const l of City.links){const q=l.pts.map(p=>({x:p[0],y:p[3]+.02,z:p[1],bank:0})),n=q.length;
  for(let i=0;i<n;i++){const a=q[max(0,i-1)],b=q[min(n-1,i+1)],d=hypot(b.x-a.x,b.z-a.z);q[i].tx=(b.x-a.x)/d;q[i].tz=(b.z-a.z)/d}
  const r=addRoad(q,false);for(let i=1;i<n-1;i++){const a=q[i-1],b=q[i+1];r.curve[i]=atan2(a.tz*b.tx-a.tx*b.tz,a.tx*b.tx+a.tz*b.tz)/(r.len[i-1]+r.len[i])}}
 City.links.forEach((l,k)=>{const r=roads[k+1];[l.a,l.b].forEach((e,end)=>{
  if(e.city){r.ends[end]={city:e.city};stubs.set(e.city.join(),{r,end});return}
  const main=e.main!==undefined?roads[0]:roads[e.road+1],i=e.main??e.at,p=main.pts[i],q=r.pts[end?r.n-1:0],side=((q.x-p.x)*p.tz-(q.z-p.z)*p.tx)>0?1:-1;
  const c={main,s:main.arc[i],side,r,end};crossings.push(c);r.ends[end]=c})})}
const wrap=(r,s)=>r.loop?((s%r.L)+r.L)%r.L:s,rel=(r,a,b)=>{if(!r.loop)return a-b;const d=wrap(r,a-b);return d>r.L/2?d-r.L:d};
function index(r,s){let lo=0,hi=r.n-(r.loop?1:2);while(lo<hi){const m=(lo+hi+1)>>1;if(r.arc[m]<=s)lo=m;else hi=m-1}return lo}
function poseAt(r,dir,s){s=wrap(r,s);const i=index(r,s),f=(s-r.arc[i])/r.len[i],p=r.pts[i],q=r.pts[(i+1)%r.n],lane=-3.5*dir,tx=p.tx+(q.tx-p.tx)*f,tz=p.tz+(q.tz-p.tz)*f,yaw=atan2(tx*dir,tz*dir),along=sin(yaw)*p.tx+cos(yaw)*p.tz;
 return{i,x:p.x+(q.x-p.x)*f+tz*lane,z:p.z+(q.z-p.z)*f-tx*lane,y:p.y+(q.y-p.y)*f+lane*p.bank,yaw,pitch:-atan2(q.y-p.y,r.len[i])*along,roll:p.bank*along}}
// a car turning from one road into another follows a curve that ends in its new lane
function poseRoad(c){const j=c.join;if(!j){Object.assign(c,poseAt(c.road,c.dir,c.s));return}
 const t=min(1,j.done/j.len),u=1-t,q=k=>u*u*u*j.p[0][k]+3*u*u*t*j.p[1][k]+3*u*t*t*j.p[2][k]+t*t*t*j.p[3][k],dq=k=>u*u*(j.p[1][k]-j.p[0][k])+2*u*t*(j.p[2][k]-j.p[1][k])+t*t*(j.p[3][k]-j.p[2][k]);
 c.x=q(0);c.z=q(1);c.y=j.y0+(j.y1-j.y0)*t;c.yaw=atan2(dq(0),dq(1));c.pitch=0;c.roll=0;c.i=j.i;c.steer=j.turn}
function turnInto(c,road,dir,sEnd){const a={x:c.x,z:c.z,y:c.y,yaw:c.yaw},b=poseAt(road,dir,sEnd),d=hypot(b.x-a.x,b.z-a.z),k=d*.42,p=[[a.x,a.z],[a.x+sin(a.yaw)*k,a.z+cos(a.yaw)*k],[b.x-sin(b.yaw)*k,b.z-cos(b.yaw)*k],[b.x,b.z]];
 let len=0,o=p[0];for(let n=1;n<=12;n++){const t=n/12,u=1-t,q=[0,1].map(m=>u*u*u*p[0][m]+3*u*u*t*p[1][m]+3*u*t*t*p[2][m]+t*t*t*p[3][m]);len+=hypot(q[0]-o[0],q[1]-o[1]);o=q}
 const da=atan2(sin(b.yaw-a.yaw),cos(b.yaw-a.yaw));c.road=road;c.dir=dir;c.exit=null;c.passed=null;c.join={p,len,done:0,y0:a.y,y1:b.y,i:b.i,turn:da>0?.3:-.35,s1:sEnd};c.s=wrap(road,sEnd-dir*len)}
const inLane=(r,dir,s,back,front,me)=>api.cars.every(o=>{if(o===me||o.kind!='hill'||o.road!==r||o.dir!==dir)return true;const d=rel(r,o.s,s)*dir;return d<-back-o.hl||d>front+o.hl});
const drivers=me=>[me,...api.players];
const quietHere=(x,z,d,me)=>drivers(me).every(p=>hypot(p.x-x,p.z-z)>d);
function free(c,x,z,yaw,d=9){return api.cars.every(o=>o===c||hypot(o.x-x,o.z-z)>d+o.hl)&&api.players.every(o=>hypot(o.x-x,o.z-z)>d+o.hl)}
function stepRoads(dt,me){
 for(const c of api.cars){if(c.kind!='hill')continue;const r=c.road,remain=r.loop?1e9:c.dir>0?r.L-c.s:c.s;
  let gap=1e9,lead=c.top;const see=(d,v)=>{if(d<gap){gap=d;lead=v}};
  for(const o of api.cars){if(o===c)continue;if(o.kind=='hill'&&o.road===r&&o.dir===c.dir){const d=(r.loop?wrap(r,(o.s-c.s)*c.dir):(o.s-c.s)*c.dir)-c.hl-o.hl;if(d>-c.hl||r.loop)see(d,o.v)}}
  // people driving in this lane ahead, on or beside the road
  for(const p of drivers(me)){if(abs(p.y-c.y)>6||hypot(p.x-c.x,p.z-c.z)>85)continue;const s=sin(p.yaw),k=cos(p.yaw),ends=[0,p.hl-1,1-p.hl].map(f=>[p.x+s*f,p.z+k*f]),far=min(80,c.v*3+14),v=max(0,(p.kind?p.v:p.vx)*cos(p.yaw-c.yaw));
   for(let a=c.hl;a<far;a+=2.5){if(!r.loop&&a>remain)break;const q=poseAt(r,c.dir,c.s+a*c.dir);if(ends.some(e=>hypot(e[0]-q.x,e[1]-q.z)<c.hw+p.hw+.4)){see(a-c.hl-.5,v);break}}}
  let want=c.top;for(let k=0;k<10;k++){const i=c.i+k*c.dir*(r.loop?5:3);if(!r.loop&&(i<0||i>=r.n))break;want=min(want,sqrt(7/(abs(r.curve[(i+r.n)%r.n])+1e-5)))}
  if(c.join)want=min(want,6.5);
  const end=remain<200&&!c.join?r.ends[c.dir>0?1:0]:null;
  if(end){want=min(want,sqrt(max(0,remain-6)*4)+5);
   if(end.city){                                                                                     // the last stretch into town belongs to the city's own rules
    const [i,j,d]=end.city,vi=i+D[d][0],vj=j+D[d][1],back=(d+2)%4;for(const o of api.cars)if(o.kind=='city'&&o.mode=='lane'&&o.i===vi&&o.j===vj&&o.d===back){const g=remain-(LANE-o.s)-c.hl-o.hl;if(g>-c.hl)see(g,o.v)}
    if(remain<=98){if(api.cars.every(o=>o===c||o.kind!='city'||!overlap(c,o,1))){Object.assign(c,{kind:'city',mode:'lane',i:vi,j:vj,d:back,s:LANE-remain,node:null,road:null});c.top=10+random()*4;c.turn=pickTurn(c);place(c);continue}see(.4,0)}}
   else{                                                                                             // give way, then turn left or right onto the main road
    if(!c.out)c.out=random()<.5?1:-1;const nearDir=-end.side,sEnd=end.s+c.out*13;
    if(remain<c.hl+4.5){const m=end.main,p=poseAt(m,nearDir,end.s),q=poseAt(m,c.out,sEnd);
     if(inLane(m,nearDir,end.s,c.out==nearDir?48:32,c.out==nearDir?24:9,c)&&(c.out==nearDir||inLane(m,c.out,end.s,48,26,c))&&quietHere(p.x,p.z,26,me)&&quietHere(q.x,q.z,20,me)&&free(c,q.x,q.z,0,3)){const o=c.out;c.out=0;turnInto(c,m,o,m.loop?sEnd:max(1,min(m.L-1,sEnd)))}
     else see(.3,0)}
    else see(remain-c.hl-2,0)}}
  // some cars leave the main road at a crossing
  if(!c.join&&!end){if(!c.exit)for(const x of crossings){if(x.main!==r||c.passed===x)continue;const d=rel(r,x.s,c.s)*c.dir;if(d>40&&d<130){c.passed=x;if(random()<.3)c.exit=x;break}}
   const x=c.exit;if(x){const d=rel(r,x.s,c.s)*c.dir;if(d<-20)c.exit=null;else{want=min(want,5.5+sqrt(max(0,d-13)*3.6));
    if(d<13.5){const od=x.end?-1:1,sEnd=x.end?x.r.L-13:13,q=poseAt(x.r,od,sEnd),left=c.dir!==-x.side;   // turning left crosses the other lane
     if(inLane(x.r,od,sEnd,14,12,c)&&(!left||inLane(r,-c.dir,x.s,60,14,c))&&quietHere(q.x,q.z,12,me)&&free(c,q.x,q.z,0,3)&&(!left||quietHere(c.x,c.z,30,me))){turnInto(c,x.r,od,sEnd)}
     else see(.3,0)}
    else if(d<45)see(d-13+2,2)}}}
  c.v=max(0,c.v+min(follow(c.v,max(want,3),gap,lead),3)*dt);if(c.v>want)c.v=max(want,c.v-6*dt);
  const old={x:c.x,y:c.y,z:c.z,yaw:c.yaw,pitch:c.pitch,roll:c.roll,i:c.i,s:c.s},done=c.join&&c.join.done;if(c.join){c.join.done+=c.v*dt;c.s=wrap(c.road,c.s+c.dir*c.v*dt);if(c.join.done>=c.join.len){c.s=wrap(c.road,c.join.s1);c.join=null;c.steer=0}}else c.s=wrap(c.road,c.s+c.dir*c.v*dt);
  if(!c.road.loop)c.s=max(.01,min(c.road.L-.01,c.s));poseRoad(c);
  if(api.cars.some(o=>o!==c&&overlap(c,o))){const j=c.join;Object.assign(c,old);if(j)j.done=done;c.v=0}
  c.still=c.v<.3?c.still+dt:0;c.spin+=c.v*dt/.34}}
// spots along the open roads around the player where cars can appear, weighted by how busy that road should be
let spots=[],spotsAt=null,quota=0;
function survey(me){if(spotsAt&&hypot(me.x-spotsAt[0],me.z-spotsAt[1])<60)return;spotsAt=[me.x,me.z];spots=[];quota=0;
 for(const r of roads){const step=r.loop?18:10;for(let i=0;i<r.n-1;i+=step){const p=r.pts[i],d=hypot(p.x-me.x,p.z-me.z);if(d>1150)continue;const w=densityAt(p.x,p.z)*(r.arc[min(r.n-1,i+step)]-r.arc[i]);quota+=w;if(r.loop||(r.arc[i]>130&&r.L-r.arc[i]>130))spots.push([r,r.arc[i],w,d])}}
 quota=min(34,quota)}
function spawnRoad(c,me,lo){const list=spots.filter(p=>p[3]>lo),sum=list.reduce((a,p)=>a+p[2],0);if(!sum)return false;
 for(let k=0;k<12;k++){let v=random()*sum,p=list[0];for(p of list)if((v-=p[2])<=0)break;const dir=random()<.5?1:-1,s=wrap(p[0],p[1]+random()*30);if(!inLane(p[0],dir,s,30,30,c))continue;
  Object.assign(c,{road:p[0],dir,s,join:null,exit:null,passed:null,out:0});poseRoad(c);if(hypot(c.x-me.x,c.z-me.z)<lo||!free(c,c.x,c.z,0,8))continue;c.v=c.top*.7;return true}return false}

/* ---------- city streets ---------- */
const D=[[1,0],[0,1],[-1,0],[0,-1]],right=d=>D[(d+1)%4];
const LANE=114,STOP=LANE-6.7;
const nodeXZ=(i,j)=>[grid.x0+7+i*grid.cs,grid.z0+7+j*grid.cs];
// is there a street from junction (i,j) in direction d? (0 east, 1 south, 2 west, 3 north); streets out of town count too
const inner=(i,j,d)=>d==0?grid.has(i,j)||grid.has(i,j-1):d==1?grid.has(i,j)||grid.has(i-1,j):d==2?inner(i-1,j,0):inner(i,j-1,1);
const street=(i,j,d)=>inner(i,j,d)||stubs.has(i+','+j+','+d);
const lights=new Map(),lit=(i,j)=>{const k=i*1000+j;let v=lights.get(k);if(v===undefined){const q=[[i,j],[i-1,j],[i,j-1],[i-1,j-1]];lights.set(k,v=q.every(([a,b])=>grid.has(a,b))&&q.some(([a,b])=>grid.districts[a+'_'+b]!='country'))}return v};
// turn: 0 straight, 1 right, 3 left. Paths are relative to the junction centre.
const curves=new Map();
function curve(d,turn){const key=d+'_'+turn;let c=curves.get(key);if(c)return c;const e=(d+turn)%4,a=D[d],b=D[e],ra=right(d),rb=right(e),
  p0=[-a[0]*7+ra[0]*3.5,-a[1]*7+ra[1]*3.5],p3=[b[0]*7+rb[0]*3.5,b[1]*7+rb[1]*3.5],k=turn==1?1.93:turn==3?5.8:4.67,
  p1=[p0[0]+a[0]*k,p0[1]+a[1]*k],p2=[p3[0]-b[0]*k,p3[1]-b[1]*k],pts=[];let len=0,prev=p0;
 for(let n=0;n<=24;n++){const t=n/24,u=1-t,q=[0,1].map(m=>u*u*u*p0[m]+3*u*u*t*p1[m]+3*u*t*t*p2[m]+t*t*t*p3[m]);len+=hypot(q[0]-prev[0],q[1]-prev[1]);pts.push([q[0],q[1],len]);prev=q}
 // the same path with the approach and exit attached, for working out which movements cross
 const wide=[];for(let n=6;n>0;n--)wide.push([p0[0]-a[0]*n,p0[1]-a[1]*n]);wide.push(...pts);for(let n=1;n<=6;n++)wide.push([p3[0]+b[0]*n,p3[1]+b[1]*n]);
 curves.set(key,c={pts,len,wide,e});return c}
const clashes=new Map();
function conflict(d1,t1,d2,t2){if(d1===d2)return false;const key=''+d1+t1+d2+t2;let v=clashes.get(key);
 if(v===undefined){const a=curve(d1,t1).wide,b=curve(d2,t2).wide;v=a.some(p=>b.some(q=>hypot(p[0]-q[0],p[1]-q[1])<3.5));clashes.set(key,v)}return v}
// point `s` metres along a turn
function onCurve(c,s){const p=c.pts;let k=1;while(k<p.length-1&&p[k][2]<s)k++;const a=p[k-1],b=p[k],f=max(0,min(1,(s-a[2])/(b[2]-a[2]||1)));
 return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,atan2(b[0]-a[0],b[1]-a[1])]}
function pickTurn(c){const i=c.i+D[c.d][0],j=c.j+D[c.d][1],ok=[0,1,3].filter(t=>street(i,j,(c.d+t)%4));
 if(!ok.length)return 0;const w=ok.map(t=>t==0?.6:.2);let r=random()*w.reduce((a,b)=>a+b,0);for(let k=0;k<ok.length;k++){r-=w[k];if(r<=0)return ok[k]}return ok[0]}
// where a car is when it has travelled s metres of its current lane or turn
function at(c,mode,s,i,j,d,turn){const a=D[d],r=right(d),[nx,nz]=nodeXZ(i,j);
 if(mode=='lane')return[nx+a[0]*(7+s)+r[0]*3.5,nz+a[1]*(7+s)+r[1]*3.5,atan2(a[0],a[1])];
 const [ex,ez]=nodeXZ(i+a[0],j+a[1]),q=onCurve(curve(d,turn),s);return[ex+q[0],ez+q[1],q[2]]}
// the point `ahead` metres further along the route (lane, turn, next lane)
function along(c,ahead){let mode=c.mode,s=c.s+ahead,i=c.i,j=c.j,d=c.d;
 if(mode=='lane'){if(s<=LANE)return at(c,mode,s,i,j,d);s-=LANE;mode='turn'}
 const len=curve(d,c.turn).len;if(s<=len)return at(c,mode,s,i,j,d,c.turn);
 return at(c,'lane',s-len,i+D[d][0],j+D[d][1],(d+c.turn)%4)}
function place(c){const q=at(c,c.mode,c.s,c.i,c.j,c.d,c.turn);c.x=q[0];c.z=q[1];c.yaw=q[2];c.y=grid.y+.02;c.pitch=c.roll=0}
const junction=(i,j)=>{const k=i+','+j;let v=nodes.get(k);if(!v)nodes.set(k,v=new Set());return v};
const release=c=>{if(c.node){c.node.delete(c);c.node=null}};
// rear-most position (distance along) of anything on the lane (i,j,d)
function lastOn(i,j,d,me){let best=1e9,car=null;for(const o of api.cars){if(o===me||o.kind!='city'||o.mode!='lane'||o.i!==i||o.j!==j||o.d!==d)continue;if(o.s-o.hl<best){best=o.s-o.hl;car=o}}return{room:best,car}}
function mayEnter(c,me){const i=c.i+D[c.d][0],j=c.j+D[c.d][1],box=junction(i,j),[nx,nz]=nodeXZ(i,j);
 if([me,...api.players].some(p=>abs(p.x-nx)<9&&abs(p.z-nz)<9&&abs(p.y-grid.y)<3))return false;                    // the player is in the junction
 let queued=0;for(const o of box){if(o===c)continue;if(o.d!==c.d&&conflict(c.d,c.turn,o.d,o.turn))return false;
  if((o.d+o.turn)%4===(c.d+c.turn)%4)queued+=o.hl*2+2.5}
 const e=(c.d+c.turn)%4;if(lastOn(i,j,e,c).room<queued+c.hl*2+2)return false;          // never block the box
 if(c.turn==3&&lit(i,j)){const back=(c.d+2)%4,[oi,oj]=[i-D[back][0],j-D[back][1]];     // left turns give way to oncoming traffic
  if(api.signal(c.d&1)=='g')for(const o of api.cars)if(o.kind=='city'&&o.mode=='lane'&&o.i===oi&&o.j===oj&&o.d===back&&o.turn!==3&&o.v>1&&STOP-o.s<32)return false}
 return true}
function gapAhead(c,self){let gap=1e9,lead=0;const see=(d,v)=>{if(d<gap){gap=d;lead=v}};
 if(c.mode=='lane'){const t=stubs.get(c.i+','+c.j+','+c.d);if(t)for(const o of api.cars)if(o.kind=='hill'&&o.road===t.r&&o.dir===(t.end?-1:1)){const g=(t.end?t.r.L-o.s:o.s)-c.s-c.hl-o.hl;if(g>-c.hl)see(g,o.v)}}
 const i2=c.i+D[c.d][0],j2=c.j+D[c.d][1],e=(c.d+c.turn)%4,len=curve(c.d,c.turn).len;
 for(const o of api.cars){if(o===c||o.kind!='city')continue;
  const same=o.i===c.i&&o.j===c.j&&o.d===c.d,onTarget=o.mode=='lane'&&o.i===i2&&o.j===j2&&o.d===e;
  if(c.mode=='lane'){if(same&&o.mode=='lane'&&o.s>c.s)see(o.s-c.s-c.hl-o.hl,o.v);
   else if(same&&o.mode=='turn')see(LANE-c.s+o.s-c.hl-o.hl,o.v);
   else if(onTarget)see(LANE-c.s+len+o.s-c.hl-o.hl,o.v)}
  else{if(same&&o.mode=='turn'&&o.s>c.s&&o.turn===c.turn)see(o.s-c.s-c.hl-o.hl,o.v);
   else if(onTarget)see(len-c.s+o.s-c.hl-o.hl,o.v)}}
 // brake for the player if they are on the path ahead
 for(const me of[self,...api.players])if(abs(me.y-grid.y)<3&&hypot(me.x-c.x,me.z-c.z)<45){const s=sin(me.yaw),k=cos(me.yaw),ends=[0,me.hl-1,1-me.hl].map(f=>[me.x+s*f,me.z+k*f]);
  for(let a=c.hl;a<min(36,c.v*2.5+12);a+=1.5){const q=along(c,a);if(ends.some(p=>hypot(p[0]-q[0],p[1]-q[1])<c.hw+me.hw+.25)){see(a-c.hl-.3,0);break}}}
 return{gap,lead}}
function stepCity(dt,me){
 for(const c of api.cars){if(c.kind!='city')continue;
  // leaving town: carry on as open-road traffic
  if(c.mode=='lane'&&c.s>45){const t=stubs.get(c.i+','+c.j+','+c.d);if(t){release(c);Object.assign(c,{kind:'hill',road:t.r,dir:t.end?-1:1,s:t.end?t.r.L-c.s:c.s,join:null,exit:null,passed:null,out:0});c.top=20+random()*7;poseRoad(c);continue}}
  let {gap,lead}=gapAhead(c,me),want=c.top;
  const i2=c.i+D[c.d][0],j2=c.j+D[c.d][1];
  if(c.mode=='lane'){
   if(c.turn&&LANE-c.s<28)want=min(want,6.5);
   // a car that was let in but got held up loses its turn when the light goes red
   if(c.node&&c.node===junction(i2,j2)&&lit(i2,j2)&&api.signal(c.d&1)=='r'&&STOP-c.hl-c.s>c.v*c.v/8-.4)release(c);
   if(!c.node){const toLine=STOP-c.hl-c.s;
    if(toLine<45){const light=lit(i2,j2)?api.signal(c.d&1):'g';
     let go=light=='g'||(light=='y'&&(toLine<c.v*c.v/7||(c.turn==3&&c.v<1&&toLine<2)));
     if(go&&toLine<max(5,c.v*c.v/6+2)){if(mayEnter(c,me)){c.node=junction(i2,j2);c.node.add(c)}else go=false}
     if(!go&&toLine+2.2<gap){gap=max(.3,toLine+2.2);lead=0}}}}
  else want=min(want,c.turn==1?5.5:c.turn==3?7:CRUISE);
  c.v=max(0,c.v+follow(c.v,want,gap,lead)*dt);if(c.v>want)c.v=max(want,c.v-5*dt);
  let s=c.s+c.v*dt;const old={mode:c.mode,s:c.s,i:c.i,j:c.j,d:c.d,turn:c.turn,x:c.x,z:c.z,yaw:c.yaw};
  if(c.mode=='lane'&&!c.node&&s>STOP-c.hl+.6&&lit(i2,j2)){s=c.s;c.v=0}       // never creep over the line on red
  if(c.mode=='lane'&&s>=LANE){if(!c.node){c.node=junction(i2,j2);c.node.add(c)}s-=LANE;c.mode='turn'}
  const len=curve(c.d,c.turn).len;let arrived=false;
  if(c.mode=='turn'&&s>=len){s-=len;c.mode='lane';c.i=i2;c.j=j2;c.d=(c.d+c.turn)%4;arrived=true}
  c.s=s;if(arrived)c.turn=pickTurn(c);place(c);
  if(api.cars.some(o=>o!==c&&overlap(c,o))){Object.assign(c,old);c.v=0}
  if(c.node&&c.mode=='lane'&&c.i+D[c.d][0]+','+(c.j+D[c.d][1])&&c.s>c.hl+1&&c.s<LANE/2)release(c);
  c.steer=c.mode=='turn'&&c.turn?(c.turn==1?-.42:.3):0;c.spin+=c.v*dt/.34;c.still=c.v<.3?c.still+dt:0}}
// how busy a street is: downtown and industrial streets carry far more than homes, parks and the outskirts
const BUSY={downtown:2.1,industrial:1.9,commercial:1.35},BASE=1.7;           // BASE: cars per 128 m street
const busy=(i,j,d)=>{const [a,b]=d==0?[[i,j],[i,j-1]]:d==1?[[i,j],[i-1,j]]:d==2?[[i-1,j],[i-1,j-1]]:[[i,j-1],[i-1,j-1]];return max(...[a,b].map(q=>grid.has(...q)?BUSY[grid.districts[q.join('_')]]||1:0))};
let blocks=[],blocksAt=null,crowd=0;
function lanes(me){if(blocksAt&&hypot(me.x-blocksAt[0],me.z-blocksAt[1])<30)return;blocksAt=[me.x,me.z];blocks=[];crowd=0;const a=floor((me.x-grid.x0)/grid.cs),b=floor((me.z-grid.z0)/grid.cs);
 for(let i=a-2;i<=a+4;i++)for(let j=b-2;j<=b+4;j++)for(let d=0;d<4;d++){if(!inner(i,j,d))continue;const [x,z]=nodeXZ(i,j),far=hypot(x+D[d][0]*64-me.x,z+D[d][1]*64-me.z);if(far>290)continue;const w=busy(i,j,d);blocks.push([i,j,d,w]);crowd+=w*BASE/2}
 crowd=min(96,crowd)}
api.crowd=()=>[Math.round(crowd),+quota.toFixed(1)];
function spawnCity(c,me,near){const sum=blocks.reduce((a,b)=>a+b[3],0);if(!sum)return false;for(let k=0;k<40;k++){let v=random()*sum,q=blocks[0];for(q of blocks)if((v-=q[3])<=0)break;const [i,j,d]=q;
  Object.assign(c,{mode:'lane',i,j,d,s:6+random()*(STOP-20),node:null});c.turn=pickTurn(c);place(c);
  const far=hypot(c.x-me.x,c.z-me.z);if(far<near||far>290)continue;
  if(api.players.some(o=>hypot(o.x-c.x,o.z-c.z)<c.hl+o.hl+9)||api.cars.some(o=>o!==c&&hypot(o.x-c.x,o.z-c.z)<c.hl+o.hl+9))continue;
  c.v=c.top*.6;c.still=0;return true}return false}

/* ---------- one step ---------- */
api.init=(road,lengths,curveList)=>{const r=addRoad(road,true);r.curve=curveList};
let seeded=false,wasCity=false;
api.update=(dt,me)=>{if(!Cars.ids.length)return;api.clock+=dt;if(!api.enabled){if(api.cars.length)api.reset();return}
 if(!grid){grid=City.grid();if(!grid)return;addSides()}
 for(const c of api.cars)c.was=c.v;
 // open roads: drop cars that are far away, and top up out of sight
 survey(me);let open=0;for(let k=api.cars.length-1;k>=0;k--){const c=api.cars[k];if(c.kind!='hill')continue;const far=hypot(c.x-me.x,c.z-me.z);if(far>1300||(c.still>25&&far>90)||c.still>80)api.cars.splice(k,1);else open++}
 for(let tries=0;open<quota-.5&&tries<(seeded?1:60);tries++){const c=make('hill');c.top=22+random()*9;if(spawnRoad(c,me,seeded?600:60)){api.cars.push(c);open++}}
 if(open>quota+4){const c=api.cars.find(c=>c.kind=='hill'&&hypot(c.x-me.x,c.z-me.z)>700);if(c)api.cars.splice(api.cars.indexOf(c),1)}seeded=true;
 // city streets
 const off=City.distance(me.x,me.z);let have=0;
 for(let k=api.cars.length-1;k>=0;k--){const c=api.cars[k];if(c.kind!='city')continue;const far=hypot(c.x-me.x,c.z-me.z);if(off>450||far>345||(c.still>28&&far>70)||c.still>70){release(c);api.cars.splice(k,1)}else have++}
 if(off<330){lanes(me);const goal=round(crowd);
  // leaving a busy district: let the surplus go, furthest first and out of sight
  if(have>goal+3){let f=null,fd=170;for(const c of api.cars)if(c.kind=='city'&&!c.node&&c.mode=='lane'){const d=hypot(c.x-me.x,c.z-me.z);if(d>fd){fd=d;f=c}}if(f){release(f);api.cars.splice(api.cars.indexOf(f),1)}}
  for(let tries=0;have<goal&&tries<(wasCity?1:goal+20);tries++){const c=make('city');c.top=10+random()*4;if(spawnCity(c,me,wasCity?150:28)){api.cars.push(c);have++}}
  wasCity=true}else wasCity=false;
 stepCity(dt,me);stepRoads(dt,me);
 for(const c of api.cars)c.brk=c.v<c.was-.02||c.v<.2};
// start again around the player, for instance after jumping to the other end of the map
api.reset=()=>{api.cars.length=0;nodes.clear();spotsAt=blocksAt=null;seeded=false;wasCity=false};

/* ---------- the player against traffic ---------- */
api.collide=(S,bump)=>{for(const c of api.cars.concat(api.players)){if(abs(c.x-S.x)>9||abs(c.z-S.z)>9||abs(c.y-S.h)>2.5)continue;
  const m=mtv(S,c);if(!m)continue;S.x+=m.x*m.d;S.z+=m.z*m.d;
  const s=sin(S.yaw),k=cos(S.yaw);let wx=s*S.vx+k*S.vy,wz=k*S.vx-s*S.vy;const ox=sin(c.yaw)*c.v,oz=cos(c.yaw)*c.v,vn=(wx-ox)*m.x+(wz-oz)*m.z;
  if(vn<0){wx-=1.2*vn*m.x;wz-=1.2*vn*m.z;S.vx=wx*s+wz*k;S.vy=wx*k-wz*s;S.r+=((c.x-S.x)*k-(c.z-S.z)*s)*vn*.012;c.v*=.4;bump(-vn)}}};

/* ---------- drawing ---------- */
const E=new THREE.Euler(0,0,0,'YXZ'),Q=new THREE.Quaternion,ONE=new THREE.Vector3(1,1,1),V=new THREE.Vector3,MX=new THREE.Matrix4,fr=new THREE.Frustum,vp=new THREE.Matrix4,ball=new THREE.Sphere;
api.render=cam=>{if(!Cars.ids.length)return;Cars.range=save.q?330:150;     // metres: every car in view, except on Low graphics
 fr.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));Cars.begin();
 for(const c of api.cars.concat(api.players)){if(c.drawn)continue;ball.center.set(c.x,c.y+1,c.z);ball.radius=5;const d=hypot(c.x-cam.position.x,c.z-cam.position.z);if(d>320||(d>30&&!fr.intersectsSphere(ball)))continue;
  MX.compose(V.set(c.x,c.y,c.z),Q.setFromEuler(E.set(c.pitch,c.yaw,c.roll)),ONE);Cars.put(c.id,MX,c.spin,c.steer,d)}
 Cars.end()};
return api})();
