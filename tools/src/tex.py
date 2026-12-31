import numpy as np
from PIL import Image
from scipy import ndimage as nd
def fn(n,beta,seed,ax=1.,ay=1.):
    r=np.random.default_rng(seed);f=np.fft.fft2(r.normal(size=(n,n)));y=np.fft.fftfreq(n)[:,None]*n*ay;x=np.fft.fftfreq(n)[None]*n*ax
    k=np.sqrt(x*x+y*y);k[0,0]=1;f*=k**(-beta/2);f[0,0]=0;o=np.fft.ifft2(f).real;return (o-o.mean())/o.std()
def smp(a,x,y):n=a.shape[0];return nd.map_coordinates(a,[y%n,x%n],order=1,mode='wrap')
def save(a,name,q=88):Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).save(f'tex/{name}.jpg',quality=q)
c=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)])
mix=lambda a,b,t:a+(b-a)*np.clip(t,0,1)[...,None]
N=1024;Y,X=np.mgrid[0:N,0:N].astype(float)
def marble(base,vein,seed,sc=1):
    w1,w2=fn(N,3.2,seed),fn(N,3.2,seed+1);a=fn(N,2.6,seed+2);b=smp(a,X+w1*38,Y+w2*38);v=np.exp(-np.abs(b)*16)*np.clip(.5+fn(N,2.8,seed+3)*.5,0,1);v2=np.exp(-np.abs(smp(fn(N,2.4,seed+4),X+w2*24,Y+w1*24))*26)*.45
    o=mix(np.broadcast_to(base,(N,N,3)),vein,(v+v2)*sc);return o*(1+fn(N,3,seed+5)*.018)[...,None]*(1+fn(N,.4,seed+6)*.006)[...,None]
# 床タイル 2.4m = 0.6m x4。タイルごとに石目をずらす
m=marble(c('#e6dccb'),c('#a89272'),11,.62);o=np.zeros_like(m);r=np.random.default_rng(2);s=256
for i in range(4):
    for j in range(4):
        a,b=r.integers(0,N,2);t=np.roll(m,(a,b),(0,1))[:s,:s];t=np.rot90(t,r.integers(4));o[i*s:i*s+s,j*s:j*s+s]=t*(1+r.normal()*.014)
e=np.minimum(np.minimum(X%s,s-1-X%s),np.minimum(Y%s,s-1-Y%s));o=mix(o,c('#8b7d68'),np.clip(1.3-e,0,1)*.8);save(o,'floor')
b=marble(c('#14110f'),c('#8c7a62'),31,.55);save(b,'black')
# 木目（縦＝v方向に流れる 2m）
def wood(d,l,seed,name):
    w=fn(N,3.4,seed,1,.12);g=smp(fn(N,2.2,seed+1,1,.03),X+w*30,Y);f=fn(N,1.0,seed+2,1,.015);t=.5+.22*g+.10*f+.10*np.sin((X+w*46)*2*np.pi*9/N+g*1.6)
    o=mix(np.broadcast_to(c(d),(N,N,3)),c(l),t);save(o,name)
wood('#2a1510','#5c3322',41,'wood_dark');wood('#8a5a34','#c99a66',51,'wood_light')
# 壁：左官の細かい凹凸 / 石張り / 外壁タイル
w=np.broadcast_to(c('#d9c8b2'),(N,N,3))*(1+fn(N,1.6,61)*.022+fn(N,3,62)*.02)[...,None];save(w,'wall')
st=marble(c('#b9a48c'),c('#6e5540'),71,.7);u,v=X,Y;row=(Y//128).astype(int);xo=X+(row%2)*256;e=np.minimum(np.minimum(xo%512,511-xo%512),np.minimum(Y%128,127-Y%128));rr=np.random.default_rng(5).normal(size=(8,3))*.05;st=st*(1+rr[row,((xo//512)%2).astype(int)])[...,None];save(mix(st,c('#4a3a2c'),np.clip(2.2-e,0,1)*.9),'stone')
f=np.broadcast_to(c('#3b3431'),(N,N,3))*(1+fn(N,1.2,81)*.05)[...,None];rw=(Y//64).astype(int);xo=X+(rw%2)*64;e=np.minimum(np.minimum(xo%128,127-xo%128),np.minimum(Y%64,63-Y%64));q=np.random.default_rng(6).normal(size=(16,9))*.12;f=f*(1+q[rw,(xo//128).astype(int)%8])[...,None];save(mix(f,c('#171412'),np.clip(3-e,0,1)),'factile')
p=np.broadcast_to(c('#a59d92'),(N,N,3))*(1+fn(N,.9,91)*.07)[...,None];e=np.minimum(np.minimum(X%128,127-X%128),np.minimum(Y%128,127-Y%128));q=np.random.default_rng(7).normal(size=(8,8))*.06;p=p*(1+q[(Y//128).astype(int),(X//128).astype(int)])[...,None];save(mix(p,c('#5a544c'),np.clip(3-e,0,1)),'pave')
a=np.broadcast_to(c('#3c3c40'),(N,N,3))*(1+fn(N,.5,95)*.16+fn(N,2.6,96)*.05)[...,None];save(a,'asphalt')
# 葉
g=np.zeros((256,256,3));yy,xx=np.mgrid[0:256,0:256]/255.;g[:]=mix(np.broadcast_to(c('#1f5a2a'),(256,256,3)),c('#4d9a45'),.45+.4*np.sin(xx*9)*.3+yy*.3);g=mix(g,c('#a8cf80'),np.exp(-np.abs(xx-.5)*60)*.8+np.exp(-np.abs(((yy*9+np.abs(xx-.5)*5)%1)-.5)*22)*.22);save(g,'leaf')
