# Makes the seamless ground textures (all generated here, no photographs): python3 textures.py -> site/tex/*.webp
# *_c.webp colour; *_n.webp surface detail: red/green = slope, blue = height (asphalt: blue = roughness)
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from scipy.ndimage import gaussian_filter,map_coordinates
from scipy.spatial import cKDTree
R=np.random.default_rng(7);N=1024;yy,xx=np.mgrid[0:N,0:N].astype(np.float32)
def val(f,seed):
    r=np.random.default_rng(seed);g=r.random((f,f)).astype(np.float32);u=xx/N*f;v=yy/N*f;i=np.floor(u).astype(int);j=np.floor(v).astype(int);a=u-i;b=v-j;a=a*a*a*(a*(a*6-15)+10);b=b*b*b*(b*(b*6-15)+10)
    q=lambda p,o:g[(j+o)%f,(i+p)%f];return(q(0,0)*(1-a)+q(1,0)*a)*(1-b)+(q(0,1)*(1-a)+q(1,1)*a)*b
def fbm(f,o,seed,gain=.5):
    s=0;t=0;a=1
    for k in range(o):
        if f*2**k>N//2:break
        s=s+a*val(f*2**k,seed+k);t+=a;a*=gain
    return s/t
def cells(n,seed,jit=None,k=2,wx=0,wy=0):
    r=np.random.default_rng(seed);p=r.random((n,2))*N;P=np.concatenate([p+np.array([a*N,b*N]) for a in(-1,0,1) for b in(-1,0,1)]);d,i=cKDTree(P).query(np.stack([(xx+wx).ravel(),(yy+wy).ravel()],1),k=k,workers=-1);return d.reshape(N,N,k).astype(np.float32),(i[:,0]%n).reshape(N,N)
nrm=lambda a:(a-a.min())/(a.max()-a.min())
step=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def slope(h,k):
    dx=(np.roll(h,1,1)-np.roll(h,-1,1))*k;dy=(np.roll(h,1,0)-np.roll(h,-1,0))*k;l=np.sqrt(dx*dx+dy*dy+1);return dx/l*.5+.5,dy/l*.5+.5
def save(name,rgb,size=N,q=82):Image.fromarray((np.clip(rgb,0,1)*255).astype(np.uint8)).resize((size,size),Image.LANCZOS).save(f'site/tex/{name}.webp',quality=q,method=6)
def normal(name,h,k,b=None,size=512,q=84):x,y=slope(h,k);save(name,np.stack([x,y,nrm(h) if b is None else b],-1),size,q)
col=lambda a,b,t:np.asarray(a)*(1-t[...,None])+np.asarray(b)*t[...,None]
blur=lambda a,s:gaussian_filter(a,s,mode='wrap')

# grass: many thousand blades, the lower ones in shadow; the tile is 3 m wide
def grass():
    base=fbm(8,6,11);im=Image.fromarray((col([.13,.15,.06],[.2,.17,.09],base)*255).astype(np.uint8));hi=Image.new('L',(N,N),40);d=ImageDraw.Draw(im);e=ImageDraw.Draw(hi);clump=fbm(6,3,21);dry=fbm(4,3,31)
    n=46000
    for k in range(n):
        t=k/n;x,y=R.random(2)*N;c=clump[int(y),int(x)];dr=dry[int(y),int(x)]
        if R.random()>.35+c*1.1:continue
        a=R.random()*6.283;l=(16+30*R.random())*(.7+.6*c);bend=(R.random()-.5)*1.1;w=1.3+1.7*R.random();sh=(.34+.66*t)*(.75+.5*R.random())
        if R.random()<.1+.35*max(0,dr-.5):rgb=np.array([.60,.52,.27])
        else:rgb=np.array([.26+.13*R.random(),.40+.13*R.random(),.12+.06*R.random()])
        rgb=tuple(int(v) for v in np.clip(rgb*sh*255,0,255));lum=int(50+190*t)
        p=[(x,y),(x+np.cos(a)*l*.5,y+np.sin(a)*l*.5),(x+np.cos(a+bend)*l,y+np.sin(a+bend)*l)]
        for ox in(-N,0,N):
            for oy in(-N,0,N):
                q=[(u+ox,v+oy) for u,v in p]
                if max(u for u,_ in q)<-4 or min(u for u,_ in q)>N+4 or max(v for _,v in q)<-4 or min(v for _,v in q)>N+4:continue
                d.line(q,fill=rgb,width=max(1,int(w)));e.line(q,fill=lum,width=max(1,int(w)))
    a=np.asarray(im).astype(np.float32)/255;h=np.asarray(hi).astype(np.float32)/255;ao=blur(h,14);a=a*(.82+.55*(blur(h,1)-ao))[...,None]*(.88+.3*fbm(3,3,41))[...,None]
    save('grass_c',a);normal('grass_n',blur(h,.8),2.2)
# soil with stones, roots and litter
def dirt():
    f=fbm(5,8,51);g=fbm(40,4,61);h=f*.8+g*.2;c=col([.27,.19,.12],[.46,.35,.24],nrm(f)*.7+nrm(g)*.3)
    for n,s,amp in((260,22,.5),(1500,9,.28)):
        d,i=cells(n,70+n,wx=(fbm(30,3,5)-.5)*18,wy=(fbm(30,3,6)-.5)*18);r=np.random.default_rng(n);size=s*(.35+.9*r.random(n)**2)[i];pick=(r.random(n)<.62)[i];m=step(size,size*.62,d[...,0])*pick;dome=np.sqrt(np.clip(1-(d[...,0]/size)**2,0,1))*pick
        tone=(.5+.35*r.random(n))[i];warm=(r.random(n))[i];stone=np.stack([tone*(.62+.07*warm),tone*.6,tone*(.56-.05*warm)],-1)*(.82+.3*g)[...,None];sh=np.roll(np.roll(m,3,0),2,1);c=c*(1-.45*np.clip(sh-m,0,1))[...,None];c=c*(1-m[...,None])+stone*m[...,None];h=np.maximum(h,(h*.6+dome*amp)*m)
    save('dirt_c',c*(.85+.3*g)[...,None]);normal('dirt_n',blur(h,.7),14)
# broken, layered rock: ridges on ridges, worn into ledges, split by fine cracks
def warped(a,wx,wy):return map_coordinates(a,[(yy+wy)%N,(xx+wx)%N],order=1,mode='grid-wrap')
def rock():
    wx=(fbm(3,5,81)-.5)*330;wy=(fbm(3,5,91)-.5)*330;h=0;w=1;amp=1;tot=0
    for k,f in enumerate((4,8,16,32,64,128,256)):
        n=(1-np.abs(val(f,300+k)*2-1))**1.8;w=np.clip(w*1.0,0,1);h=h+n*amp*w;tot+=amp;w=np.clip(n*1.7,.25,1);amp*=.56
    h=nrm(warped(h/tot,wx,wy));t=h*7+fbm(8,5,311)*1.2;led=np.floor(t)+step(.0,.55,t-np.floor(t));h=h*.55+led/8*.45+fbm(60,4,321)*.09
    c1=np.abs(warped(fbm(5,6,331),wy*.7,wx*.7)-.5);c2=np.abs(warped(fbm(9,6,341),wx,-wy)-.5);crack=1-.75*(1-step(0,.007,c1))-.5*(1-step(0,.006,c2));h=h*(.72+.28*crack)
    fine=nrm(h-blur(h,9));big=fbm(4,6,351);c=col([.25,.235,.22],[.62,.595,.56],np.clip(fine*.75+big*.35,0,1));band=step(.5,.7,np.sin((yy+wy)/N*2*np.pi*6+big*6)*.5+.5);c=c*(1-.13*band)[...,None]
    iron=step(.54,.68,fbm(6,6,131));c=c*(1-.28*iron[...,None])+np.array([.50,.36,.23])*.28*iron[...,None]*(.5+.8*fine[...,None]);lich=step(.57,.62,fbm(30,5,141))*step(.45,.65,fine);c=c*(1-.35*lich[...,None])+np.array([.47,.5,.36])*.35*lich[...,None]
    sx,sy=slope(blur(h,.7),22);c=c*(.62+.38*crack)[...,None]*np.clip(1+1.15*(.5-sy)+.35*(sx-.5),.45,1.6)[...,None]*(.88+.24*fbm(200,2,361))[...,None];save('rock_c',c);normal('rock_n',blur(h,.7),22,size=768)
# wind-worked snow: only its shape is needed
def snow():
    w=(fbm(4,4,151)-.5)*160;h=np.sin((yy*1+w)/N*2*np.pi*11)*.12+fbm(6,6,161)*.6+fbm(90,2,171)*.05;normal('snow_n',blur(h,1.5),16,size=512)
# asphalt, 1.6 m wide: stone chips bedded in tar; blue = roughness (polished chips, dull tar)
def asphalt():
    d,i=cells(17000,8);r=np.random.default_rng(9);size=(3.2+3.6*r.random(17000))[i];top=(.35+.65*r.random(17000))[i];chip=np.sqrt(np.clip(1-(d[...,0]/size)**2,0,1))*top;sunk=(r.random(17000)<.24)[i];chip=chip*np.where(sunk,.15,1)
    f=fbm(6,6,181);h=chip*.8+f*.35;rough=np.clip(.93-.33*step(.45,.85,chip)+.22*(f-.5),0,1);normal('asphalt_n',blur(h,.6),4.2,rough,size=1024,q=80)
# shredded bark
def mulch():
    im=Image.new('RGB',(N,N),(38,24,15));hi=Image.new('L',(N,N),20);d=ImageDraw.Draw(im);e=ImageDraw.Draw(hi);n=5200
    for k in range(n):
        t=k/n;x,y=R.random(2)*N;a=R.random()*3.1416;l=14+44*R.random()**1.5;w=3+9*R.random();s=(.35+.65*t)*(.7+.6*R.random());b=np.array([.43,.26,.15])+np.array([.12,.06,.03])*(R.random()-.4)*1.6;rgb=tuple(int(v) for v in np.clip(b*s*255,0,255));c,z=np.cos(a),np.sin(a)
        P=[(-l,-w*.5),(-l*.3,-w),(l*.8,-w*.7),(l,w*.2),(l*.4,w),(-l*.7,w*.8)]
        for ox in(-N,0,N):
            for oy in(-N,0,N):
                q=[(x+ox+u*c-v*z,y+oy+u*z+v*c) for u,v in P]
                if max(u for u,_ in q)<0 or min(u for u,_ in q)>N or max(v for _,v in q)<0 or min(v for _,v in q)>N:continue
                d.polygon(q,fill=rgb);e.polygon(q,fill=int(30+200*t));d.line(q[:3],fill=tuple(int(v*1.35) for v in rgb),width=1);d.line(q[3:],fill=tuple(int(v*.5) for v in rgb),width=2)
    a=np.asarray(im).astype(np.float32)/255;h=blur(np.asarray(hi).astype(np.float32)/255,.8);a=a*(.8+.6*(h-blur(h,16)))[...,None]*(.85+.3*fbm(90,3,201))[...,None];save('mulch_c',a,512);normal('mulch_n',h,3,size=512)
import sys
for f in(grass,dirt,rock,snow,asphalt,mulch):
    if len(sys.argv)<2 or f.__name__ in sys.argv[1:]:f()
