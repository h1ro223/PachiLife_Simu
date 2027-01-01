"""BGM3曲と店内のざわめきを作る。使い方: python3 tools/src/snd.py [title|home|job|hall]（numpy と ffmpeg が必要）
出力: assets/snd/*.mp3。全部がつなぎ目なしのくり返しで、前後に0.25秒ずつ、のりしろが付く（script.js の SND.loop と同じ値）"""
import numpy as np,subprocess,sys,os
R=os.path.dirname(os.path.abspath(__file__))+'/../../';SR=44100;PAD=.25
rng=np.random.default_rng(7);tau=2*np.pi
hz=lambda m:440*2**((m-69)/12)
def mid(n):
    b={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}[n[0]];return b+n.count('#')-n[1:].count('b')+12*(int(n[-1])+1)
def T(d):return np.arange(int(d*SR))/SR
def env(t,d,a=.005,r=.06):return np.clip(t/a,0,1)*np.clip((d-t)/r,0,1)
class Mix:
    def __init__(s,sec):s.n=int(round(sec*SR));s.d=np.zeros((2,s.n));s.w=np.zeros((2,s.n))
    def add(s,t,x,v=1,pan=0,wet=.15):
        """端からはみ出した音は頭へ回す（くり返しのつなぎ目をなくす）"""
        i=(int(round(t*SR))+np.arange(len(x)))%s.n;g=np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])*v*1.2
        for c in(0,1):np.add.at(s.d[c],i,x*g[c]);np.add.at(s.w[c],i,x*g[c]*wet)
    def out(s,rt=1.1,lo=180,hi=6500,rev=1):
        L=min(s.n,int(rt*1.6*SR));t=np.arange(L)/SR;o=s.d.copy();f=np.fft.rfftfreq(s.n,1/SR)
        bp=1/(1+(lo/np.maximum(f,1))**4)**.5/(1+(f/hi)**2)**.5
        for c in(0,1):
            h=np.zeros(s.n);h[:L]=rng.standard_normal(L)*np.exp(-6.9*t/rt)*np.clip(t/.012,0,1);h/=np.sqrt((h**2).sum())
            o[c]+=np.fft.irfft(np.fft.rfft(s.w[c])*np.fft.rfft(h)*bp,s.n)*rev
        return o
def filt(x,lo=0,hi=1e9,o=2):
    f=np.fft.rfftfreq(len(x),1/SR);return np.fft.irfft(np.fft.rfft(x)/(1+(f/hi)**(2*o))**.5/(1+(lo/np.maximum(f,.1))**(2*o))**.5,len(x))
def save(n,o,rms,kbps,eq=((120,-3),(1800,3),(5000,8))):
    f=np.fft.rfftfreq(o.shape[1],1/SR);lf=np.log2(np.maximum(f,20));g=np.interp(lf,[np.log2(q[0]) for q in eq],[q[1] for q in eq]);o=np.fft.irfft(np.fft.rfft(o)*10**(g/20),o.shape[1])   # 音の明るさを整える
    o=o-o.mean(1,keepdims=True);o=o/np.sqrt((o**2).mean())*rms;o=np.tanh(o*1.05)/1.05;p=int(PAD*SR);o=np.concatenate([o[:,-p:],o,o[:,:p]],1)
    f=R+f'assets/snd/{n}.mp3';subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-b:a',f'{kbps}k','-map_metadata','-1',f],input=o.T.astype('<f4').tobytes(),check=True)
    print(n,'長さ',(o.shape[1]-2*p)/SR,'秒  最大',round(abs(o).max(),2),os.path.getsize(f)//1024,'KB')
# ---------------------------------------------------------------- 楽器
def ep(m,d,b=1.):      # エレピ
    f=hz(m);t=T(d+.25);e=np.exp(-t*(1.1+f/900));x=np.sin(tau*f*t+b*1.3*np.exp(-t*5)*np.sin(tau*f*t))+.13*np.exp(-t*22)*np.sin(tau*f*14*t*(f<700))+.25*np.sin(tau*f*2*t)*np.exp(-t*4);return x*e*env(t,d+.25,.003,.22)*(1+.10*np.sin(tau*4.6*t))
def harm(m,d,amp,a=.005,r=.06,vib=0,vr=5.4):
    f=hz(m);t=T(d+r);ph=tau*f*t+(vib*np.sin(tau*vr*t)*np.clip((t-.18)/.25,0,1) if vib else 0);x=np.zeros_like(t)
    for k in range(1,40):
        if k*f>11000:break
        x+=amp(k,t,f)*np.sin(k*ph+k*k*.7)
    return x*env(t,d+r,a,r)
bass=lambda m,d:harm(m,d,lambda k,t,f:k**-1.1/(1+(k*f/(260+1100*np.exp(-t*11)))**2)*np.exp(-t*1.3),.004,.05)
ubass=lambda m,d:harm(m,d,lambda k,t,f:[0,1,.45,.16,.07][k]*np.exp(-t*(1.2+k*.9)) if k<5 else 0*t,.008,.08)
brass=lambda m,d:harm(m,d,lambda k,t,f:k**-.75/(1+(k*f/(700+2300*np.clip(t/.05,0,1)*np.exp(-t*1.6)))**3),.018,.07,.10)
lead=lambda m,d:harm(m,d,lambda k,t,f:k**-1.25*(1 if k%2 else .55)/(1+(k*f/3400)**3),.014,.10,.22,5.2)
pad=lambda m,d:sum(harm(m+q,d,lambda k,t,f:k**-1.1/(1+(k*f/1300)**2),.28,.5) for q in(-.07,.07))*.5
gtr=lambda m,d:harm(m,d,lambda k,t,f:abs(np.sin(k*np.pi*.21))*k**-1.05*np.exp(-t*(1.6+k*.85)),.002,.09)
mute=lambda m,d:harm(m,d,lambda k,t,f:abs(np.sin(k*np.pi*.13))*k**-.5*np.exp(-t*(20+k*2)),.001,.03)
def vibes(m,d):f=hz(m);t=T(max(d,.9)+.5);return(np.sin(tau*f*t)*np.exp(-t*2.1)+.22*np.sin(tau*f*4*t)*np.exp(-t*7)+.05*np.sin(tau*f*9.9*t)*np.exp(-t*25))*(1+.16*np.sin(tau*5*t))*env(t,t[-1],.002,.3)
def xylo(m,d):f=hz(m);t=T(.5);return(np.sin(tau*f*t)*np.exp(-t*12)+.38*np.sin(tau*f*3*t)*np.exp(-t*24)+.12*np.sin(tau*f*9.2*t)*np.exp(-t*60))*env(t,.5,.001,.1)
def whis(m,d):
    f=hz(m);t=T(d+.05);ph=tau*f*(t-.05*.045*np.exp(-t/.045))+.35*np.sin(tau*5.8*t)*np.clip((t-.12)/.2,0,1);n=filt(rng.standard_normal(len(t)),f*.9,f*1.15,3);return(np.sin(ph)+.06*np.sin(2*ph)+.16*n/(n.std()+1e-9)*.5)*env(t,d+.05,.03,.06)
def nz(d,lo,hi,k):t=T(d);x=filt(rng.standard_normal(len(t)),lo,hi);return x/abs(x).max()*np.exp(-t*k)*env(t,d,.0008,.01)
def kick(p=1):t=T(.32);return np.sin(tau*(48*t+ (95/32)*(1-np.exp(-t*32))))*np.exp(-t*11*p)*env(t,.32,.001,.05)+.12*np.pad(nz(.02,1500,6000,250),(0,len(t)-int(.02*SR)))
def snare():t=T(.24);return .55*np.sin(tau*(185*t+2*(1-np.exp(-t*40))))*np.exp(-t*24)+.75*nz(.24,1200,9500,19)
def rim():t=T(.06);return(np.sin(tau*1720*t)+.6*np.sin(tau*820*t))*np.exp(-t*85)*env(t,.06,.0005,.01)
hat=lambda o=0:nz(.28 if o else .055,7200,15000,11 if o else 70)
shk=lambda:np.convolve(nz(.07,5200,12000,40),np.hanning(700)/350,'same')
clap=lambda:sum(np.pad(nz(.16,900,5200,34 if i==2 else 130),(int(i*.011*SR),int((2-i)*.011*SR))) for i in range(3))*.6
def seq(s):
    o=[];t=0
    for w in s.split(','):
        n,l=w.split();l=float(l)
        if n!='-':o.append((t,mid(n),l))
        t+=l
    return o,t
def tune(m,s,ins,bt,t0=0,sw=0,**k):
    o,L=seq(s)
    for t,n,l in o:
        if sw and abs(t%1-.5)<.01:t+=sw
        m.add((t0+t)*bt+rng.uniform(-.004,.004),ins(n,l*bt*.94),pan=k.get('pan',0),v=k.get('v',.2)*rng.uniform(.9,1.05),wet=k.get('wet',.25))
    return L
CH=dict(maj7=(0,4,7,11),m7=(0,3,7,10),d7=(0,4,7,10),maj=(0,4,7,12),m6=(0,3,7,9),n9=(0,4,10,14),m9=(0,3,10,14),b9=(0,4,10,13),M9=(0,4,11,14))
def voic(root,q,lo=55):
    """左手の和音：前の和音と近い高さに集める"""
    return sorted(((root+i-lo)%12)+lo for i in CH[q])
# ---------------------------------------------------------------- タイトル：夜の街のシティポップ風
def title():
    bt=60/108;m=Mix(64*bt)
    A=[('F2','M9'),('E2','b9'),('A2','m9'),None]
    prog=[[('F2','M9')],[('E2','b9')],[('A2','m9')],[('G2','m9'),('C2','n9')]]*2+[[('D2','m9')],[('G2','n9')],[('C2','M9')],[('A2','m9')],[('D2','m9')],[('E2','b9')],[('A2','m9')],[('E2','b9')]]
    for b,cs in enumerate(prog):
        L=4/len(cs)
        for j,(r,q) in enumerate(cs):
            r=mid(r);t0=b*4+j*L;v=voic(r,q);r0=r if r>=40 else r+12 if r<36 else r
            for n in v:m.add(t0*bt,pad(n,L*bt*.96),.030,(n%5-2)*.3,.5)
            for p,l in((0,.9),(1.5,.35),(2.5,.9),(3.5,.3)):
                if p<L:
                    for k,n in enumerate(v):m.add((t0+p)*bt+k*.005,ep(n,l*bt),.062,-.28+.1*k,.3)
            for p,n,l in((0,0,.7),(.75,0,.2),(1.5,12,.3),(2,7,.45),(2.5,10 if q!='M9' else 11,.25),(3,12,.4),(3.5,7,.2),(3.75,0,.2)):
                if p<L:m.add((t0+p)*bt,bass(r0+n,l*bt),.30,0,.02)
            for p in(.5,.75,1.25,1.75,2.25,2.75,3,3.25,3.75):
                if p<L:
                    for n in v[1:3]:m.add((t0+p)*bt,mute(n+12,.1),.055 if p%1 else .035,.5,.2)
        for p in(0,2.25,2.5) if b%2 else(0,2,2.75):m.add((b*4+p)*bt,kick(),.52,0,.02)
        for p in(1,3):m.add((b*4+p)*bt,snare(),.26,.05,.25);m.add((b*4+p)*bt,clap(),.10,-.1,.3)
        for i in range(16):m.add((b*4+i/4)*bt,hat(i%8==6),(.085 if i%4==2 else .055 if i%2==0 else .03)*(1 if i%8!=6 else .8),.3,.05)
    for i in(0,8):m.add(i*4*bt,nz(1.6,3500,14000,2.6),.13,-.3,.5)
    for i,n in enumerate((.5,.5,.25,.25,.5)):m.add((62+[0,.5,1,1.25,1.5][i])*bt,snare(),.12+.03*i,(i-2)*.25,.25)
    a='- .5,A4 .5,C5 .5,E5 1,D5 .5,C5 1,B4 1.5,G#4 .5,B4 .5,D5 1.5,C5 .75,B4 .25,A4 1,- .5,E4 .5,A4 .5,C5 .5,D5 1,Bb4 1,C5 .5,E5 .5,G5 1,A5 1.5,G5 .5,E5 1,C5 1,D5 .5,E5 .5,D5 .5,B4 1,G#4 .5,B4 1,A4 2.5,- .5,E5 .5,D5 .5,Bb4 1,A4 .5,G4 .5,E4 1,G4 1'
    b='F5 1.5,E5 .5,D5 1,A4 1,B4 .5,D5 .5,F5 1,E5 .5,D5 1.5,E5 1.5,D5 .5,B4 1,G4 1,A4 .5,C5 .5,E5 2,- 1,F5 1,A5 1,G5 .5,F5 .5,E5 1,D5 1,B4 .5,D5 .5,G#5 1,B5 1,A5 2,E5 1,C5 1,B4 1,D5 1,G#4 1,B4 1'
    assert tune(m,a,lead,bt,0,v=.15,wet=.45)==32 and tune(m,b,lead,bt,32,v=.15,wet=.45)==32;tune(m,b,vibes,bt,32,v=.07,pan=.3,wet=.5)
    for t,ns in((15,('C5','E5','Bb4')),(15.5,('D5','G5','Bb4')),(31,('C5','E5','Bb4')),(47,('C5','E5','G5')),(47.5,('C5','E5','G5')),(63,('B4','D5','G#5')),(63.5,('B4','D5','G#5'))):
        for k,n in enumerate(ns):m.add(t*bt,brass(mid(n),.28*bt if t%1==0 else .4*bt),.075,-.4+.4*k,.35)
    save('title',m.out(1.6),.135,112)
# ---------------------------------------------------------------- ホーム：のんびりしたボサノバ
def home():
    bt=60/88;m=Mix(64*bt)
    P=[('G2','maj7'),('E2','m7'),('A2','m7'),('D2','d7'),('B2','m7'),('E2','b9'),('A2','m7'),('D2','n9'),('C2','maj7'),('C2','m6'),('B2','m7'),('E2','b9'),('A2','m9'),('D2','n9'),('G2','M9'),('D2','n9')]
    for b,(r,q) in enumerate(P):
        r=mid(r);r=r+12 if r<38 else r;v=voic(r,q,54);t0=b*4
        for p,n,l in((0,0,1.4),(1.5,7 if r<45 else -5,.45),(2,7 if r<45 else -5,1.4),(3.5,0,.4)):m.add((t0+p)*bt,ubass(r+n,l*bt),.34,0,.05)
        for p,l in((0,.45),(1,.4),(1.5,.9),(2.5,.4),(3.5,.45)) if b%2==0 else((.5,.45),(1,.4),(2,.9),(3,.5)):
            for k,n in enumerate(v):m.add((t0+p)*bt+k*.009,gtr(n,l*bt),.105,-.35,.25)
        for n in v:m.add(t0*bt,pad(n,4*bt*.97),.017,(n%5-2)*.35,.6)
        for i in range(8):m.add((t0+i/2)*bt+(.02 if i%2 else 0),shk(),.10 if i%2==0 else .065,.45,.15)
        for p in(0,1.5,3) if b%2==0 else(1,2.5):m.add((t0+p)*bt,rim(),.075,.25,.35)
        for p in(0,2):m.add((t0+p)*bt,kick(1.3),.17,0,.02)
    a='B4 1.5,D5 .5,F#5 2,E5 1,D5 .5,B4 .5,G4 2,C5 1.5,E5 .5,G5 2,F#5 1,E5 .5,C5 .5,A4 2,D5 1.5,F#5 .5,A5 1.5,F#5 .5,G#5 1,F#5 .5,E5 .5,D5 2,C5 1,D5 .5,E5 .5,G5 1,E5 1,D5 3,- 1'
    b='E5 2,G5 1,B5 1,A5 1.5,G5 .5,Eb5 2,D5 1.5,F#5 .5,A5 1,F#5 1,G#5 1.5,E5 .5,D5 2,C5 .5,D5 .5,E5 1,G5 1,A5 1,F#5 1.5,E5 .5,C5 1,A4 1,B4 3,- 1,- 4'
    assert tune(m,a,vibes,bt,0,v=.20,wet=.4,pan=.1)==32 and tune(m,b,vibes,bt,32,v=.17,wet=.4,pan=.1)==32
    c='- 3,B5 .5,A5 .5,- 3,G5 .5,A5 .5,- 3,B5 .5,A5 .5,- 8,- 3,D5 .5,E5 .5,- 3,F#5 .5,E5 .5,- 3,A5 .5,F#5 .5';tune(m,c,ep,bt,0,v=.06,pan=-.1,wet=.5)
    tune(m,'D5 .5,F#5 .5,A5 1,C5 .5,A4 .5,F#4 1',ep,bt,60,v=.10,pan=-.1,wet=.5)
    save('home',m.out(1.5),.12,112)
# ---------------------------------------------------------------- バイト：にぎやかな商店街の曲
def job():
    bt=60/138;m=Mix(96*bt);A=[('C3','maj'),('F2','maj'),('G2','d7'),('C3','maj')]*2;B=[('A2','m7'),('E2','m7'),('F2','maj'),('C3','maj'),('D3','m7'),('G2','d7'),('C3','maj'),('G2','d7')]
    for b,(r,q) in enumerate(A+B+A):
        r=mid(r);v=voic(r,q,57);t0=b*4;B2=8<=b<16
        for p,n in((0,0),(2,-5 if r>43 else 7)):m.add((t0+p)*bt,bass(r-12+n if r-12+n>=33 else r+n,.55*bt),.36,0,.03)
        for p in(1,3):
            for n in v:m.add((t0+p)*bt,gtr(n,.35*bt),.10,-.4,.15);m.add((t0+p)*bt,harm(n,.18*bt,lambda k,t,f:k**-1.2*(k<9),.01,.03),.035,.4,.2)
        if B2:
            for k in range(8):m.add((t0+k/2)*bt,gtr(v[[0,2,1,2,3,2,1,2][k]]+12,.4*bt),.07,.35,.25)
        for p in(0,2):m.add((t0+p)*bt,kick(1.2),.42,0,.02)
        for p in(1,3):m.add((t0+p)*bt,snare(),.15,.05,.15)
        if b%4==3:
            for k in range(4):m.add((t0+3+k/4)*bt,snare(),.07+.02*k,.05,.15)
        for i in range(8):m.add((t0+i/2)*bt,hat(),.05 if i%2==0 else .075,.3,.05)
        for p in(.5,1.5,2.5,3.5) if B2 else():m.add((t0+p)*bt,nz(.09,6000,13000,30),.07,-.3,.2)
    a='G5 .5,E5 .5,G5 .5,E5 .5,C5 1,- 1,A5 .5,F5 .5,A5 .5,F5 .5,C5 1,- 1,B4 .5,D5 .5,F5 .5,A5 .5,G5 1,F5 1,E5 1,G5 .5,E5 .5,C5 1,- 1,G5 .5,E5 .5,G5 .5,E5 .5,C6 1,- 1,A5 .5,C6 .5,A5 .5,F5 .5,A5 1,- 1,G5 .5,F5 .5,D5 .5,B4 .5,D5 1,G5 1,C5 1,E5 .5,G5 .5,C6 1,- 1'
    b='A5 1,E5 1,C5 1,E5 1,G5 1,E5 1,B4 1,E5 1,F5 1,A5 .5,F5 .5,C5 1,F5 1,E5 2,- 1,C5 .5,D5 .5,F5 .5,E5 .5,D5 .5,E5 .5,F5 1,A5 1,B5 1,A5 .5,G5 .5,F5 1,D5 1,E5 .5,F5 .5,G5 1,C6 1,G5 1,G5 .5,A5 .5,B5 .5,A5 .5,G5 1,- 1'
    assert tune(m,a,xylo,bt,0,v=.26,wet=.2,pan=.1)==32 and tune(m,b,whis,bt,32,v=.115,wet=.35)==32;tune(m,a,xylo,bt,64,v=.22,wet=.2,pan=.2);tune(m,a,whis,bt,64,v=.085,wet=.35,pan=-.1)
    for t,n in((6,'A5'),(6.5,'C6'),(14,'E5'),(14.5,'G5'),(18,'E6'),(18.5,'D6')):
        for o in(0,64):m.add((t+o)*bt+bt,xylo(mid(n),.3),.10,-.4,.3)
    save('job',m.out(.9),.125,112)
# ---------------------------------------------------------------- 店内のざわめき
def dec(p):
    x=np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',R+p,'-f','f32le','-ac','1','-ar',str(SR),'-'],capture_output=True,check=True).stdout,'<f4').astype(float);return x/(abs(x).max()+1e-9)
def hall():
    S=26;m=Mix(S);N=m.n
    # 1) パチンコ玉：鉄の玉が釘・ガラス・玉どうしに当たる音。台ごとに打ち出しの波がある
    def ker(modes,dc,ck):
        t=T(.05);x=sum(a*np.sin(tau*f*t+p)*np.exp(-t/(dc*(4000/f)**.7)) for f,a,p in modes);return x+ck*np.pad(nz(.003,2500,14000,1500),(0,len(t)-int(.003*SR)))
    pins=[ker([(rng.uniform(2600,4200),.5,0),(rng.uniform(4200,6500),1,1),(rng.uniform(6500,9800),.7,2),(rng.uniform(9800,13000),.3,3)],rng.uniform(.0025,.006),.5) for _ in range(14)]
    tray=[ker([(rng.uniform(900,1500),.5,0),(rng.uniform(1700,2900),1,1),(rng.uniform(3200,5200),.9,2),(rng.uniform(6000,8500),.4,3)],rng.uniform(.004,.009),.6) for _ in range(8)]
    lay=lambda ts,K,am,cut,pan,v,w:None
    def hits(ts,K,sig,cut,pan,v,w):
        z=np.zeros((len(K),N));np.add.at(z,(rng.integers(0,len(K),len(ts)),(np.asarray(ts)*SR).astype(int)%N),rng.lognormal(0,sig,len(ts)))
        x=sum(np.fft.irfft(np.fft.rfft(z[i])*np.fft.rfft(K[i],N),N) for i in range(len(K)));m.add(0,filt(x,0,cut,1),v,pan,w)
    for q in range(12):
        d=rng.uniform(.25,1);ts=[];on=rng.uniform(0,S);off=rng.uniform(2,6)
        for s in np.arange(0,S,.6):
            if (s-on)%S<off:continue
            s+=rng.normal(0,.03);n=rng.poisson(15);ts+=list(s+.25+rng.gamma(2.2,.42,n))
        hits(ts,pins,.9,3200+7000*d,rng.uniform(-.9,.9),.050*(.35+d),1.0-.55*d)
    # 2) 当たりの払い出し：下皿に玉が流れ込むジャラジャラ
    for s,L,v,p in((1.6,3.4,.9,-.6),(6.2,2.2,.5,.5),(9.4,4.6,.8,.75),(14.8,2.0,.5,-.2),(17.7,4.0,1,-.85),(22.6,2.6,.6,.3)):
        ts=[]
        for g in np.arange(0,L,.42):ts+=list(s+g+abs(rng.normal(0,.16,34)))
        hits(ts,tray,.7,7000,p,.060*v,.6)
    # 3) スロット：ゲームに入っている台の操作音を、遠くの台として。1ゲーム4.1秒
    D='machines/juggler/';se={}
    for t in('ImJ','GoJ','FunJ'):se[t]={k:dec(D+f'{t}/SE/{k}.mp3') for k in('Lever','Stop','MaxBet3','GetGrape8') if os.path.exists(R+D+f'{t}/SE/{k}.mp3')}
    for q in range(13):
        k=list(se)[q%3];s=se[k];d=rng.uniform(.15,.8);per=S/6;p=rng.uniform(-.95,.95);o=rng.uniform(0,per);F={n:filt(np.pad(x,(0,400)),150,1300+5200*d,1) for n,x in s.items()};v=.085*(.3+d)
        for g in range(6):
            t=o+g*per+rng.normal(0,.12)
            if rng.random()<.12:continue
            for n,dt in(('MaxBet3',0),('Lever',.35),('Stop',1.5+rng.uniform(0,.3)),('Stop',2.0+rng.uniform(0,.3)),('Stop',2.5+rng.uniform(0,.3))):
                if n in F:m.add(t+dt,F[n],v,p,.95-.5*d)
            if g%3==q%3 and 'GetGrape8' in F:m.add(t+2.9,F['GetGrape8'],v*.9,p,.95-.5*d)
            # リールの回る低いうなり
            tt=T(2.2);m.add(t+.45,(np.sin(tau*92*tt)+.5*np.sin(tau*184*tt+1)+.3*filt(rng.standard_normal(len(tt)),200,700))*env(tt,2.2,.12,.15),.007*(.3+d),p,.3)
    # 4) 台の電子音：パチンコの保留・予告・大当り中の曲が、あちこちで重なる
    sc=np.array([0,2,4,7,9]);
    for q in range(15):
        bpm=rng.uniform(128,176);st=60/bpm/[2,4,3][q%3];key=rng.integers(60,72);s=rng.uniform(0,S);n=int(rng.integers(8,34));d=rng.uniform(.1,.7);p=rng.uniform(-.95,.95);i=rng.integers(0,8);cut=900+3600*d;y=np.zeros(int((n*st+.6)*SR))
        for g in range(n):
            i=int(np.clip(i+rng.integers(-2,3),0,11))
            if rng.random()<.18:continue
            x=harm(key+12*(i//5)+sc[i%5],st*.8,(lambda k,t,f:(k%2)*k**-1.)if q%2 else(lambda k,t,f:k**-1.3*np.exp(-t*7)),.003,.08);a=int(g*st*SR);y[a:a+len(x)]+=x[:len(y)-a]
        m.add(s,filt(y,250,cut,1),.030*(.35+d),p,.95-.4*d)
    for s,p in((4.3,.7),(12.1,-.5),(20.4,.2)):     # 遠くで保留が変わる「キュイン」
        t=T(.5);m.add(s,np.sin(tau*(900*t+1500*t*t))*np.sin(tau*17*t)**2*env(t,.5,.01,.2),.022,p,1)
    # 5) 人の声：何を言っているか分からないくらいの話し声
    V=[(750,1200,2600),(300,2250,3000),(340,1300,2400),(480,1900,2600),(460,850,2600)]
    for q in range(13):
        fem=q%3==0;f0=rng.uniform(190,245) if fem else rng.uniform(100,150);d=rng.uniform(.1,.6);p=rng.uniform(-.9,.9);t=rng.uniform(0,S);end=t+S*.8
        while t<end:
            n=int(rng.integers(4,13));top=rng.uniform(1.05,1.3)
            for g in range(n):
                L=rng.uniform(.085,.17);f=f0*(top-(top-.86)*g/n)*rng.uniform(.96,1.05);F=V[rng.integers(0,5)];sf=1.16 if fem else 1;tt=T(L+.03);x=np.zeros_like(tt);gl=tau*f*(tt+rng.uniform(-.12,.12)*tt*tt)
                for k in range(1,int(3600/f)):h=k*f;x+=k**-.9*sum(a/(1+((h-F[j]*sf)/w)**2) for j,a,w in((0,1,90),(1,.6,120),(2,.3,170)))*np.sin(k*gl)
                x*=env(tt,L+.03,.02,.045)
                if rng.random()<.35:c=nz(.045,2500,6500,45)*.25;x[:len(c)]+=c[:len(x)]
                m.add(t,x,.034*(.35+d)*(1-.4*g/n),p,.9);t+=L*rng.uniform(.95,1.2)
            t+=rng.uniform(.4,2.6)
    # 6) 空調のごく低い音
    x=filt(rng.standard_normal(N),45,170,1);m.add(0,x/x.std(),.0045,-.4,0);x=filt(rng.standard_normal(N),45,170,1);m.add(0,x/x.std(),.0045,.4,0)
    save('hall',m.out(.95,220,5200,1.1),.10,112,((300,1),(1200,1),(3200,-3),(9000,-1)))
for n in sys.argv[1:] or['title','home','job','hall']:globals()[n]()
