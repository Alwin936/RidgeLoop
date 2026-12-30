// Real relief on the land around the car: rock ledges, hummocks, boulders, stones and grass blades.
// Fine patches (half-metre mesh) lie on the coarse terrain; the larger shapes are also what the wheels feel.
const Relief=(()=>{
const {min,max,abs,hypot,floor,round,PI,sin,cos}=Math,cl=(v,a,b)=>max(a,min(b,v)),sm=t=>(t=cl(t,0,1),t*t*(3-2*t));
const {noise,hash}=World,api={solids:[]},SIZE=20;
const U={uMe:{value:new THREE.Vector3},uR:{value:60},uG:{value:30}};
// metres of open ground between here and the nearest road, circuit, house or street (0..24), on a 4 m grid
const free=new Map();function corner(i,j){const k=i*65536+j;let v=free.get(k);if(v===undefined){if(free.size>40000)free.clear();free.set(k,v=City.clear(i*4,j*4))}return v}
const clear=(x,z)=>{const u=x/4,v=z/4,i=floor(u),j=floor(v),a=u-i,b=v-j;return(corner(i,j)*(1-a)+corner(i+1,j)*a)*(1-b)+(corner(i,j+1)*(1-a)+corner(i+1,j+1)*a)*b};
// where the ground pictures show rock (the same sum as in the ground shader)
const F=(x,z)=>.5+(Sky.noise(x*.125,z*.125)-.5)*.8,rocky=(x,z,y,steep)=>sm((F(x/70+3,z/70+3)*(1-.2*(1-sm((y-90)/170)))+steep*1.25-.59)/.09);
const ridge=(x,z)=>1-abs(noise(x,z)*2-1);
function shape(x,z,rock){const g=noise(x/3.1+9,z/3.1)*.13+noise(x/7.3,z/7.3+5)*.2;if(rock<=0)return g;const w=noise(x/9,z/9)*2.4,r=ridge((x+w)/6.5,(z-w)/4.6),l=noise(x/2.4,z/2.4+3);return g*(1-rock)+rock*(.5*r*r+.2*l+.12)}
const slope=(x,z)=>{const e=3,a=api.base(x+e,z)-api.base(x-e,z),b=api.base(x,z+e)-api.base(x,z-e);return 1-1/hypot(1,a/2/e,b/2/e)};
// height added to the terrain mesh
api.at=(x,z)=>{const c=clear(x,z);if(c<=0)return 0;const y=api.base(x,z);return shape(x,z,rocky(x,z,y,slope(x,z)))*sm(c/8)};
const patches=new Map();let ground=null,scene=null,rocks=[],tufts=null,dirty=true,at=null;
function build(pi,pj){const n=save.q?40:20,s=SIZE/n,W=n+3,X0=pi*SIZE,Z0=pj*SIZE,H=new Float32Array(W*W),B=new Float32Array(W*W),rk=new Float32Array(W*W);let any=false;
 const cs=[];for(let a=0;a<=5;a++)for(let b=0;b<=5;b++)cs.push(corner(floor(X0/4)+a,floor(Z0/4)+b));if(max(...cs)<=0)return{mesh:null,stones:[],grass:[]};
 // rock and slope change slowly: work them out every fourth point
 const M=ceil4(W),mask=new Float32Array(M*M);for(let j=0;j<M;j++)for(let i=0;i<M;i++){const x=X0+(i*4-1)*s,z=Z0+(j*4-1)*s;mask[j*M+i]=rocky(x,z,api.base(x,z),slope(x,z))}
 for(let j=0;j<W;j++)for(let i=0;i<W;i++){const k=j*W+i,x=X0+(i-1)*s,z=Z0+(j-1)*s,c=clear(x,z),b=B[k]=api.base(x,z);if(c<=0)continue;any=true;
  const u=i/4,v=j/4,a=floor(u),e=floor(v),f=u-a,g=v-e,r=rk[k]=(mask[e*M+a]*(1-f)+mask[e*M+a+1]*f)*(1-g)+(mask[(e+1)*M+a]*(1-f)+mask[(e+1)*M+a+1]*f)*g;
  H[k]=(shape(x,z,r)+(save.q?r*(noise(x/.95,z/.95)*.15+noise(x/.43+7,z/.43)*.06)+(1-r)*noise(x/.8,z/.8)*.05:0))*sm(c/8)}
 if(!any)return{mesh:null,stones:[],grass:[]};
 const N=n+1,p=new Float32Array(N*N*3),no=new Float32Array(N*N*3),nb=new Float32Array(N*N*3),d=new Float32Array(N*N),ix=[];
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=(j+1)*W+i+1,o=j*N+i;p[o*3]=X0+i*s;p[o*3+1]=B[k]+H[k]+.012;p[o*3+2]=Z0+j*s;d[o]=H[k];
  const bx=(B[k-1]-B[k+1])/2/s,bz=(B[k-W]-B[k+W])/2/s,hx=bx+(H[k-1]-H[k+1])/2/s,hz=bz+(H[k-W]-H[k+W])/2/s,l=hypot(hx,1,hz),m=hypot(bx,1,bz);no.set([hx/l,1/l,hz/l],o*3);nb.set([bx/m,1/m,bz/m],o*3);
  if(i<n&&j<n){const q=o+N;ix.push(o,q,o+1,o+1,q,q+1)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('normal',new THREE.BufferAttribute(no,3));g.setAttribute('nb',new THREE.BufferAttribute(nb,3));g.setAttribute('dp',new THREE.BufferAttribute(d,1));g.setIndex(ix);
 const mesh=new THREE.Mesh(g,ground);mesh.receiveShadow=true;mesh.castShadow=save.q>1;scene.add(mesh);
 // stones where there is rock, a few elsewhere; grass between them
 const stones=[],grass=[],top=(x,z)=>{const i=cl(round((x-X0)/s),0,n),j=cl(round((z-Z0)/s),0,n),k=(j+1)*W+i+1;return[B[k]+H[k],rk[k]]};
 for(let a=0;a<8;a++)for(let b=0;b<8;b++){const h=hash(X0+a*2.5+.3,Z0+b*2.5+.7),x=X0+(a+hash(X0+a,Z0+b*3))*2.5,z=Z0+(b+hash(X0+a*5,Z0+b))*2.5;if(clear(x,z)<3)continue;const [y,r]=top(x,z);if(h>.012+r*.2)continue;
  const v=hash(x*3,z*7),big=v>.9?.9+(v-.9)*11:.13+v*v*.62;if(big>.6&&clear(x,z)<7)continue;stones.push([x,y,z,big*(.5+.5*max(r,.35)),floor(hash(x,z)*3),hash(z,x)*6.28])}
 if(save.q)for(let a=0;a<26;a++)for(let b=0;b<26;b++){const x=X0+(a+hash(X0+a*1.7,Z0+b))*SIZE/26,z=Z0+(b+hash(X0+a,Z0+b*1.3))*SIZE/26;if(clear(x,z)<.6)continue;const [y,r]=top(x,z);if(r>.25||y>820||noise(x/9+4,z/9)<.3)continue;grass.push([x,y-.03,z,.5+hash(x*2,z*3)*.75,hash(z*5,x)*6.28])}
 return{mesh,stones,grass}}
const ceil4=w=>Math.ceil(w/4)+2;
/* ---------- boulders: a ball cut by planes and roughened ---------- */
function boulder(seed){const R=k=>hash(seed*7.13,k*3.77),g=new THREE.IcosahedronGeometry(1,9),p=g.attributes.position,cut=[];for(let i=0;i<13;i++){const a=R(i)*6.283,y=R(i+40)*2-1,q=Math.sqrt(1-y*y);cut.push([q*cos(a),y,q*sin(a),.62+R(i+80)*.26])}
 for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i);for(let t=0;t<2;t++)for(const [a,b,c,d] of cut){const o=x*a+y*b+z*c-d;if(o>0){x-=a*o*.93;y-=b*o*.93;z-=c*o*.93}}
  const f=1+(noise(x*2.6+seed*9,z*2.6+y*3.1)-.5)*.16+(noise(x*7+y*5,z*7-y*4+seed)-.5)*.07;p.setXYZ(i,x*f*1.15,y*f*.86,z*f)}
 // smooth normals across shared corners; the picture is laid on from the side each face looks at
 const acc=new Map(),key=i=>p.getX(i).toFixed(3)+p.getY(i).toFixed(3)+p.getZ(i).toFixed(3),A=new THREE.Vector3,B=new THREE.Vector3,C=new THREE.Vector3,uv=new Float32Array(p.count*2),no=new Float32Array(p.count*3);
 for(let i=0;i<p.count;i+=3){A.fromBufferAttribute(p,i);B.fromBufferAttribute(p,i+1);C.fromBufferAttribute(p,i+2);B.sub(A);C.sub(A);B.cross(C);const ax=abs(B.x)>abs(B.y)&&abs(B.x)>abs(B.z)?0:abs(B.y)>abs(B.z)?1:2;for(let k=i;k<i+3;k++){const s=key(k);(acc.get(s)||acc.set(s,new THREE.Vector3).get(s)).add(B);const v=[p.getX(k),p.getY(k),p.getZ(k)];uv[k*2]=(ax==0?v[2]:v[0])*.42+seed*.3;uv[k*2+1]=(ax==1?v[2]:v[1])*.42}}
 for(let i=0;i<p.count;i++){const v=acc.get(key(i)).clone().normalize();no.set([v.x,v.y,v.z],i*3)}
 g.setAttribute('normal',new THREE.BufferAttribute(no,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));return g}
function blades(){const v=[],n=[],c=[],ix=[];for(let k=0;k<13;k++){const a=hash(k,3)*6.283,o=hash(k,5)*.2,x0=cos(a*2.3)*o,z0=sin(a*2.3)*o,h=.2+hash(k,7)*.24,lean=.05+hash(k,9)*.17,w=.011+hash(k,11)*.007,sx=-sin(a)*w,sz=cos(a)*w,b=v.length/3;
  for(let t=0;t<4;t++){const f=t/3,l=lean*f*f,x=x0+cos(a)*l,z=z0+sin(a)*l,y=h*f*(1-.12*f),q=1-f*.92;v.push(x-sx*q,y,z-sz*q,x+sx*q,y,z+sz*q);for(let e=0;e<2;e++){n.push(cos(a)*.25,1,sin(a)*.25);const s=.42+.75*f;c.push(s,s,s*.9)}if(t<3){const i=b+t*2;ix.push(i,i+1,i+2,i+1,i+3,i+2)}}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.setIndex(ix);return g}
api.init=(sc,shader,base)=>{scene=sc;api.base=base;ground=shader(new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95}));
 Tex.ready.then(()=>{const map=Tex.rock_c.clone();map.encoding=THREE.sRGBEncoding;map.needsUpdate=true;const m=Sky.dust(new THREE.MeshStandardMaterial({map,color:0xd8d2c8,roughness:.92}));
  rocks=[1,2,3].map(k=>{const im=new THREE.InstancedMesh(boulder(k),m,260);im.count=0;im.frustumCulled=false;im.castShadow=im.receiveShadow=true;scene.add(im);return im});
  const gm=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,roughness:.9});gm.onBeforeCompile=sh=>{sh.uniforms.uTime=Sky.U.uTime;sh.uniforms.uMe=U.uMe;sh.uniforms.uG=U.uG;sh.uniforms.uSnow=Sky.U.uSnow;
   sh.vertexShader='uniform float uTime,uG,uSnow;uniform vec3 uMe;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 {vec3 o=instanceMatrix[3].xyz;float f=1.-smoothstep(uG*.6,uG,distance(o.xz,uMe.xz))*(1.-smoothstep(uSnow-10.,uSnow+45.,o.y));transformed*=f;float w=sin(uTime*1.7+o.x*.35+o.z*.22)+.5*sin(uTime*3.9+o.x*1.3);transformed.x+=w*.16*position.y*f;transformed.z+=w*.09*position.y*f;}`)};
  tufts=new THREE.InstancedMesh(blades(),gm,5200);tufts.setColorAt(0,new THREE.Color);tufts.count=0;tufts.frustumCulled=false;tufts.receiveShadow=true;scene.add(tufts);dirty=true})};
// what the ground shader needs so that patches sink back into the land at the edge of the area
api.vertex=sh=>{sh.uniforms.uMe=U.uMe;sh.uniforms.uR=U.uR;sh.vertexShader='attribute vec3 nb;attribute float dp;uniform vec3 uMe;uniform float uR;\n'+sh.vertexShader.replace('#include <beginnormal_vertex>','float rf=1.-smoothstep(uR*.68,uR*.97,distance(position.xz,uMe.xz));\n#include <beginnormal_vertex>\n objectNormal=mix(nb,objectNormal,rf);').replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.y-=dp*(1.-rf)+step(rf,.001)*.6;').replace('vG=normal','vG=objectNormal')};
const drop=(k,p)=>{if(p.mesh){scene.remove(p.mesh);p.mesh.geometry.dispose()}patches.delete(k)};
api.reset=()=>{for(const [k,p] of[...patches])drop(k,p);free.clear();dirty=true};
api.update=(x,z,budget=1)=>{if(!ground)return;const R=[32,46,62,78][save.q];U.uR.value=R;U.uG.value=[0,26,34,44][save.q];U.uMe.value.set(x,0,z);const a=floor(x/SIZE),b=floor(z/SIZE),n=Math.ceil(R/SIZE),want=[];
 for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){const dx=max(0,abs((a+i+.5)*SIZE-x)-SIZE/2),dz=max(0,abs((b+j+.5)*SIZE-z)-SIZE/2),d=hypot(dx,dz);if(d<R&&!patches.has((a+i)+','+(b+j)))want.push([d,a+i,b+j])}
 want.sort((p,q)=>p[0]-q[0]);for(const [,i,j] of want.slice(0,budget)){patches.set(i+','+j,build(i,j));dirty=true}
 for(const [k,p] of patches){const [i,j]=k.split(','),d=hypot(max(0,abs((+i+.5)*SIZE-x)-SIZE/2),max(0,abs((+j+.5)*SIZE-z)-SIZE/2));if(d>R+14){drop(k,p);dirty=true}}
 if(!rocks.length||!dirty&&at&&hypot(at[0]-x,at[1]-z)<4)return;dirty=false;at=[x,z];place(x,z)};
const o=new THREE.Object3D(),col=new THREE.Color,OCT=(()=>{const q=[];for(let k=0;k<8;k++){const a=k/8*2*PI;q.push(cos(a)*.95,sin(a)*.82)}return[[-.6,.38,...q],[.38,.72,...q.map(v=>v*.6)]]})();
function place(x,z){const n=[0,0,0];let t=0;api.solids.length=0;
 for(const p of patches.values()){for(const [sx,sy,sz,s,k,r] of p.stones){if(n[k]>=260)continue;o.position.set(sx,sy+s*.12,sz);o.rotation.set(r*.13,r,r*.09);o.scale.setScalar(s);o.updateMatrix();rocks[k].setMatrixAt(n[k]++,o.matrix);if(s>.42&&hypot(sx-x,sz-z)<30)api.solids.push(...Solid.place(OCT,sx,sy+s*.12,sz,r,s))}
  if(tufts)for(const [gx,gy,gz,s,r] of p.grass){if(t>=5200)break;const d=hypot(gx-x,gz-z);if(d>U.uG.value)continue;o.position.set(gx,gy,gz);o.rotation.set(0,r,0);o.scale.setScalar(s);o.updateMatrix();tufts.setMatrixAt(t,o.matrix);const h=noise(gx/6.9,gz/6.9);tufts.setColorAt(t++,col.setRGB(.075+h*.07,.135+h*.05,.03))}}
 rocks.forEach((im,k)=>{im.count=n[k];im.instanceMatrix.needsUpdate=true});tufts.count=t;tufts.instanceMatrix.needsUpdate=tufts.instanceColor.needsUpdate=true}
api.stats=()=>[patches.size,rocks.map(r=>r.count),tufts?tufts.count:0];
return api})();
