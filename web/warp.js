// The city is planned on a square grid ("plan" coordinates) and laid over the land like cloth: this module bends
// the plan into curved streets with hills and back again. Traffic rules, blocks and street furniture keep working in
// plan coordinates; everything that is drawn, driven on or hit is in world coordinates.
// Data: map.json "warp" = {nx, nz, x:[], z:[], y:[]}, one control point per street junction (written by warp.mjs).
const Warp=(()=>{
const {floor,atan2,abs}=Math;
let CX,CZ,CZX,CZZ,CY,nx=0,nz=0,ox=0,oz=0,cs=1,Y=0;
const w=new Float64Array(4),d=new Float64Array(4),q=new Float64Array(4),e=new Float64Array(4),o=new Float64Array(9),r=new Float64Array(2);
const api={on:false};
api.init=(m)=>{const p=m.warp;Y=m.y;if(!p){api.on=false;return}nx=p.nx;nz=p.nz;cs=m.chunk;ox=m.origin[0]+7-cs;oz=m.origin[1]+7-cs;CX=Float64Array.from(p.x);CZ=Float64Array.from(p.z);CY=Float64Array.from(p.y);api.on=true};
const basis=(t,b,g)=>{const u=1-t;b[0]=u*u*u/6;b[1]=(3*t*t*t-6*t*t+4)/6;b[2]=(-3*t*t*t+3*t*t+3*t+1)/6;b[3]=t*t*t/6;g[0]=-u*u/2/cs;g[1]=(3*t*t-4*t)/2/cs;g[2]=(-3*t*t+2*t+1)/2/cs;g[3]=t*t/2/cs};
// plan -> world. Returns a shared array: [x, z, y, dx/du, dx/dv, dz/du, dz/dv, dy/du, dy/dv]
api.at=(u,v)=>{let x=0,z=0,y=0,xu=0,xv=0,zu=0,zv=0,yu=0,yv=0;
 if(api.on){const a=(u-ox)/cs,b=(v-oz)/cs,i=floor(a),j=floor(b);if(i>=1&&j>=1&&i<nx-2&&j<nz-2){basis(a-i,w,d);basis(b-j,q,e);
  for(let n=0;n<4;n++)for(let m=0;m<4;m++){const k=(j-1+n)*nx+i-1+m,A=w[m]*q[n],B=d[m]*q[n],C=w[m]*e[n],X=CX[k],Z=CZ[k],H=CY[k];x+=X*A;z+=Z*A;y+=H*A;xu+=X*B;zu+=Z*B;yu+=H*B;xv+=X*C;zv+=Z*C;yv+=H*C}}}
 o[0]=u+x;o[1]=v+z;o[2]=Y+y;o[3]=1+xu;o[4]=xv;o[5]=zu;o[6]=1+zv;o[7]=yu;o[8]=yv;return o};
// world -> plan, shared array [u, v]; leaves the last at() result for that point in api.o
let lx=NaN,lz=NaN;
api.o=o;
api.back=(x,z)=>{if(!api.on){r[0]=x;r[1]=z;api.at(x,z);return r}
 let u=x,v=z;for(let n=0;n<9;n++){api.at(u,v);const ex=x-o[0],ez=z-o[1];if(abs(ex)+abs(ez)<.002)break;const D=o[3]*o[6]-o[4]*o[5];u+=(ex*o[6]-ez*o[4])/D;v+=(ez*o[3]-ex*o[5])/D}
 r[0]=u;r[1]=v;return r};
// a direction on the plan (yaw: 0 = +z, 90 degrees = +x) as a direction in the world, at the point last given to at()
api.yaw=a=>{const s=Math.sin(a),c=Math.cos(a);return atan2(o[3]*s+o[4]*c,o[5]*s+o[6]*c)};
return api})();
