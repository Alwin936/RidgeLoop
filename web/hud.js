// The driving display: rev counter, session or player panel, callouts and control hints. Only reads game state.
const HUD=(()=>{
const {PI,min,max,abs,hypot,sin,cos,atan2,round,floor,ceil}=Math,cl=(v,a,b)=>max(a,min(b,v));
const FONT='"Bahnschrift Condensed","Bahnschrift","DIN Condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif',AMBER='#ffc52e',RED='#ff3b30';
const A0=PI*.75,SWEEP=PI*1.26;                             // dial from lower left, clockwise to the right; the speed sits below its end
let ui={},face=null,faceKey='',needle=0,ratio=1,px=0,hintUntil=0,lastPad=null,panelAt=0,ready=false;
const run={time:0,dist:0,top:0,air:0,drift:0};
const make=(tag,cls,parent,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;if(parent)parent.append(e);return e};
document.head.append(make('style','',null,`
:root{--hud:${FONT}}
button,#net,#hint{font-family:var(--hud)}button{letter-spacing:.02em}
button:hover{border-color:${AMBER}}button:focus-visible{outline:3px solid ${AMBER};outline-offset:2px}
#net header h2{font:italic 700 34px var(--hud);text-transform:uppercase;margin:8px 0}
#race{position:fixed;inset:0;pointer-events:none;font-family:var(--hud);color:#fff;font-size:16px;text-shadow:0 1px 3px #000a}
#race .dial{position:absolute;right:calc(1.4em + env(safe-area-inset-right));bottom:calc(1.1em + env(safe-area-inset-bottom));width:17em;height:17em}
#race .dial canvas{position:absolute;inset:0;width:100%;height:100%}
#race .speed{position:absolute;right:.1em;bottom:-.02em;font:italic 700 5.4em/.8 var(--hud);font-variant-numeric:tabular-nums;letter-spacing:-.02em;text-shadow:0 .04em .12em #000c}
#race .unit{position:absolute;right:.55em;bottom:4.75em;font:italic 700 1.15em/1 var(--hud);color:#fffc}
#race .gear{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);width:1.5em;text-align:center;font:700 2.7em/1.5 var(--hud);border:.045em solid #fff9;border-radius:50%;background:#0a0d1299}
#race .gear.hot{color:#fff;border-color:${RED};background:${RED}}
#race .panel{position:absolute;right:calc(1.4em + env(safe-area-inset-right));top:1.2em;width:18.5em}
#race .panel header{display:flex;justify-content:space-between;gap:.6em;background:${AMBER};color:#14161a;font:700 1.05em/1.15 var(--hud);padding:.4em .6em;text-shadow:none}
#race .panel header b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#race .row{display:flex;justify-content:space-between;gap:.8em;padding:.34em .65em;margin-top:2px;background:linear-gradient(90deg,#0a0d1266,#0a0d12b8);line-height:1.15}
#race .row span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#race .row span:last-child{font-style:italic;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
#race .row.me{color:${AMBER}}#race .row.off{opacity:.55}
#race .sky{display:flex;align-items:center;gap:.55em;margin-bottom:.35em;padding:.3em .6em;background:linear-gradient(90deg,#0a0d1266,#0a0d12b8);line-height:1.1}
#race .sky svg{width:2.1em;height:2.1em;flex:none;overflow:visible}#race .sky b{font:italic 700 1.75em/1 var(--hud);font-variant-numeric:tabular-nums}#race .sky span{margin-left:auto;text-align:right;font-size:.95em}#race .sky i{display:block;opacity:.8;font-style:normal;font-size:.9em}
#race .where{position:absolute;left:calc(1.4em + env(safe-area-inset-left));bottom:calc(1.1em + env(safe-area-inset-bottom));width:12.5em;text-align:center;font:italic 700 1.15em/1 var(--hud);text-transform:uppercase}
#race .purse{display:flex;align-items:center;gap:.5em;margin-bottom:.35em;padding:.34em .65em;background:linear-gradient(90deg,#0a0d1266,#0a0d12b8);font:italic 700 1.5em/1 var(--hud);font-variant-numeric:tabular-nums}.coin{display:inline-block;width:1em;height:1em;vertical-align:-.13em;flex:none;background:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%2032%2032%27%3E%3Ccircle%20cx%3D%2716%27%20cy%3D%2716%27%20r%3D%2715.5%27%20fill%3D%27%238a5a00%27/%3E%3Ccircle%20cx%3D%2716%27%20cy%3D%2716%27%20r%3D%2714%27%20fill%3D%27%23ffc52e%27/%3E%3Ccircle%20cx%3D%2716%27%20cy%3D%2716%27%20r%3D%2710.6%27%20fill%3D%27%23e59f00%27%20stroke%3D%27%23ffe58a%27%20stroke-width%3D%271.4%27/%3E%3Cpath%20d%3D%27M7.6%2021.4%2013.2%2012l3%204.8%202.2-3%206%207.6z%27%20fill%3D%27%23fff3bd%27/%3E%3C/svg%3E") center/contain no-repeat}#race .payday{margin:-.1em 0 .5em;padding:.45em .65em;background:#0a0d12b8;font:700 .95em/1 var(--hud);font-variant-numeric:tabular-nums}#race .payday div{display:flex;justify-content:space-between;gap:1em}#race .payday i{display:block;height:5px;margin-top:6px;background:#ffffff2b}#race .payday u{display:block;height:100%;background:#ffc52e}#race .purse em{margin-left:auto;font-size:.8em;color:#7fe08f;opacity:0;transition:opacity .4s}#race .purse em.on{opacity:1}
#race .pot{position:absolute;left:50%;top:29%;transform:translateX(-50%);font:italic 700 1.35em/1 var(--hud);background:#0a0d12c4;padding:.4em .8em;white-space:nowrap;font-variant-numeric:tabular-nums}#race .pot:empty{display:none}#race .pot b{color:#ffc52e}
#race .call{position:absolute;left:50%;top:17%;transform:translateX(-50%);text-align:center;white-space:nowrap;opacity:0;transition:opacity .25s}
#race .call.on{opacity:1}#race .call b{display:block;font:italic 700 3em/1 var(--hud);color:${AMBER};font-variant-numeric:tabular-nums}#race .call span{font:italic 700 1.3em/1.3 var(--hud)}
#hint{left:50%;right:auto;transform:translateX(-50%);bottom:calc(20px + env(safe-area-inset-bottom));width:max-content;max-width:min(40vw,620px);text-align:center;font-size:15px;line-height:1.4;padding:7px 16px;background:#0a0d12b0;transition:opacity .4s}
#hint:empty{opacity:0}
#top{z-index:2;gap:4px;transition:opacity .4s}#top button{border:0;border-radius:0;background:#0a0d12a8;font-weight:600;padding:8px 13px}#top button:hover{background:#0a0d12;color:${AMBER}}
#top kbd{font:700 12px var(--hud);background:#fff;color:#14161a;padding:1px 5px;margin-right:7px;border-radius:2px}
#top.quiet{opacity:.5}#top.quiet:hover,#top.quiet:focus-within{opacity:1}
#top button[data-a=net] kbd+span::before{display:none}
.nametag{font-family:var(--hud)!important;font-style:italic;border-radius:0!important;border-bottom:2px solid ${AMBER};background:#0a0d12c8!important}
@media(max-width:700px){#race .panel{top:64px}}
@media(max-width:760px){#top kbd{display:none}#top button{padding:8px 9px}#race .panel .row:nth-child(n+4){display:none}#hint{bottom:auto;top:120px;max-width:80vw}}`));

const angle=f=>A0+SWEEP*cl(f,0,1);
// the still part of the dial, redrawn only when the car, unit or size changes
function drawFace(scale,step,unitDiv,redline){const c=face=face||document.createElement('canvas');c.width=c.height=px;const g=c.getContext('2d'),R=px/2;g.translate(R,R);
 const glass=g.createRadialGradient(0,0,R*.2,0,0,R*.96);glass.addColorStop(0,'#0a0d12d0');glass.addColorStop(.8,'#0a0d1290');glass.addColorStop(1,'#0a0d1200');g.fillStyle=glass;g.beginPath();g.arc(0,0,R*.97,0,7);g.fill();
 const arc=(a,b,r,w,s)=>{g.beginPath();g.arc(0,0,r,angle(a),angle(b));g.lineWidth=w;g.strokeStyle=s;g.stroke()};
 arc(0,redline,R*.92,R*.018,'#fffc');if(redline<1)arc(redline,1,R*.905,R*.05,RED);
 g.textAlign='center';g.textBaseline='middle';g.font='700 '+R*.135+'px '+FONT;
 for(let v=0,n=0;v<=scale+1e-6;v+=step/4,n++){const major=n%4==0,a=angle(v/scale),hot=redline<1&&v/scale>=redline-1e-6,r0=R*(major?.8:.855);g.beginPath();g.moveTo(cos(a)*r0,sin(a)*r0);g.lineTo(cos(a)*R*.91,sin(a)*R*.91);g.lineWidth=R*(major?.022:.01);g.strokeStyle=hot?RED:'#fff';g.stroke();
  if(major){g.fillStyle=hot?RED:'#fff';g.fillText(round(v/unitDiv),cos(a)*R*.68,sin(a)*R*.68)}}}
function drawDial(frac,inp){const g=ui.dial.getContext('2d'),R=px/2;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,px,px);g.drawImage(face,0,0);g.translate(R,R);
 // pedals: gas on the right of the hub, brake on the left
 const pedal=(v,a,b,s)=>{g.lineCap='butt';g.lineWidth=R*.035;g.strokeStyle='#fff3';g.beginPath();g.arc(0,0,R*.44,min(a,b),max(a,b));g.stroke();if(v>.02){g.strokeStyle=s;g.beginPath();g.arc(0,0,R*.44,min(a,a+(b-a)*v),max(a,a+(b-a)*v));g.stroke()}};
 pedal(inp.gas,PI*.22,-PI*.38,'#58e08a');pedal(inp.hb?1:inp.brake,PI*.78,PI*1.38,RED);
 const a=angle(frac);g.beginPath();g.arc(0,0,R*.95,A0,a);g.lineWidth=R*.035;g.strokeStyle=AMBER;g.stroke();
 g.save();g.rotate(a);g.fillStyle=RED;g.shadowColor='#000a';g.shadowBlur=R*.05;g.beginPath();g.moveTo(R*.5,-R*.024);g.lineTo(R*.93,-R*.008);g.lineTo(R*.93,R*.008);g.lineTo(R*.5,R*.024);g.fill();g.restore()}

/* ---------- callouts: things that really happened, for a moment ---------- */
let call={until:0,rank:0},air=0,drift=0,calm=0,fast=0,hit=0;const passing=new Map();
function shout(big,small,secs,rank){const now=performance.now();if(rank<call.rank&&now<call.until)return;call={until:now+secs*1000,rank};ui.big.textContent=big;ui.small.textContent=small;ui.call.classList.add('on')}
function events(dt,v){
 if(shake>.03){hit=.6;Bank.crash()}hit-=dt;
 if(abs(S.vx)>car.vmax*.8&&!S.air&&!S.off){fast+=dt;if(fast>10){fast=0;Bank.skill('fast',1,'High speed')}}else fast=max(0,fast-dt*2);
 if(S.air>.05)air=S.air;else if(air){if(air>.45){run.air=max(run.air,air);shout(air.toFixed(1)+' s','Airtime',1.8,3);Bank.skill('air',air,'Airtime')}air=0}
 const sliding=!S.air&&S.vx>8&&abs(atan2(S.vy,S.vx))>.2;
 if(sliding){drift+=dt;calm=0;if(drift>.6){shout(drift.toFixed(1)+' s','Drift',.5,2);Bank.hold()}}
 else if(drift&&(calm+=dt)>.3){if(drift>.6){run.drift=max(run.drift,drift);if(hit<0){shout(drift.toFixed(1)+' s',drift>4?'Great drift':'Drift',1.6,2);Bank.skill('drift',drift,'Drift')}}drift=0}
 // near miss: alongside a traffic car with under a metre to spare, much faster than it, and no contact
 const s=sin(S.yaw),k=cos(S.yaw);for(const c of Traffic.cars){const dx=c.x-S.x,dz=c.z-S.z;if(abs(dx)>12||abs(dz)>12){passing.delete(c);continue}
  const along=abs(dx*s+dz*k)-S.hl-c.hl,gap=abs(dx*k-dz*s)-S.hw-c.hw,rel=hypot(s*S.vx-sin(c.yaw)*c.v,k*S.vx-cos(c.yaw)*c.v);
  if(along<0&&gap>0&&gap<1&&rel>13&&hit<0)passing.set(c,true);else if(along>.5&&passing.get(c)){passing.delete(c);if(hit<0&&c.v>1){shout('Near miss',Cars.info[c.id].name,1.5,1);Bank.skill('miss',1,'Near miss')}}}
 // a supercar in traffic is worth a glance
 for(const c of Traffic.cars)if(!c.met&&Cars.tier(c.id)=='S'&&hypot(c.x-S.x,c.z-S.z)<55){c.met=true;shout('S tier',Cars.info[c.id].name+' nearby',2.6,1)}
 if(call.until&&performance.now()>call.until){call.until=0;ui.call.classList.remove('on')}}

/* ---------- panel: this drive, or the players in the room ---------- */
const clock=s=>floor(s/60)+':'+String(floor(s%60)).padStart(2,'0');
function panel(u,unit){const far=m=>save.kmh?(m<1000?round(m/10)*10+' m':(m/1000).toFixed(1)+' km'):(m<305?round(m*3.281/10)*10+' ft':(m/1609.34).toFixed(1)+' mi');
 let title=car.name.replace(/^\d{4} /,''),count='',rows;
 if(Race.on&&Race.state.phase!='load'){title=Race.state.t.name;count='Tier '+Race.state.tier;rows=Race.rows()}
 else if(Net.online&&Net.room){title='Room '+Net.room.roomId;const list=[...Net.others.values()].map(r=>[r.name,r.away?'racing':r.on?far(hypot(r.x-S.x,r.z-S.z)):'away',r.on?'':'off',hypot(r.x-S.x,r.z-S.z)]).sort((a,b)=>a[3]-b[3]);
  count=list.length+1;rows=[[save.name||'You',round(abs(S.vx)*u)+' '+unit,'me'],...list.slice(0,7)]}
 else rows=[['Time',clock(run.time)],['Distance',(run.dist*(save.kmh?.001:.000621371)).toFixed(1)+(save.kmh?' km':' mi')],['Top speed',round(run.top*u)+' '+unit],['Longest drift',run.drift?run.drift.toFixed(1)+' s':'–'],['Longest air',run.air?run.air.toFixed(1)+' s':'–']];
 ui.title.textContent=title;ui.count.textContent=count;
 while(ui.rows.children.length<rows.length){const r=make('div','row',ui.rows);make('span','',r);make('span','',r)}while(ui.rows.children.length>rows.length)ui.rows.lastChild.remove();
 rows.forEach(([a,b,c],i)=>{const r=ui.rows.children[i];r.className='row '+(c||'');r.children[0].textContent=a;r.children[1].textContent=b})}

// coins, and the skills that are about to be paid
let shown=null,gain=0,gainAt=0,potText='';
function purse(now){const y=Bank.pay();if(y){const t=Math.ceil(y.left),a='Payday in '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),b='Bonus '+y.bonus+' / '+y.max;if(ui.paytime.textContent!==a)ui.paytime.textContent=a;if(ui.paybonus.textContent!==b)ui.paybonus.textContent=b;ui.paybar.style.width=(y.part*100).toFixed(1)+'%'}
 const d=Bank.payday;if(d&&!d.shown){d.shown=true;shout('+'+Bank.text(d.coins)+' coins','Payday',3,4)}
 const c=Bank.coins;if(shown!==null&&c>shown&&c-shown>=1){gain=now-gainAt<1500?gain+c-shown:c-shown;gainAt=now;ui.gain.textContent='+'+Bank.text(gain)}shown=c;ui.gain.classList.toggle('on',now-gainAt<2500);const t=Bank.text(c);if(ui.coins.textContent!==t)ui.coins.textContent=t;
 const p=Bank.pot,k=p.n?p.last+(p.n>1?' ×'+Bank.mult():'')+'|'+Bank.text(Math.round(p.sum*Bank.mult())):p.lostAt&&now-p.lostAt<1500?'Skills lost|':'';if(k!==potText){potText=k;const [a,b]=k.split('|');ui.pot.replaceChildren(...(k?[a+(b?'   ':''),make('b','',null,b?'+'+b:'')]:[]))}}

// clock and weather
const CLOUD='<path d="M8 25h15a5.5 5.5 0 0 0 .6-10.9A7.5 7.5 0 0 0 9.300 13 6 6 0 0 0 8 25z" fill="#dfe6ee"/>',SUN='<circle cx="16" cy="16" r="6" fill="#ffc52e"/><g stroke="#ffc52e" stroke-width="2.4" stroke-linecap="round"><path d="M16 3v3M16 26v3M3 16h3M26 16h3M7 7l2 2M23 23l2 2M25 7l-2 2M9 23l-2 2"/></g>',MOON='<path d="M20 5a11.500 11.500 0 1 0 7 17A10 10 0 0 1 20 5z" fill="#cfdcf5"/>';
const ICON={sun:SUN,moon:MOON,cloud:CLOUD,cloudsun:`<g transform="translate(9 -5) scale(.75)">${SUN}</g>${CLOUD}`,cloudmoon:`<g transform="translate(11 -3) scale(.7)">${MOON}</g>${CLOUD}`,
 rain:`<g transform="translate(0 -5)">${CLOUD}</g><path d="M10 23l-2 6M16 23l-2 6M22 23l-2 6" stroke="#6cc4ff" stroke-width="2.4" stroke-linecap="round"/>`,snow:`<g transform="translate(0 -5)">${CLOUD}</g><g fill="#fff"><circle cx="10" cy="25" r="1.800"/><circle cx="16" cy="28.500" r="1.800"/><circle cx="22" cy="25" r="1.800"/></g>`};
let iconNow='';
function weather(){const [text,icon]=Sky.label(),c=Sky.temp();ui.time.textContent=Sky.time();ui.wx.textContent=text;ui.deg.textContent=(save.kmh?round(c)+' °C':round(c*1.8+32)+' °F')+(S.h>450?Sky.grip(S.h)<.8?' · snowy road':'':Sky.wet>.25?' · wet road':'');
 if(icon!=iconNow){iconNow=icon;ui.icon.innerHTML=ICON[icon]}}
function size(){const k=cl(min(innerWidth/1280,innerHeight/720),.62,1.35);ui.race.style.fontSize=16*k+'px';ratio=min(devicePixelRatio||1,2);px=round(17*16*k*ratio);ui.dial.width=ui.dial.height=px;faceKey='';GameMap.size(k)}
const api={run};api.shout=(a,b,s,r)=>shout(a,b,s,r);
api.init=()=>{const r=ui.race=make('div');r.id='race';r.setAttribute('aria-hidden','true');ren.domElement.after(r);
 const d=make('div','dial',r);ui.dial=make('canvas','',d);ui.gear=make('div','gear',d);ui.speed=make('div','speed',d,'0');ui.unit=make('div','unit',d);
 const p=ui.panel=make('div','panel',r),k=make('div','sky',p);ui.icon=document.createElementNS('http://www.w3.org/2000/svg','svg');ui.icon.setAttribute('viewBox','0 0 32 32');k.append(ui.icon);ui.time=make('b','',k);const w=make('span','',k);ui.wx=make('span','',w);ui.deg=make('i','',w);const u=make('div','purse',p);make('i','coin',u);ui.coins=make('span','',u);ui.gain=make('em','',u);const pd=make('div','payday',p),pl=make('div','',pd);ui.paytime=make('span','',pl);ui.paybonus=make('span','',pl);ui.paybar=make('u','',make('i','',pd));const h=make('header','',p);ui.title=make('b','',h);ui.count=make('b','',h);ui.rows=make('div','',p);
 ui.pot=make('div','pot',r);ui.where=make('div','where',r);ui.call=make('div','call',r);ui.big=make('b','',ui.call);ui.small=make('span','',ui.call);
 r.style.visibility='hidden';size();addEventListener('resize',size)};
api.draw=(dt,inp,v,running)=>{const u=save.kmh?3.6:2.23694,unit=save.kmh?'km/h':'mph',now=performance.now();
 if(loading!==false||!car){if(loading===true)$('hint').textContent='Loading cars…';return}
 if(!ready){ready=true;ui.race.style.visibility='';hintUntil=now+12000}
 if(pad!==lastPad){lastPad=pad;hintUntil=max(hintUntil,now+8000)}
 if(paused)hintUntil=max(hintUntil,now+4000);
 if(!switchingBusy())$('hint').textContent=now<hintUntil?(pad?'RT gas · LT brake · A handbrake · Y camera · B reset · D-pad cars · View map':'WASD or arrows to drive · Space handbrake · C camera · R reset'):'';
 $('top').classList.toggle('quiet',v>4&&!paused);
 if(running){run.time+=v>.5?dt:0;run.dist+=v*dt;if(!S.air)run.top=max(run.top,abs(S.vx));events(dt,v)}
 // electric cars have no rev counter, so the dial shows speed
 const ev=car.ev,top=ev?ceil(car.vmax*u/20)*20:8000,redline=ev?1:7/8,step=ev?(top>200?40:20):1000,scale=ev?ceil(top/step)*step:8000,key=[ev,scale,px].join();
 if(key!==faceKey){faceKey=key;drawFace(scale,step,ev?1:1000,redline)}
 const f=(ev?v*u:S.rpm)/scale;needle+=(f-needle)*min(1,dt*18);drawDial(needle,inp);
 ui.speed.textContent=round(v*u);ui.unit.textContent=unit;const gear=S.vx<-.5?'R':ev?'D':v<.4&&!inp.gas?'N':S.gear;ui.gear.textContent=gear;ui.gear.classList.toggle('hot',!ev&&S.rpm>6950);
 if(now>panelAt){panelAt=now+200;panel(u,unit);purse(now);weather();Race.draw();ui.where.textContent=City.name(S.x,S.z)}};
return api})();
