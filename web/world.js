// The shape of the land and the main mountain road. Used by the game and by roads.mjs, which plans the side roads.
const World=(()=>{
const {sin,cos,abs,min,max,hypot,atan2,PI,floor,sqrt,exp}=Math,clamp=(v,a,b)=>max(a,min(b,v)),sm=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const hash=(x,z)=>{const s=sin(x*127.1+z*311.7)*43758.5453;return s-floor(s)};
function noise(x,z){const i=floor(x),j=floor(z);let u=x-i,v=z-j;u*=u*(3-2*u);v*=v*(3-2*v);
 const a=hash(i,j),b=hash(i+1,j),c=hash(i,j+1),d=hash(i+1,j+1);return a+(b-a)*u+(c-a+(a-b-c+d)*u)*v}
const fbm=(x,z)=>noise(x,z)*.6+noise(x*3.1,z*3.1)*.28+noise(x*9.7,z*9.7)*.12;
// closed loop around the massif, with one switchback section: low beside the city in the east, high in the west
const N=8000,P=[],SL=[],CV=[];
const baseR=a=>4200+500*sin(3*a)+250*sin(7*a+1);
const elev=a=>75+385*(1-cos(a))+55*sin(2*a)+25*sin(5*a+2)+10*sin(11*a);
for(let i=0;i<N;i++){const a=i/N*2*PI,r=baseR(a)+90*sin(19*a)+35*sin(41*a)+130*sin(60*a)*exp(-(((a-2)/.2)**4));
 P.push({x:r*cos(a),y:elev(a),z:r*sin(a)})}
const at=i=>P[(i%N+N)%N];
for(let i=0;i<N;i++){const p=P[i],q=at(i+1),o=at(i-1),l=hypot(q.x-o.x,q.z-o.z);p.tx=(q.x-o.x)/l;p.tz=(q.z-o.z)/l;SL[i]=hypot(q.x-p.x,q.z-p.z)}
for(let i=0;i<N;i++){const p=P[i],q=at(i+1);CV[i]=atan2(p.tz*q.tx-p.tx*q.tz,p.tx*q.tx+p.tz*q.tz)/SL[i]}
for(let i=0;i<N;i++){let s=0;for(let k=-6;k<=6;k++)s+=CV[(i+k+N)%N];P[i].bank=clamp(-s/13*6,-.07,.07)}
const cells=new Map();
const fast=new Map();   // the same, with numbers as keys
P.forEach((p,i)=>{const a=floor(p.x/64),b=floor(p.z/64),k=a+','+b;let l=cells.get(k);if(!l){cells.set(k,l=[]);fast.set(a*4096+b,l)}l.push(i)});
// open country (0 mountains, 1 low rolling farmland): everything outside the loop on the city's side
const country=(x,z)=>{const a=atan2(z,x),out=baseR(a)-hypot(x,z);return sm((-out-40)/420)*sm((x-2300)/1500)};
// natural ground, before roads and the city are cut into it
function wild(x,z){const a=atan2(z,x),r=hypot(x,z),out=baseR(a)-r,c=country(x,z);let h=0;
 if(c<1){const inner=sm(1-r/3600),ridge=1-abs(noise(x/780+3,z/780)*2-1);
  h=elev(a)*(1-inner)+820*inner+(out>0?min(out*.5,760)*(.45+.75*ridge):max(out*.35,-140))+(fbm(x/420,z/420)-.5)*190+(fbm(x/70,z/70)-.5)*22}
 if(c>0){const low=48+(fbm(x/620+9,z/620)-.5)*74+(fbm(x/150,z/150)-.5)*9;h=h*(1-c)+low*c}
 return h+(noise(x/17,z/17)-.5)*1.6*(1-.6*c)}
// the closest sample of the main road within about 150 m
function nearest(x,z){let best=1e9,k=-1;const cx=floor(x/64),cz=floor(z/64);for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){const l=fast.get((cx+i)*4096+cz+j);if(l)for(const n of l){const p=P[n],d=(p.x-x)*(p.x-x)+(p.z-z)*(p.z-z);if(d<best){best=d;k=n}}}return{d:k<0?999:sqrt(best),k}}
const EXT={x0:-6000,x1:9700,z0:-5700,z1:12500};
return{hash,noise,fbm,N,P,SL,CV,at,cells,elev,baseR,wild,country,nearest,EXT,sm,clamp}})();
