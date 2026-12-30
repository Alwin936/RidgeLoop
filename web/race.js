// Races on the circuits: one tier at a time, against the computer or against people from any room.
const Race=(()=>{
const {min,max,abs,hypot,floor,round,sin,cos,atan2,sqrt,random,PI,sign}=Math,cl=(v,a,b)=>max(a,min(b,v));
const M=1450,G=9.81;
// how much of the car's grip, brakes and power the computer uses
const LEVEL=[['Easy',.62,.55,.78],['Normal',.76,.70,.90],['Hard',.88,.84,.97],['Expert',.97,.97,1]];
const NAMES=['Vega','Kato','Lindqvist','Okafor','Moreau','Silva','Novak','Ito','Reyes','Falk','Brandt','Costa','Mbeki','Larsen','Petrov','Quinn'];
const TIERS=['D','C','B','A','S'];
const api={LEVEL,TIERS,open:[]};let R=null,ui={},openAt=0,note='';
Object.defineProperty(api,'on',{get:()=>!!R});Object.defineProperty(api,'state',{get:()=>R});
// what the next race will be; kept with the other settings
const setup=()=>{const s=save.race=Object.assign({tier:'C',track:'',laps:2,rivals:7,level:1,cars:{}},save.race);if(!TIERS.includes(s.tier))s.tier='C';return s};
const home=tier=>(Tracks.list.find(t=>t.tier==tier)||Tracks.list[0]);
const trackOf=s=>Tracks.byId[s.track]||home(s.tier),tierCars=t=>Cars.ids.filter(id=>Cars.tier(id)==t&&Cars.races(id));
const ownCars=t=>tierCars(t).filter(Bank.owns);
const carOf=s=>{const l=ownCars(s.tier);return l.includes(s.cars[s.tier])?s.cars[s.tier]:l.includes(save.car)?save.car:l[0]};
const clock=t=>{if(t==null||!isFinite(t))return'–';const m=floor(t/60),s=t-m*60;return m+':'+(s<9.9995?'0':'')+s.toFixed(3).slice(0,-1)};

/* ---------- the computer's drivers ---------- */
// curvature of the racing line, worked out once per circuit
function lineOf(t){if(t.line)return t.line;const n=t.n,q=t.p.map(p=>[p.x+p.tz*p.e,p.z-p.tx*p.e]),K=new Float32Array(n);
 for(let i=0;i<n;i++){const a=q[(i-3+n)%n],b=q[i],c=q[(i+3)%n],x1=b[0]-a[0],z1=b[1]-a[1],x2=c[0]-b[0],z2=c[1]-b[1];K[i]=abs(atan2(z1*x2-x1*z2,x1*x2+z1*z2))/((hypot(x1,z1)+hypot(x2,z2))/2)}
 return t.line=K.map((v,i)=>max(v,K[(i+1)%n]*.9,K[(i-1+n)%n]*.9))}
// the highest speed this car can carry at every point, given what comes after it
function profile(t,f,vmax,lv,wet){const K=lineOf(t),n=t.n,v=new Float32Array(n),mu=1.15*f.grip*wet,dec=min(f.brake/M,mu*G)*lv[2];
 for(let i=0;i<n;i++){let q=20;for(let k=0;k<6;k++)q=min(vmax,sqrt((mu*G*lv[1]*(1+(Cars.side(q)-1)*.55)+G*abs(t.p[i].bank)*.7)/max(K[i],1e-5)));v[i]=q}
 for(let i=2*n;i>0;i--){const a=(i-1)%n,b=i%n;v[a]=min(v[a],sqrt(v[b]*v[b]+2*(dec+G*(t.p[b].y-t.p[a].y)/t.step*.8)*t.step))}return v}
function rival(t,slot,id,name,level){const i=Cars.info[id],f=Cars.perf(id),k=.975+random()*.05,lv=LEVEL[level].map((v,n)=>n?v*k:v),g=Tracks.grid(t,slot);
 return{kind:'racer',bot:true,slot,id,name,label:name,f,lv,vmax:i.mph*.44704*(.96+.04*min(1,lv[3])),hl:i.len/2,hw:i.wid/2,hgt:i.hgt,wr:i.wheels[0].y,p:-7-slot*8,lat:(slot%2?-1:1)*t.half*.42,lv2:0,v:0,spin:0,steer:0,react:.15+random()*.45,time:0,best:0,mark:0,x:g.x,y:g.y,z:g.z,yaw:g.yaw,pitch:0,roll:0,still:0,on:true}}
function pose(t,r,dt){const q=Tracks.at(t,r.p,r.lat);r.x=q.x;r.z=q.z;r.y=q.y+.02;const yaw=q.yaw+atan2(r.lv2,max(r.v,6));let d=atan2(sin(yaw-r.yaw),cos(yaw-r.yaw));r.steer=cl(dt?d/dt/max(r.v,5)*2.6:0,-.5,.5)*.5+r.steer*.5;r.yaw=yaw;r.pitch=-atan2(q.grade,1);r.roll=q.bank;r.spin+=r.v*dt/r.wr;return q}
function drive(t,r,dt,all,wet){const n=t.n,s=((r.p%t.len)+t.len)%t.len,u=(s+r.v*.12)/t.step,i=floor(u)%n,f=u-floor(u);
 if(!r.prof||abs(wet-r.wet)>.04){r.wet=wet;r.prof=profile(t,r.f,r.vmax,r.lv,wet)}
 let want=r.prof[i]+(r.prof[(i+1)%n]-r.prof[i])*f;const line=t.p[i].e+(t.p[(i+1)%n].e-t.p[i].e)*f,edge=t.half-r.hw-.35;let to=line,side=0;
 if(r.time)want=min(want,r.vmax*.45);                                                    // after the flag: a calm lap
 // cars ahead: go round them where there is room, otherwise follow
 for(const o of all){if(o===r)continue;let g=o.p-r.p;g-=round(g/t.len)*t.len;if(g<-14||g>12+r.v*1.3)continue;const need=r.hw+o.hw+.45,len=r.hl+o.hl,gap=g-len,dl=o.lat-r.lat;
  if(gap<.4&&g>-len-.4){if(abs(dl)<need+.5)side-=sign(dl||r.slot-(o.slot||0)||1)*(need+.5-abs(dl))*2.5;continue}                                  // side by side: leave room
  if(g<0)continue;const closing=r.v-o.v;if(gap>4+max(0,closing)*2.4+r.v*.25)continue;
  if(abs(o.lat-to)<need+.3){const L=o.lat+need+.7,Rr=o.lat-need-.7,okL=L<=edge,okR=Rr>=-edge;to=okL&&(!okR||abs(L-r.lat)<=abs(Rr-r.lat))?L:okR?Rr:to}
  if(abs(dl)<need){const lim=o.v+max(-3,(gap-1.5)*.9);if(lim<want)want=max(0,lim)}}
 to=cl(to+side,-edge,edge);const rate=min(3.4,.4+r.v*.09);r.lv2+=(cl((to-r.lat)*1.3,-rate,rate)-r.lv2)*min(1,dt*4);r.lat=cl(r.lat+r.lv2*dt,-edge,edge);
 const grade=(t.p[(i+1)%n].y-t.p[i].y)/t.step,drag=(200+.42*r.v*r.v)/M+G*grade;
 if(want>r.v){const push=min(r.f.force,r.f.power/max(r.v,5),1.05*r.f.grip*r.f.launch*wet*M*G)*r.lv[3]/M;r.v=min(want,max(0,r.v+(push-drag)*dt));r.brk=false}else{r.v=max(want,r.v-min(r.f.brake/M,1.15*r.f.grip*wet*G)*dt);r.brk=r.v-want>.3||want<2}
 r.p+=r.v*dt/(1-cl(t.K[i]*r.lat,-.5,.5))}
// people: where they are on the circuit, from their position
function track(t,r,x,z){const o=Tracks.along(t,r.i??((round(-r.p?r.p/t.step:0)%t.n+t.n)%t.n),x,z,8);r.i=o.i;let d=o.s-((r.p%t.len)+t.len)%t.len;d-=round(d/t.len)*t.len;r.far=o.d;r.lat=o.lat;if(o.d<t.half+34){r.p+=d}r.dir=o;return o}
function lap(r,now){const L=R.t.len,n=floor(r.p/L);if(r.time)return;if(n>r.mark-0&&r.p>0){for(;r.mark<n;){r.mark++;const T=now-(r.lapAt||0);if(r.mark>0&&(r.lapAt!==undefined||r.mark==1)){if(!r.best||T<r.best)r.best=T;r.last=T;if(r===R.me&&r.mark<R.laps){const left=R.laps-r.mark;show(clock(T),left==1?'Last lap':'Lap '+(r.mark+1)+' of '+R.laps,3)}}r.lapAt=now}}
 if(r.p>=R.laps*L&&!(R.net&&!r.bot)){r.time=now;if(r===R.me)finish();else if(R.net&&R.host)Net.room.send('botdone',{i:r.slot,time:round(now*1000)})}}

/* ---------- starting and stopping ---------- */
const keepPlace=()=>({x:S.x,z:S.z,yaw:S.yaw,i:S.i,car:save.car,traffic:Traffic.enabled});
function put(x,z,yaw){Object.assign(S,{x,z,yaw,vx:0,vy:0,r:0,h:null,pitch:0,roll:0,wp:0,wr:0,vh:0,air:0,steer:0,comp:[],prev:[]});camYaw=yaw;Net.jumped()}
function toGrid(slot){const g=Tracks.grid(R.t,slot);R.me.slot=slot;R.me.p=-7-slot*8;R.me.i=undefined;put(g.x,g.z,g.yaw)}
const mine=()=>({me:true,slot:0,id:save.car,name:save.name||'You',p:-7,lat:0,v:0,hl:S.hl,hw:S.hw,time:0,best:0,mark:0});
api.start=async()=>{const s=setup(),t=trackOf(s),id=carOf(s);if(!t||!id)return;note='';if(R)leave(true);const was=Net.online?null:keepPlace();if(!was)return;
 R={t,tier:s.tier,laps:s.laps,level:s.level,net:false,host:true,phase:'load',time:0,wait:0,racers:[],was,me:mine()};act('go');busy('Getting the cars ready');
 const race=R;if(save.car!=id)await setCar(id);if(R!==race)return;R.me=mine();
 const pool=tierCars(s.tier),deck=[],names=[...NAMES].sort(()=>random()-.5);for(let k=0;k<s.rivals;k++){if(!deck.length)deck.push(...[...pool].sort(()=>random()-.5));R.racers.push(rival(t,k,deck.pop(),names[k],s.level))}
 Traffic.enabled=false;Traffic.reset();toGrid(s.rivals);R.phase='count';R.wait=6.5;Bank.raceStart({tier:s.tier,track:t.id,laps:s.laps,level:s.level,rivals:s.rivals,metres:t.len*s.laps});ui.box.hidden=true};
// a race on the server: `how` is 'create' or a race's id
api.online=async(how,tier)=>{const s=setup();if(tier)s.tier=tier;const t=trackOf(s),id=carOf(s);if(!id){message('Tier '+s.tier+' is locked','You need a tier '+s.tier+' sedan, coupe or sports car. SUVs, trucks and vans may not race.');return}note='';if(R)leave(true);
 const was=keepPlace();act('go');busy(how=='create'?'Asking the other rooms':'Joining the race');
 try{if(save.car!=id)await setCar(id);
  const room=await Net.race(how,{tier:s.tier,track:t.id,laps:s.laps,field:s.rivals+1,level:s.level,bots:true,car:id});
  const st=room.state;R={t:Tracks.byId[st.track],tier:st.tier,laps:st.laps,level:st.level,net:true,host:false,phase:'open',time:0,wait:0,racers:[],was,me:mine(),placed:false};Traffic.enabled=false;Traffic.reset();ui.box.hidden=true}
 catch(e){console.warn('race:',e&&e.message);if(save.car!=was.car)setCar(was.car);R=null;note=Net.explain(e);message('No race',note)}};
function leave(quiet){if(!R)return;const r=R;R=null;Traffic.racers=[];Traffic.enabled=r.was.traffic;Tracks.lights(r.t,0);ui.bar.hidden=ui.box.hidden=true;ui.count.textContent='';
 if(r.net)Net.raceOver();if(quiet)return;if(save.car!=r.was.car)setCar(r.was.car).catch(e=>console.error(e));S.i=r.was.i;put(r.was.x,r.was.z,r.was.yaw);Net.settled();Traffic.reset();HUD.shout(Net.online?'Back in your room':'Back on the road',City.name(S.x,S.z)||'Ridge Loop',2.5,4)}
api.leave=()=>{leave();act('go')};
api.lost=()=>{if(R&&R.net){leave();message('Race over','The connection to the race was lost.')}};
// reset key: back onto the track where you left it, in the right direction
api.reset=()=>{if(!R||R.phase=='load')return false;if(R.phase!='go'){toGrid(R.me.slot);return true}const q=Tracks.at(R.t,R.me.p,0);put(q.x,q.z,q.yaw);R.me.i=q.i;return true};
api.input=i=>{if(!R)return i;if(R.phase=='go')return R.me.time?{...i,gas:min(i.gas,.5)}:i;return{gas:0,brake:0,st:0,hb:true}};

/* ---------- each step ---------- */
let clockAt=0;api.update=dt=>{if(!R||R.phase=='load'){clockAt=0;return}const r=R;
 // online, a slow computer must not slow the others' race down: catch up with the real time
 if(r.net){const T=performance.now(),real=clockAt?min(1,(T-clockAt)/1000):dt;clockAt=T;dt=max(dt,real)}if(r.net)sync();if(!R)return;const wet=Sky.grip(S.h||0),t=r.t;
 if(r.phase=='count'){if(!r.net)r.wait-=dt;const w=r.wait;Tracks.lights(t,w>5?0:min(5,floor(5-w)+1),false);ui.count.textContent=w<=3&&w>0?Math.ceil(w):'';if(w<=0&&(!r.net||r.start)){r.phase='go';r.time=r.net?-w:0;Tracks.lights(t,5,true);r.greenAt=performance.now();ui.count.textContent='';show('Go','',1.4)}}
 else if(r.phase=='go'){r.time=r.net?(Net.time()-r.start)/1000:r.time+dt;if(r.greenAt&&performance.now()-r.greenAt>5000){r.greenAt=0;Tracks.lights(t,0)}}
 const me=r.me,o=track(t,me,S.x,S.z);me.v=S.vx;me.hl=S.hl;me.hw=S.hw;const people=[me];
 if(r.net)for(const q of Net.others.values()){if(!q.seen)continue;q.rc=q.rc||{who:q,p:0,lat:0,mark:0,best:0,time:0};const c=q.rc;if(c.p===0&&c.i===undefined){const near=Tracks.near(q.x,q.z,60,t);if(near){c.i=near.i;c.p=near.s>t.len/2?near.s-t.len:near.s}else continue}track(t,c,q.x,q.z);Object.assign(c,{name:q.name,id:q.id,v:q.v,hl:q.hl,hw:q.hw,slot:q.slot||0});people.push(c)}
 if(r.phase=='go'){const all=r.racers.concat(people);
  if(r.host)for(let left=dt;left>1e-4;left-=.05)for(const c of r.racers)if(r.time>c.react)drive(t,c,min(.05,left),all,wet);
  for(const c of r.racers){if(!r.host){c.p+=c.v*dt+(c.fix||0)*min(1,dt*4);c.fix=(c.fix||0)*(1-min(1,dt*4));c.lat+=((c.toLat??c.lat)-c.lat)*min(1,dt*5)}
   pose(t,c,dt);lap(c,r.time)}
  for(const c of people)lap(c,r.time)}
 else for(const c of r.racers)pose(t,c,0);
 Traffic.racers=r.racers;if(r.net&&r.host&&r.phase=='go')stream(dt);
 // the wrong way, or off across the grass
 const s=sin(S.yaw)*o.tx+cos(S.yaw)*o.tz;me.wrong=r.phase=='go'&&!me.time&&S.vx>4&&s<-.3?(me.wrong||0)+dt:0;
 ui.warn.textContent=r.phase!='go'||me.time?'':me.far>t.half+34?'Press R to return to the track':me.wrong>.8?'Wrong way':''};

/* ---------- a race on the server ---------- */
function sync(){const st=Net.room&&Net.room.state;if(!st||!st.players)return;const r=R,p=st.players.get(Net.room.sessionId);if(!p)return;
 if(!r.placed||r.phase=='open'&&p.slot!==r.me.slot){r.placed=true;toGrid(p.slot)}
 const host=st.host===Net.room.sessionId;if(host&&!r.host&&r.phase=='go')for(const c of r.racers){c.lv=c.lv||LEVEL[r.level]}r.host=host;
 r.wait=st.phase=='open'?(st.close-Net.time())/1000:(st.start-Net.time())/1000;r.count=st.players.size;r.field=st.field;
 if(st.phase!='open'&&r.phase=='open'){r.phase='count';r.start=st.start;if(host&&st.bots&&!r.racers.length){const used=new Set([...st.players.values()].map(a=>a.slot)),names=[...NAMES].sort(()=>random()-.5),pool=tierCars(r.tier),list=[];
   for(let k=0;k<st.field;k++)if(!used.has(k))list.push({i:k,name:names[k],car:pool[floor(random()*pool.length)]});api.bots(list);Net.room.send('bots',list)}}
 if(st.results!==r.resText){r.resText=st.results;try{r.results=JSON.parse(st.results||'[]')}catch(e){r.results=[]}}
 if(p.time&&!r.me.time){r.me.time=p.time/1000;const T=r.me.time-(r.me.lapAt||0);r.me.last=T;if(!r.me.best||T<r.me.best)r.me.best=T;finish()}
 for(const [id,q] of Net.others){const a=st.players.get(id);if(a){q.slot=a.slot;if(q.rc&&a.time)q.rc.time=a.time/1000}}
 if(st.phase=='done'&&!r.over){r.over=true;if(!r.shown)finish()}}
api.bots=list=>{if(!R)return;R.racers=list.map(b=>rival(R.t,b.i,Cars.info[b.car]?b.car:tierCars(R.tier)[0],b.name,R.level))};
let acc=0;function stream(dt){acc+=dt;if(acc<.1||!R.racers.length)return;acc=0;const b=new DataView(new ArrayBuffer(8+R.racers.length*10));b.setFloat64(0,Net.time());
 R.racers.forEach((c,k)=>{const o=8+k*10;b.setUint8(o,c.slot);b.setFloat32(o+1,c.p);b.setInt16(o+5,round(c.lat*500));b.setUint16(o+7,round(c.v*200));b.setUint8(o+9,c.brk?1:0)});Net.room.sendBytes('b',new Uint8Array(b.buffer))}
api.receive=u=>{if(!R||R.host)return;const b=new DataView(u.buffer,u.byteOffset,u.byteLength),age=cl((Net.time()-b.getFloat64(0))/1000,0,.6);
 for(let o=8;o+10<=b.byteLength;o+=10){const c=R.racers.find(a=>a.slot==b.getUint8(o));if(!c)continue;c.v=b.getUint16(o+7)/200;const p=b.getFloat32(o+1)+c.v*age;if(abs(p-c.p)>40)c.p=p;else c.fix=p-c.p;c.toLat=b.getInt16(o+5)/500;c.brk=b.getUint8(o+9)==1}};

/* ---------- what the driver sees ---------- */
const make=(tag,cls,parent,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;if(parent)parent.append(e);return e};
const show=(a,b,s)=>HUD.shout(a,b,s,9),busy=t=>{ui.box.hidden=false;ui.box.replaceChildren(make('h2','',null,t+'…'))};
function message(h,t){ui.box.hidden=false;const b=make('button','','','Close');b.onclick=()=>ui.box.hidden=true;ui.box.replaceChildren(make('h2','',null,h),make('p','',null,t),b)}
// everyone in order: finished first, then by distance covered
function order(){const l=[...R.racers,R.me,...(R.net?[...Net.others.values()].map(q=>q.rc).filter(Boolean):[])];return l.sort((a,b)=>a.time&&b.time?a.time-b.time:a.time?-1:b.time?1:b.p-a.p)}
api.rows=()=>{const l=order(),me=l.indexOf(R.me),from=cl(me-3,0,max(0,l.length-8));R.pos=me+1;R.of=l.length;
 return l.slice(from,from+8).map((c,k)=>{const n=from+k+1,d=c.p-R.me.p,gap=c===R.me?'':c.time?clock(c.time):abs(d)>R.t.len*.98?(d>0?'+':'−')+floor(abs(d)/R.t.len)+' lap':(d>0?'+':'−')+(abs(d)/max(12,abs(d>0?R.me.v:c.v))).toFixed(1)+' s';return[n+'  '+c.name,c===R.me&&c.time?clock(c.time):gap,c===R.me?'me':'']})};
api.draw=()=>{document.body.classList.toggle('racing',!!R);if(!R||R.phase=='load'){ui.bar.hidden=true;return}ui.bar.hidden=false;const r=R,m=r.me;
 if(r.phase=='open'||r.phase=='count'){const l=r.phase=='open'?[['Players',r.count+' / '+r.field],['Starts in',max(0,Math.ceil(r.wait))+' s']]:[[r.t.name,r.laps+' laps'],['Tier',r.tier]];cells(l);
  ui.go.hidden=!(r.phase=='open'&&r.host)}
 else{ui.go.hidden=true;cells([['Position',(r.pos||'–')+' / '+(r.of||'–')],['Lap',cl(floor(m.p/r.t.len)+1,1,r.laps)+' / '+r.laps],['Time',clock(m.time||r.time)],['Best lap',m.best?clock(m.best):'–']])}
 if(r.shown&&performance.now()>r.paintAt){r.paintAt=performance.now()+500;results()}};
let cellKey='';function cells(l){const k=l.map(a=>a[0]).join();if(k!==cellKey){cellKey=k;ui.cells.replaceChildren(...l.map(([a])=>{const d=make('div');make('span','',d,a);make('b','',d);return d}))}l.forEach(([,v],i)=>{const b=ui.cells.children[i].lastChild;if(b.textContent!==String(v))b.textContent=v})}
api.paid=c=>{if(R){R.prize=c;R.paintAt=0}};api.win=()=>{if(R&&R.phase=='go'&&!R.net){const q=Tracks.at(R.t,8,0);put(q.x,q.z,q.yaw);R.me.i=q.i;R.me.p=R.laps*R.t.len+8;R.me.mark=R.laps-1}};
function finish(){const r=R;r.shown=true;r.paintAt=0;const pos=order().indexOf(r.me)+1;if(r.me.time&&!r.net){r.prize='wait';Bank.raceEnd(pos,r.me.time).then(c=>{r.prize=c;r.paintAt=0})}if(r.me.time)show(pos==1?'You won':'P'+pos,'Finish',3.5);ui.box.hidden=true;setTimeout(()=>{if(R===r){r.table=true;ui.box.hidden=false;results()}},r.me.time?2600:0)}
function results(){const r=R;if(!r.table)return;const l=order(),win=l[0]&&l[0].time;if(!ui.box.querySelector('ol')){const again=make('button','','',r.net?'':'Race again'),out=make('button','','',r.net?'Return to your room':'Leave the track');again.onclick=api.start;out.onclick=()=>leave();if(r.net&&!Net.away)out.textContent='Leave the race';ui.box.replaceChildren(make('h2','',null,r.t.name),make('p'),make('ol'),make('div','btns'));ui.box.lastChild.append(...(r.net?[out]:[again,out]))}
 ui.box.children[1].textContent=`Tier ${r.tier} · ${r.laps} laps · ${(r.laps*r.t.len/(save.kmh?1000:1609.344)).toFixed(1)} ${save.kmh?'km':'mi'}`+(r.net?'':' · '+LEVEL[r.level][0])+(r.prize===undefined?'':r.prize==='wait'?' · Adding your prize…':r.prize===null?' · The save server did not answer, so no prize was added':' · Prize '+Bank.text(r.prize)+' coins');
 ui.box.querySelector('ol').replaceChildren(...l.map((c,k)=>{const li=make('li',c===r.me?'me':'');make('b','',li,k+1);make('span','',li,c.name);make('i','',li,(Cars.info[c===r.me?save.car:c.id]||{name:''}).name.replace(/^\d{4} /,''));make('em','',li,c.time?(k?'+'+(c.time-win).toFixed(2)+' s':clock(c.time)):'on track');return li}))}
// a race request from another player
let offer=null;api.offer=o=>{if(R||!o||!Tracks.byId[o.track])return;offer={...o,until:performance.now()+max(5,o.wait-3)*1000};ui.ask.hidden=false;ui.ask.children[0].textContent=`${o.by} wants to race`;{const ok=ownCars(o.tier).length;ui.ask.children[1].textContent=`${o.name} · tier ${o.tier} · ${o.laps} laps`+(ok?'':' · you need a tier '+o.tier+' car');ui.ask.children[2].children[0].hidden=!ok}tick()};
function tick(){if(!offer)return;const left=(offer.until-performance.now())/1000;if(left<=0||R){offer=null;ui.ask.hidden=true;return}ui.ask.children[2].children[0].textContent='J  Join  '+Math.ceil(left)}
api.accept=()=>{if(!offer||R||!ownCars(offer.tier).length)return false;const o=offer;offer=null;ui.ask.hidden=true;api.online(o.id,o.tier);return true};
setInterval(tick,500);
api.profile=profile;
api.init=()=>{document.head.append(make('style','',null,`
#rbar{position:fixed;left:50%;top:1.1em;transform:translateX(-50%);z-index:2;display:flex;gap:3px;align-items:stretch;font-family:var(--hud);color:#fff;font-size:clamp(11px,1.35vw,17px)}#rbar[hidden],#rbox[hidden],#rask[hidden],#rbar button[hidden]{display:none}
body.racing #top button[data-a=cars],body.racing #top button[data-a=net]{display:none}#rbar .c{display:flex;gap:3px}#rbar .c div{background:#0a0d12c4;padding:.35em .9em .4em;min-width:4.6em}#rbar .c span{display:block;font-size:.85em;opacity:.8}#rbar .c b{font:italic 700 1.7em/1 var(--hud);font-variant-numeric:tabular-nums;white-space:nowrap}
#rbar button{border:0;background:${'#ffc52e'};color:#14161a;font:italic 700 1.15em/1 var(--hud);padding:0 1.1em}
#rcount{position:fixed;left:50%;top:30%;transform:translate(-50%,-50%);z-index:2;font:italic 800 clamp(70px,15vw,190px)/1 var(--hud);color:#ffc52e;text-shadow:0 .04em .1em #000b;pointer-events:none}
#rwarn{position:fixed;left:50%;top:26%;transform:translateX(-50%);z-index:2;font:italic 700 clamp(20px,3vw,36px)/1.1 var(--hud);background:#ff3b30;color:#fff;padding:.25em .8em;pointer-events:none}#rwarn:empty{display:none}
#rbox{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:3;width:min(620px,92vw);max-height:84vh;overflow:auto;box-sizing:border-box;background:#0b0e14e6;border-top:4px solid #ffc52e;color:#fff;padding:18px 24px 22px;font:17px/1.35 var(--hud)}
#rbox h2{font:italic 700 34px/1.05 var(--hud);text-transform:uppercase;margin:0}#rbox p{margin:2px 0 10px;opacity:.85}#rbox ol{list-style:none;margin:0 0 16px;padding:0}#rbox li{display:grid;grid-template-columns:2em 1.1fr 1.5fr auto;gap:10px;padding:5px 10px;background:#ffffff12;margin-top:3px;align-items:baseline}
#rbox li.me{background:#ffc52e;color:#14161a}#rbox li i{font-style:normal;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#rbox li em{font-variant-numeric:tabular-nums;font-weight:700}#rbox .btns{display:flex;gap:8px}#rbox button,#rask button{border:0;background:#ffc52e;color:#14161a;font:italic 700 19px/1 var(--hud);padding:12px 20px}#rbox button+button,#rask button+button{background:#ffffff24;color:#fff}
#rask{position:fixed;left:50%;bottom:16%;transform:translateX(-50%);z-index:3;background:#0b0e14e6;border-left:4px solid #ffc52e;color:#fff;font:17px/1.3 var(--hud);padding:12px 18px;display:grid;gap:2px}#rask b{font:italic 700 24px/1.05 var(--hud)}#rask div{display:flex;gap:8px;margin-top:8px}#rask button{padding:9px 16px;font-size:17px;white-space:pre}`));
 const b=ui.bar=make('div','',document.body);b.id='rbar';ui.cells=make('div','c',b);ui.go=make('button','',b,'Start now');ui.go.onclick=()=>Net.room&&Net.room.send('go');
 ui.count=make('div','',document.body);ui.count.id='rcount';ui.warn=make('div','',document.body);ui.warn.id='rwarn';ui.warn.setAttribute('role','status');
 ui.box=make('div','',document.body);ui.box.id='rbox';const a=ui.ask=make('div','',document.body);a.id='rask';make('b','',a);make('span','',a);const d=make('div','',a);make('button','',d,'Join').onclick=api.accept;make('button','',d,'Not now').onclick=()=>{offer=null;a.hidden=true};b.hidden=ui.box.hidden=a.hidden=true};

/* ---------- the Race page of the menu ---------- */
const cheapest=t=>tierCars(t).sort((a,b)=>Bank.price(a)-Bank.price(b))[0],next=(l,v,d=1)=>l[(l.indexOf(v)+d+l.length)%l.length],dist=m=>save.kmh?(m/1000).toFixed(1)+' km':(m/1609.344).toFixed(1)+' miles';
async function refresh(){if(performance.now()-openAt<3500)return;openAt=performance.now();const l=await Net.races();if(JSON.stringify(l)!==JSON.stringify(api.open)){api.open=l;Menu.refresh()}}
api.tiles=()=>{if(!Tracks.ready||!Cars.ids.length)return[{t:'Loading',s:'The circuits are on their way',c:4,off:()=>true}];
 if(R)return[{t:'Resume',s:R.t.name,a:'go',k:'hot',i:'play',c:2,r:2},{t:'Leave race',s:R.net?'Back to your room':'Back to where you were',f:api.leave,i:'prev',c:2,r:2}];
 refresh();const s=setup(),t=trackOf(s),o=api.open.find(o=>ownCars(o.tier).length)||null,id=carOf(s),own=ownCars(s.tier),lock=!own.length,set=f=>()=>{f();store()};
 return[{t:'Tier '+s.tier,s:lock?'Locked: you own no tier '+s.tier+' car that may race':'No SUVs, trucks or vans',f:set(()=>{s.tier=next(TIERS,s.tier);s.track=''}),i:'speed',k:'hot'},
  {t:t.name,s:dist(t.len)+' a lap',n:t.note,f:set(()=>{s.track=next(Tracks.list.map(a=>a.id),t.id)}),k:'track',track:t,c:2,r:2,big:1},
  lock?{t:'Tier '+s.tier+' locked',s:'You need a tier '+s.tier+' sedan, coupe or sports car',f:()=>act('cars'),k:'split',shot:cheapest(s.tier),r:2}:{t:Cars.info[id].name.replace(/^\d{4} /,''),s:own.length>1?'Your car: '+(own.indexOf(id)+1)+' of '+own.length:'Your car',f:set(()=>{s.cars[s.tier]=next(own,id)}),k:'split',shot:id,r:2},
  {t:s.laps+' laps',s:dist(s.laps*t.len),f:set(()=>{s.laps=next([2,3,4,5,8],s.laps)}),i:'reset'},
  {t:s.rivals+' rival'+(s.rivals>1?'s':''),s:'Tier '+s.tier+' cars',f:set(()=>{s.rivals=next([1,3,5,7,9,11],s.rivals)}),i:'net'},{t:LEVEL[s.level][0],s:'Skill of the rivals',f:set(()=>{s.level=(s.level+1)%4}),i:'gear'},
  {t:'Start race',s:Net.online?'Leave your room first, or ask for an online race':'Win '+Bank.text(Bank.prize({tier:s.tier,metres:s.laps*t.len,level:s.level,place:1,field:s.rivals+1}))+' coins',f:api.start,k:'hot',i:'play',c:2,off:()=>Net.online||lock},
  {t:'Ask for an online race',s:Net.canRace()?'Every room is asked; computer cars fill the empty places':'This copy has no multiplayer server',f:()=>api.online('create'),k:'lite',i:'net',c:2,off:()=>!Net.canRace()||lock},
  o?{t:'Join '+o.by,s:`${o.name} · tier ${o.tier} · ${o.laps} laps · ${o.players} of ${o.max}`,f:()=>api.online(o.id,o.tier),k:'hot',i:'play',c:2}:{t:'No open races',s:note||'Races that other players ask for appear here',c:2,i:'info',off:()=>true}]};
api.picture=(c,t)=>{const g=c.getContext('2d'),xs=t.p.map(p=>p.x),zs=t.p.map(p=>p.z),x0=min(...xs),x1=max(...xs),z0=min(...zs),z1=max(...zs),w=c.width*.56,k=min((w-40)/(x1-x0),(c.height-60)/(z1-z0)),X=x=>c.width-w/2-20+(x-(x0+x1)/2)*k,Z=z=>c.height/2+(z-(z0+z1)/2)*k;
 g.lineJoin=g.lineCap='round';for(const [w,s] of[[20,'#0b0e14'],[9,Menu.TIER[t.tier][1]]]){g.lineWidth=w;g.strokeStyle=s;g.beginPath();t.p.forEach((p,i)=>i?g.lineTo(X(p.x),Z(p.z)):g.moveTo(X(p.x),Z(p.z)));g.closePath();g.stroke()}
 const p=t.p[0];g.lineWidth=6;g.strokeStyle='#fff';g.beginPath();g.moveTo(X(p.x)-p.tz*17,Z(p.z)+p.tx*17);g.lineTo(X(p.x)+p.tz*17,Z(p.z)-p.tx*17);g.stroke();
 const q=t.p[14],a=[X(q.x),Z(q.z)];g.fillStyle='#fff';g.beginPath();g.moveTo(a[0]+q.tx*17,a[1]+q.tz*17);g.lineTo(a[0]-q.tx*6+q.tz*11,a[1]-q.tz*6-q.tx*11);g.lineTo(a[0]-q.tx*6-q.tz*11,a[1]-q.tz*6+q.tx*11);g.fill()};
return api})();
