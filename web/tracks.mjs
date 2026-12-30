// Designs the race circuits south of the loop road: smooth closed curves of at least 5 miles, laid on the land with
// limited gradients and banked corners, plus the quickest line round each one.
// node tracks.mjs   -> race/tracks.json (and server/src/tracks.json: checkpoints)     Run before roads.mjs.
import fs from 'fs';import vm from 'vm';
const OUT=fs.existsSync('site/city')?'site/':'./';
const W=vm.runInNewContext(fs.readFileSync(OUT+'world.js','utf8')+';World'),{wild,noise}=W,{hypot,abs,min,max,floor,PI,cos,sin,atan2,sqrt}=Math;
const STEP=6,MILE=1609.344;
/* corner points of each circuit, in its own box (0..100 across, 0..100 down), driven in order; w: track width */
const PLAN=[
 {id:'heritage',name:'Willow Vale',note:'Old park roads: long bends, crests and short straights',tier:'D',box:[5300,6750,3500,2100],w:12,grade:.055,miles:5.05,bankMax:.05,soft:5,tight:34,
  p:[[8,30],[8,62],[14,80],[27,72],[35,84],[50,93],[58,74],[50,58],[60,46],[73,58],[72,84],[84,93],[95,80],[88,60],[95,42],[86,26],[95,10],[78,4],[68,22],[56,26],[50,8],[36,5],[34,26],[42,40],[26,46],[22,26],[24,8],[12,8]]},
 {id:'meadow',name:'Meadowbrook',note:'Flat and wide with six heavy braking zones',tier:'C',box:[5200,9600,3700,2100],w:14,grade:.035,miles:5.4,bankMax:.06,soft:3,tight:26,
  p:[[5,20],[5,78],[14,94],[25,84],[24,56],[36,52],[42,70],[40,92],[60,95],[92,95],[97,82],[84,72],[62,76],[57,58],[70,50],[92,54],[97,38],[88,26],[74,34],[64,24],[80,8],[62,4],[52,18],[50,38],[38,34],[36,8],[18,5]]},
 {id:'timber',name:'Timberline',note:'Narrow, twisty and never flat: a hill climb both ways',tier:'B',box:[1150,6900,3000,2300],w:12,grade:.085,miles:5.4,bankMax:.07,soft:3,tight:24,
  p:[[4,34],[5,58],[14,74],[8,88],[24,94],[32,80],[26,64],[38,58],[46,72],[42,92],[60,95],[66,80],[58,64],[70,56],[80,70],[78,92],[94,90],[95,68],[88,52],[96,36],[84,26],[74,38],[62,34],[68,16],[84,8],[62,4],[52,16],[52,36],[40,40],[34,24],[44,8],[24,5],[18,22]]},
 {id:'highland',name:'Highland GP',note:'Fast sweepers over a mountain shoulder, one tight hairpin',tier:'A',box:[-3200,6900,3700,2300],w:14,grade:.075,miles:5.4,bankMax:.08,soft:6,tight:40,
  p:[[5,25],[5,70],[14,90],[32,92],[40,74],[54,66],[60,84],[74,95],[92,92],[95,72],[80,62],[78,46],[94,38],[95,16],[80,6],[66,14],[64,36],[50,46],[34,56],[24,46],[34,30],[48,20],[42,5],[14,5]]},
 {id:'basin',name:'Silver Basin',note:'Two mile-long straights and banked bends: flat out',tier:'S',box:[-3600,9800,6600,2300],w:16,grade:.04,miles:7.2,bankMax:.12,soft:9,tight:75,
  p:[[6,50],[8,84],[20,96],[52,95],[84,96],[96,82],[95,56],[84,46],[72,58],[60,68],[46,60],[50,44],[66,34],[92,30],[96,14],[86,4],[50,5],[20,4],[8,16]]}];
const SCENE=[];
const resample=(p,n)=>{const m=p.length,s=[0];for(let i=0;i<m;i++){const a=p[i],b=p[(i+1)%m];s.push(s[i]+hypot(b[0]-a[0],b[1]-a[1]))}const L=s[m],o=[];let k=0;for(let i=0;i<n;i++){const t=i/n*L;while(s[k+1]<t)k++;const f=(t-s[k])/(s[k+1]-s[k]),a=p[k],b=p[(k+1)%m];o.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f])}return{o,L}};
const curv=(p,i,h=1)=>{const n=p.length,a=p[(i-h+n)%n],b=p[i],c=p[(i+h)%n],x1=b[0]-a[0],z1=b[1]-a[1],x2=c[0]-b[0],z2=c[1]-b[1];return atan2(z1*x2-x1*z2,x1*x2+z1*z2)/((hypot(x1,z1)+hypot(x2,z2))/2)};
const out=[],server=[];
for(const T of PLAN){const [bx,bz,bw,bh]=T.box;let c=T.p.map(([a,b])=>[bx+a/100*bw,bz+b/100*bh]);
 // closed Catmull-Rom through the corner points, then relaxed until every bend is a clean arc
 let d=[];const m=c.length;for(let i=0;i<m;i++){const [p0,p1,p2,p3]=[-1,0,1,2].map(k=>c[(i+k+m)%m]);for(let k=0;k<24;k++){const t=k/24;d.push([0,1].map(a=>.5*(2*p1[a]+(p2[a]-p0[a])*t+(2*p0[a]-5*p1[a]+4*p2[a]-p3[a])*t*t+(3*p1[a]-p0[a]-3*p2[a]+p3[a])*t*t*t)))}}
 const settle=(k)=>{let {o,L}=resample(d,900);for(let it=0;it<k;it++){const q=o;o=q.map((p,i)=>[0,1].map(a=>{const g=j=>q[(i+j+900)%900][a];return p[a]-.05*(g(-2)-4*g(-1)+6*p[a]-4*g(1)+g(2))}))}d=o};
 settle(T.soft*40);
 // scale about the middle to the wanted length
 {const {L}=resample(d,900),f=T.miles*MILE/L,mx=bx+bw/2,mz=bz+bh/2;d=d.map(p=>[mx+(p[0]-mx)*f,mz+(p[1]-mz)*f]);T.scaled=f}
 const L=resample(d,900).L,n=Math.round(L/STEP);let p=resample(d,n).o;for(let it=0;it<60;it++){const q=p;p=q.map((a,i)=>[0,1].map(k=>a[k]*.5+(q[(i+1)%n][k]+q[(i-1+n)%n][k])*.25))} p=resample(p,n).o;
 // open up any bend that is tighter than this circuit allows
 for(let it=0;it<6000;it++){let worst=0;const q=p;for(let i=0;i<n;i++){const k=abs(curv(q,i,2));if(k*T.tight>1){worst=max(worst,k*T.tight);for(let j=-9;j<=9;j++){const a=(i+j+n)%n,f=.25*(1-abs(j)/10);p=p===q?q.slice():p;p[a]=[0,1].map(m=>p[a][m]*(1-f)+(q[(a+1)%n][m]+q[(a-1+n)%n][m])/2*f)}}}if(!worst)break}
 for(let it=0;it<12;it++){const q=p;p=q.map((a,i)=>[0,1].map(k=>a[k]*.5+(q[(i+1)%n][k]+q[(i-1+n)%n][k])*.25))}
 // height
 let y=p.map(a=>{let s=0;for(const [u,v] of[[0,0],[40,0],[-40,0],[0,40],[0,-40]])s+=wild(a[0]+u,a[1]+v)/5;return s});
 const ease=k=>{for(let it=0;it<k;it++){const q=y;y=q.map((v,i)=>v*.4+(q[(i+1)%n]+q[(i-1+n)%n])*.3)}},limit=()=>{for(let it=0;it<4000;it++){let bad=0;for(let i=0;i<n;i++){const a=i%n,b=(i+1)%n,g=y[b]-y[a],mx=T.grade*STEP;if(abs(g)>mx*1.02){bad=1;const e=(abs(g)-mx)/2*Math.sign(g);y[a]+=e;y[b]-=e}}if(!bad)break}};
 ease(90);limit();ease(40);limit();ease(30);
 // the start: the middle of the longest straight that is also fairly level
 const K=p.map((_,i)=>curv(p,i,3));let start=0,bs=-1e9;for(let i=0;i<n;i++){let l=0;while(l<260&&abs(K[(i+l)%n])<.0016)l++;const g=abs(y[(i+30)%n]-y[i])/180;const v=l-g*900;if(v>bs){bs=v;start=(i+floor(l*.42))%n}}
 const roll=a=>a.map((_,i)=>a[(i+start)%n]);p=roll(p);y=roll(y);
 // bends lean inwards, eased in and out
 let bank=p.map((_,i)=>max(-T.bankMax,min(T.bankMax,-curv(p,i,3)*(T.id=='basin'?26:12))));for(let it=0;it<40;it++){const q=bank;bank=q.map((v,i)=>v*.4+(q[(i+1)%n]+q[(i-1+n)%n])*.3)}
 const nx=[],nz=[];for(let i=0;i<n;i++){const a=p[(i-1+n)%n],b=p[(i+1)%n],l=hypot(b[0]-a[0],b[1]-a[1]);nx.push((b[1]-a[1])/l);nz.push(-(b[0]-a[0])/l)}   // to the left (+x when driving +z)
 // racing line: slide points sideways so that the path bends as little as possible
 const half=T.w/2-1.7;let e=new Float64Array(n);const pos=i=>{i=(i+n)%n;return[p[i][0]+nx[i]*e[i],p[i][1]+nz[i]*e[i]]};
 for(const h of[16,8,4,2,1])for(let it=0;it<1200;it++)for(let i=0;i<n;i++){const a=pos(i-h),b=pos(i+h),t=((a[0]+b[0])/2-p[i][0])*nx[i]+((a[1]+b[1])/2-p[i][1])*nz[i];e[i]+=(max(-half,min(half,t))-e[i])*(h>1?.25:.1)}
 for(let it=0;it<30;it++){const q=Float64Array.from(e);for(let i=0;i<n;i++)e[i]=q[i]*.5+(q[(i+1)%n]+q[(i-1+n)%n])*.25}
 // checks
 let R=1e9,g=0,cut=0,close=1e9,gap=[0,0];for(let i=0;i<n;i++){R=min(R,1/max(1e-5,abs(curv(p,i,2))));g=max(g,abs(y[(i+1)%n]-y[i])/STEP);cut=max(cut,abs(y[i]-wild(p[i][0],p[i][1])));for(let k=i+30;k<n&&n-k+i>30;k+=2){const q=hypot(p[i][0]-p[k][0],p[i][1]-p[k][1]);if(q<close){close=q;gap=[i,k]}}}
 const xs=p.map(a=>a[0]),zs=p.map(a=>a[1]);
 console.log(T.name.padEnd(13),(L/MILE).toFixed(2)+' miles, tightest bend',R.toFixed(0)+' m, steepest',(g*100).toFixed(1)+'%, climbs',(max(...y)-min(...y)).toFixed(0)+' m, deepest cut',cut.toFixed(0)+' m, nearest legs',close.toFixed(0)+' m, x',min(...xs).toFixed(0),max(...xs).toFixed(0),'z',min(...zs).toFixed(0),max(...zs).toFixed(0),'scale',T.scaled.toFixed(2));
 out.push({id:T.id,name:T.name,note:T.note,tier:T.tier,w:T.w,len:+(n*hypot(p[1][0]-p[0][0],p[1][1]-p[0][1])).toFixed(0),pts:p.map((a,i)=>[+a[0].toFixed(1),+a[1].toFixed(1),+y[i].toFixed(2),+bank[i].toFixed(3),+e[i].toFixed(2)])});
 server.push({id:T.id,name:T.name,len:Math.round(L),gates:p.filter((_,i)=>i%10==0).map(a=>[Math.round(a[0]),Math.round(a[1])])})}
for(let a=0;a<out.length;a++)for(let b=a+1;b<out.length;b++){let m=1e9;for(const p of out[a].pts)for(const q of out[b].pts)m=min(m,hypot(p[0]-q[0],p[1]-q[1]));if(m<260)console.log('TOO CLOSE',out[a].name,out[b].name,m.toFixed(0))}
{let m=1e9;for(const t of out)for(const q of t.pts)m=min(m,W.nearest(q[0],q[1]).d);console.log('nearest to the loop road',m.toFixed(0)+' m')}
fs.mkdirSync(OUT+'race',{recursive:true});fs.writeFileSync(OUT+'race/tracks.json',JSON.stringify(out));if(fs.existsSync('server/src'))fs.writeFileSync('server/src/tracks.json',JSON.stringify(server));console.log((fs.statSync(OUT+'race/tracks.json').size/1000|0)+' kB');
