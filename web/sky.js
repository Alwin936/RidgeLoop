// Time of day, weather, sky, rain and snow, wet roads, street and car lights.
// A full day lasts 30 minutes: the sun is up for 20 of them (05:00 to 21:00) and down for 10.
// Everything follows Traffic.clock (seconds), which the server shares, so a whole room sees the same sky.
const Sky=(()=>{
const {sin,cos,abs,min,max,hypot,floor,PI,exp,sqrt,random}=Math,cl=(v,a,b)=>max(a,min(b,v)),sm=(a,b,v)=>{const t=cl((v-a)/(b-a),0,1);return t*t*(3-2*t)},mix=(a,b,t)=>a+(b-a)*t;
const DAY=1800,HOUR=DAY/24,RISE=5,SET=21;
const col=h=>new THREE.Color(h),v3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),u=value=>({value});
// shared by every material that reacts to the weather
const U={uNoise:u(null),uTime:u(0),uWet:u(0),uRain:u(0),uNight:u(0),uSnow:u(900),uRoadSnow:u(1000),uZen:u(col(0)),uHor:u(col(0)),uGlow:u(col(0)),uSunDir:u(v3(0,1,0)),uTint:u(col(0xffffff))};
const api={U,hour:9,day:0,night:0,wet:0,rain:0,cover:0,kind:'clear',snowLine:900,alt:0};

/* ---------- the forecast ---------- */
const forced=()=>Net.online?0:save.weather||0;                        // 0 as forecast, 1 clear, 2 rain (only when driving alone)
const type=d=>{const f=forced();if(f)return f==1?'clear':'rain';d=((d%48)+48)%48;if(d==0)return'clear';if(d==1)return'rain';const r=World.hash(d,3.7);return r<.34?'rain':r<.58?'cloudy':'clear'};
const COVER={clear:.3,cloudy:.74,rain:1};
function forecast(){const t=Traffic.clock,d=floor(t/DAY),h=t%DAY/HOUR,now=type(d),was=type(d-1),next=type(d+1),n=World.noise;
 // clouds build up and clear around midnight; within a day they come and go a little
 let c=COVER[now]+(now=='rain'?0:(n(t/170,1)-.5)*.24);c=mix(c,(COVER[now]+COVER[was])/2,1-sm(0,2,h));c=mix(c,(COVER[now]+COVER[next])/2,sm(22,24,h));
 const showers=.4+.6*sm(.25,.6,n(t/110,5)),rain=now=='rain'?sm(.8,2.2,h)*(1-sm(22.2,23.6,h))*showers:0;
 // the road is soaked on a rainy day and stays wet, with shrinking puddles, for the whole day after it
 let wet=0;if(was=='rain')wet=1-.4*sm(9,21,h)-.6*sm(21.5,24,h);if(now=='rain')wet=max(wet,sm(1,3.2,h));
 // in the mountains the same weather falls as snow; cloudy days bring flurries there too
 const flurry=max(rain,now=='cloudy'?.5*sm(.35,.65,n(t/140,8)):0),snowy=max(now=='rain'?sm(1,6,h):0,was=='rain'?1-.7*sm(8,24,h):0,now=='cloudy'?.45:0);
 Object.assign(api,{day:d,hour:h,kind:now,cover:cl(c,0,1),rain,flurry,wet,snowLine:760-snowy*330})}

/* ---------- textures ---------- */
function noiseTex(){const n=256,c=document.createElement('canvas');c.width=c.height=n;const g=c.getContext('2d'),d=g.createImageData(n,n),lat=new Float32Array(n*n).map(()=>random());
 const at=(x,y,s)=>{const f=n/s,X=x/f,Y=y/f,i=floor(X),j=floor(Y);let a=X-i,b=Y-j;a*=a*(3-2*a);b*=b*(3-2*b);const q=(i,j)=>lat[((j+s)%s)*n+(i+s)%s+s*7];return(q(i,j)*(1-a)+q(i+1,j)*a)*(1-b)+(q(i,j+1)*(1-a)+q(i+1,j+1)*a)*b};
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const v=(at(x,y,8)*.5+at(x,y,16)*.26+at(x,y,32)*.14+at(x,y,64)*.1),w=at(y,x,16)*.6+at(y,x,48)*.4;d.data.set([255*cl((v-.5)*1.7+.5,0,1),255*w,255*lat[y*n+x],255],(y*n+x)*4)}
 g.putImageData(d,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t}

/* ---------- the dome ---------- */
const SKY=`uniform vec3 uZen,uHor,uGlow,uSunDir;
vec3 skyBase(vec3 d){float h=max(d.y,0.);vec3 c=mix(uHor,uZen,pow(h,.52));float s=max(dot(d,uSunDir),0.);return c+uGlow*(pow(s,5.)*.35+pow(s,40.)*.45)*(1.-h*.4);}
`;
let dome,sun,hemi,scene,ren,rainM,snowM,rain,snow,glow,pools,lamp;
function makeDome(){const m=new THREE.ShaderMaterial({side:THREE.BackSide,depthTest:false,depthWrite:false,fog:false,uniforms:Object.assign({uCover:u(0),uLit:u(col(0xffffff)),uShade:u(col(0x888888)),uSunCol:u(col(0xffffff)),uMoonDir:u(v3(0,-1,0)),uStars:u(0)},U),
 vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position.z=gl_Position.w*.99999;}',
 fragmentShader:SKY+`uniform sampler2D uNoise;uniform float uTime,uCover,uStars;uniform vec3 uLit,uShade,uSunCol,uMoonDir;varying vec3 d;
 float cl(vec2 p){return texture2D(uNoise,p).r*.56+texture2D(uNoise,p*2.7+.13).r*.27+texture2D(uNoise,p*7.1+.41).r*.17;}
 void main(){vec3 n=normalize(d);vec3 c=skyBase(n);float up=smoothstep(-.02,.12,n.y);
  // stars and moon, behind the clouds
  if(uStars>.01&&n.y>0.){vec3 g=n*170.;vec3 id=floor(g),f=fract(g)-.5;float r=fract(sin(dot(id,vec3(12.99,78.23,37.72)))*43758.5);c+=step(.988,r)*smoothstep(.42,.05,length(f))*uStars*(.35+.65*fract(r*977.))*(.75+.25*sin(uTime*2.+r*900.));}
  float md=dot(n,uMoonDir);if(md>.9993){float e=smoothstep(.9993,.99945,md);c=mix(c,vec3(.93,.94,.9)*(.72+.5*texture2D(uNoise,n.xz*9.).r),e*uStars);}c+=vec3(.5,.6,.8)*pow(max(md,0.),350.)*.35*uStars;
  float sd=dot(n,uSunDir);c+=uSunCol*(smoothstep(.99962,.99985,sd)*1.6+pow(max(sd,0.),1400.)*.8);
  // clouds: a flat layer seen in perspective, lit from the sun's side
  if(n.y>.005){vec2 w=vec2(uTime*.0011,uTime*.0004),p=n.xz/(n.y+.11)*.085+w;float k=cl(p),t=mix(.74,.2,uCover),a=smoothstep(t,t+mix(.2,.34,uCover),k);
   float toward=cl(p+uSunDir.xz*.012),lit=clamp((k-toward)*4.+.62,0.,1.);float thick=smoothstep(t,1.05,k);
   vec3 cc=mix(uShade,uLit,lit*(1.-thick*.55));cc+=uGlow*pow(max(sd,0.),6.)*.5*(1.-thick);
   float wisp=smoothstep(.5,.95,texture2D(uNoise,p*vec2(.35,1.9)+w*2.).r)*.3*(1.-uCover);c=mix(c,uLit,wisp*up*.6);
   c=mix(c,cc,a*up*mix(.93,.99,uCover));}
  gl_FragColor=vec4(c,1.);}`});
 dome=new THREE.Mesh(new THREE.SphereGeometry(100,48,24),m);dome.frustumCulled=false;dome.renderOrder=-10;scene.add(dome)}

/* ---------- light, colour and haze through the day ---------- */
const K=(list,h)=>{let i=0;while(i<list.length-2&&h>=list[i+1][0])i++;const [a,x]=list[i],[b,y]=list[i+1],t=cl((h-a)/(b-a),0,1);return col(x).lerp(col(y),t)};
const ZEN=[[0,0x04070f],[4,0x060a16],[5.2,0x27386a],[6.5,0x3f74b8],[9,0x3273c4],[17,0x3273c4],[19.4,0x3a66a8],[20.8,0x2c3767],[22,0x070b18],[24,0x04070f]];
const HOR=[[0,0x0c1220],[4,0x111a2e],[5,0xb0705a],[6.2,0xeac7a4],[8.5,0xc3d8ea],[17,0xc3d8ea],[19.4,0xf0cfa0],[20.7,0xe08a55],[21.6,0x3c3450],[22.4,0x10172a],[24,0x0c1220]];
const SUNC=[[5,0xff6a2a],[6,0xffa45c],[8,0xffe2bd],[11,0xfff4e4],[15,0xfff4e4],[18,0xffdfb4],[20,0xff9c50],[21,0xff5a22]];
const tmp=col(0),sunV=v3(),moonV=v3();
function light(){const h=api.hour,a=PI*(h-RISE)/(SET-RISE),day=h>RISE&&h<SET,b=PI*(((h-SET+24)%24)/(24-SET+RISE)),c=api.cover,e=day?sin(a):0,g=sm(.55,1,c);
 sunV.set(cos(a),sin(a)*.86,sin(a)*.42+.08).normalize();moonV.set(cos(b),sin(b)*.8+.05,-sin(b)*.45).normalize();if(!day)sunV.y=min(sunV.y,-.05);
 const bright=sm(-.02,.32,day?e:-.02);api.night=1-sm(0,.2,e);U.uNight.value=max(api.night,.55*g*(1-e*.7)*api.rain);
 const grey=mix(.05,.62,bright);
 U.uZen.value.copy(K(ZEN,h)).lerp(tmp.setRGB(grey*.72,grey*.77,grey*.84),g*.94);U.uHor.value.copy(K(HOR,h)).lerp(tmp.setRGB(grey*.98,grey*1.02,grey*1.06),g*.92);
 const dusk=day?1-sm(.05,.6,e):max(0,1-min(h>12?h-SET:RISE-h,9)/1.1)*.7;U.uGlow.value.set(0xff9548).lerp(tmp.set(0xfff0d0),1-dusk).multiplyScalar(mix(.35,.95,dusk)*(day?1:dusk)*(1-g*.95));
 U.uSunDir.value.copy(sunV);const D=dome.material.uniforms;D.uCover.value=c;D.uMoonDir.value.copy(moonV);D.uStars.value=api.night*(1-sm(.35,.9,c));
 D.uSunCol.value.copy(K(SUNC,h)).multiplyScalar(day?1-g:0);
 D.uLit.value.copy(U.uHor.value).lerp(tmp.set(0xffffff),bright*.8*(1-g*.65)).lerp(K(SUNC,cl(h,RISE,SET)),dusk*.6*(1-g));D.uShade.value.copy(U.uZen.value).lerp(U.uHor.value,.55).multiplyScalar(mix(.95,.74,g));
 // the lamp that casts shadows is the sun by day and the moon by night
 const up=day?sm(0,.22,e):0,moon=day?0:sm(0,.3,sin(b));api.dir=day?sunV:moonV;if(api.dir.y<.12)api.dir=api.dir.clone().setY(.12).normalize();
 sun.color.copy(day?K(SUNC,h):tmp.set(0x8fb0e8));sun.intensity=(day?1.2*up:.42*moon)*(1-.86*g);
 hemi.color.copy(U.uZen.value).lerp(U.uHor.value,.5).lerp(tmp.set(0xffffff),.35*bright);hemi.groundColor.set(0x5a5040).lerp(tmp.set(0x10131c),1-bright);hemi.intensity=mix(.95,.6,bright)*(1+.3*g);
 U.uTint.value.setScalar(mix(.12,1,bright)*(1-.3*g)).multiply(tmp.set(0xffffff).lerp(K(SUNC,cl(h,RISE,SET)),dusk*.5)).lerp(tmp.setRGB(.05,.07,.11),1-bright);
 // haze takes the colour of the horizon
 const high=sm(380,500,api.alt),wetAir=max(api.rain*(1-high),api.flurry*high*1.5);
 scene.fog.color.copy(U.uHor.value).lerp(U.uZen.value,.12);scene.fog.density=mix(.00012,.00021,c)+wetAir*.00075;scene.background=scene.fog.color;
 ren.toneMappingExposure=mix(1.15,1,bright)}

/* ---------- roads: dark and glossy when wet, puddles that mirror the sky, snow at height ---------- */
const HEAD='varying vec3 vSkyW,vSkyN;\n';
function vertex(sh){sh.vertexShader=HEAD+sh.vertexShader.replace('#include <fog_vertex>',`#include <fog_vertex>
 {vec4 sp=vec4(transformed,1.);vec3 sn=normal;
 #ifdef USE_INSTANCING
 sp=instanceMatrix*sp;sn=mat3(instanceMatrix)*sn;
 #endif
 vSkyW=(modelMatrix*sp).xyz;vSkyN=mat3(modelMatrix)*sn;}`)}
api.road=(m,puddles=1)=>{m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);vertex(sh);
 sh.fragmentShader=HEAD+'uniform sampler2D uNoise;uniform float uTime,uWet,uRain,uRoadSnow;'+SKY+sh.fragmentShader
 .replace('#include <color_fragment>',`#include <color_fragment>
 vec2 q=vSkyW.xz;float n1=texture2D(uNoise,q/61.).r,n2=texture2D(uNoise,q/17.+.3).r,n3=texture2D(uNoise,q/4.3+.7).r,flatness=smoothstep(.985,.998,normalize(vSkyN).y);
 diffuseColor.rgb*=(.84+.34*n1*n2+.1*n3)*(.86+.28*texture2D(uNoise,q*.83).b);                                                // patches and wear
 float level=n1*.55+n2*.45+n3*.07;
 float puddle=uWet<.01?0.:smoothstep(0.,.05,level-mix(.76,.57,uWet))*mix(.35,1.,flatness)*${puddles.toFixed(2)};
 float snowy=smoothstep(uRoadSnow,uRoadSnow+90.,vSkyW.y+n1*50.),snow=snowy*smoothstep(.36,.6,n2*.6+n3*.45);puddle*=1.-snowy;float wet=uWet*(1.-snow);
 diffuseColor.rgb*=mix(1.,.56,wet);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.03,.032),puddle*.72);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.88),snow*.92);`)
 .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(mix(roughness,.42,wet),.06,puddle);')
 .replace('#include <dithering_fragment>',`#include <dithering_fragment>
 {vec3 V=normalize(cameraPosition-vSkyW);float gloss=max(puddle,wet*.3);vec2 rp=vec2(0.);
 if(uRain>.02){vec2 a=q*1.7,b=q*2.9;rp=(vec2(texture2D(uNoise,a+uTime*.9).g,texture2D(uNoise,a.yx-uTime*.8).g)+vec2(texture2D(uNoise,b-uTime*1.3).g,texture2D(uNoise,b.yx+uTime*1.1).g)-1.)*.11*uRain;}
 rp+=(vec2(texture2D(uNoise,q*.35+uTime*.02).g,texture2D(uNoise,q.yx*.35-uTime*.02).g)-.5)*.012+(vec2(n3,n2)-.5)*(1.-puddle)*.16;
 vec3 Nn=normalize(vec3(rp.x,1.,rp.y));float fres=.03+.97*pow(1.-max(dot(V,Nn),0.),5.);vec3 R=reflect(-V,Nn);R.y=abs(R.y);
 float far=smoothstep(900.,120.,distance(cameraPosition,vSkyW));gl_FragColor.rgb=mix(gl_FragColor.rgb,skyBase(R),clamp(fres*gloss*far,0.,1.));
 gl_FragColor.a=gloss*far>.02?.45-.45*gloss*far:1.;}`)};m.customProgramCacheKey=()=>'road'+puddles;return m};
/* buildings: rooms light up after dark, a different set every evening */
api.building=m=>{if(m.name.startsWith('lit_')){lits.push(m);m.emissive.set(0xffc879);return m}
 m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);vertex(sh);sh.fragmentShader=HEAD+`uniform float uNight,uWet,uSnow;uniform sampler2D uNoise;float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.55);}\n`+sh.fragmentShader
 .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 vec3 wn=normalize(cross(dFdx(vSkyW),dFdy(vSkyW)));wn.y=abs(wn.y);float wall=smoothstep(.55,.3,abs(wn.y));vec3 tone=diffuseColor.rgb;
 if(uNight>.02&&wall>0.){float along=abs(wn.x)>abs(wn.z)?vSkyW.z:vSkyW.x;vec2 g=vec2(along/2.7,(vSkyW.y-41.)/3.3),id=floor(g),f=fract(g);float r=h2(id+floor(vSkyW.xz/60.)*17.);
  float glass=smoothstep(.2,.05,dot(tone,vec3(.3,.6,.1))),on=step(.66,r)*step(0.,g.y),soft=smoothstep(.05,.14,f.x)*smoothstep(.95,.86,f.x)*smoothstep(.16,.24,f.y)*smoothstep(.92,.84,f.y);
  float away=smoothstep(250.,900.,distance(cameraPosition,vSkyW));
  totalEmissiveRadiance+=mix(vec3(1.,.72,.4),vec3(.8,.9,1.),step(.93,r))*(.45+.55*fract(r*57.))*on*mix(soft*glass,.3*glass+.05,away)*wall*uNight*1.15;}
 diffuseColor.rgb*=mix(1.,.8,uWet*wall);float cap=smoothstep(.6,.85,wn.y)*smoothstep(uSnow,uSnow+60.,vSkyW.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.88,.92),cap*.9);`)};m.customProgramCacheKey=()=>'building';return m};
const lits=[];
// plain-coloured leaves do not receive light, so they are tinted instead
api.leaf=(m,extra)=>{const old=m.onBeforeCompile;m.onBeforeCompile=sh=>{if(extra)extra(sh);Object.assign(sh.uniforms,U);sh.vertexShader='varying float vH;\n'+sh.vertexShader.replace('#include <fog_vertex>','#include <fog_vertex>\n vH=(modelMatrix*instanceMatrix*vec4(transformed,1.)).y;');
 sh.fragmentShader='varying float vH;uniform vec3 uTint;uniform float uSnow;\n'+sh.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.88),smoothstep(uSnow-40.,uSnow+90.,vH)*.72)*uTint;`)};m.customProgramCacheKey=()=>'leaf'+(extra?1:0);return m};

api.dust=m=>{if(m.dusty)return m;m.dusty=true;const dim=m.isMeshBasicMaterial;m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);vertex(sh);sh.fragmentShader=HEAD+'uniform float uSnow;uniform vec3 uTint;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.9),smoothstep(uSnow-40.,uSnow+90.,vSkyW.y)*.7)${dim?'*uTint':''};`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 totalEmissiveRadiance*=uTint*uTint*.9;`)};m.customProgramCacheKey=()=>'dust'+dim;m.needsUpdate=true;return m};

/* ---------- rain and snow around the camera ---------- */
const BOX=[46,26,46];
function falling(){const n=3200,p=new Float32Array(n*6),e=new Float32Array(n*2);for(let i=0;i<n;i++){const q=[random()*BOX[0],random()*BOX[1],random()*BOX[2]];p.set(q,i*6);p.set(q,i*6+3);e[i*2]=random();e[i*2+1]=e[i*2]+2}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('e',new THREE.BufferAttribute(e,1));
 const wrap='uniform vec3 uCam,uVel,uBox;uniform float uT,uAmt;vec3 put(vec3 b,vec3 vel){vec3 q=b+vel;return mod(q-uCam+uBox*.5,uBox)-uBox*.5+uCam;}';
 const mk=(o)=>new THREE.ShaderMaterial(Object.assign({transparent:true,depthWrite:false,uniforms:{uCam:u(v3()),uVel:u(v3()),uShift:u(v3()),uBox:u(v3(...BOX)),uT:u(0),uAmt:u(0),uCol:u(col(0xffffff))}},o));
 rainM=mk({vertexShader:wrap+`uniform vec3 uShift;attribute float e;varying float a;void main(){float r=mod(e,2.),tail=step(2.,e);vec3 q=put(position,uShift*(.85+.3*r));q-=tail*uVel*.028;
  float d=distance(q,uCam);a=step(r,uAmt)*(1.-tail*.8)*smoothstep(1.,4.,d)*smoothstep(23.,14.,d);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,fragmentShader:'uniform vec3 uCol;varying float a;void main(){if(a<.01)discard;gl_FragColor=vec4(uCol,a*.42);}'});
 rain=new THREE.LineSegments(g,rainM);
 const s=new THREE.BufferGeometry(),m=5200,sp=new Float32Array(m*3),se=new Float32Array(m);for(let i=0;i<m;i++){sp.set([random()*BOX[0],random()*BOX[1],random()*BOX[2]],i*3);se[i]=random()}
 s.setAttribute('position',new THREE.BufferAttribute(sp,3));s.setAttribute('e',new THREE.BufferAttribute(se,1));
 snowM=mk({vertexShader:wrap+`uniform vec3 uShift;attribute float e;varying float a;void main(){vec3 q=put(position+vec3(sin(uT*1.3+e*40.),0.,cos(uT*1.1+e*70.))*.5,uShift*(.7+.6*e));float d=distance(q,uCam);
  a=step(e,uAmt)*smoothstep(.8,2.5,d)*smoothstep(23.,13.,d);vec4 v=viewMatrix*vec4(q,1.);gl_Position=projectionMatrix*v;gl_PointSize=(20.+22.*fract(e*13.))*(innerHeightPx/720.)/max(-v.z,.5);}`.replace('innerHeightPx','uBox.y*27.7'),
  fragmentShader:'uniform vec3 uCol;varying float a;void main(){float r=length(gl_PointCoord-.5);float k=smoothstep(.5,.15,r)*a;if(k<.01)discard;gl_FragColor=vec4(uCol,k*.85);}'});
 snow=new THREE.Points(s,snowM);for(const o of[rain,snow]){o.frustumCulled=false;o.renderOrder=20;o.visible=false;scene.add(o)}}
const shift=v3(),shiftS=v3();
function fall(dt,cam,vx,vz){const high=sm(400,500,cam.position.y),r=api.rain*(1-high),s=api.flurry*high;const vel=[2.5,-21,1.2],vs=[1.6,-2.1,.9];
 shift.add(tmpV.set(vel[0]*dt,vel[1]*dt,vel[2]*dt));shiftS.add(tmpV.set(vs[0]*dt,vs[1]*dt,vs[2]*dt));
 const set=(o,m,amt,sh,v,c)=>{o.visible=amt>.02;const q=m.uniforms;q.uAmt.value=amt;q.uCam.value.copy(cam.position);q.uT.value+=dt;q.uShift.value.copy(sh);q.uVel.value.set(v[0]-vx,v[1],v[2]-vz);q.uCol.value.copy(U.uHor.value).lerp(tmp.set(0xffffff),.45).multiplyScalar(c)};
 set(rain,rainM,cl(r*1.1,0,1),shift,vel,mix(1,.5,api.night));set(snow,snowM,cl(s*1.4,0,1),shiftS,vs,mix(1,.55,api.night))}
const tmpV=v3();

/* ---------- lamps ---------- */
const GN=1400,PN=420;let gp,gc,gs;
function lamps(){gp=new Float32Array(GN*3);gc=new Float32Array(GN*3);gs=new Float32Array(GN);const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(gp,3));g.setAttribute('color',new THREE.BufferAttribute(gc,3));g.setAttribute('size',new THREE.BufferAttribute(gs,1));
 glow=new THREE.Points(g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,premultipliedAlpha:true,uniforms:{uH:u(720)},vertexShader:'attribute float size;attribute vec3 color;varying vec3 c;uniform float uH;void main(){vec4 v=modelViewMatrix*vec4(position,1.);c=color*smoothstep(520.,240.,-v.z);v.xyz*=1.-.35/max(-v.z,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(size*uH/max(-v.z,.5),1.5,240.);}',
  fragmentShader:'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;float k=pow(max(1.-r,0.),2.6)*.55+smoothstep(.22,.08,r);gl_FragColor=vec4(c*k,0.);}'}));glow.frustumCulled=false;glow.renderOrder=15;scene.add(glow);
 pools=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-PI/2),new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6,blending:THREE.AdditiveBlending,premultipliedAlpha:true,uniforms:{},vertexShader:'varying vec2 q;varying vec3 c;varying float f;void main(){q=uv*2.-1.;vec4 v=viewMatrix*instanceMatrix*vec4(position,1.);c=vec3(1.);\n#ifdef USE_INSTANCING_COLOR\nc=instanceColor;\n#endif\nf=smoothstep(260.,120.,-v.z);gl_Position=projectionMatrix*v;}',
  fragmentShader:'varying vec2 q;varying vec3 c;varying float f;void main(){float r=length(q);gl_FragColor=vec4(c*pow(max(1.-r,0.),1.7)*f,0.);}'}),PN);
 pools.setColorAt(0,col(0));pools.frustumCulled=false;pools.renderOrder=3;scene.add(pools);
 lamp=new THREE.SpotLight(0xfff1d8,0,85,.52,.75,1.1);lamp.castShadow=false;scene.add(lamp,lamp.target)}
const o3=new THREE.Object3D,cc=col(0);
function lights(cam,me,cars,player){const on=sm(.25,.6,max(U.uNight.value,api.cover>.95?.35*api.rain:0));api.lampsOn=on;let n=0,k=0;
 const dot=(x,y,z,r,g,b,s)=>{if(n>=GN)return;gp[n*3]=x;gp[n*3+1]=y;gp[n*3+2]=z;gc[n*3]=r;gc[n*3+1]=g;gc[n*3+2]=b;gs[n++]=s};
 const pool=(x,y,z,yaw,w,l,c,b)=>{if(k>=PN)return;o3.position.set(x,y,z);o3.rotation.set(0,yaw,0);o3.scale.set(w,1,l);o3.updateMatrix();pools.setMatrixAt(k,o3.matrix);pools.setColorAt(k++,cc.set(c).multiplyScalar(b))};
 const cx=cam.position.x,cz=cam.position.z,car1=(c,own)=>{const s=sin(c.yaw),q=cos(c.yaw),y=own?c.h:c.y,tx=cx-c.x,tz=cz-c.z,d=hypot(tx,tz)||1,f=(tx*s+tz*q)/d;if(d>380)return;const i=Cars.info[c.id]||{hgt:1.4},hy=y+min(i.hgt*.5,.95)-sin(c.pitch||0)*c.hl;
  for(const a of[-1,1]){const lx=q*a*c.hw*.72,lz=-s*a*c.hw*.72;if(!own&&f>.05)dot(c.x+s*c.hl+lx,hy,c.z+q*c.hl+lz,1.*on*f,.93*on*f,.78*on*f,1.5);if(f<-.05){const br=(own?c.braking:c.brk)?1:.45;dot(c.x-s*c.hl+lx,hy+.08,c.z-q*c.hl+lz,br*on*-f,.05*br*on,.03*br*on,own?.7:.9)}}
  if(!own&&d<230)pool(c.x+s*(c.hl+7),y+.06,c.z+q*(c.hl+7),c.yaw,7,17,0xffedc8,.34*on)};
 if(on>.01){for(const p of City.lamps()){dot(p[0],p[1],p[2],1*on,.8*on,.5*on,2.6);if(hypot(p[0]-cx,p[2]-cz)<240)pool(p[0],p[3]+.05,p[2],0,20,20,0xffc478,.62*on)}
  for(const c of cars)car1(c,false);if(player)car1(me,true)}
 glow.geometry.setDrawRange(0,n);for(const a of['position','color','size'])glow.geometry.attributes[a].needsUpdate=true;glow.visible=n>0;glow.material.uniforms.uH.value=ren.domElement.height/1.2;
 pools.count=k;pools.visible=k>0;pools.instanceMatrix.needsUpdate=true;if(pools.instanceColor)pools.instanceColor.needsUpdate=true;
 const s=sin(me.yaw),q=cos(me.yaw);lamp.intensity=7*on;lamp.position.set(me.x+s*(me.hl-.2),me.h+.75,me.z+q*(me.hl-.2));lamp.target.position.set(me.x+s*24,me.h-.4-sin(me.pitch||0)*24,me.z+q*24)}

/* ---------- every frame ---------- */
api.init=(r,sc,s,h)=>{ren=r;scene=sc;sun=s;hemi=h;U.uNoise.value=noiseTex();makeDome();falling();lamps();if(!(Traffic.clock>0))Traffic.clock=save.clock||9*HOUR;forecast();light()};
api.update=(dt,cam,me,cars,player)=>{api.alt=me.h||0;U.uTime.value=(U.uTime.value+dt)%4000;forecast();
 U.uWet.value+=(api.wet-U.uWet.value)*min(1,dt*2);U.uRain.value=api.rain;U.uSnow.value=api.snowLine;U.uRoadSnow.value=api.snowLine+90;api.wet=U.uWet.value;
 light();dome.position.copy(cam.position);fall(dt,cam,sin(me.yaw)*me.vx,cos(me.yaw)*me.vx);lights(cam,me,cars,player);
 for(const m of lits)m.emissiveIntensity=U.uNight.value*1.1;Cars.shine(mix(.16,1,(1-api.night)*(1-.35*sm(.6,1,api.cover))),api.lampsOn)};
// how much of the tyres' grip is left: wet tar, then snow on the mountain roads
api.grip=y=>{const s=sm(api.snowLine+90,api.snowLine+200,y);return(1-.16*api.wet*(1-s))*(1-.27*s)};
api.label=()=>{const high=sm(400,500,api.alt),r=api.rain*(1-high),s=api.flurry*high,night=api.hour<RISE||api.hour>SET;
 return s>.05?['Snow','snow']:r>.55?['Heavy rain','rain']:r>.03?['Rain','rain']:api.cover>.85?['Overcast','cloud']:api.cover>.52?['Cloudy',night?'cloudmoon':'cloudsun']:[night?'Clear night':api.hour<RISE+1.2?'Sunrise':api.hour>SET-1.4?'Sunset':'Sunny',night?'moon':'sun']};
api.temp=()=>{const h=api.hour,base=17+7*sin((h-9)/24*2*PI)-(api.kind=='rain'?6:0);return base-max(0,api.alt-40)*.021};       // °C
api.time=()=>String(floor(api.hour)).padStart(2,'0')+':'+String(floor(api.hour%1*60)).padStart(2,'0');
api.skip=h=>{Traffic.clock+=h*HOUR;save.clock=Traffic.clock};
return api})();
