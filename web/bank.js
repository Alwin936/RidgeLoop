// Coins, owned cars and distance per car. Three ways to keep them:
//  server - the game server and its database decide everything; this file only asks and shows
//  local  - no save server (or one without a database): kept in this browser
//  admin  - the test copy: every car is open; "Play as a new player" runs the real rules on a throw-away profile
const Bank=(()=>{
const {floor,round,min,max}=Math,MILE=1609.344,cfg=window.GAME_CONFIG||{},listeners=[];
const store2={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del:k=>{try{localStorage.removeItem(k)}catch(e){}}};
const TOKEN='ridge.token',CACHE='ridge.profile',LOCAL='ridge.local',TEST='ridge.test',PEND='ridge.pending',KM='ridge.admin';
const api={mode:cfg.admin?'admin':'local',testing:false,link:'ok',rules:null,token:null},blank=()=>({name:'Driver',login:null,coins:0,cars:{},pay:{seconds:0,bonus:0,count:0,last:0}});
let P=blank(),acc={metres:0,seconds:0,skill:0,car:null},sending=null,race=null,sentAt=0,changeAt=0;
const uuid=()=>crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(+c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>+c/4).toString(16));
const tell=()=>{for(const f of listeners)f()};api.onchange=f=>listeners.push(f);
const local=()=>api.mode!='server',key=()=>api.testing?TEST:api.mode=='admin'?KM:LOCAL,keep=()=>{if(local())store2.set(key(),P);else store2.set(CACHE,P)};
const say=(text,status)=>Object.assign(Error(text),{status});
/* ---------- the save server ---------- */
async function call(path,body,keepalive){let r;try{r=await fetch(Net.http()+'/api'+path,{method:body===undefined?'GET':'POST',keepalive:!!keepalive,headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(api.token?{authorization:'Bearer '+api.token}:{})},body:body===undefined?undefined:JSON.stringify(body)})}
 catch(e){throw say('The save server is not answering.',0)}
 let j={};try{j=await r.json()}catch(e){}if(!r.ok)throw Object.assign(say(j.error||'The save server is not answering.',r.status),{local:j.local});return j}
// a payday is announced once: when the count of them goes up
const paydays=(from,to)=>{if(to>from&&P.pay.last){api.payday={coins:P.pay.last,at:performance.now()}}};
const take=p=>{P={...blank(),...p};keep();tell()};
// one report of driving, by the same rules as drive() on the server
function earn(s){const r=api.rules.pay,y={...blank().pay,...P.pay};y.seconds+=s.seconds;y.bonus=min(r.bonus,y.bonus+s.skill);const n=y.count;
 if(y.seconds>=r.seconds){y.last=r.drive+y.bonus;P.coins+=y.last;y.seconds=min(y.seconds-r.seconds,r.seconds-1);y.bonus=0;y.count++}P.pay=y;paydays(n,y.count)}
// nobody plays the hosted game without an account; `gate` says what the sign-in page has to offer
const here=/^(localhost|127\.|\[::1\]|$)/.test(location.hostname);
api.gate=()=>api.testing&&!P.login?'test':api.mode!='server'||P.login?'':api.link=='waiting'?'waiting':api.link=='off'?'off':'open';
async function connect(){api.token=store2.get(TOKEN);
 try{const p=await call('/me');api.link='ok';take(p)}catch(e){if(e.status!=401)throw e;api.token=null;store2.del(TOKEN);store2.del(CACHE);P=blank();api.link='signin';tell()}}
api.init=async()=>{api.rules=await(await fetch('economy.json')).json();
 if(cfg.admin){P={...blank(),coins:1000000,...store2.get(KM)};tell();return}
 const alone=()=>{api.mode='local';api.link='ok';P={...blank(),...store2.get(LOCAL)};tell()};       // only while developing on this computer
 if(!Net.http()){if(here)alone();else{api.mode='server';api.link='off';tell()}return}
 api.mode='server';const c=store2.get(CACHE);if(c&&c.login&&store2.get(TOKEN))P={...blank(),...c};else api.link='waiting';
 const old=store2.get(PEND);if(old&&old.id)sending={seconds:0,...old};
 let tries=0;const go=async()=>{try{await connect();flush()}catch(e){if(e.local){if(here){alone();return}api.link='off';tell();setTimeout(go,20000);return}if(++tries>1&&here&&!api.token){alone();return}
  api.link='waiting';tell();setTimeout(go,tries>1?6000:1500);return}};
 // with a saved copy the game starts at once; a first visit waits for the server (a free host can take a minute to wake)
 const first=go();if(!P.login)await Promise.race([first,new Promise(r=>setTimeout(r,2500))])};
/* ---------- cars ---------- */
api.all=()=>api.mode=='admin'&&!api.testing;
api.owns=id=>api.all()||Object.hasOwn(P.cars,id);
api.owned=()=>Cars.ids.filter(api.owns);api.fresh=()=>!api.all()&&!api.gate()&&!Object.keys(P.cars).length;
api.price=id=>Cars.info[id].price||0;
api.metres=id=>(P.cars[id]||0)+(acc.car==id?acc.metres:0)+(sending&&sending.car==id?sending.metres:0);
// the next payday: how far along it is, and the skill bonus saved up for it
api.pay=()=>{const r=api.rules?.pay;if(!r)return null;const y=P.pay||blank().pay,got=(y.seconds||0)+acc.seconds+(sending?sending.seconds:0);
 return{left:max(0,r.seconds-got),part:min(1,got/r.seconds),bonus:min(r.bonus,(y.bonus||0)+acc.skill+(sending?sending.skill:0)),max:r.bonus,drive:r.drive,every:r.seconds}};
Object.defineProperty(api,'coins',{get:()=>P.coins});Object.defineProperty(api,'player',{get:()=>P});
api.starter=async id=>{if(local()){if(Cars.tier(id)!='D')throw say('The first car is a Starter car.');if(!api.fresh())throw say('You already chose your first car.');P.cars[id]=0;keep();tell();return}take(await call('/starter',{car:id}))};
api.buy=async id=>{await flush(true);if(local()){if(api.owns(id))return;if(P.coins<api.price(id))throw say('Not enough coins.');P.coins-=api.price(id);P.cars[id]=0;keep();tell();return}take(await call('/buy',{car:id}))};
/* ---------- earning ---------- */
// what was driven since the last report; the server checks it against the clock
async function flush(all){if(!local()&&api.link!='ok'&&!sending)return;
 if(!sending){if(acc.metres<1&&!acc.skill)return;sending={id:uuid(),car:acc.car,metres:round(acc.metres*10)/10,seconds:round(acc.seconds*10)/10,skill:acc.skill};acc={car:acc.car,metres:0,seconds:0,skill:0}}
 else if(sending.busy){await sending.busy;if(all)return flush();return}
 const s=sending;if(local()){P.cars[s.car]=(P.cars[s.car]||0)+s.metres;earn(s);sending=null;keep();tell();return}
 const body={id:s.id,car:s.car,metres:s.metres,seconds:s.seconds,skill:s.skill};store2.set(PEND,body);
 s.busy=call('/drive',body,true).then(p=>{const n=P.pay?.count;sending=null;store2.del(PEND);api.link='ok';take(p);paydays(n,P.pay.count);tell()},e=>{s.busy=null;if(e.status>=400&&e.status<500&&e.status!=401&&e.status!=429){sending=null;store2.del(PEND);tell()}else{if(e.status==401){api.link='waiting';connect().catch(()=>{})}}});
 await s.busy;if(all&&!sending)return flush()}
api.flush=flush;
api.update=(dt,v)=>{const now=performance.now();if(!car||!api.rules)return;if(acc.car!=car.id){if(acc.metres||acc.skill)flush();if(acc.metres||acc.skill)return;acc.car=car.id}
 if(v>.5&&api.owns(car.id)){acc.metres+=v*dt;if(v>=api.rules.pay.mph*.44704&&!(window.Race&&Race.on))acc.seconds+=dt}
 // report every 20 s, or straight away when a payday is due
 if(now-sentAt>(local()?4000:20000)||api.pay().left<=0&&now-sentAt>3000){sentAt=now;flush()}
 if(pot.n&&now>pot.until)bankPot()};
addEventListener('pagehide',()=>{if(pot.n)bankPot();flush()});
/* ---------- skills: each one adds to a pot; the pot is paid after four quiet seconds and lost in a crash ---------- */
const pot={n:0,sum:0,until:0,last:''};api.pot=pot;api.mult=()=>min(3,1+(pot.n-1)*.25);
api.skill=(kind,amount,name)=>{if(!api.rules||!car||!api.owns(car.id))return;pot.n++;pot.sum+=api.rules.skill[kind]*amount;pot.last=name;pot.until=performance.now()+4000};
api.hold=()=>{if(pot.n)pot.until=max(pot.until,performance.now()+1500)};
function bankPot(){const y=api.pay(),c=min(y.max-y.bonus,round(pot.sum*api.mult()));pot.n=0;pot.sum=0;if(c<=0)return;acc.skill+=c;pot.paid=c;pot.paidAt=performance.now();tell()}
api.crash=()=>{if(!pot.n)return;pot.n=0;pot.sum=0;pot.lostAt=performance.now()};
/* ---------- races ---------- */
// the same sum as prize() on the server
api.prize=({tier,metres,level,place,field,people=1})=>{const r=api.rules;return r?round(r.race[tier]*(metres/MILE/10)*r.level[level]*(r.place[place-1]??.1)*min(1.3,.4+.6*(field-1)/7)*(people>1?r.online:1)/10)*10:0};
api.raceStart=o=>{race={...o,ticket:local()?null:call('/race/start',{car:car.id,tier:o.tier,track:o.track,laps:o.laps,level:o.level,rivals:o.rivals}).then(r=>r.id,e=>{console.warn('race not registered:',e.message);return null})}};
// resolves with the coins won; null when the save server could not be reached
api.raceEnd=async(place,seconds)=>{const r=race;race=null;if(!r)return null;if(local()){const c=api.prize({tier:r.tier,metres:r.metres,level:r.level,place,field:r.rivals+1});P.coins+=c;keep();tell();return c}
 const id=await r.ticket;if(!id)return null;for(let k=0;k<4;k++){try{const a=await call('/race/end',{id,place,seconds});take(a.player);return a.coins}catch(e){if(e.status&&e.status<500)return null;await new Promise(f=>setTimeout(f,2500))}}return null};
// an online race is paid by the server
api.paid=m=>{if(m.player)take(m.player);else if(local()){P.coins+=m.coins;keep();tell()}};
/* ---------- account ---------- */
const enter=a=>{api.token=a.token;store2.set(TOKEN,a.token);sending=null;store2.del(PEND);acc={car:null,metres:0,seconds:0,skill:0};api.link='ok';take(a.player)};
const pretend=login=>{P={...blank(),...P,login:login.toLowerCase(),name:login};keep();tell()};               // the test copy stores no password
// an account from before usernames were required keeps its coins and cars
api.register=async(login,password)=>{if(api.testing)return pretend(login);if(api.token)take(await call('/save',{login,password}));else enter(await call('/register',{login,password}))};
api.login=async(login,password)=>{if(api.testing)return pretend(login);enter(await call('/login',{login,password}))};
api.logout=async()=>{if(api.testing){P.login=null;keep();tell();return}await flush(true);await call('/logout',{}).catch(()=>{});api.token=null;for(const k of[TOKEN,CACHE,PEND])store2.del(k);sending=null;acc={car:null,metres:0,seconds:0,skill:0};P=blank();api.link='signin';tell()};
api.rename=n=>{if(!local()&&n&&n!=P.name)call('/name',{name:n}).then(p=>{P.name=p.name},()=>{})};
/* ---------- test copy ---------- */
api.admin={give:n=>{P.coins=max(0,P.coins+n);keep();tell()},payday:()=>{earn({seconds:api.pay().left,skill:0});keep();tell()},test:on=>{flush();api.testing=on;P={...blank(),...(on?store2.get(TEST):{coins:1000000,...store2.get(KM)})};acc={car:null,metres:0,seconds:0,skill:0};tell()},reset:()=>{store2.del(TEST);P=blank();acc={car:null,metres:0,seconds:0,skill:0};tell()}};
api.text=n=>round(n).toLocaleString('en-US');
return api})();
