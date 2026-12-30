// Collision shapes. Every model is wrapped in a stack of upright slices whose outlines follow its surface:
// a shape is [y0, y1, x, z, x, z, …], a convex outline between two heights. The same shapes stop the car,
// carry it when it lands on top of something, and keep the camera out of walls.
const Solid=(()=>{
const {min,max,abs,hypot,floor,ceil,sin,cos,PI,sqrt}=Math,cl=(v,a,b)=>max(a,min(b,v));
const api={near:[],moving:[],show:false,hits:0},STEP_UP=.32;      // anything lower than this is driven over, not into

/* ---------- wrapping a model ---------- */
function hull(p){p=p.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(p.length<3)return p;const half=q=>{const o=[];for(const c of q){while(o.length>1){const a=o[o.length-2],b=o[o.length-1];if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<=1e-9)o.pop();else break}o.push(c)}o.pop();return o};return half(p).concat(half(p.reverse()))}
const area=h=>{let s=0;for(let i=0;i<h.length;i++){const a=h[i],b=h[(i+1)%h.length];s+=a[0]*b[1]-b[0]*a[1]}return abs(s)/2};
// fewer corners, moving the outline by at most `tol` metres
function simplify(h,tol){h=h.slice();for(;h.length>4;){let best=tol,k=-1;for(let i=0;i<h.length;i++){const a=h[(i+h.length-1)%h.length],b=h[i],c=h[(i+1)%h.length],l=hypot(c[0]-a[0],c[1]-a[1])||1,d=abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/l;if(d<best){best=d;k=i}}if(k<0)break;h.splice(k,1)}return h}
// part of a triangle between two heights
function slice(q,y0,y1){for(const [Y,s] of[[y0,1],[y1,-1]]){const o=[];for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length],da=(a[1]-Y)*s,db=(b[1]-Y)*s;if(da>=0)o.push(a);if(da*db<0){const t=da/(da-db);o.push([a[0]+(b[0]-a[0])*t,Y,a[2]+(b[2]-a[2])*t])}}q=o;if(!q.length)break}return q}
const round=v=>+v.toFixed(2),out=(y0,y1,h)=>[round(y0),round(y1),...h.flat().map(round)];
// tri: 9 numbers per triangle; bands: heights to cut at; gap: openings narrower than twice this count as closed
api.wrap=(tri,bands,{cell=.2,gap=0,tol=.03,most=40}={})=>{const res=[];
 for(let b=0;b+1<bands.length;b++){const parts=[];let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;
  for(let t=0;t<tri.length;t+=9){const ys=[tri[t+1],tri[t+4],tri[t+7]];if(max(...ys)<=bands[b]||min(...ys)>=bands[b+1])continue;
   const q=slice([[tri[t],ys[0],tri[t+2]],[tri[t+3],ys[1],tri[t+5]],[tri[t+6],ys[2],tri[t+8]]],bands[b],bands[b+1]);if(!q.length)continue;parts.push(q);for(const p of q){x0=min(x0,p[0]);x1=max(x1,p[0]);z0=min(z0,p[2]);z1=max(z1,p[2])}}
  if(!parts.length)continue;const pad=ceil(gap/cell)+2,ox=x0-pad*cell,oz=z0-pad*cell,W=ceil((x1-x0)/cell)+2*pad+1,H=ceil((z1-z0)/cell)+2*pad+1,g=new Uint8Array(W*H),I=x=>floor((x-ox)/cell),J=z=>floor((z-oz)/cell);
  for(const q of parts){let a=1e9,c=-1e9,d=1e9,e=-1e9;for(let i=0;i<q.length;i++){const p=q[i],r=q[(i+1)%q.length],n=ceil(hypot(r[0]-p[0],r[2]-p[2])/cell*2)+1;for(let k=0;k<=n;k++)g[J(p[2]+(r[2]-p[2])*k/n)*W+I(p[0]+(r[0]-p[0])*k/n)]=1;a=min(a,p[0]);c=max(c,p[0]);d=min(d,p[2]);e=max(e,p[2])}
   if(q.length>2&&c-a>cell&&e-d>cell)for(let i=I(a);i<=I(c);i++)for(let j=J(d);j<=J(e);j++){if(g[j*W+i])continue;const x=ox+(i+.5)*cell,z=oz+(j+.5)*cell;let s=0,ok=true;for(let k=0;k<q.length&&ok;k++){const p=q[k],r=q[(k+1)%q.length],m=(r[0]-p[0])*(z-p[2])-(r[2]-p[2])*(x-p[0]);if(abs(m)<1e-9)continue;if(!s)s=m;else if(s*m<0)ok=false}if(ok&&s)g[j*W+i]=1}}
  // whatever cannot be reached from outside (by something as wide as a car, when gap is set) is solid
  let solid;{const R=floor(gap/cell),disc=[];for(let i=-R;i<=R;i++)for(let j=-R;j<=R;j++)if(i*i+j*j<=R*R)disc.push([i,j]);
   const fits=new Uint8Array(W*H);for(let j=0;j<H;j++)for(let i=0;i<W;i++){let ok=1;for(const [a,c] of disc){const x=i+a,y=j+c;if(x>=0&&y>=0&&x<W&&y<H&&g[y*W+x]){ok=0;break}}fits[j*W+i]=ok}
   const seen=new Uint8Array(W*H),st=[0];seen[0]=1;while(st.length){const q=st.pop(),x=q%W,y=(q/W)|0;for(const [a,c] of[[x+1,y],[x-1,y],[x,y+1],[x,y-1]])if(a>=0&&c>=0&&a<W&&c<H){const k=c*W+a;if(!seen[k]&&fits[k]){seen[k]=1;st.push(k)}}}
   const open=new Uint8Array(W*H);for(let j=0;j<H;j++)for(let i=0;i<W;i++)if(seen[j*W+i])for(const [a,c] of disc){const x=i+a,y=j+c;if(x>=0&&y>=0&&x<W&&y<H)open[y*W+x]=1}
   solid=open.map(v=>v?0:1);for(let k=0;k<g.length;k++)if(g[k])solid[k]=1}
  // separate pieces; each becomes one outline if that fits closely, otherwise a set of rectangles
  const label=new Int32Array(W*H),comp=[null];for(let k=0;k<solid.length;k++)if(solid[k]&&!label[k]){const n=comp.length,c={n:0,p:[],top:-1e9,low:1e9,cells:[]};comp.push(c);const st=[k];label[k]=n;while(st.length){const q=st.pop(),x=q%W,y=(q/W)|0;c.n++;c.cells.push(q);for(let a=-1;a<2;a++)for(let e=-1;e<2;e++){const X=x+a,Y=y+e;if(X>=0&&Y>=0&&X<W&&Y<H){const r=Y*W+X;if(solid[r]&&!label[r]){label[r]=n;st.push(r)}}}}}
  for(const q of parts)for(const p of q){const c=comp[label[J(p[2])*W+I(p[0])]];if(!c)continue;c.p.push([p[0],p[2]]);c.top=max(c.top,p[1]);c.low=min(c.low,p[1])}
  for(let n=1;n<comp.length;n++){const c=comp[n];if(c.p.length<3||c.top-c.low<.02)continue;let h=hull(c.p);const A=area(h),px=c.p.map(p=>p[0]),wide=max(...h.map(p=>p[0]))-min(...h.map(p=>p[0])),deep=max(...h.map(p=>p[1]))-min(...h.map(p=>p[1]));
   if(max(wide,deep)<cell*5||A<=c.n*cell*cell*1.05||A<=.3){                                          // thin things get a little body so there is always an outline
    if(min(wide,deep)<.04||A<1e-3){const a=min(...h.map(p=>p[0]))-.02,e=max(...h.map(p=>p[0]))+.02,u=min(...h.map(p=>p[1]))-.02,v=max(...h.map(p=>p[1]))+.02;h=[[a,u],[e,u],[e,v],[a,v]]}
    res.push(out(c.low,c.top,simplify(h,tol)));continue}
   const f=new Uint8Array(W*H);for(const q of c.cells)f[q]=1;let left=c.n;const bx=[min(...h.map(p=>p[0])),max(...h.map(p=>p[0])),min(...h.map(p=>p[1])),max(...h.map(p=>p[1]))];
   for(let k=0;k<most&&left>c.n*.004;k++){let best=null,ba=0;const hh=new Int32Array(W);for(let y=0;y<H;y++)for(let x=0;x<W;x++){hh[x]=f[y*W+x]?hh[x]+1:0;let m=1e9;for(let w=x;w>=0&&hh[w];w--){m=min(m,hh[w]);const a=m*(x-w+1);if(a>ba){ba=a;best=[w,y-m+1,x+1,y+1]}}}
    if(!best)break;for(let y=best[1];y<best[3];y++)for(let x=best[0];x<best[2];x++)f[y*W+x]=0;left-=ba;const e=cell*.3;                       // the squares overshoot the surface by about a third
    const X0=max(bx[0],ox+best[0]*cell+(best[2]-best[0]>1?e:0)),X1=min(bx[1],ox+best[2]*cell-(best[2]-best[0]>1?e:0)),Z0=max(bx[2],oz+best[1]*cell+(best[3]-best[1]>1?e:0)),Z1=min(bx[3],oz+best[3]*cell-(best[3]-best[1]>1?e:0));if(X1-X0>.01&&Z1-Z0>.01)res.push(out(c.low,c.top,[[X0,Z0],[X1,Z0],[X1,Z1],[X0,Z1]]))}}}
 return res};
// triangles of [geometry, material, matrix] parts, as plain numbers
api.soup=(parts,keep)=>{const o=[],v=new THREE.Vector3;for(const [geo,m,base] of parts){if(keep&&!keep(geo,m))continue;const p=geo.attributes.position,ix=geo.index,n=ix?ix.count:p.count,k=!p.normalized?1:p.array instanceof Int8Array||p.data&&p.data.array instanceof Int8Array?1/127:1/32767;for(let i=0;i<n;i++){v.fromBufferAttribute(p,ix?ix.getX(i):i).multiplyScalar(k).applyMatrix4(base);o.push(v.x,v.y,v.z)}}return o};
// a car: lower body, waist and cabin, plus the mirrors as pieces of their own
api.wrapCar=(tri,H)=>{const res=[],b=[.12,H*.45,H*.68,H];let wide=0;
 for(let k=0;k<3;k++){const p=[[],[],[]];let low=1e9,top=-1e9;for(let t=0;t<tri.length;t+=9){const q=slice([[tri[t],tri[t+1],tri[t+2]],[tri[t+3],tri[t+4],tri[t+5]],[tri[t+6],tri[t+7],tri[t+8]]],b[k],b[k+1]);for(const v of q){if(!k)wide=max(wide,abs(v[0]));const side=k&&abs(v[0])>wide+.015?(v[0]>0?1:2):0;p[side].push(v);if(!side){low=min(low,v[1]);top=max(top,v[1])}}}
  p.forEach((q,s)=>{if(q.length<3)return;const h=hull(q.map(v=>[v[0],v[2]]));if(area(h)<.002)return;res.push(out(s?min(...q.map(v=>v[1])):low,s?max(...q.map(v=>v[1])):top,simplify(h,.025)))})}
 return res};

/* ---------- shapes in the world ---------- */
api.place=(list,x,y,z,yaw=0,s=1)=>{const c=cos(yaw)*s,q=sin(yaw)*s;return list.map(a=>{const p=new Array(a.length-2);let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(let i=2;i<a.length;i+=2){const X=x+a[i]*c+a[i+1]*q,Z=z-a[i]*q+a[i+1]*c;p[i-2]=X;p[i-1]=Z;if(X<x0)x0=X;if(X>x1)x1=X;if(Z<z0)z0=Z;if(Z>z1)z1=Z}return{p,y0:y+a[0]*s,y1:y+a[1]*s,x0,x1,z0,z1}})};
const within=(p,x,z)=>{let s=0;for(let i=0,n=p.length;i<n;i+=2){const j=(i+2)%n,m=(p[j]-p[i])*(z-p[i+1])-(p[j+1]-p[i+1])*(x-p[i]);if(m){if(!s)s=m;else if(s*m<0)return false}}return true};
// shortest way to push A out of B: [nx, nz, depth], or null
function apart(A,B){let bx=0,bz=0,best=1e9;for(const P of[A,B])for(let i=0,n=P.length;i<n;i+=2){const j=(i+2)%n;let nx=P[j+1]-P[i+1],nz=P[i]-P[j];const l=hypot(nx,nz);if(l<1e-6)continue;nx/=l;nz/=l;let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;
  for(let k=0;k<A.length;k+=2){const d=A[k]*nx+A[k+1]*nz;if(d<a0)a0=d;if(d>a1)a1=d}for(let k=0;k<B.length;k+=2){const d=B[k]*nx+B[k+1]*nz;if(d<b0)b0=d;if(d>b1)b1=d}
  const f=b1-a0,g=a1-b0;if(f<=0||g<=0)return null;if(f<best){best=f;bx=nx;bz=nz}if(g<best){best=g;bx=-nx;bz=-nz}}return[bx,bz,best]}
// middle of the shared area
function middle(A,B){let q=[];for(let i=0;i<A.length;i+=2)q.push([A[i],A[i+1]]);let w=0;for(let i=0,n=B.length;i<n;i+=2){const j=(i+2)%n;w+=B[i]*B[j+1]-B[j]*B[i+1]}const s=w>0?1:-1;
 for(let i=0,n=B.length;i<n&&q.length;i+=2){const j=(i+2)%n,ex=B[j]-B[i],ez=B[j+1]-B[i+1],o=[],D=p=>s*(ex*(p[1]-B[i+1])-ez*(p[0]-B[i]));for(let k=0;k<q.length;k++){const a=q[k],b=q[(k+1)%q.length],da=D(a),db=D(b);if(da>=0)o.push(a);if(da*db<0){const t=da/(da-db);o.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}}q=o}
 if(!q.length)return null;let x=0,z=0;for(const p of q){x+=p[0];z+=p[1]}return[x/q.length,z/q.length]}
// height of the highest thing under (x,z) that a wheel at height h can stand on
api.floor=(x,z,h)=>{let y=-1e9;for(const L of[api.near,api.moving])for(const b of L)if(b.y1>y&&b.y1<=h+STEP_UP&&x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1&&within(b.p,x,z))y=b.y1;return y};
// the player's car against one list of shapes; `other` gives the velocity of a moving shape
api.collide=(S,car,list,bump,m,push)=>{const hit=Cars.info[car.id].hit;if(!hit||!list.length)return;const R=car.hl+.4;let own=null;
 for(const b of list){if(b.x0>S.x+R||b.x1<S.x-R||b.z0>S.z+R||b.z1<S.z-R||b.y1<=S.h+STEP_UP||b.y0>=S.h+car.hgt)continue;
  own=own||api.place(hit,S.x,S.h,S.z,S.yaw);let r=null,on=null;for(const a of own){if(a.y0>=b.y1||a.y1<=b.y0||a.x0>b.x1||a.x1<b.x0||a.z0>b.z1||a.z1<b.z0)continue;const q=apart(a.p,b.p);if(q&&(!r||q[2]>r[2])){r=q;on=a}}
  if(!r)continue;const [nx,nz,pen]=r,at=middle(on.p,b.p)||[S.x,S.z],dx=at[0]-S.x,dz=at[1]-S.z,c=b.car;api.hits++;
  const s=sin(S.yaw),k=cos(S.yaw),vx=c?sin(c.yaw)*(c.v||0):0,vz=c?cos(c.yaw)*(c.v||0):0;
  S.x+=nx*pen;S.z+=nz*pen;own=null;
  let wx=s*S.vx+k*S.vy,wz=k*S.vx-s*S.vy;const px=wx+S.r*dz-vx,pz=wz-S.r*dx-vz,vn=px*nx+pz*nz;if(vn>=0)continue;
  const arm=nx*dz-nz*dx,im=1/m+arm*arm/car.inertia+(c?1/m:0),j=-1.2*vn/im,tx=-nz,tz=nx,vt=px*tx+pz*tz,ta=tx*dz-tz*dx,f=cl(-vt/(1/m+ta*ta/car.inertia),-.22*j,.22*j);   // bounce a little, scrape a little
  const ix=(nx*j+tx*f),iz=(nz*j+tz*f);wx+=ix/m;wz+=iz/m;S.r=cl(S.r+(arm*j+ta*f)/car.inertia,-6,6);S.vx=wx*s+wz*k;S.vy=wx*k-wz*s;
  if(c&&c.kind)c.v=max(0,c.v-(ix*sin(c.yaw)+iz*cos(c.yaw))/m);bump(-vn)}};
api.inside=(x,y,z,pad=.35)=>api.near.some(b=>y<b.y1+pad&&y>b.y0-pad&&x>b.x0-pad&&x<b.x1+pad&&z>b.z0-pad&&z<b.z1+pad&&(()=>{for(let i=0,n=b.p.length,w=0;i<n;i+=2){const j=(i+2)%n;w+=b.p[i]*b.p[j+1]-b.p[j]*b.p[i+1];if(i==n-2){const s=w>0?1:-1;for(let k=0;k<n;k+=2){const l=(k+2)%n,ex=b.p[l]-b.p[k],ez=b.p[l+1]-b.p[k+1];if(s*(ex*(z-b.p[k+1])-ez*(x-b.p[k]))<-pad*hypot(ex,ez))return false}}}return true})());
// move the camera towards the car until it is out of any wall
api.clip=(p,g)=>{for(let k=0;k<8&&api.inside(p.x,p.y,p.z);k++)p.lerp(g,.16)};

/* ---------- a view of the shapes, for checking (Settings, or key B) ---------- */
let lines=null;
api.draw=(scene,S,car,ground)=>{if(!api.show){if(lines)lines.visible=false;return}
 if(!lines){lines=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({vertexColors:true,fog:false,toneMapped:false,transparent:true,opacity:.9}));lines.frustumCulled=false;lines.renderOrder=30;scene.add(lines)}
 lines.visible=true;const v=[],c=[],box=(b,r,g,bl)=>{for(let i=0,n=b.p.length;i<n;i+=2){const j=(i+2)%n;v.push(b.p[i],b.y0,b.p[i+1],b.p[j],b.y0,b.p[j+1],b.p[i],b.y1,b.p[i+1],b.p[j],b.y1,b.p[j+1],b.p[i],b.y0,b.p[i+1],b.p[i],b.y1,b.p[i+1]);for(let k=0;k<6;k++)c.push(r,g,bl)}};
 for(const b of api.near)box(b,1,.45,.1);for(const b of api.moving)box(b,.2,.8,1);if(car&&Cars.info[car.id].hit)for(const b of api.place(Cars.info[car.id].hit,S.x,S.h,S.z,S.yaw))box(b,.3,1,.3);
 const st=1.5,n=9,X=floor(S.x/st)*st,Z=floor(S.z/st)*st,y=[];for(let i=-n;i<=n;i++){y[i]=[];for(let j=-n;j<=n;j++)y[i][j]=ground(X+i*st,Z+j*st)+.04}
 for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(const [a,e] of[[1,0],[0,1]])if(i+a<=n&&j+e<=n){v.push(X+i*st,y[i][j],Z+j*st,X+(i+a)*st,y[i+a][j+e],Z+(j+e)*st);c.push(.9,.9,.2,.9,.9,.2)}
 const g=lines.geometry;g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3))};
return api})();
