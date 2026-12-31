import numpy as np, json, os, math, sys, bpy, bmesh
from mathutils.bvhtree import BVHTree
from mathutils import Vector
D='/home/claude/makehumancommunity/makehuman/makehuman/data/'
V=[];F=[];FG=[];g=None
for l in open(D+'3dobjs/base.obj'):
    if l[:2]=='v ':V.append([float(x) for x in l.split()[1:4]])
    elif l[:2]=='g ':g=l[2:].strip()
    elif l[:2]=='f ':F.append([int(x.split('/')[0])-1 for x in l.split()[1:]]);FG.append(g)
V0=np.array(V)*.1;FG=np.array(FG)
def tgt(p):
    o=np.zeros_like(V0)
    for l in open(D+'targets/'+p+'.target'):
        s=l.split()
        if len(s)==4 and s[0][0]!='#':o[int(s[0])]=[float(q)*.1 for q in s[1:]]
    return o
R=json.load(open(D+'rigs/default.mhskel'));B=R['bones'];J=R['joints'];W=json.load(open(D+'rigs/default_weights.mhw'))['weights']
order=[];
def vis(b):
    if b in order:return
    if B[b]['parent']:vis(B[b]['parent'])
    order.append(b)
for b in B:vis(b)
wm=np.zeros((len(V0),len(order)),'f4')
for b,l in W.items():
    for i,w in l:wm[i,order.index(b)]=w
wm/=np.maximum(wm.sum(1,keepdims=True),1e-6);dom=np.array(order)[wm.argmax(1)]
def body(sex,age,weight='average',extra=(),h=None):
    v=V0+tgt(f'macrodetails/asian-{sex}-{age}')+tgt(f'macrodetails/universal-{sex}-{age}-averagemuscle-{weight}weight')
    for p,k in extra:v=v+tgt(p)*k
    foot=v[FG_idx['body']][:,1].min();v=v-[0,foot,0]
    top=v[FG_idx['body']][:,1].max()
    if h:v=v*(h/top)
    return v
FG_idx={k:np.unique(np.concatenate([F[i] for i in np.where(FG==k)[0]])) for k in('body','helper-tights','helper-skirt','helper-hair','helper-l-eye','helper-r-eye')}
def J3(v,n):return v[J[n]].mean(0)
def rmin(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);c=np.cross(a,b);d=a@b
    if d<-.9999:return -np.eye(3)
    K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]);return np.eye(3)+K+K@K/(1+d)
def rx(a,ax):
    a=math.radians(a);ax=np.array(ax,float);ax/=np.linalg.norm(ax);K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]);return np.eye(3)+math.sin(a)*K+(1-math.cos(a))*K@K
def pose(v,spec,root=(0,0,0)):
    """spec: 骨名→ワールドの回転(3x3) か 向き(3,)。書いていない骨は親の回転を引きつぐ。関数なら(その時の付け根の位置)を受け取る"""
    G={};hd={b:J3(v,B[b]['head']) for b in order};tl={b:J3(v,B[b]['tail']) for b in order}
    for b in order:
        p=B[b]['parent'];Rp,Tp=G[p] if p else (np.eye(3),np.array(root,float));h=Rp@hd[b]+Tp;q=spec.get(b)
        if callable(q):q=q(h,Rp)
        if q is None:Rb=Rp
        else:
            q=np.array(q,float);Rb=q if q.shape==(3,3) else rmin(tl[b]-hd[b],q)
        G[b]=(Rb,h-Rb@hd[b])
    RR=np.stack([G[b][0] for b in order]);TT=np.stack([G[b][1] for b in order]);A=np.einsum('vb,bij->vij',wm,RR);t=wm@TT;return np.einsum('vij,vj->vi',A,v)+t,G,hd,tl
def ik(sh,tg,l1,l2,pole):
    d=tg-sh;L=min(np.linalg.norm(d),(l1+l2)*.985);d=d/np.linalg.norm(d);c=(l1*l1+L*L-l2*l2)/(2*l1*L);s=math.sqrt(max(0,1-c*c));p=np.array(pole,float);p=p-d*(p@d);p/=np.linalg.norm(p);e=d*c+p*s;el=sh+e*l1;f=sh+d*L-el;return e,f/np.linalg.norm(f)
def armspec(v,sp,side,tg,pole,handdir,roll=0):
    hd=lambda n:J3(v,n);s=side;l1=np.linalg.norm(hd(f'lowerarm01.{s}____head')-hd(f'upperarm01.{s}____head'));l2=np.linalg.norm(hd(f'wrist.{s}____head')-hd(f'lowerarm01.{s}____head'));st={}
    def up(h,Rp):
        e,f=ik(h,np.array(tg,float),l1,l2,pole);st['e'],st['f']=e,f;st['Ru']=rmin(hd(f'lowerarm01.{s}____head')-hd(f'upperarm01.{s}____head'),e);return st['Ru']
    def lo(h,Rp):
        a=st['Ru']@(hd(f'wrist.{s}____head')-hd(f'lowerarm01.{s}____head'));st['Rl']=rmin(a,st['f'])@st['Ru'];return st['Rl']
    def ha(h,Rp):
        a=st['Rl']@(hd(f'finger3-1.{s}____head')-hd(f'wrist.{s}____head'));return rx(roll,handdir)@rmin(a,np.array(handdir,float))@st['Rl']
    sp[f'upperarm01.{s}']=up;sp[f'lowerarm01.{s}']=lo;sp[f'wrist.{s}']=ha
def curl(v,sp,side,deg=28):
    w=J3(v,f'wrist.{side}____head');m=J3(v,f'finger3-1.{side}____head');i=J3(v,f'finger2-1.{side}____head');k=J3(v,f'finger5-1.{side}____head');ax=(k-i);ax/=np.linalg.norm(ax);dr=(m-w)
    pn=np.cross(dr,ax);sg=-1 if pn[1]>0 else 1      # 手のひら側（下向き）へ曲げる
    for f in range(2,6):
        for j,d in((1,deg*.8),(2,deg*1.2),(3,deg*.9)):sp[f'finger{f}-{j}.{side}']=(lambda a:(lambda h,Rp:Rp@rx(-sg*a if side else a,ax)))(d+f*2)
    for j in(1,2):sp[f'finger1-{j}.{side}']=(lambda h,Rp:Rp@rx(-sg*10,ax))
def grid_noise(p,f,s):
    q=p*f+s*17.3;return (np.sin(q[:,0]*1.7+np.sin(q[:,1]*2.1)*1.3)+np.sin(q[:,1]*2.3+q[:,2]*1.1+np.sin(q[:,0]*1.9)*1.7)+np.sin(q[:,2]*2.7+np.sin(q[:,1]*1.3+q[:,0])*1.9))/3
def normals(v,f):
    n=np.zeros_like(v)
    for q in f:
        a=np.cross(v[q[1]]-v[q[0]],v[q[-1]]-v[q[0]]);
        for i in q:n[i]+=a
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def lap(v,f,k,n):
    from collections import defaultdict
    nb=defaultdict(set)
    for q in f:
        for i in range(len(q)):nb[q[i]].add(q[(i+1)%len(q)]);nb[q[(i+1)%len(q)]].add(q[i])
    ks=list(nb);mx=max(len(nb[i]) for i in ks);M=np.array([(list(nb[i])*mx)[:mx] for i in ks]);v=v.copy();ks=np.array(ks)
    for _ in range(n):v[ks]=v[ks]*(1-k)+v[M].mean(1)*k
    return v
BF=[i for i in range(len(F)) if FG[i]=='body'];TF=[i for i in range(len(F)) if FG[i]=='helper-tights'];EF=[i for i in range(len(F)) if FG[i] in('helper-l-eye','helper-r-eye')];HF=[i for i in range(len(F)) if FG[i]=='helper-hair'];SF=[i for i in range(len(F)) if FG[i]=='helper-skirt']
isarm=np.array([any(k in d for k in('arm','shoulder','clavicle')) for d in dom]);ishand=np.array([any(k in d for k in('wrist','finger','metacarpal')) for d in dom]);isfoot=np.array([any(k in d for k in('foot','toe')) for d in dom]);isleg=np.array(['leg' in d for d in dom])
ishead=np.array([not(any(k in d for k in('arm','shoulder','clavicle','wrist','finger','metacarpal','foot','toe','leg','spine','pelvis','root','breast'))) for d in dom]);isface=ishead&~np.array(['neck' in d for d in dom])
def make(name,cfg,posefn,tri=6500,seed=1):
    """服つきの人を組み立てる → parts=[(部位, 頂点, 面)]"""
    v=cfg['v'];pv=posefn(v);rng=np.random.default_rng(seed);parts=[]
    # 体（頭・首・手）
    armlen=cfg.get('sleeve',1.)       # 袖の長さ 1=手首 .45=半袖
    keep=lambda i:True
    el=J3(v,'lowerarm01.L____head');wr=J3(v,'wrist.L____head');sh=J3(v,'upperarm01.L____head')
    ax=np.abs(v[:,0]);cut=(sh[0]+(wr[0]-sh[0])*armlen)-.012
    neckY=J3(v,'neck01____head')[1]
    skin=[F[i] for i in BF if all(ishead[k] or v[k,1]>neckY-.035 and ax[k]<.10 or (ax[k]>cut-.02 and (isarm[k] or ishand[k])) for k in F[i])]
    # 頭の細部は残し、耳の中・口の中などは後の間引きに任せる
    parts.append(['skin',pv,skin])
    eyes=[F[i] for i in EF];parts.append(['eye',pv,eyes])
    # 上着：タイツ用ヘルパーの上半身
    hipY=J3(v,'upperleg01.L____head')[1]+cfg.get('hem',-.055)
    J3n=J3(v,'neck01____head')[2]
    tn=normals(pv,[F[i] for i in TF])
    top=[F[i] for i in TF if all((v[k,1]>hipY-.02 or isarm[k] or ishand[k]) and ax[k]<cut+.015 and v[k,1]<neckY+.004+(.02 if v[k,2]<J3n else 0) and not (isleg[k] and v[k,1]<hipY-.02) for k in F[i])]
    ank=J3(v,'foot.L____head')[1]
    bot=[F[i] for i in TF if all(v[k,1]<hipY+.10 and v[k,1]>ank-.012 and not isarm[k] and not ishand[k] for k in F[i])]
    def cloth(fs,infl,wr_amp,sm,fr,sd):
        q=lap(pv,fs,.5,sm);n=normals(q,fs);w=grid_noise(q*[1,1.6,1],fr,sd);w2=grid_noise(q,fr*2.3,sd+3)
        amp=wr_amp*(w*np.abs(w)**.3+.45*w2)
        if sd==seed:   # 上着：袖口は細く、すそは少し広く
            tp=np.clip((cut-ax)/.09,0,1);tp=np.where(isarm|ishand,.25+.75*tp,1);nk=np.clip((neckY-.004-v[:,1])/.05,0,1);infl=(infl*tp+.004)*np.where(isarm|ishand,1,.25+.75*nk);amp=amp*np.where(isarm|ishand,1,nk);infl=infl+.012*np.clip((hipY+.12-v[:,1])/.12,0,1)*(~isarm&~ishand);amp=amp*(.4+.6*tp)
        else:tp=np.clip((hipY+.06-v[:,1])/.08,0,1);infl=infl*tp-.004*(1-tp);amp=amp*tp
        q=q+n*(infl+amp)[:,None];return lap(q,fs,.25,1)
    loose=cfg.get('loose',.016)
    parts.append(['top',cloth(top,loose,.0100,9,15,seed),top]);parts.append(['bottom',cloth(bot,.010+cfg.get('baggy',0),.0045,3,18,seed+7),bot])
    # 靴：足の面をふくらませる
    ft=[F[i] for i in TF if all(v[k,1]<ank+.03 and (isfoot[k] or isleg[k]) for k in F[i])] or [F[i] for i in BF if all(v[k,1]<ank+.03 for k in F[i])]
    q=lap(pv,ft,.5,6);parts.append(['shoe',q+normals(q,ft)*.017,ft])
    # 髪：頭皮の面を持ち上げる
    hy=J3(v,'head____head');ht=v[FG_idx['body']][:,1].max();ey=J3(v,'eye.L____head');z0=ey[2]
    hr=cfg.get('hair','short')
    if hr!='none':
        cen=np.array([0,ey[1]+.025,z0-.085]);d=v-cen;u=d/np.linalg.norm(d,axis=1,keepdims=True)
        # 生えぎわ：額は高く、横は耳の上、後ろはえり足
        fz=u[:,2];line=np.interp(fz,[-1,-.55,-.1,.25,.55,.9,1],[-.085,-.080,-.030,.012,.040,.064,.066] if hr=='short' else [-.10,-.10,-.06,-.02,.030,.058,.060]);sel=(v[:,1]-ey[1])>line
        ear=(np.abs(v[:,0])>.068)&(v[:,1]<ey[1]+.028)&(v[:,2]>z0-.125)
        hf=[F[i] for i in BF if all(isface[k] and sel[k] and not ear[k] for k in F[i])]
        q=lap(pv,hf,.5,4);n=normals(q,hf);used=np.unique(np.concatenate(hf));ln=v[:,1]-ey[1]-line;th=np.interp(ln,[0,.012,.05],[.002,.010,.019 if hr=='short' else .024])
        a=np.arctan2(u[:,0],u[:,2]);st=np.sin(a*34+np.sin(u[:,1]*9+seed)*2.2)*.0028+np.sin(a*61+u[:,1]*13)*.0018
        parts.append(['hair',q+n*(th+st*np.clip(ln*30,0,1))[:,None],hf])
        if hr=='long':
            hq=[F[i] for i in HF];lim=neckY-.10+cfg.get('hlen',0);hq=[f for f in hq if all(v[k,1]>lim and not(v[k,2]>z0-.045 and abs(v[k,0])<.075 and v[k,1]<ey[1]+.05) for k in f)]
            q2=pv.copy();parts.append(['hair',q2-normals(pv,hq)*.004*0,hq])
    if cfg.get('mask'):
        mf=[F[i] for i in BF if all(isface[k] and ey[1]-.105<v[k,1]<ey[1]-.022-abs(v[k,0])*.10 and v[k,2]>z0-.060 and abs(v[k,0])<.066 for k in F[i])]
        ins=set(k for f in mf for k in f);parts[0][2]=[f for f in skin if not all(k in ins for k in f)]
        q=lap(pv,mf,.6,14);parts.append(['mask',q+normals(q,mf)*.0125,mf])
    if cfg.get('cap'):
        cf=[F[i] for i in BF if all(isface[k] and v[k,1]>ey[1]+.045 for k in F[i])];q=lap(pv,cf,.5,12);parts.append(['cap',q+normals(q,cf)*.026,cf])
    return parts if tri is None else build(name,parts,tri,cfg,v,pv)
def build(name,parts,tri,cfg,v,pv):
    tot=0;OUT=[]
    share=dict(skin=.36,eye=.02,top=.29,bottom=.15,shoe=.05,hair=.12,mask=.02,cap=.04)
    for nm,q,fs in parts:
        us=np.unique(np.concatenate([np.array(f) for f in fs]));mp={k:i for i,k in enumerate(us)};me=bpy.data.meshes.new('p');me.from_pydata([tuple(x) for x in q[us]],[],[[mp[k] for k in f] for f in fs]);o=bpy.data.objects.new('p',me);bpy.context.scene.collection.objects.link(o)
        col=np.zeros((len(us),3));fc=face_col(nm,v,us,cfg)
        at=me.color_attributes.new('c','FLOAT_COLOR','POINT');at.data.foreach_set('color',np.concatenate([fc,np.ones((len(us),1))],1).astype('f').ravel())
        if nm in('mask','cap'):
            s=o.modifiers.new('s','SOLIDIFY');s.thickness=.002
        if nm in('top','hair') :
            s=o.modifiers.new('s','SOLIDIFY');s.thickness=.004;s.offset=-1;s.use_rim_only=True
        me.calc_loop_triangles();T=sum(len(p.vertices)-2 for p in me.polygons);want=T if cfg.get('fine') and nm in('skin','eye') else share[nm]*tri
        d=o.modifiers.new('d','DECIMATE');d.ratio=min(1,want/T);dg=bpy.context.evaluated_depsgraph_get();ev=o.evaluated_get(dg);m2=ev.to_mesh();m2.calc_loop_triangles()
        P=np.array([x.co[:] for x in m2.vertices]);tr=np.array([t.vertices[:] for t in m2.loop_triangles]);N=np.array([x.normal[:] for x in m2.vertices]);a=m2.color_attributes.get('c');C=np.array([a.data[i].color[:3] for i in range(len(P))]) if a and len(a.data)==len(P) else np.repeat(fc[:1],len(P),0)
        OUT.append((nm,P,N,tr,C));ev.to_mesh_clear();bpy.data.objects.remove(o)
    return OUT
PID=dict(skin=0,eye=0,top=1,bottom=2,shoe=3,hair=4,mask=5,cap=6)
def face_col(nm,v,us,cfg):
    n=len(us);p=v[us]
    if nm=='eye':
        ey=J3(v,'eye.L____head');r=np.hypot(np.abs(p[:,0])-ey[0],p[:,1]-ey[1]);c=np.where(r[:,None]<.0062,[.03,.018,.012],[.72,.70,.68]);return c
    if nm!='skin':return np.ones((n,3))
    s=np.array(cfg.get('skin',(.80,.58,.44)))**1.0;c=np.tile(s,(n,1));ey=J3(v,'eye.L____head');d=p-[0,ey[1],ey[2]];ax=np.abs(d[:,0])
    def blob(cx,cy,sx,sy,col,k):
        nonlocal c
        w=k*np.exp(-(((ax-cx)/sx)**2+((d[:,1]-cy)/sy)**2))*(d[:,2]>-.03);c=c*(1-w[:,None])+np.array(col)*w[:,None]
    blob(.0,-.070,.021,.0062,(.60,.25,.22) if cfg.get('sex')!='female' else (.72,.16,.17),.8);blob(ey[0]+.002,.019,.018,.0045,(.16,.11,.09),.80);blob(ey[0]+.008,.020,.010,.004,(.16,.11,.09),.45);blob(.045,-.040,.022,.018,(.86,.44,.36),.22);blob(ey[0],-.001,.019,.0075,(.40,.24,.19),.38)
    if cfg.get('beard'):blob(0,-.09,.05,.03,(.42,.33,.29),.35)
    return c
def ao(parts,rays=40,dist=.35,floor=None):
    vs=[];ts=[];o=0
    for nm,P,N,tr,C in parts:vs+=[tuple(x) for x in P];ts+=[tuple(int(i)+o for i in t) for t in tr];o+=len(P)
    bv=BVHTree.FromPolygons(vs,ts);r=np.random.default_rng(0);R=r.normal(size=(rays,3));R/=np.linalg.norm(R,axis=1,keepdims=True);A=[]
    for nm,P,N,tr,C in parts:
        a=np.zeros(len(P))
        for i,(p,n) in enumerate(zip(P,N)):
            h=0;w=0
            for d in R:
                k=d@n
                if k<0:d=-d;k=-k
                w+=k;q=bv.ray_cast(Vector(p+n*.004),Vector(d),dist)
                if q[0] is not None:h+=k*(1-q[3]/dist)**.5
            a[i]=1-h/w
        A.append(a)
    return A
def pack(parts,A):
    P=np.concatenate([x[1] for x in parts]);N=np.concatenate([x[2] for x in parts]);C=np.concatenate([x[4] for x in parts]);I=[];o=0;pid=[]
    for nm,p,n,t,c in parts:I.append(t+o);o+=len(p);pid.append(np.full(len(p),PID[nm]))
    return P,N,C,np.concatenate(A),np.concatenate(pid),np.concatenate(I)
def sit(v,seat=.53,hands=((.13,.975,.46),(-.05,.965,.47)),lean=4,spread=.16,look=8,turn=0):
    hip=J3(v,'upperleg01.L____head');root=(0,seat+.085-hip[1],-hip[2]);sp={}
    kn=np.linalg.norm(J3(v,'lowerleg01.L____head')-hip)
    for s,q in(('L',1),('R',-1)):
        sp[f'upperleg01.{s}']=(q*spread,-.12,1);sp[f'lowerleg01.{s}']=(q*.02,-1,-.10+.10*(q>0));sp[f'foot.{s}']=rx(4,(1,0,0))
    [curl(v,sp,s) for s in 'LR'];sp['spine05']=rx(-3+lean,(1,0,0));sp['spine03']=rx(lean+3,(1,0,0));sp['spine01']=rx(lean+5,(1,0,0));sp['neck01']=rx(lean+10,(1,0,0));sp['head']=rx(turn,(0,1,0))@rx(look,(1,0,0))
    for (x,y,z),s,q in((hands[0],'L',1),(hands[1],'R',-1)):armspec(v,sp,s,(x,y,z),(q*.75,-1,-.35),(-.12*q,.02,1),0)
    p,G,hd,tl=pose(v,sp,root);return p
def walk(v,ph,amp=1):
    sp={};a=math.sin(ph)
    for s,q in(('L',0),('R',math.pi)):
        t=ph+q;th=math.sin(t)*24*amp;k=max(0,math.sin(t+1.15))**1.4*52*amp+5;sg=1 if s=='L' else -1
        sp[f'upperleg01.{s}']=rx(-th-2,(1,0,0));sp[f'lowerleg01.{s}']=rx(-th+k,(1,0,0));sp[f'foot.{s}']=rx(-th*.35+k*.55,(1,0,0))
        u=-math.sin(t)*20*amp;sp[f'upperarm01.{s}']=(sg*.18,-1,math.sin(math.radians(u)));sp[f'lowerarm01.{s}']=(sg*.05,-1,math.sin(math.radians(u+18)));
    [curl(v,sp,s,22) for s in 'LR'];sp['spine01']=rx(a*5,(0,1,0))@rx(3,(1,0,0));sp['head']=rx(0,(0,1,0));y=-abs(math.sin(ph))*.022*amp
    p,G,hd,tl=pose(v,sp,(0,y+.004,0));fs=p[FG_idx['body']][:,1].min();p[:,1]-=fs-.008;return p
def stand(v,hands=None):
    sp={}
    for s,q in(('L',1),('R',-1)):
        if hands:armspec(v,sp,s,hands[0 if q>0 else 1],(q*.7,-1,-.6),(-q*.5,-.2,.8))
        else:sp[f'upperarm01.{s}']=(q*.16,-1,.02);sp[f'lowerarm01.{s}']=(q*.03,-1,.14)
    [curl(v,sp,s,18) for s in 'LR'];sp['neck01']=rx(4,(1,0,0));sp['head']=rx(2,(1,0,0));p,*_=pose(v,sp);p[:,1]-=p[FG_idx['body']][:,1].min()-.008;return p
