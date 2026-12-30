// Multiplayer. Everything about it lives here; the game calls Net.input, Net.update, Net.labels and Net.jumped.
// Each player simulates their own car at once (prediction). 25 times a second the car's state goes to the server,
// which checks it and shares it; refused moves come back as a correction. Other cars are drawn slightly in the
// past, between two received states (interpolation), so uneven delivery does not show.
const Net=(()=>{
const {PI,min,max,abs,hypot,sin,cos,atan2,exp,round}=Math,cl=(v,a,b)=>max(a,min(b,v));
const SEND=1/25,QA=32767/PI,FLAG={brake:1,handbrake:2,reverse:4,air:8,teleport:16};
const api={open:false,view:{x:0,z:0},stats:{sent:0,sentBytes:0,fixes:0}};
let room=null,client=null,status='off',note='',ping=null,busy=false,fix=0,acc=0,idle=0,lastMove='',tele=false,sentCar='',heard=0,pingAt=0;
let history=[],inp={gas:0,brake:0,hb:false},rooms=null,roomsAt=0,lastCode='',ui={},view='';
const others=new Map();                                     // session ID -> remote car
Object.defineProperty(api,'online',{get:()=>status=='on'||status=='retry'});
Object.defineProperty(api,'status',{get:()=>status});Object.defineProperty(api,'room',{get:()=>room});
const now=()=>performance.now(),wrap=a=>atan2(sin(a),cos(a)),clock=()=>Math.floor(now())>>>0;

/* ---------- connection ---------- */
const local=/^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname);
const server=()=>(window.GAME_CONFIG&&GAME_CONFIG.multiplayer)||(local?'ws://localhost:2567':'');
const http=()=>server().replace(/^ws/,'http');
// the shared clock of the server, in ms
let skew=null,home=null;api.time=()=>now()+(skew??Date.now()-now());Object.defineProperty(api,'away',{get:()=>!!home});
let sdk=null;
const library=()=>window.Colyseus?Promise.resolve():sdk=sdk||new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/colyseus.js';s.onload=ok;s.onerror=()=>{sdk=null;no(Error('The multiplayer code did not load.'))};document.head.append(s)});
const keep=(k,v)=>{try{v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch(e){}},kept=k=>{try{return sessionStorage.getItem(k)}catch(e){return null}};
lastCode=kept('ridgeRoom')||'';
function explain(e){const m=(e&&e.message)||'';
 if(/not found|expired|invalid/i.test(m))return'That room is closed or the code is wrong.';if(/locked|full/i.test(m)&&!/server/i.test(m))return'That room is full.';
 return /fetch|network|offline|ProgressEvent/i.test(m)||!m?'Could not reach the multiplayer server. It may be starting up; try again in a minute.':m}
async function enter(how,arg){if(busy)return;if(room)await leave();
 busy=true;status='join';note='';paint();
 try{await library();while(loading!==false||!City.grid())await new Promise(ok=>setTimeout(ok,100));client=client||new Colyseus.Client(server());
  const opts={name:save.name||'',car:save.car,traffic:save.mpTraffic!==false,token:Bank.token||undefined};Bank.rename(save.name);let r,back=false;
  if(how=='rejoin'){const token=kept('ridgeToken');if(token)try{r=await client.reconnect(token);back=true}catch(e){}   // the held seat first, then a new one
   if(!r)r=await client.joinById(lastCode,opts)}
  else r=how=='code'?await client.joinById(arg,opts):how=='create'?await client.create('city',{...opts,private:arg}):await client.joinOrCreate('city',opts);
  attach(r,back);if(how!='create')act('go')}
 catch(e){console.warn('multiplayer:',e&&e.message);status='off';note=explain(e)}
 busy=false;paint()}
function attach(r,back,race){room=r;api.stats.fixes=0;status='on';note='';heard=now();pingAt=0;ping=null;sentCar=save.car;history=[];lastMove='';fix=0;
 let placed=!!race;if(race){fix=0;r.onMessage('bots',l=>room===r&&Race.bots(l));r.onMessage('b',b=>room===r&&Race.receive(b));r.onMessage('paid',m=>{Bank.paid(m);if(room===r)Race.paid(m.coins)})}
 else{lastCode=r.roomId;keep('ridgeRoom',r.roomId);keep('ridgeToken',r.reconnectionToken);r.onMessage('race',o=>room===r&&Race.offer(o));r.onMessage('share',g=>{if(room===r)Traffic.share(g&&{owner:g.owner===r.sessionId,ids:g.members.filter(a=>a!==r.sessionId)})});r.onMessage('c',b=>{if(room===r){api.stats.traffic=(api.stats.traffic||0)+b.length;Traffic.receive(b)}})}
 Object.assign(r.reconnection,{minUptime:0,maxRetries:20,maxDelay:3000});
 r.onStateChange(s=>{if(room!==r)return;heard=now();if(!placed&&s.players.get(r.sessionId)){placed=true;start(s.players.get(r.sessionId),back)}receive(s)});
 r.onMessage('pong',([t,s])=>{if(room!==r)return;heard=now();const ms=now()-t;ping=ping===null?ms:ping+(ms-ping)*.3;const k=s+ms/2-now();skew=skew===null||abs(k-skew)>400?k:skew+(k-skew)*.25;
  Traffic.clock=(s+ms/2)/1000%86400;paint()});                                                        // everyone sees the same lights
 r.onDrop(()=>{if(room===r){status='retry';paint()}});
 r.onReconnect(()=>{if(room!==r)return;status='on';heard=now();if(!race)keep('ridgeToken',r.reconnectionToken);lastMove='';sentCar='';paint()});
 r.onLeave(code=>{if(home&&home.room===r)home.lost=true;if(room!==r)return;if(race){Race.lost();return}const mine=code==4000;finish();note=mine?'':code==4001?'The server restarted.':'Connection lost. You can rejoin below.';if(mine)keep('ridgeToken',null);paint()});
 r.onError((c,m)=>console.warn('room error',c,m));if(!race)Traffic.enabled=save.mpTraffic!==false;paint()}
/* ---------- races: a second room, while the seat in the first is kept ---------- */
api.http=http;api.explain=explain;api.canRace=()=>!!server();api.races=async()=>{if(!server())return[];try{return await(await fetch(http()+'/races')).json()}catch(e){return[]}};
api.race=async(how,opts)=>{await library();client=client||new Colyseus.Client(server());opts={...opts,name:save.name||'',token:Bank.token||undefined};const r=how=='create'?await client.create('race',opts):await client.joinById(how,opts);
 if(!(r.state&&r.state.players&&r.state.players.get(r.sessionId)))await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('The race did not answer.')),8000);r.onStateChange(s=>{if(s.players&&s.players.get(r.sessionId)){clearTimeout(t);ok()}})});
 if(room){home={room,car:sentCar};if(room.connection.isOpen)room.send('away',true)}Traffic.share(null);for(const id of[...others.keys()])drop(id);Traffic.players.length=0;attach(r,false,true);return r};
// leave the race room; the car is put back first (Race.leave), then the old room carries on
api.raceOver=()=>{const r=room;room=null;status='off';for(const id of[...others.keys()])drop(id);Traffic.players.length=0;api.view.x=api.view.z=0;if(r)r.leave().catch(()=>{});
 if(home&&!home.lost){room=home.room;status=room.connection.isOpen?'on':'retry';sentCar=home.car;heard=now();pingAt=0;lastMove='';history=[];fix=room.state.players.get(room.sessionId)?.fix??0}paint()};
api.settled=()=>{const h=home;home=null;if(!h)return;if(h.lost){status='off';enter('rejoin');return}const p=room.state.players.get(room.sessionId);if(p)fix=p.fix;if(room.connection.isOpen)room.send('away',false);tele=true;for(const [id] of others)drop(id);receive(room.state);Traffic.enabled=save.mpTraffic!==false};
function finish(){Traffic.share(null);room=null;status='off';ping=null;for(const id of[...others.keys()])drop(id);Traffic.players.length=0;Traffic.enabled=true;api.view.x=api.view.z=0}
async function leave(){const r=room;if(!r)return;const done=r.leave();await Promise.race([done,new Promise(ok=>setTimeout(ok,1500))]);if(room===r){finish();keep('ridgeToken',null)}paint()}

/* ---------- your own car ---------- */
function start(p,back){fix=p.fix;
 if(back&&p.t){S.x=p.x;S.z=p.z;S.yaw=p.yaw/QA;S.vx=S.vy=S.r=0;S.h=null;Traffic.reset();return}
 City.teleport(S);S.x+=p.slot*8.5;tele=true;Traffic.reset();camYaw=S.yaw}                                                      // one behind the other on the first street
api.traffic=b=>{if(room&&!home&&status=='on'&&room.connection.isOpen){room.sendBytes('c',b);api.stats.trafficOut=(api.stats.trafficOut||0)+b.length}};
api.jumped=()=>{tele=true;api.view.x=api.view.z=0};
// menus do not freeze the world for everyone else: the car brakes and waits instead
api.input=i=>{inp=api.online&&paused?{gas:0,brake:S.vx>1?.5:0,st:0,hb:S.vx<=1}:i;return inp};
const buf=new Uint8Array(29),dv=new DataView(buf.buffer);
function send(stop){if(!car||S.h===null||!room||!room.connection||!room.connection.isOpen||status!='on')return;
 const s=sin(S.yaw),k=cos(S.yaw),t=clock(),v=stop?0:1,cm=x=>cl(round(x*100),-32768,32767)*v;
 dv.setUint32(0,t);dv.setFloat32(4,S.x);dv.setFloat32(8,S.h);dv.setFloat32(12,S.z);dv.setInt16(16,round(wrap(S.yaw)*QA));dv.setInt16(18,round(-S.pitch*QA));dv.setInt16(20,round(S.roll*QA));
 dv.setInt16(22,cm(s*S.vx+k*S.vy));dv.setInt16(24,cm(k*S.vx-s*S.vy));dv.setInt8(26,round(cl(S.steer,-1,1)*127));
 dv.setUint8(27,(inp.brake>0?FLAG.brake:0)|(inp.hb?FLAG.handbrake:0)|(S.vx<-.5?FLAG.reverse:0)|(S.air>.05?FLAG.air:0)|(tele?FLAG.teleport:0));dv.setUint8(28,fix);
 // a parked car says so once a second instead of 25 times
 const same=[round(S.x*50),round(S.z*50),round(S.h*50),round(S.yaw*500),abs(S.vx)<.05,buf[27]].join();if(same===lastMove&&idle<1)return;lastMove=same;idle=0;
 room.sendBytes('m',buf);api.stats.sent++;api.stats.sentBytes+=buf.length+3;tele=false;
 history.push([t,S.x,S.z]);while(history.length>100)history.shift()}
// the server refused a move: go back to its position, keeping what has been driven since
function correct(p){fix=p.fix;api.stats.fixes++;let h=null;for(const a of history)if(a[0]<=p.t)h=a;
 let dx=p.x-(h?h[1]:S.x),dz=p.z-(h?h[2]:S.z);
 if(!h||hypot(dx,dz)>25){S.x=p.x;S.z=p.z;S.yaw=p.yaw/QA;S.vx=S.vy=S.r=0;api.view.x=api.view.z=0}
 else{S.x+=dx;S.z+=dz;api.view.x-=dx;api.view.z-=dz}                                                  // move at once, show it gradually
 S.h=null;history=[];lastMove=''}

/* ---------- the other cars ---------- */
function receive(s){const seen=new Set();
 s.players.forEach((p,id)=>{seen.add(id);if(id===room.sessionId){if(p.fix!==fix)correct(p);return}
  let r=others.get(id);if(!r){others.set(id,r={sid:id,kind:'player',snaps:[],late:[],delay:.1,seen:false,x:0,y:-999,z:0,yaw:0,pitch:0,roll:0,v:0,spin:0,steer:0,ox:0,oz:0,ahead:false,group:null,tag:null});paint()}
  r.away=!!p.away;if(r.name!==p.name||r.on!==p.on||r.id!==p.car){if(r.id!==p.car){undress(r);r.id=p.car;const i=Cars.info[p.car]||Cars.info[Cars.ids[0]];r.hl=i.len/2;r.hw=i.wid/2;r.hgt=i.hgt;r.wr=i.wheels[0].y}
   r.name=r.label=p.name;r.on=p.on;paint()}
  const last=r.snaps[r.snaps.length-1];if(!p.t||(last&&last.t===p.t))return;
  if(last&&p.t<last.t)r.snaps.length=r.late.length=0;                                                  // they reloaded the page: new clock
  const n={t:p.t,x:p.x,y:p.y,z:p.z,yaw:p.yaw/QA,pitch:p.pitch/QA,roll:p.roll/QA,vx:p.vx/100,vz:p.vz/100,steer:p.steer/127,flags:p.flags};
  if(last&&hypot(n.x-last.x,n.z-last.z)>12+130*min(1,(n.t-last.t)/1000))r.snaps.length=0;              // teleported
  r.snaps.push(n);while(r.snaps.length>40)r.snaps.shift();
  // how late states arrive, relative to the quickest recent one, sets how far in the past to draw
  const d=now()-p.t;r.late.push(d);while(r.late.length>60)r.late.shift();r.base=min(...r.late);
  const sorted=[...r.late].sort((a,b)=>a-b),want=cl((sorted[Math.floor(sorted.length*.95)]-r.base)/1000+.055,.08,.35);r.delay+=(want-r.delay)*(want>r.delay?.3:.03)});
 for(const id of[...others.keys()])if(!seen.has(id)){drop(id);paint()}}
function move(r,dt){const a=r.snaps;if(!a.length)return;const T=now()-r.base-r.delay*1000;
 let i=a.length-1;while(i>0&&a[i].t>T)i--;const p=a[i],q=a[i+1];let n,ahead=false;
 if(q&&T>=p.t){const h=(q.t-p.t)/1000,u=cl((T-p.t)/(q.t-p.t),0,1),u2=u*u,u3=u2*u,A=2*u3-3*u2+1,B=(u3-2*u2+u)*h,C=1-A,D=(u3-u2)*h,mix=(f,g)=>f+(g-f)*u,turn=k=>p[k]+wrap(q[k]-p[k])*u;
  n=h>.3?{x:mix(p.x,q.x),z:mix(p.z,q.z)}:{x:A*p.x+B*p.vx+C*q.x+D*q.vx,z:A*p.z+B*p.vz+C*q.z+D*q.vz};     // curve through both positions with the right speed at each
  Object.assign(n,{y:mix(p.y,q.y),yaw:turn('yaw'),pitch:turn('pitch'),roll:turn('roll'),vx:mix(p.vx,q.vx),vz:mix(p.vz,q.vz),steer:mix(p.steer,q.steer),flags:q.flags})}
 else{const e=q?0:cl((T-p.t)/1000,0,.25);ahead=e>0&&hypot(p.vx,p.vz)>.3;n={...p,x:p.x+p.vx*e,z:p.z+p.vz*e};if(T-p.t>600)n.vx=n.vz=0}   // nothing newer yet: carry on briefly, then hold
 if(r.seen&&r.ahead&&!ahead){const ex=r.x-r.ox-n.x,ez=r.z-r.oz-n.z;r.ox=r.x-n.x-n.vx*dt;r.oz=r.z-n.z-n.vz*dt;if(hypot(ex,ez)>15)r.ox=r.oz=0}  // blend out a wrong guess
 r.ahead=ahead;const f=exp(-dt*9);r.ox*=f;r.oz*=f;
 r.x=n.x+r.ox;r.z=n.z+r.oz;r.y=n.y;r.yaw=n.yaw;r.pitch=n.pitch;r.roll=n.roll;r.steer=n.steer;r.vx=n.vx;r.vz=n.vz;
 r.v=n.vx*sin(n.yaw)+n.vz*cos(n.yaw);if(!(n.flags&FLAG.handbrake))r.spin+=r.v*dt/r.wr;r.brk=!!(n.flags&(FLAG.brake|FLAG.handbrake));r.seen=true}
// close up a remote car uses the detailed model; further away the light one that traffic uses
function dress(r){if(r.group||r.loading)return;const id=r.loading=r.id;Cars.load(id).then(m=>{r.loading=null;if(!others.has(r.sid)||r.id!==id)return;
  const g=new THREE.Group();g.add(m.shell.clone());r.lamp={value:0};r.wheels=m.wheels.map(([w])=>{const c=w.clone();c.rotation.set(0,0,0);c.userData={};g.add(c);return c});
  g.traverse(o=>{if(o.isMesh&&o.material.name=='win'){o.material=o.material.clone();o.material.opacity=.48;if(o.material.userData.lamp)Lights.dress(o.material,id,r.lamp)}else if(o.isMesh&&o.material.userData.lamp){const e=o.material.envMap;o.material=o.material.clone();o.material.envMap=e;o.material.own=true;Lights.dress(o.material,id,r.lamp)}});g.visible=false;scene.add(g);r.group=g}).catch(()=>{r.loading=null;r.tried=now()})}
function undress(r){if(!r.group)return;scene.remove(r.group);r.group.traverse(o=>{if(o.isMesh&&(o.material.name=='win'||o.material.own))o.material.dispose()});r.group=null;r.drawn=false}
function drop(id){const r=others.get(id);if(!r)return;others.delete(id);undress(r);if(r.tag)r.tag.remove()}

/* ---------- each frame ---------- */
api.update=dt=>{if(api.open&&!room&&server()&&now()-roomsAt>4000)list();if(!room)return;const T=now();
 const f=exp(-dt*8);api.view.x*=f;api.view.z*=f;idle+=dt;acc+=dt;
 if(acc>=SEND){acc=acc>SEND*3?0:acc-SEND;send()}
 if(status=='on'&&room.connection.isOpen){
  if(save.car!==sentCar){sentCar=save.car;room.send('car',sentCar)}
  if(T-pingAt>2000){pingAt=T;room.send('ping',T)}
  if(T-heard>9000){heard=T;room.connection.close(4010)}}                                               // silent line: start again
 for(const r of others.values())move(r,dt);
 Traffic.players=[...others.values()].filter(r=>r.seen&&!r.away)};
const P3=new THREE.Vector3,fwd=new THREE.Vector3;
api.labels=cam=>{if(!room)return;cam.getWorldDirection(fwd);for(const r of others.values()){if(!r.seen)continue;if(r.away){if(r.group)r.group.visible=false;if(r.tag)r.tag.style.display='none';r.drawn=false;continue}
  const dx=r.x-cam.position.x,dz=r.z-cam.position.z,d=hypot(dx,dz);
  if(d<80&&!(r.tried&&now()-r.tried<10000))dress(r);
  r.drawn=!!r.group&&d<95;if(r.group){r.group.visible=r.drawn&&dx*fwd.x+dz*fwd.z>-10;
   if(r.group.visible){r.lamp.value=r.brk?1:0;r.group.position.set(r.x,r.y,r.z);r.group.rotation.set(r.pitch,r.yaw,r.roll,'YXZ');r.wheels.forEach((w,i)=>{w.rotation.y=i<2?r.steer:0;w.children[0].rotation.x=r.spin})}}
  if(!r.tag){r.tag=document.createElement('div');r.tag.className='nametag';ui.tags.append(r.tag)}
  const text=r.on?r.name:r.name+' (reconnecting)';if(r.tag.textContent!==text)r.tag.textContent=text;
  P3.set(r.x,r.y+r.hgt+.5,r.z).project(cam);const show=P3.z<1&&d<400&&abs(P3.x)<1.1&&abs(P3.y)<1.1;r.tag.style.display=show?'':'none';
  if(show){const k=cl(22/d,.62,1);r.tag.style.transform=`translate(${(P3.x+1)/2*innerWidth}px,${(1-P3.y)/2*innerHeight}px) translate(-50%,-100%) scale(${k})`;r.tag.style.opacity=(r.on?1:.55)*cl((420-d)/150,.35,1)}}};
document.addEventListener('visibilitychange',()=>{if(document.hidden){lastMove='';send(true)}});          // a hidden tab stops driving

/* ---------- lobby ---------- */
async function list(){roomsAt=now();try{const r=await fetch(http()+'/rooms');rooms=await r.json()}catch(e){rooms=null}if(api.open)paint()}
const make=(tag,text,props)=>Object.assign(document.createElement(tag),text!=null?{textContent:text}:{},props||{});
const btn=(text,fn,off)=>make('button',text,{onclick:fn,disabled:!!off});
const STATUS={off:'Not connected',join:'Connecting…',on:'Connected',retry:'Connection lost, reconnecting…'};
function line(){const n=others.size+1;return status=='on'?`Room ${room.roomId} · ${n} player${n>1?'s':''}${ping===null?'':' · '+round(ping)+' ms'}`:STATUS[status]}
function paint(){if(!ui.panel)return;ui.pill.textContent=status=='on'?line():status=='off'?'Multiplayer':STATUS[status];ui.pill.dataset.status=status;
 if(!api.open)return;ui.status.textContent=STATUS[status];ui.status.dataset.status=status;ui.note.textContent=note;ui.name.disabled=!!room||busy;
 const mode=room?'room':'lobby';if(view!==mode){view=mode;ui.lobby.hidden=mode!='lobby';ui.room.hidden=mode!='room'}
 if(room){ui.code.textContent=room.roomId;ui.ping.textContent=ping===null?'':'Ping '+round(ping)+' ms';
  const mine=save.name||'You',me_=room.state&&room.state.players&&room.state.players.get(room.sessionId);
  const rows=[[(me_?me_.name:mine)+' (you)',save.car,true],...[...others.values()].map(r=>[r.name,r.id,r.on,r.away])];
  ui.people.replaceChildren(...rows.map(([n,c,on,away])=>{const li=make('li');li.append(make('b',n),make('span',away?'In a race':on?(Cars.info[c]||{}).name||'':'Reconnecting…'));return li}));ui.count.textContent=rows.length}
 else{const off=busy||!server();ui.quick.disabled=ui.pub.disabled=ui.priv.disabled=ui.go.disabled=off;
  ui.again.hidden=!lastCode;ui.again.textContent='Rejoin '+lastCode;ui.again.disabled=off;
  const shown=rooms||[],box=ui.rooms;box.replaceChildren(...shown.map(r=>{const li=make('li');li.append(make('b',r.code),make('span',r.players+' of '+r.max+' players'),btn('Join',()=>enter('code',r.code),off||r.players>=r.max));return li}));
  if(!shown.length)box.append(make('li',!server()?'This copy of the game has no multiplayer server set up.':rooms?'No open rooms yet. Quick join starts one.':roomsAt?'Could not reach the multiplayer server yet. Retrying…':'Looking for rooms…'))}}
function build(){document.head.append(make('style',`
#net{position:fixed;inset:0;display:none;overflow:auto;background:#0f1722f2;z-index:5}
#net .in{max-width:720px;margin:auto;padding:4px 16px 24px}#net header,#net .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#net header h2{margin-right:auto}
#net .row{margin:12px 0}#net label{display:flex;gap:8px;align-items:center}#net input:not([type=checkbox]){font:16px system-ui;padding:9px 12px;border:1px solid #fff6;background:#0b111a;color:#fff;width:11em}
#net ul{list-style:none;margin:8px 0 20px;padding:0;border-top:1px solid #fff3}#net li{display:flex;gap:12px;align-items:center;padding:9px 0;border-bottom:1px solid #fff3}#net li b{min-width:9em}#net li span{opacity:.75;margin-right:auto}
#net li button{padding:5px 16px;font-size:14px}#net button:disabled{opacity:.45;cursor:default}#net h3{margin:20px 0 0;font-size:15px}#net .code{font:600 30px ui-monospace,monospace;letter-spacing:.12em}#net .note{color:#ffb45e;min-height:1.4em;margin:0}
#net [hidden]{display:none}[data-status]::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px;background:#8a93a0}[data-status=on]::before{background:#3ddc84}[data-status=join]::before,[data-status=retry]::before{background:#ffb020}
#tags{position:fixed;inset:0;overflow:hidden;pointer-events:none}.nametag{position:absolute;left:0;top:0;font:600 15px system-ui;padding:2px 9px;border-radius:4px;background:#0f1722c0;white-space:nowrap;transform-origin:50% 100%}`));
 ui.tags=make('div');ui.tags.id='tags';ren.domElement.after(ui.tags);
 ui.pill=make('button','Multiplayer');ui.pill.dataset.a='net';ui.pill.dataset.status='off';$('top').append(ui.pill);
 const p=ui.panel=make('div');p.id='net';const box=make('div');box.className='in';p.append(box);document.body.append(p);
 const row=(...a)=>{const d=make('div');d.className='row';d.append(...a);return d},head=make('header'),close=make('button','Close');close.dataset.a='go';head.append(make('h2','Multiplayer'),close);
 ui.status=make('div');ui.note=make('p');ui.note.className='note';ui.note.setAttribute('role','status');
 ui.name=make('input',null,{maxLength:16,placeholder:'Driver',value:save.name||'',autocomplete:'off',oninput:()=>{save.name=ui.name.value.trim();store()}});const name=make('label','Your name');name.append(ui.name);
 ui.quick=btn('Quick join',()=>enter('quick'));ui.pub=btn('New public room',()=>enter('create',false));ui.priv=btn('New private room',()=>enter('create',true));ui.again=btn('',()=>enter('rejoin'));
 const invite=(new URLSearchParams(location.search).get('room')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
 ui.input=make('input',null,{maxLength:6,value:invite,placeholder:'ABC123',autocomplete:'off',spellcheck:false,oninput:()=>ui.input.value=ui.input.value.toUpperCase().replace(/[^A-Z0-9]/g,''),onkeydown:e=>{if(e.key=='Enter')ui.go.click()}});
 const code=make('label','Invite code');code.append(ui.input);ui.go=btn('Join room',()=>ui.input.value.length==6?enter('code',ui.input.value):(note='Invite codes have 6 characters.',paint()));
 ui.rooms=make('ul');ui.lobby=make('div');ui.lobby.append(row(ui.quick,ui.pub,ui.priv,ui.again),row(code,ui.go),make('h3','Open rooms'),ui.rooms);
 ui.code=make('div');ui.code.className='code';ui.ping=make('span');ui.people=make('ul');ui.count=make('span');
 const copy=btn('Copy invite',async()=>{const web=/^http/.test(location.protocol),text=web?location.origin+location.pathname+'?room='+room.roomId:room.roomId;try{await navigator.clipboard.writeText(text);note=web?'Invite link copied.':'Invite code copied.'}catch(e){note=text}paint()});
 const drive=make('button','Drive');drive.dataset.a='go';const box2=make('input',null,{type:'checkbox',checked:save.mpTraffic!==false,onchange:()=>{save.mpTraffic=Traffic.enabled=box2.checked;if(room&&!home)room.send('traffic',box2.checked);store()}}),tl=make('label');tl.append(box2,'Traffic cars (shared with players close to you)');
 const h=make('h3','Players: ');h.append(ui.count);ui.room=make('div');ui.room.append(row(make('span','Invite code'),ui.code,copy),row(drive,btn('Leave room',leave),ui.ping),row(tl),h,ui.people);ui.room.hidden=true;
 box.append(head,ui.status,ui.note,row(name),ui.lobby,ui.room);
 if(invite){const wait=setInterval(()=>{if(loading===false){clearInterval(wait);act('net')}},200)}}
api.show=on=>{api.open=on;ui.panel.style.display=on?'block':'none';if(on){view='';if(!room)roomsAt=0;paint()}else if(document.activeElement)document.activeElement.blur()};
api.init=build;api.enter=enter;api.leave=leave;api.others=others;
return api})();
