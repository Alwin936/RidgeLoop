// Pine trees for the mountains, grown by code: a tapering trunk with whorls of drooping boughs, each a set of needle sprays.
const Pines=(()=>{
const {sin,cos,PI,min,max,hypot,floor}=Math,rnd=s=>()=>{s=(s*16807)%2147483647;return s/2147483647};
const canvas=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return t};
// one spray: a twig with side twigs, thick with needles, pointing up the picture
function spray(){const r=rnd(77);return canvas(512,512,(g,w,h)=>{g.fillStyle='#3c5528';g.globalAlpha=.004;g.fillRect(0,0,w,h);g.globalAlpha=1;g.lineCap='round';
 const twig=(x,y,a,l,needle)=>{const n=floor(l/3.2);g.strokeStyle='#4a3a26';g.lineWidth=l>300?7:3.6;g.beginPath();g.moveTo(x,y);g.lineTo(x+sin(a)*l,y-cos(a)*l);g.stroke();
  for(let i=0;i<n;i++){const f=i/n,px=x+sin(a)*l*f,py=y-cos(a)*l*f;for(const s of[-1,1]){const b=a+s*(.55+r()*.55),q=needle*(.65+r()*.5)*(1-.45*f*f),v=r();g.strokeStyle=`hsl(${84+v*28} ${32+v*14}% ${27+v*24}%)`;g.lineWidth=2.1+r()*1.1;g.beginPath();g.moveTo(px,py);g.quadraticCurveTo(px+sin(b)*q*.6,py-cos(b)*q*.6,px+sin(b-s*.25)*q,py-cos(b-s*.25)*q);g.stroke()}}};
 for(let k=0;k<9;k++){const f=.05+k*.098,l=205*(1-f*.8);for(const s of[-1,1])twig(256,500-f*480,s*(1.02-f*.32)+(r()-.5)*.12,l*(.86+r()*.2),40)}twig(256,508,0,488,40)})}
function bark(){const r=rnd(5);return canvas(128,256,(g,w,h)=>{g.fillStyle='#57432f';g.fillRect(0,0,w,h);for(let i=0;i<620;i++){const v=r();g.fillStyle=v<.5?'#2f2318':v<.8?'#6d5640':'#7d6750';g.globalAlpha=.5;g.fillRect(r()*w,r()*h,3+r()*7,8+r()*26)}g.globalAlpha=1})}
// `fine` 1: every bough has side sprays; 0: single crossed sprays, for trees a little further off
function grow(fine){const r=rnd(1234),v=[],n=[],uv=[],c=[],ix=[],H=14.5,at=y=>[.16*sin(y*.32),.13*sin(y*.41+1)];
 const strip=(o,dir,side,up,l,w,droop,shade)=>{const S=fine?4:2,b=v.length/3;for(let i=0;i<=S;i++){const f=i/S,d=-droop*f*f*l,q=[0,1,2].map(k=>o[k]+dir[k]*l*f+(k==1?d:0));for(const s of[-1,1]){const x=q.map((a,k)=>a+side[k]*w*s*.5-(k==1?w*.1:0));v.push(...x);
     const ox=x[0],oz=x[2],m=hypot(ox,oz)||1;const nx=ox/m*.75+up[0]*.6,ny=.55+up[1]*.4,nz=oz/m*.75+up[2]*.6,e=hypot(nx,ny,nz);n.push(nx/e,ny/e,nz/e);uv.push(s*.5+.5,f);const k=shade*(.5+.5*f);c.push(k,k,k)}if(i<S){const a=b+i*2;ix.push(a,a+1,a+2,a+1,a+3,a+2)}}};
 const W=fine?31:21;for(let k=0;k<W;k++){const t=k/(W-1),y=1.7+(H-2.3)*Math.pow(t,.93),[cx,cz]=at(y),reach=(3.35*(1-t)**.82+.34)*(.86+r()*.26),m=fine?max(4,Math.round(8-3.5*t)):max(4,Math.round(6-2*t)),a0=k*2.4;
  for(let i=0;i<m;i++){const a=a0+i/m*2*PI+(r()-.5)*.35,l=reach*(.78+r()*.38),pitch=-.2+.75*t*t+(r()-.5)*.16,dir=[cos(a)*cos(pitch),sin(pitch),sin(a)*cos(pitch)],side=[-sin(a),0,cos(a)],up=[-cos(a)*sin(pitch),cos(pitch),-sin(a)*sin(pitch)],sh=.62+.5*t,o=[cx,y,cz];
   strip(o,dir,side,up,l,l*.72+.18,.16,sh);const tilt=side.map((q,j)=>q*.42+up[j]*.9);strip(o,dir,tilt,side,l*.97,l*.5+.14,.16,sh*.92);
   if(fine)for(const s of[-1,1])for(const f of[.34,.62]){const p=[0,1,2].map(j=>o[j]+dir[j]*l*f-(j==1?.16*f*f*l:0)),b=a+s*(.72+r()*.25),d2=[cos(b)*.96,pitch*.5-.06,sin(b)*.96];strip(p,d2,[-sin(b),.25*s,cos(b)],up,l*(.62-f*.3),l*.4*(1.1-f*.5)+.1,.2,sh)}}}
 {const [cx,cz]=at(H);for(const a of[0,1.57])strip([cx,H-1.1,cz],[0,1,0],[cos(a),0,sin(a)],[sin(a),0,cos(a)],1.5,.62,0,1.15)}
 const mk=()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.setIndex(ix.slice());return g},leaves=mk();
 v.length=n.length=uv.length=c.length=ix.length=0;const R=fine?14:7,S=fine?22:7;for(let j=0;j<=S;j++){const f=j/S,y=f*H,[cx,cz]=at(y),q=.235*(1-f)**.85+.012+.16*Math.exp(-y*2.2);for(let i=0;i<=R;i++){const a=i/R*2*PI,w=q*(1+.09*sin(a*5+y*1.3)*(1-f)+.16*Math.exp(-y*1.6)*sin(a*3));v.push(cx+cos(a)*w,y-.35,cz+sin(a)*w);n.push(cos(a),.05,sin(a));uv.push(i/R*2,y/2.2);c.push(1,1,1);if(i<R&&j<S){const k=j*(R+1)+i;ix.push(k,k+R+1,k+1,k+1,k+R+1,k+R+2)}}}
 return{leaves,trunk:mk(),tris:leaves.index.count/3+ix.length/3}}
let kit=null;
// [[geometry, material]] for the fine tree and for the simpler one
const make=()=>{if(kit)return kit;const t=bark();t.wrapS=t.wrapT=THREE.RepeatWrapping;const leaf=new THREE.MeshStandardMaterial({name:'needles',color:0xece2cc,map:spray(),alphaTest:.42,side:THREE.DoubleSide,vertexColors:true,roughness:.92}),wood=new THREE.MeshStandardMaterial({name:'pine bark',map:t,roughness:.95,vertexColors:true});Sky.dust(leaf);{const f=leaf.onBeforeCompile;leaf.onBeforeCompile=sh=>{f(sh);sh.uniforms.uNoise=Sky.U.uNoise;sh.fragmentShader='uniform sampler2D uNoise;\n'+sh.fragmentShader.replace('vSkyW.y)*.7)','vSkyW.y)*.88*smoothstep(.36,.62,texture2D(uNoise,vUv*vec2(.9,1.3)+vSkyW.xz*.013+vSkyW.y*.021).r+vSkyN.y*.12))')};leaf.customProgramCacheKey=()=>'needles'}Sky.dust(wood);
 const sets=[1,0].map(f=>{const g=grow(f);g.parts=[[g.leaves,leaf],[g.trunk,wood]];return g});return kit={fine:sets[0],plain:sets[1]}};
// how likely a tree at this place is a pine: always in the mountains, never in the open country beside the city
const wanted=(x,z)=>{const c=World.country(x,z);return c<.55&&World.hash(x*1.7+3,z*2.3)>=c*1.6};
return{make,wanted}})();
