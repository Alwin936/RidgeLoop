// Minimap (bottom left, turns with the car) and the full map (M, click the minimap, or the View button).
// North is up. The terrain picture and the roads are drawn once and reused.
const GameMap=(()=>{
const {min,max,abs,hypot,floor,PI,sin,cos,atan2}=Math;
const EXT=World.EXT;                    // metres shown on the full map
const SC=.2;                                                      // pixels per metre in the stored picture
let P,height,base=null,cityDone=false,last=0,live=0,mini,full,view,open=false,zoom=1,cx=0,cz=0,drag=null,me=null,cars=[];
const api={get open(){return open}};
const W=Math.round((EXT.x1-EXT.x0)*SC),H=Math.round((EXT.z1-EXT.z0)*SC),X=x=>(x-EXT.x0)*SC,Z=z=>(z-EXT.z0)*SC;
const el=(tag,css,parent)=>{const e=document.createElement(tag);e.style.cssText=css;(parent||document.body).append(e);return e};
// terrain shaded from the same height function the world is built from
function terrain(g){const step=40,w=Math.ceil((EXT.x1-EXT.x0)/step),h=Math.ceil((EXT.z1-EXT.z0)/step),c=document.createElement('canvas');c.width=w;c.height=h;
 const x=c.getContext('2d'),img=x.createImageData(w,h),ys=new Float32Array(w*h);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)ys[j*w+i]=height(EXT.x0+i*step,EXT.z0+j*step).h;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=j*w+i,y=ys[k],dx=ys[j*w+min(i+1,w-1)]-ys[j*w+max(i-1,0)],dz=ys[min(j+1,h-1)*w+i]-ys[max(j-1,0)*w+i],
   light=max(.45,min(1.25,1+(dx+dz)/110)),t=max(0,min(1,(y-90)/750));
  // green valleys, brown ridges, snow on the summits
  let r=58+t*92,gr=92+t*28,b=52+t*40;if(y>900){const s=min(1,(y-900)/260);r+=(196-r)*s;gr+=(202-gr)*s;b+=(212-b)*s}
  img.data.set([r*light,gr*light,b*light,255],k*4)}
 x.putImageData(img,0,0);g.drawImage(c,0,0,w*step*SC,h*step*SC)}
function line(g,pts,width,color,close){g.strokeStyle=color;g.lineWidth=width;g.lineJoin=g.lineCap='round';g.beginPath();pts.forEach((p,i)=>i?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1])));if(close)g.closePath();g.stroke()}
function roads(g){const loop=[];for(let i=0;i<P.length;i+=8)loop.push([P[i].x,P[i].z]);line(g,loop,15,'#1b1f26',true);line(g,loop,9,'#f2f2f2',true)}
const DIST={downtown:'#6b7385',commercial:'#8a7b6a',residential:'#8b8578',industrial:'#6d6a66',park:'#4f7a3d',country:'#5f7748'};
function city(g){const grid=City.grid();if(!grid)return;cityDone=true;const {x0,z0,cs}=grid,cells=Object.entries(grid.districts).map(([k,d])=>[...k.split('_').map(Number),d]);
 for(const l of City.links){line(g,l.pts,l.kind=='country'?13:11,'#1b1f26');line(g,l.pts,l.kind=='country'?8:6,l.kind=='country'?'#ffd166':'#f3b7a0')}
 // a rectangle of the city's plan as it lies on the ground
 const patch=(u0,v0,u1,v1)=>{g.beginPath();const n=8,c=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];for(let k=0;k<4;k++)for(let a=0;a<n;a++){const p=c[k],q=c[(k+1)%4],w=City.world(p[0]+(q[0]-p[0])*a/n,p[1]+(q[1]-p[1])*a/n);k+a?g.lineTo(X(w[0]),Z(w[1])):g.moveTo(X(w[0]),Z(w[1]))}g.fill()};
 g.fillStyle='#2b2f36';for(const [i,j] of cells)patch(x0+i*cs-1,z0+j*cs-1,x0+i*cs+cs+15,z0+j*cs+cs+15);
 for(const [i,j,d] of cells){g.fillStyle=DIST[d]||'#888';patch(x0+i*cs+(grid.closed(i,j,1)?0:14),z0+j*cs+(grid.closed(i,j,0)?0:14),x0+i*cs+cs,z0+j*cs+cs)}
 // building footprints, from the city's skyline list
 g.fillStyle='#e7e3da';for(const b of City.footprints()){g.beginPath();b.forEach(([x,z],n)=>n?g.lineTo(X(x),Z(z)):g.moveTo(X(x),Z(z)));g.fill()}circuits(g)}
function circuits(g){for(const t of Tracks.list){const q=t.p.filter((_,i)=>i%3==0).map(a=>[a.x,a.z]);line(g,q,14,'#14161a',true);line(g,q,8,Menu.TIER[t.tier][1],true)}}
function build(){base=document.createElement('canvas');base.width=W;base.height=H;const g=base.getContext('2d');terrain(g);roads(g);city(g)}

function arrow(g,x,y,yaw,r){g.save();g.translate(x,y);g.rotate(PI-yaw);g.fillStyle='#ff8a2a';g.strokeStyle='#fff';g.lineWidth=r/5;g.beginPath();g.moveTo(0,-r);g.lineTo(r*.68,r*.8);g.lineTo(0,r*.38);g.lineTo(-r*.68,r*.8);g.closePath();g.stroke();g.fill();g.restore()}
// draw the part of the world centred on (x,z) at `k` pixels per metre
function paint(g,w,h,x,z,k,dot){g.setTransform(1,0,0,1,0,0);g.fillStyle='#26331f';g.fillRect(0,0,w,h);
 const s=k/SC;g.imageSmoothingEnabled=true;g.drawImage(base,w/2-X(x)*s,h/2-Z(z)*s,W*s,H*s);
 for(const c of cars){g.fillStyle=c.label?'#ff6fae':'#4fd0ff';const px=w/2+(c.x-x)*k,py=h/2+(c.z-z)*k;if(px>0&&py>0&&px<w&&py<h){g.beginPath();g.arc(px,py,c.label?dot*1.7:dot,0,7);g.fill()}}
 if(me)arrow(g,w/2+(me.x-x)*k,h/2+(me.z-z)*k,me.yaw,dot*3.2)}
function label(g,text,x,z,k,w,h,size){const px=w/2+(x-cx)*k,py=h/2+(z-cz)*k;g.font='600 '+size+'px system-ui';g.textAlign='center';g.lineWidth=size/4;g.strokeStyle='#000b';g.fillStyle='#fff';g.strokeText(text,px,py);g.fillText(text,px,py)}
function fitScale(){return min(view.width/(EXT.x1-EXT.x0),view.height/(EXT.z1-EXT.z0))}
function paintFull(){if(!base)return;const r=view.getBoundingClientRect(),d=min(devicePixelRatio,2);if(view.width!=Math.round(r.width*d)||view.height!=Math.round(r.height*d)){view.width=Math.round(r.width*d);view.height=Math.round(r.height*d)}
 const g=view.getContext('2d'),w=view.width,h=view.height,k=fitScale()*zoom;paint(g,w,h,cx,cz,k,3*d);
 const grid=City.grid(),F=13*d;
 if(grid){label(g,'CITY',grid.x0+14*grid.cs,grid.z0+1.2*grid.cs,k,w,h,F*1.4);
  if(zoom>1.9){const seen={downtown:[13,13],commercial:[7,21],residential:[7,8],industrial:[20,20]};
   for(const [name,[i,j]] of Object.entries(seen))label(g,name.toUpperCase(),grid.x0+(i+.5)*grid.cs,grid.z0+(j+.5)*grid.cs,k,w,h,F)}
  if(zoom>1.4)for(const l of City.links){if(l.kind=='spur')continue;const p=l.pts[l.pts.length>>1];label(g,l.name,p[0],p[1],k,w,h,F*.85)}}
 label(g,'RACEWAY',2700,8950,k,w,h,F*1.4);if(zoom>1.2)for(const t of Tracks.list)label(g,t.name+' · '+t.tier,t.mid[0],t.mid[1],k,w,h,F);
 label(g,'MOUNTAINS',0,0,k,w,h,F*1.4);label(g,'Ridge Loop road',0,-4150,k,w,h,F);
 for(const c of cars)if(c.label)label(g,c.label,c.x,c.z-9*d/k,k,w,h,F);
 label(g,'N',cx,cz-(h/2-22*d)/k,k,w,h,F*1.2)}
function centre(){if(me){cx=me.x;cz=me.z}}
api.init=(road,heightFn)=>{P=road;height=heightFn;
 mini=el('canvas','position:fixed;z-index:2;border-radius:50%;cursor:pointer');mini.title='Open the map (M)';mini.onclick=()=>act('map');
 full=el('div','position:fixed;inset:0;display:none;flex-direction:column;background:#0f1722;z-index:6');
 const bar=el('div','display:flex;gap:8px;align-items:center;padding:8px 12px;flex-wrap:wrap',full);bar.id='mapbar';
 el('b','margin-right:auto',bar).textContent='Map';
 const button=(text,fn)=>{const b=el('button','font-size:14px;padding:6px 14px',bar);b.textContent=text;b.onclick=e=>{fn();paintFull()}};
 button('Zoom in',()=>zoom=min(12,zoom*1.6));button('Zoom out',()=>zoom=max(1,zoom/1.6));button('My position',()=>{centre();zoom=max(zoom,4)});button('Whole map',()=>{zoom=1;cx=(EXT.x0+EXT.x1)/2;cz=(EXT.z0+EXT.z1)/2});
 const close=el('button','font-size:14px;padding:6px 14px',bar);close.textContent='Close';close.onclick=()=>act('go');
 view=el('canvas','flex:1;min-height:0;width:100%;touch-action:none;cursor:grab',full);
 el('div','padding:6px 12px;opacity:.75',full).textContent='Orange arrow: you · blue dots: traffic · pink: other players · yellow: country roads · pink lines: mountain passes · race circuits in the colour of their tier · drag to move, scroll to zoom';
 view.onpointerdown=e=>{drag=[e.clientX,e.clientY];view.setPointerCapture(e.pointerId)};
 view.onpointerup=view.onpointercancel=()=>drag=null;
 view.onpointermove=e=>{if(!drag)return;const k=fitScale()*zoom/min(devicePixelRatio,2);cx-=(e.clientX-drag[0])/k;cz-=(e.clientY-drag[1])/k;drag=[e.clientX,e.clientY];paintFull()};
 view.addEventListener('wheel',e=>{e.preventDefault();zoom=max(1,min(12,zoom*(e.deltaY<0?1.2:1/1.2)));paintFull()},{passive:false});
 addEventListener('resize',()=>open&&paintFull())};
api.show=on=>{if(on===open)return;open=on;full.style.display=on?'flex':'none';mini.style.display=on?'none':'';
 if(on){if(!base)build();zoom=1;cx=(EXT.x0+EXT.x1)/2;cz=(EXT.z0+EXT.z1)/2;paintFull()}};
api.draw=(S,traffic,now)=>{me=S;cars=traffic;if(now-last<66)return;last=now;if(open){if(Net.online&&now-live>250){live=now;paintFull()}return}
 if(!base){if(!City.grid()||now<1500)return;build()}
 if(!cityDone&&City.grid())city(base.getContext('2d'));
 paintMini(S)};
// a still of the area around the car, for the menu
api.picture=(c,S)=>{if(!base){if(!City.grid())return;build()}if(!cityDone&&City.grid())city(base.getContext('2d'));me=S;paint(c.getContext('2d'),c.width,c.height,S.x,S.z,.34,5)};
// placed and sized by the HUD
api.size=k=>{const w=Math.round(200*k),d=min(devicePixelRatio||1,2);mini.style.cssText+=`;width:${w}px;height:${w}px;left:calc(${22*k}px + env(safe-area-inset-left));bottom:calc(${48*k}px + env(safe-area-inset-bottom))`;mini.width=mini.height=Math.round(w*d)};
function paintMini(S){const g=mini.getContext('2d'),w=mini.width,R=w/2,rim=w*.035,r=R-rim,cy=w*.6,k=w/(380+min(abs(S.vx),70)*5),turn=S.yaw-PI;   // shows further ahead at speed
 g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,w);g.save();g.beginPath();g.arc(R,R,r,0,7);g.clip();g.fillStyle='#0a0d12d9';g.fillRect(0,0,w,w);
 g.translate(R,cy);g.rotate(turn);g.scale(k,k);g.translate(-S.x,-S.z);
 g.globalAlpha=.4;g.drawImage(base,EXT.x0,EXT.z0,W/SC,H/SC);g.globalAlpha=1;g.lineJoin=g.lineCap='round';
 const path=(pts,wide,color)=>{g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.lineWidth=wide;g.strokeStyle=color;g.stroke()};
 const near=[];for(let i=-150;i<=150;i+=3){const p=P[(S.i+i+P.length)%P.length];near.push([p.x,p.z])}
 const roads=[near],grid=City.grid();
 for(const l of City.links){let part=[];for(let i=0;i<l.pts.length;i+=2){const p=l.pts[i];if(abs(p[0]-S.x)<650&&abs(p[1]-S.z)<650)part.push(p);else if(part.length){roads.push(part);part=[]}}if(part.length)roads.push(part)}
 for(const t of Tracks.list){if(hypot(S.x-t.mid[0],S.z-t.mid[1])>t.r+650)continue;let part=[];for(let i=0;i<=t.n;i++){const p=t.p[i%t.n];if(abs(p.x-S.x)<650&&abs(p.z-S.z)<650)part.push([p.x,p.z]);else if(part.length){roads.push(part);part=[]}}if(part.length)roads.push(part)}
 if(grid&&City.distance(S.x,S.z)<600){const at=Warp.back(S.x,S.z),a=Math.floor((at[0]-grid.x0)/grid.cs),b=Math.floor((at[1]-grid.z0)/grid.cs),way=(i,j,t)=>{const o=[];for(let k=0;k<=4;k++)o.push(City.world(grid.x0+7+(i+(t?0:k/4))*grid.cs,grid.z0+7+(j+(t?k/4:0))*grid.cs));roads.push(o)};
  for(let i=a-5;i<=a+5;i++)for(let j=b-5;j<=b+5;j++){if((grid.has(i,j)||grid.has(i,j-1))&&!grid.closed(i,j,0))way(i,j,0);if((grid.has(i,j)||grid.has(i-1,j))&&!grid.closed(i,j,1))way(i,j,1)}}
 for(const p of roads)path(p,17,'#0a0d12');for(const p of roads)path(p,11,'#e9edf2');
 for(const c of cars){if(hypot(c.x-S.x,c.z-S.z)>420)continue;g.fillStyle=c.label?'#ff5fa2':Cars.tier(c.id)=='S'?'#ffc52e':'#38bdf8';g.strokeStyle='#0a0d12';g.lineWidth=2/k;g.beginPath();g.arc(c.x,c.z,w*(c.label?.03:.019)/k,0,7);g.stroke();g.fill()}
 g.restore();
 g.strokeStyle='#fffb';g.lineWidth=w*.012;g.beginPath();g.arc(R,R,r,0,7);g.stroke();
 g.save();g.translate(R,cy);g.fillStyle='#ffc52e';g.strokeStyle='#0a0d12';g.lineWidth=w*.014;g.lineJoin='round';const a=w*.06;g.beginPath();g.moveTo(0,-a);g.lineTo(a*.72,a*.8);g.lineTo(0,a*.4);g.lineTo(-a*.72,a*.8);g.closePath();g.stroke();g.fill();g.restore();
 const nx=R+sin(turn)*r,ny=R-cos(turn)*r;g.fillStyle='#fff';g.beginPath();g.arc(nx,ny,rim,0,7);g.fill();g.fillStyle='#14161a';g.font='700 '+rim*1.5+'px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText('N',nx,ny+rim*.08)}
return api})();
