from kit import *
P=.66; H=2.95
hall=Geo(); ext=Geo(); lit=Geo(); glass=Geo(); lamps=[]   # lamps: 焼き込み用の照明
L=dict(machines=[],colliders=[],spots=[],H=H,P=P)
def col(x0,z0,x1,z1,h=2): L['colliders'].append([round(min(x0,x1),3),round(min(z0,z1),3),round(max(x0,x1),3),round(max(z0,z1),3),h])
X0,X1,Z0,Z1=-7.6,8.4,-7.2,7.6
ISL=3.96                      # 島の半分の長さ
# ------------------------------------------------------------ 台の列
ROWS=[ # 面のx, 向き, 並び（端から順に zが大きい方→小さい方）
 dict(x=-6.9,d=1,seq=['ryu4']*6+['wall']*2+['ryu1']*4,no=101,back=.7),
 dict(x=-4.3,d=-1,seq=['aime']*9,no=201,back=.55),
 dict(x=-3.2,d=1,seq=['aime']*9,no=210,back=.55),
 dict(x=-.6,d=-1,seq=['funky2']*12,no=221,back=.55),
 dict(x=.5,d=1,seq=['gogo']*7+['wall']*2+['god']*3,no=241,back=.55)]
YB=.64; MH=.81               # 台の下端・高さ
def row(r):
    n=len(r['seq']);no=r['no'];g=Geo();zc=ISL-P*n/2
    ln=P*n; bk=r['back']
    M=T(r['x'],0,zc,math.pi/2*r['d'])
    # 腰（巾木つき）・棚板・上部
    g.box('kick',(0,.05,-.30),(ln,.1,.46),skip='yzxX'); 
    g.box('wood_dark',(0,.335,-.16),(ln,.47,.32),.006,skip='yzxX')
    g.box('gold',(0,.5735,.004),(ln,.012,.012),skip='xXz')
    g.box('ledge',(0,.605,.03),(ln,.045,.42),.012,skip='zxX')
    # 上の幕板：データランプの台、天板
    g.box('black_gloss',(0,1.515,-.17),(ln,.11,.36),.008,skip='zxX')
    g.box('panel_up',(0,1.745,-.21),(ln,.35,.34),.004,skip='zxX')
    g.box('wood_dark',(0,1.955,-.13),(ln,.07,.46),.01,skip='zxX')
    g.box('trim_dark',(0,1.462,-.005),(ln,.03,.02),.004,skip='zxX')
    for i,k in enumerate(r['seq']):
        # 列は z の大きい方から番号順。向き d で左右が変わる
        zi=ISL-P*(i+.5); lx=(zc-zi)*r['d']
        if k=='wall':
            g.box('wood_slat',(lx,YB+MH/2+.005,-.02),(P,MH+.02,.05),.004,skip='zxX')
            continue
        g.box('black_matte',(lx,YB+MH/2+.005,-.36),(P,MH+.03,.02),skip='zyYxX')
        # サンド（台間の貸出機）
        for sx in ([-.27] if k[:3]=='ryu' else [-.285]):
            w=.115 if k[:3]=='ryu' else .135
            g.box('black_gloss',(lx+sx-.0,YB+MH/2+.002,-.12),(w-.012,MH+.004,.28),.006,skip='zy')
            lit_loc.append((r,lx+sx,YB+.12,w-.02))
        cfg=dict(id=no,type=k,x=r['x'],z=round(zi,3),d=r['d']);L['machines'].append(cfg);no+=1
        if k=='god' and no==244+0:pass
    hall.add(g,M)
    return M
lit_loc=[]
for r in ROWS:
    if r['no']==241: pass
    r['M']=row(r)
# 台番号の付け直し（種類ごとのきりのいい番号）
cnt=dict(ryu4=101,ryu1=107,aime=201,funky2=221,gogo=241,god=251)
for m in L['machines']:
    m['id']=cnt[m['type']];cnt[m['type']]+=1
for r,lx,y,w in lit_loc:
    g=Geo();g.art('art_em','cr',(lx-w/2,y,.0235),(w,0,0),(0,.60,0));lit.add(g,r['M'])
# 島の胴（中身）と端の化粧板
def cap(x0,x1,z,s,nm=None):
    """島の端 s=+1:手前側"""
    cx=(x0+x1)/2;w=x1-x0
    hall.box('wood_dark',(cx,1.0,z+s*.06),(w+.1,2.0,.12),.012,skip='y'+('z' if s>0 else 'Z'))
    for y in(.42,.78,1.14):hall.box('gold',(cx,y,z+s*.1215),(w+.1,.008,.006),skip='z' if s>0 else 'Z')
    col(x0-.05,z,x1+.05,z+s*.13)
cap(-4.3,-3.2,ISL,1);cap(-4.3,-3.2,ISL-P*9,-1);cap(-.6,.5,ISL,1);cap(-.6,.5,ISL-P*12,-1)
hall.box('wood_dark',(-7.25,1.0,ISL+.06),(.8,2.0,.12),.012,skip='yz');hall.box('wood_dark',(-7.25,1.0,-ISL-.06),(.8,2.0,.12),.012,skip='yZ')
col(-7.6,-ISL-.12,-6.9+.22,ISL+.12)
col(-4.3-.22,ISL-P*9,-3.2+.22,ISL);col(-.6-.22,-ISL,.5+.22,ISL)
# 端の化粧板の内側（実行時だけの面。焼き込みの形は変えない）
for x0,x1,z,s_ in((-4.3,-3.2,ISL,1),(-4.3,-3.2,ISL-P*9,-1),(-.6,.5,ISL,1),(-.6,.5,ISL-P*12,-1),(-7.6,-6.9,ISL,1),(-7.6,-6.9,-ISL,-1)):
    a,b=(x1+.045,x0-.045) if s_>0 else (x0-.045,x1+.045)
    lit.poly('cap_in',[(a,0,z+s_*.001),(b,0,z+s_*.001),(b,1.99,z+s_*.001),(a,1.99,z+s_*.001)])
# 島の上面
hall.box('dark',(-3.75,1.95,ISL-P*4.5),(.4,.06,P*9),skip='yxXzZ');hall.box('dark',(-.05,1.95,0),(.4,.06,P*12),skip='yxXzZ')
# 端の情報端末・ポスター
def framed(g,mat,name,o,r,u,t=.018,fr='black_gloss',G=None):
    """額ぶちつきポスター"""
    o,r,u=map(lambda q:np.array(q,float),(o,r,u));n=np.cross(r,u);n/=np.linalg.norm(n);R=r/np.linalg.norm(r);U=u/np.linalg.norm(u)
    c=o+r/2+u/2+n*.008;d=[0,0,0]
    dv=np.abs(R)*(np.linalg.norm(r)+t*2)+np.abs(U)*(np.linalg.norm(u)+t*2)+np.abs(n)*.016
    hall.box(fr,tuple(c),tuple(dv),.004);(G or g).art(mat,name,o+n*.0185,r,u)
for cx,nm in((-3.75,'p_aime'),(-.05,'p_funky2')):
    framed(lit,'art_em','robo',(cx-.24,1.16,ISL+.122),(.48,0,0),(0,.40,0))
    framed(hall,'art',nm,(cx-.29,.22,ISL+.122),(.58,0,0),(0,.82,0))
    L['spots'].append(dict(k='robo',x=cx,z=ISL+.75,r=.9))
framed(hall,'art','p_god',(.215,.5,-ISL-.122),(-.53,0,0),(0,.75,0))
framed(hall,'art','n_event7',(-3.48,.6,ISL-P*9-.122),(-.54,0,0),(0,.756,0))
# 壁区画の飾り（wall 2台ぶん）
for r in ROWS:
    n=len(r['seq'])
    for i,k in enumerate(r['seq']):
        if k=='wall' and r['seq'][i-1]!='wall':
            zc=ISL-P*(i+1);d=r['d'];f=r['x']+d*.0065
            nm='p_ryu' if d>0 and r['x']<-5 else 'p_gogo'
            framed(hall,'art',nm,(f,.70,zc+.25*d),(0,0,-.5*d),(0,.70,0))
# ------------------------------------------------------------ 床（磨いた石タイル＋黒い帯）
def holes_plane(g,mat,y,x0,x1,z0,z1,holes,up=True,matf=None,xs=(),zs=()):
    XS=sorted({x0,x1,*[min(max(h[0],x0),x1) for h in holes],*[min(max(h[2],x0),x1) for h in holes],*xs});ZS=sorted({z0,z1,*[min(max(h[1],z0),z1) for h in holes],*[min(max(h[3],z0),z1) for h in holes],*zs})
    for a,b in zip(XS,XS[1:]):
        for c,d in zip(ZS,ZS[1:]):
            mx,mz=(a+b)/2,(c+d)/2
            if any(h[0]<mx<h[2] and h[1]<mz<h[3] for h in holes) or b-a<1e-6 or d-c<1e-6:continue
            p=[(a,y,c),(a,y,d),(b,y,d),(b,y,c)]
            if not up:p.reverse()
            g.poly(matf(mx,mz) if matf else mat,p)
bands=[-5.4,-3.6,-1.8,0,1.8,3.6]
bz=[q for b in bands for q in(b-.06,b+.06)]
fh=[(-7.6,-ISL-.12,-7.12,ISL+.12),(-4.05,ISL-P*9,-3.45,ISL),(-.35,-ISL,.25,ISL)]
def fm(x,z):
    aisle=(-6.7<x<-4.5) or (-3.0<x<-.8) or (.7<x<3.2)
    if any(abs(z-b)<.06 for b in bands) and z<4.0 and aisle:return 'floor_black'
    if 4.3<z<4.42 :return 'floor_black'
    if 1.0<x<3.4 and 6.35<z<7.45:return 'mat'
    return 'floor'
holes_plane(hall,'floor',0,X0,X1,Z0,Z1,fh,matf=fm,xs=[-6.7,-4.5,-3.0,-.8,.7,3.2,1.0,3.4],zs=bz+[4.3,4.42,6.35,7.45,4.0])
# ------------------------------------------------------------ 天井（折り上げ＋間接照明）
cof=[(-6.2,-6.3,-5.0,5.0),(-2.5,-6.3,-1.3,5.0),(1.35,-4.3,2.55,3.9),(3.9,-4.6,7.4,3.8),(-6.2,5.7,7.2,6.9)]
holes_plane(hall,'ceil',H,X0,X1,Z0,Z1,cof,up=False)
CD=.20
for c in cof:
    x0,z0,x1,z1=c;y=H+CD;e=.10
    # 折り上げの奥（外へ e 広い＝光の溝）
    hall.poly('ceil_white',[(x1+e,y,z0-e),(x1+e,y,z1+e),(x0-e,y,z1+e),(x0-e,y,z0-e)])
    for a,b in(((x0-e,z0-e),(x1+e,z0-e)),((x1+e,z0-e),(x1+e,z1+e)),((x1+e,z1+e),(x0-e,z1+e)),((x0-e,z1+e),(x0-e,z0-e))):
        hall.poly('ceil_white',[(a[0],H+.03,a[1]),(b[0],H+.03,b[1]),(b[0],y,b[1]),(a[0],y,a[1])][::-1])
    # 縁（見える小口）
    t=.022
    for a,b in(((x0,z0),(x1,z0)),((x1,z0),(x1,z1)),((x1,z1),(x0,z1)),((x0,z1),(x0,z0))):
        A,B=np.array(a),np.array(b);cx,cz=(A+B)/2;dx,dz=abs(B-A)
        hall.box('trim',(cx,H+.02,cz),(dx+t if dx else t,.075,dz+t if dz else t),.004)
    # 間接照明の発光体（縁の裏）
    for a,b in(((x0,z0),(x1,z0)),((x1,z0),(x1,z1)),((x1,z1),(x0,z1)),((x0,z1),(x0,z0))):
        A,B=np.array(a),np.array(b);cx,cz=(A+B)/2;dx,dz=abs(B-A);o=np.array([cx-(x0+x1)/2,cz-(z0+z1)/2]);o=o/ (np.linalg.norm(o)+1e-9)
        lit.box('em_cove',(cx+o[0]*.05,H+.05,cz+o[1]*.05),(max(dx,.03),.02,max(dz,.03)),skip='y')
# 光の溝のすき間をふさぐ（外の空が見えないように）
for x0,z0,x1,z1 in cof:
    e=.099;P=[(x0-e,z0-e),(x1+e,z0-e),(x1+e,z1+e),(x0-e,z1+e)]
    for i in range(4):
        a,b=P[i],P[(i+1)%4];lit.poly('cove_in',[(a[0],H+.003,a[1]),(b[0],H+.003,b[1]),(b[0],H+CD-.002,b[1]),(a[0],H+CD-.002,a[1])][::-1]);lit.poly('cove_in',[(a[0],H+.003,a[1]),(b[0],H+.003,b[1]),(b[0],H+CD-.002,b[1]),(a[0],H+CD-.002,a[1])])
# 交換所の窓の奥（店内が見えないように）
lit.poly('ex_back',[(5.76,.93,Z1+.2-.12),(7.64,.93,Z1+.2-.12),(7.64,1.77,Z1+.2-.12),(5.76,1.77,Z1+.2-.12)])
# 交換所の小部屋が店内へ出ている部分を、掲示板つきの木の箱でかくす
lit.box('wood_dark',(6.7,1.31,Z1-.175),(2.04,1.52,.37),.012,skip='Z');lit.box('gold',(6.7,2.066,Z1-.175),(2.05,.012,.38),skip='Zy')
for nm,xx in(('n_rate',7.28),('n_18',6.7),('n_event7',6.12)):
    if nm in ART:
        _,_,aw,ah=ART[nm];hh=.62;ww=hh*aw/ah;lit.box('trim_dark',(xx,1.36,Z1-.366),(ww+.04,hh+.04,.012),.003,skip='Z');lit.art('art_em',nm,(xx+ww/2,1.36-hh/2,Z1-.3745),(-ww,0,0),(0,hh,0))
for x in(5.752,7.648):
    p=[(x,.93,Z1+.2-.13),(x,.93,Z1+.2-.001),(x,1.77,Z1+.2-.001),(x,1.77,Z1+.2-.13)];lit.poly('ex_back',p);lit.poly('ex_back',p[::-1])
lit.poly('ex_back',[(5.75,1.752,Z1+.2-.13),(7.65,1.752,Z1+.2-.13),(7.65,1.752,Z1+.2-.001),(5.75,1.752,Z1+.2-.001)])
# ダウンライト
def down(x,z,y,pw=1.0,cl=(1,.86,.68)):
    hall.lathe('trim',(x,y-.006,z),[(.052,0),(.064,0),(.064,.006)],20,False)
    g=Geo();n=20;g.poly('em_down',[(x+.05*math.cos(2*math.pi*i/n),y-.003,z+.05*math.sin(2*math.pi*i/n)) for i in range(n)]);lit.add(g)
    lamps.append((x,y-.02,z,pw,cl))
for ax in(-5.6,-1.9,1.95):
    z=-5.4 if ax!=1.95 else -3.6
    while z<(4.7 if ax!=1.95 else 3.7):
        down(ax,z,H+CD,1.5);z+=1.2
for x in(4.7,6.6):
    for z in(-3.8,-2.2,-.6,1.0,2.6):down(x,z,H+CD,1.3)
for x in(-5.2,-3.4,-1.6,.2,2.2,4.0,5.8):down(x,6.3,H+CD,1.5)
for x in(-6.9,-3.75,-.05,3.2,5.6):down(x,-6.75,H,1.3)
for x in(-3.75,-.05):
    for z in(-3.2,0,3.0,5.1):
        if not(x<-3 and z<-2):down(x,z,H,1.0)
down(-3.75,-3.4,H,1.0)
# 空調の吹き出し口・スピーカー・防犯カメラ
for x,z in((-3.75,1.3),(-3.75,-1.2),(-.05,1.5),(-.05,-1.6),(3.2,-5.6),(-6.9,5.35),(7.9,5.0)):
    hall.box('trim',(x,H-.008,z),(.62,.016,.62),.005,skip='Y')
    for i in range(4):
        q=.24-i*.055;hall.box('grey',(x,H-.018-.001*i,z),(q*2,.004,q*2),skip='Y',mats={'y':'dark' if i%2==0 else 'grey'})
for x,z in((-5.6,5.35),(-1.9,5.35),(2.0,4.8),(5.8,4.8),(-1.9,-6.75),(1.9,-5.0)):
    hall.lathe('black_gloss',(x,H-.095,z),[(0,0),(.03,.006),(.052,.03),(.058,.06)],16);hall.lathe('grey',(x,H-.036,z),[(.066,0),(.07,.036)],16)
# ------------------------------------------------------------ 壁
def wall(p0,p1,mat,y0=0,y1=H,g=hall):
    a,b=np.array(p0,float),np.array(p1,float);g.poly(mat,[(a[0],y0,a[1]),(b[0],y0,b[1]),(b[0],y1,b[1]),(a[0],y1,a[1])])
TOP=H+.0
wall((X0,Z1),(X0,Z0),'wall');wall((X0,Z0),(X1,Z0),'wall_stone')
wall((X1,Z0),(X1,Z1),'wall')
DX0,DX1,DH=1.0,3.4,2.35
WX0,WX1=-4.6,.4          # ガラス面
for a,b,y0,y1 in((X1,DX1,0,H),(DX1,DX0,DH,H),(DX0,WX1,0,H),(WX1,WX0,DH,H),(WX1,WX0,0,.35),(WX0,X0,0,H)):wall((a,Z1),(b,Z1),'wall',y0,y1)
col(X0-.3,Z0-.3,X0,Z1);col(X1,Z0-.3,X1+.3,Z1+.3);col(X0,Z0-.3,X1,Z0);col(X0,Z1,DX0,Z1+.3);col(DX1,Z1,X1,Z1+.3)
# 巾木・見切り
for a,b in(((X0+.006,Z1),(X0+.006,ISL+.12)),((X0+.006,-ISL-.12),(X0+.006,Z0)),((X1-.006,Z0),(X1-.006,-3.1)),((X1-.006,3.4),(X1-.006,Z1))):
    hall.box('kick',((a[0]+b[0])/2,.05,(a[1]+b[1])/2),(.012,.1,abs(a[1]-b[1])),skip='y')
for a,b in((X0,-3.95),(-3.05,-.95),(-.05,2.55),(3.45,X1)):hall.box('kick',((a+b)/2,.05,Z0+.006),(b-a,.1,.012),skip='y')
# 西の壁の上：木ルーバー＋間接光
for i in range(66):
    z=-3.9+i*.12;hall.box('wood_light',(X0+.05,2.46,z),(.05,.86,.05),skip='x')
lit.box('em_cove',(X0+.03,2.015,0),(.03,.02,7.9),skip='y')
hall.box('wood_dark',(X0+.05,2.92,0),(.1,.05,7.92),skip='xY')
# 天井まぎわの色LED（店のテーマ色）
for a in((X0+.02,H-.03,Z0+.02,X1-.02,Z0+.02),):lit.box('em_brand',((a[0]+a[3])/2,H-.02,Z0+.03),(X1-X0-.1,.022,.022),skip='Yz')
lit.box('em_brand',(X1-.03,H-.02,0),(.022,.022,Z1-Z0-.1),skip='YX')
# 柱（中央奥・ロビー）
for x,z in((-3.75,-3.35),(4.35,5.15)):
    s=.46;hall.box('stone_dark',(x,H/2,z),(s,H,s),.02,skip='yY');col(x-s/2,z-s/2,x+s/2,z+s/2)
    for y in(.55,2.35):hall.box('gold',(x,y,z),(s+.012,.012,s+.012),skip='')
    lit.box('em_brand',(x,H-.02,z),(s+.05,.02,s+.05),skip='Y')
framed(hall,'art','n_rate',(4.35-.17,1.1,5.15+.232),(.34,0,0),(0,.476,0));framed(hall,'art','n_18',(4.118,1.1,4.98),(0,0,.34),(0,.476,0))
framed(hall,'art','n_addict',(-3.75-.17,1.1,-3.35+.232),(.34,0,0),(0,.476,0));framed(hall,'art','n_nosmoke',(-3.58,1.1,-3.582),(-.34,0,0),(0,.476,0))
# 奥の壁：トイレ・スタッフ扉・ポスター・喫煙ブース
def door(cx,name,w=.9,sign=True,mat='wood_light'):
    hall.box('black_gloss',(cx,1.04,Z0+.02),(w+.1,2.1,.04),.004,skip='zy');hall.box(mat,(cx,1.02,Z0+.045),(w,2.02,.02),.006,skip='zy')
    hall.box('chrome',(cx+w/2-.1,1.02,Z0+.085),(.022,.42,.022),.008);[hall.box('chrome',(cx+w/2-.1,y,Z0+.068),(.016,.016,.03)) for y in(.84,1.2)]
    if sign:lit.art('art_em',name,(cx-.3,2.2,Z0+.052),(.6,0,0),(0,.225,0));hall.box('black_gloss',(cx,2.3125,Z0+.025),(.66,.285,.05),.006,skip='z')
door(-3.5,'s_wc');door(-.5,'s_smoke',mat='glass_door');door(3.0,'s_staff',mat='grey')
L['spots']+= [dict(k='wc',x=-3.5,z=Z0+.6,r=.8),dict(k='smoke',x=-.5,z=Z0+.6,r=.8),dict(k='staff',x=3.0,z=Z0+.6,r=.8)]
for i,(x,n) in enumerate(((-6.7,'p_ryu'),(-5.6,'p_aime'),(1.35,'p_god'),(4.6,'p_funky2'),(5.6,'p_gogo'))):
    framed(lit,'art_em',n,(x-.31,.95,Z0),(.62,0,0),(0,.878,0),t=.03);hall.box('black_gloss',(x,1.389,Z0+.004),(.70,.96,.006),skip='z')
framed(hall,'art','n_zoro',(-2.35,1.0,Z0),(.5,0,0),(0,.7,0));framed(hall,'art','n_event7',(-1.72,1.0,Z0),(.5,0,0),(0,.7,0))
# 自販機（奥の東側・手前の西側）
def vend(x,z,d,c='red_gloss'):
    g=Geo();g.box(c,(0,.93,-.35),(1.0,1.86,.7),.02,skip='yz');g.box('black_gloss',(0,1.25,.0),(.9,.95,.03),.006,skip='z');g.box('black_matte',(0,.32,.004),(.8,.26,.02),.006,skip='z');g.box('chrome',(.36,.70,.012),(.1,.16,.03),.004,skip='z')
    hall.add(g,T(x,0,z,d));e=Geo();e.art('art_em','vend',(-.43,.82,.0165),(.86,0,0),(0,.86,0));lit.add(e,T(x,0,z,d))
vend(7.0,Z0+.72,0);vend(8.02-1.95+0,Z0+.72,0,'blue_gloss') if False else None
vend(X0+.72,6.35,math.pi/2,'red_gloss');vend(X0+.72,5.25,math.pi/2,'white_gloss')
col(6.5,Z0,7.5,Z0+.72);col(X0,4.72,X0+.72,6.87)
L['spots']+=[dict(k='vend',x=7.0,z=Z0+1.3,r=.9),dict(k='vend',x=X0+1.3,z=5.8,r=1.0)]
# ------------------------------------------------------------ 景品カウンター（東）
CX0,CX1,CZ0,CZ1=5.2,5.85,-2.6,3.0
hall.box('wood_dark',((CX0+CX1)/2+.03,.50,(CZ0+CZ1)/2),(CX1-CX0-.06,1.0,CZ1-CZ0),.01,skip='y');hall.box('counter_top',((CX0+CX1)/2,1.03,(CZ0+CZ1)/2),(CX1-CX0+.04,.06,CZ1-CZ0+.06),.012)
for i in range(14):
    z=CZ0+.2+i*(CZ1-CZ0-.4)/13;hall.box('wood_light',(CX0+.022,.52,z),(.03,.86,.09),.004,skip='X')
lit.box('em_cove',(CX0+.02,.985,(CZ0+CZ1)/2),(.018,.014,CZ1-CZ0),skip='Y');lit.box('em_brand',(CX0+.05,.03,(CZ0+CZ1)/2),(.02,.02,CZ1-CZ0),skip='X')
col(CX0-.03,CZ0,CX1,CZ1);col(CX1,CZ0-.05,X1,CZ0+.1);col(CX1,CZ1-.1,X1,CZ1+.05)
hall.box('wood_dark',((CX1+X1)/2,.52,CZ0+.03),(X1-CX1,1.04,.06),.008,skip='yX');hall.box('wood_dark',((CX1+X1)/2,.52,CZ1-.03),(X1-CX1,1.04,.06),.008,skip='yX')
# レジ・計数機・案内
for z in(-1.4,1.2):
    hall.box('black_gloss',(5.62,1.23,z),(.03,.27,.40),.006);hall.box('black_matte',(5.60,1.075,z),(.16,.03,.2),.006);hall.box('black_matte',(5.63,1.12,z),(.03,.1,.05))
    lit.art('art_em','robo',(5.603,1.115,z-.18),(0,0,.36),(0,.23,0))
hall.box('white_gloss',(5.45,1.14,.2),(.34,.16,.42),.02);hall.box('black_matte',(5.4,1.225,.2),(.2,.012,.26),.004);lit.box('em_seg',(5.279,1.15,.2),(.002,.05,.16),skip='X')
framed(hall,'art','n_rate',(5.32,1.065,2.45),(0,0,.17),(0,.238,0))
# 吊り看板
hall.box('black_gloss',(5.2,2.52,.2),(.09,.42,3.5),.01);lit.art('art_em','s_counter',(5.153,2.345,-1.46),(0,0,3.32),(0,.35,0)) 
lit.art('art_em','s_counter',(5.247,2.345,1.86),(0,0,-3.32),(0,.35,0))
for z in(-1.2,1.6):hall.cyl('chrome',(5.2,2.73,z),(5.2,H,z),.008,8,caps=False)
# 棚と景品
SX=X1-.42
hall.box('wood_dark',(X1-.02,1.45,.2),(.03,2.5,5.2),skip='X')
for z in(-2.42,-1.12,.2,1.52,2.82):hall.box('wood_dark',(X1-.21,1.3,z),(.42,2.6,.04),.004,skip='yX')
import random;rnd=random.Random(5)
for y in(.42,.86,1.30,1.74,2.18,2.58):
    hall.box('wood_light',(X1-.21,y,.2),(.42,.03,5.24),.003,skip='X')
    if y>.5:lit.box('em_shelf',(X1-.405,y-.02,.2),(.012,.01,5.2),skip='Y')
for y in(.435,.875,1.315,1.755,2.195):
    for b in range(4):
        z=-2.38+b*1.32;ze=z+1.24
        while z<ze-.1:
            k=rnd.randrange(16);w=rnd.uniform(.10,.17);h=min(w*1.25*rnd.uniform(.9,1.15),.36);n=max(1,min(rnd.choice((1,2,2,3)),int((ze-z)/(w+.006))))
            for j in range(n):
                zz=z+j*(w+.006);dp=.12;x=X1-.36+rnd.uniform(0,.012)
                hall.art('art','g%d'%k,(x,y,zz),(0,0,w),(0,h,0));c='box_side%d'%(k%4)
                hall.poly(c,[(x,y+h,zz),(x,y+h,zz+w),(x+dp,y+h,zz+w),(x+dp,y+h,zz)]);hall.poly(c,[(x,y,zz+w),(x+dp,y,zz+w),(x+dp,y+h,zz+w),(x,y+h,zz+w)]);hall.poly(c,[(x+dp,y,zz),(x,y,zz),(x,y+h,zz),(x+dp,y+h,zz)])
            z+=n*(w+.006)+rnd.uniform(.01,.04)
L['spots'].append(dict(k='counter',x=4.75,z=.2,r=1.5))
# 店名のネオン（カウンター上の壁）
lit.art('neon','neon',(X1-.05,2.62-.0,-1.0),(0,0,2.4),(0,.0001,0)) if False else None
# ------------------------------------------------------------ 休憩コーナー（西の手前）
def sofa(x,z,ry,w=1.6):
    g=Geo();g.box('leather',(0,.26,0),(w,.30,.72),.05,skip='y')
    n=2
    for i in range(n):g.box('leather',(-w/2+w/n*(i+.5),.44,.05),(w/n-.01,.14,.6),.05)
    g.box('leather',(0,.62,-.29),(w,.52,.18),.06);[g.box('leather',(s*(w/2-.07),.46,0),(.14,.36,.7),.05) for s in(-1,1)]
    [g.cyl('chrome',(a*(w/2-.1),0,b*.28),(a*(w/2-.1),.12,b*.28),.015,8) for a in(-1,1) for b in(-1,1)]
    hall.add(g,T(x,0,z,ry))
sofa(-5.45,7.05,math.pi,1.7);sofa(-3.75,-5.3,0,1.7) if False else None
col(-6.3,6.68,-4.6,7.45)
def table(x,z,r=.34,h=.46):
    hall.lathe('counter_top',(x,h-.03,z),[(0,0),(r-.01,0),(r,.008),(r,.024),(r-.008,.03),(0,.03)],28,False);hall.cyl('chrome',(x,.02,z),(x,h-.03,z),.03,14,caps=False);hall.lathe('chrome',(x,0,z),[(.2,0),(.2,.012),(.04,.03)],24);col(x-r*.8,z-r*.8,x+r*.8,z+r*.8,h)
table(-5.45,6.1)
framed(lit,'art_em','s_rest',(-6.42,2.02,Z1),(-.0001-.64,0,0),(0,.24,0),t=.02)
# 観葉植物
def plant(x,z,h=1.5,s=1):
    r=random.Random(int(x*100+z*10));hall.lathe('pot',(x,0,z),[(.14*s,0),(.19*s,.36*s),(.20*s,.38*s),(.17*s,.38*s),(.165*s,.33*s)],20);hall.lathe('soil',(x,.33*s,z),[(.166*s,0),(0,.01)],20)
    for st in range(3):
        a=r.uniform(0,6.28);hall.cyl('stem',(x+.03*math.cos(a),.32*s,z+.03*math.sin(a)),(x+.10*math.cos(a),h*.75,z+.10*math.sin(a)),.012*s,6,caps=False)
    for i in range(46):
        a=r.uniform(0,6.283);y=r.uniform(.62*s,h*.93);ln=r.uniform(.24,.42)*s;wd=ln*.27;el=r.uniform(-.1,.9);b=np.array([x,y,z])+np.array([math.cos(a),0,math.sin(a)])*r.uniform(.02,.09)
        d=np.array([math.cos(a)*math.cos(el),math.sin(el),math.sin(a)*math.cos(el)]);sd=np.array([-math.sin(a),0,math.cos(a)]);pr=None
        for k in range(5):
            t=k/4;c=b+d*ln*t+np.array([0,-.5*ln*t*t,0]);w=wd*math.sin(math.pi*min(.97,.12+t*.88))*.5+.002;cur=(c-sd*w+np.array([0,w*.35,0]),c,c+sd*w+np.array([0,w*.35,0]))
            if pr:
                for q in(0,1):hall.poly('leaf',[pr[q],pr[q+1],cur[q+1],cur[q]],[(q*.5,(k-1)/4),((q+1)*.5,(k-1)/4),((q+1)*.5,t),(q*.5,t)],True)
            pr=cur
    col(x-.2*s,z-.2*s,x+.2*s,z+.2*s)
plant(-7.15,7.15,1.75);plant(.72,7.2,1.6);plant(-4.05,-2.62,1.35,.9);plant(-3.42,-2.62,1.35,.9);plant(7.95,6.9,1.8);plant(4.0,-6.8,1.7)
# ごみ箱・傘立て・消火器
hall.box('chrome',(X0+.3,.40,7.45-.05+0-3.05+.05),(.36,.8,.3),.02,skip='y') if False else None
hall.lathe('chrome',(3.9,0,7.3),[(.13,0),(.13,.62),(.12,.64),(0,.645)],20);hall.lathe('red_gloss',(8.2,.02,3.5),[(.07,0),(.075,.02),(.075,.4),(.03,.47),(.02,.52),(0,.52)],16);hall.box('black_matte',(8.2,.55,3.5),(.03,.05,.12),.004)
col(3.77,7.17,4.03,7.43)
# 立て看板（今日のおすすめ・イベント）→ 絵は実行時に描く
def aboard(x,z,ry):
    g=Geo();g.box('black_gloss',(0,.80,0),(.76,1.10,.035),.008);[g.box('black_gloss',(s*.34,.14,0),(.035,.28,.035),.004) for s in(-1,1)];[g.box('black_gloss',(s*.34,.02,0),(.05,.03,.42),.006) for s in(-1,1)]
    hall.add(g,T(x,0,z,ry));L.setdefault('boards',[]).append([x,.80,z,ry,.68,1.02]);col(x-.3,z-.25,x+.3,z+.25)
aboard(-1.75,5.0,0);aboard(3.95,3.95,0) if False else None
L['spots'].append(dict(k='event',x=-1.75,z=5.7,r=1.0))
# 吊り下げPOP（天井から）
for x,z,n in((-5.6,3.2,'h_4'),(-5.6,-2.3,'h_1'),(-1.9,3.2,'h_20'),(-1.9,-1.6,'h_20'),(1.95,2.6,'h_20'),(1.95,-2.9,'h_god'),(-1.9,.8,'h_20')):
    w,h=.42,.525;y=2.34;hall.box('white_gloss',(x,y+h/2,z),(w+.02,h+.02,.012),.003);hall.art('art',n,(x-w/2,y,z+.0085),(w,0,0),(0,h,0));hall.art('art',n,(x+w/2,y,z-.0085),(-w,0,0),(0,h,0))
    for s in(-1,1):hall.cyl('chrome',(x+s*.17,y+h,z),(x+s*.17,H+CD,z),.0015,4,caps=False)
# リング照明（ロビーの目玉）
def ring(x,y,z,R,r=.028,n=64,m=8):
    for i in range(n):
        for j in range(m):
            q=[]
            for a,b in((i,j),(i,j+1),(i+1,j+1),(i+1,j)):
                u,v=2*math.pi*a/n,2*math.pi*b/m;q.append((x+(R+r*math.cos(v))*math.cos(u),y+r*.8*math.sin(v),z+(R+r*math.cos(v))*math.sin(u)))
            lit.poly('em_ring',q,smooth=True)
    for k in range(3):
        a=2*math.pi*k/3;hall.cyl('chrome',(x+R*math.cos(a),y,z+R*math.sin(a)),(x+R*.6*math.cos(a),H+CD,z+R*.6*math.sin(a)),.003,5,caps=False)
ring(4.3-.0,2.80,-1.6,.55) if False else None
ring(6.0,2.86,.2,.95);ring(6.0,2.98,.2,.60)
ring(2.2,2.72,6.3,.50)
# ------------------------------------------------------------ 入口のガラス・枠
def frame(g,x0,x1,y0,y1,z,m='trim_dark',t=.05,d=.10):
    g.box(m,((x0+x1)/2,y1-t/2,z),(x1-x0,t,d),.004);[g.box(m,(x,(y0+y1)/2,z),(t,y1-y0,d),.004) for x in(x0+t/2,x1-t/2)]
    if y0>.01:g.box(m,((x0+x1)/2,y0+t/2,z),(x1-x0,t,d),.004)
ZF=Z1+.10
frame(hall,DX0,DX1,0,DH,ZF,d=.2);frame(hall,WX0,WX1,.35,DH,ZF,d=.2)
for x in(-3.35,-2.1,-.85):hall.box('trim_dark',(x,1.35,ZF),(.04,1.96,.08),.004)
glass.quad('glass',(WX0+.05,.4,ZF),(WX1-WX0-.1,0,0),(0,DH-.45,0))
for a,b in((X0,WX0),(WX1,DX0),(DX1,X1)):pass
L['door']=dict(x0=DX0+.05,x1=DX1-.05,h=DH-.05,z=ZF)
# ============================================================ 外
FZ=Z1+.2;FH=5.6
for a,b,y0,y1 in((X0-.3,WX0,0,3.0),(WX0,WX1,0,.35),(WX1,DX0,0,3.0),(DX1,5.75,0,3.0),(7.65,X1+.3,0,3.0),(5.75,7.65,0,.95),(5.75,7.65,1.75,3.0),(WX0,WX1,DH,3.0),(DX0,DX1,DH,3.0)):wall((a,FZ),(b,FZ),'fac_tile',y0,y1,ext)
wall((X0-.3,FZ+.0),(X1+.3,FZ+.0),'fac_dark',3.0,FH,ext)
# ひさし
ext.box('fac_metal',(.4,3.06,FZ+.75),(16.6,.16,1.5),.01);
for x in np.arange(-7,8.5,1.5):
    n=16;g=Geo();g.poly('em_down',[(x+.06*math.cos(2*math.pi*i/n),2.977,FZ+.75+.06*math.sin(2*math.pi*i/n)) for i in range(n)]);lit.add(g);lamps.append((x,2.93,FZ+.75,2.6,(1,.85,.65)))
lit.box('em_brand',(.4,3.05,FZ+1.512),(16.5,.05,.02),skip='z')
# 看板
ext.box('sign_box',(.4,4.35,FZ+.10),(9.0,2.0,.2),.02,skip='z')
lit.art('neon','neon',(-2.9,3.75,FZ+.215),(6.6,0,0),(0,1.65,0));lit.art('neon_w','neon_en',(-2.0,3.48,FZ+.215),(4.8,0,0),(0,.6*.62,0))
for x in(-5.4,-6.4,-7.4,6.2,7.2,8.2):lit.box('em_line',(x,4.3,FZ+.03),(.05,2.1,.03),skip='z')
# 交換所の窓口
ext.box('trim_dark',(6.7,1.35,FZ+.02),(1.98,.9,.12),.01,skip='z') if False else None
frame(ext,5.72,7.68,.92,1.78,FZ+.03,d=.12);ext.box('counter_top',(6.7,.92,FZ+.16),(1.9,.05,.34),.01)
wall((5.75,FZ-.5),(7.65,FZ-.5),'ex_inner',.6,2.0,ext);ext.poly('ex_inner',[(5.75,.95,FZ-.5),(5.75,.95,FZ),(7.65,.95,FZ),(7.65,.95,FZ-.5)]);ext.poly('ex_inner',[(5.75,1.75,FZ),(5.75,1.75,FZ-.5),(7.65,1.75,FZ-.5),(7.65,1.75,FZ)])
ext.poly('ex_inner',[(5.75,.95,FZ),(5.75,.95,FZ-.5),(5.75,1.75,FZ-.5),(5.75,1.75,FZ)][::-1]);ext.poly('ex_inner',[(7.65,.95,FZ-.5),(7.65,.95,FZ),(7.65,1.75,FZ),(7.65,1.75,FZ-.5)][::-1])
lit.box('em_cove',(6.7,1.735,FZ-.25),(1.7,.015,.05),skip='Y')
ext.box('shutter',(6.7,1.47,FZ-.10),(1.86,.5,.02),skip='z')
lit.art('art_em','s_exchange',(5.95,1.95,FZ+.052),(1.5,0,0),(0,.28,0));ext.box('black_gloss',(6.7,2.09,FZ+.025),(1.56,.34,.05),.006,skip='z')
L['spots'].append(dict(k='exchange',x=6.7,z=FZ+.95,r=1.15))
lit.art('art_em','s_open',(3.62,2.05,FZ+.012),(1.2,0,0),(0,.225,0));framed_ext=[('n_18',3.75),('n_rate',4.5)]
def fr2(mat,g,n,x,y,w,h):ext.box('black_gloss',(x+w/2,y+h/2,FZ+.012),(w+.05,h+.05,.024),.004,skip='z');g.art(mat,n,(x,y,FZ+.027),(w,0,0),(0,h,0))
fr2('art_em',lit,'n_18',3.68,1.05,.5,.7);fr2('art_em',lit,'n_event7',4.36,1.05,.5,.7);fr2('art_em',lit,'n_addict',5.02,1.05,.5,.7)
fr2('art_em',lit,'p_ryu',-7.35,.8,.9,1.275);fr2('art_em',lit,'p_aime',-6.25,.8,.9,1.275)
# 歩道・縁石・車道・向かいの建物
ext.poly('pave',[(-14,-.005,FZ),(-14,-.005,12.0),(16,-.005,12.0),(16,-.005,FZ)])
ext.box('curb',(1,-.06,12.1),(30,.14,.2),.02,skip='yzxX')
for i in range(-13,16):ext.poly('tactile',[(i+.0,.0,10.85),(i+.0,.0,11.15),(i+1.0,.0,11.15),(i+1.0,.0,10.85)])
ext.poly('asphalt',[(-18,-.12,12.2),(-18,-.12,19.0),(20,-.12,19.0),(20,-.12,12.2)])
for i in range(-9,11):ext.poly('line',[(i*2,-.112,15.5),(i*2,-.112,15.64),(i*2+1.1,-.112,15.64),(i*2+1.1,-.112,15.5)])
ext.poly('pave',[(-18,.0,19.0),(-18,.0,21.2),(20,.0,21.2),(20,.0,19.0)])
r=random.Random(3);x=-18
while x<20:
    w=r.uniform(3.2,6);h=r.uniform(6,15);d=6;z=21.2+r.uniform(0,.5);a,b=x,x+w-.15
    ext.poly('bld%d'%r.randrange(3),[(b,0,z),(a,0,z),(a,h,z),(b,h,z)])
    lit.art('city','win_city',(b-.3,2.6,z-.012),(-(b-a-.6),0,0),(0,h-3.2,0));ext.poly('bld_shop',[(b-.2,0.02,z-.02),(a+.2,.02,z-.02),(a+.2,2.3,z-.02),(b-.2,2.3,z-.02)]);lit.quad('em_shop%d'%r.randrange(3),(b-.4,.25,z-.035),(-(b-a-.8),0,0),(0,1.7,0))
    x+=w
# ガードパイプ・街灯
for i in range(-6,8):
    if abs(i*2.0-2.2)<2.2:continue
    ext.cyl('white_gloss',(i*2.,0,11.75),(i*2.,.8,11.75),.03,10);
    if abs((i+1)*2.0-2.2)>=2.2:
        for y in(.42,.74):ext.cyl('white_gloss',(i*2.,y,11.75),(i*2.+2,y,11.75),.02,8,caps=False)
for x in(-6.5,9.2):
    ext.cyl('trim_dark',(x,0,11.6),(x,4.4,11.6),.05,12);ext.box('trim_dark',(x,4.42,11.2),(.12,.06,.9),.01);lit.box('em_street',(x,4.385,10.95),(.1,.012,.36),skip='Y');lamps.append((x,4.3,10.95,9.0,(1,.93,.8)))
# のぼり旗（入口わき）
for x in(-.15,4.6,.35-5.2):
    ext.cyl('white_gloss',(x,0,FZ+1.75),(x,2.3,FZ+1.75),.012,8);ext.cyl('white_gloss',(x,2.24,FZ+1.75),(x+.5,2.24,FZ+1.75),.008,6);ext.lathe('grey',(x,0,FZ+1.75),[(.16,0),(.16,.05),(.03,.09)],16);L.setdefault('flags',[]).append([x,2.22,FZ+1.75]);col(x-.12,FZ+1.63,x+.12,FZ+1.87)
col(-14,FZ-.3,X0,FZ);col(-8.2,FZ,-7.9,14);col(9.6,FZ,9.9,14);col(-14,11.55,16,12);col(X1,FZ-.3,16,FZ)
L['fz']=FZ
# ============================================================ 個別モデル
def slot():
    g=Geo();W,D=.48,.36
    g.box('body',(0,MH/2,-D/2),(W,MH,D),.01,skip='z')
    # 上パネル・リール面・下パネル（絵は種類ごと）
    def pan(y0,y1,v0,v1,z0,z1,w=.44,m='panel'):
        uw=(1-w/.48)/2*0+.0
        g.poly(m,[(-w/2,y0,z0),(w/2,y0,z0),(w/2,y1,z1),(-w/2,y1,z1)],[(uw,v0),(1-uw,v0),(1-uw,v1),(uw,v1)])
    V=lambda px:1-px/1536
    pan(.612,.784,V(400),V(0),.030,.018);pan(.345,.592,V(916),V(400),.050,.030);pan(.082,.268,V(1520),V(968),.024,.030,.41)
    # 枠
    for s in(-1,1):
        g.box('frame',(s*.2305,.565,.022),(.019,.45,.055),.006);g.box('led',(s*.2305,.565,.0515),(.007,.42,.006),skip='z')
        g.box('frame',(s*.2225,.175,.015),(.035,.20,.045),.006)
    g.box('frame',(0,.797,.016),(W,.026,.05),.008);g.box('frame',(0,.602,.028),(.45,.014,.030),.004);g.box('led',(0,.7985,.043),(.40,.007,.006),skip='z')
    # リール窓の奥行きふち
    # 操作部
    g.box('deck',(0,.309,.070),(W,.062,.150),.016,skip='z');g.box('chrome',(0,.279,.146),(W-.02,.006,.006),.002)
    g.box('deckplate',(.035,.310,.1465),(.25,.044,.008),.004)
    for i in range(3):g.cyl('btn_ring',(-.035+i*.07,.310,.150),(-.035+i*.07,.310,.156),.021,20);g.cyl('btn',(-.035+i*.07,.310,.156),(-.035+i*.07,.310,.163),.0165,20)
    g.cyl('chrome',(-.165,.310,.146),(-.165,.310,.156),.022,18);g.cyl('chrome',(-.165,.310,.156),(-.165,.316,.185),.0055,10)
    lat=Geo();lat.lathe('knob',(0,0,0),[(0,-.017),(.012,-.012),(.017,0),(.012,.012),(0,.017)],14);g.add(lat,T(-.165,.318,.196))
    g.lathe('btn_red',(-.12,.339,.085),[(.026,0),(.024,.007),(0,.010)],18);g.lathe('btn',(-.19,.339,.085),[(.012,0),(.010,.006),(0,.007)],12)
    g.box('chrome',(.15,.345,.080),(.06,.014,.05),.006);g.box('dark',(.15,.3525,.080),(.03,.002,.006))
    # 受け皿
    g.box('deck',(0,.018,.045),(W,.036,.13),.01,skip='z');g.box('deck',(0,.052,.103),(W,.045,.014),.006,skip='');[g.box('deck',(s*.233,.052,.045),(.014,.045,.12),.005) for s in(-1,1)]
    g.quad('dark',(-.225,.0375,.10),(.45,0,0),(0,0,-.09));g.box('chrome',(0,.066,.004),(.16,.02,.02),.005)
    for s in(-1,1):   # スピーカー
        for i in range(3):g.box('dark',(s*.223,.13+i*.028,.0385),(.02,.012,.002),skip='z')
    return g
def pachi():
    g=Geo();W=.51;s=.8/.794;py=lambda Y:(Y+517)/1000*s;U=lambda x:x/.51+.5;VV=lambda Y:1-(277-Y)/794
    g.box('body',(0,MH/2,-.17),(W,MH,.34),.008,skip='z')
    def q(m,x0,x1,Y0,Y1,z0,z1):g.poly(m,[(x0,py(Y0),z0),(x1,py(Y0),z0),(x1,py(Y1),z1),(x0,py(Y1),z1)],[(U(x0),VV(Y0)),(U(x1),VV(Y0)),(U(x1),VV(Y1)),(U(x0),VV(Y1))])
    q('panel',-.255,.255,-240,277,.006,.006)
    # 盤面のふち（ガラス枠）と左右の光る羽根
    n=48;prev=None
    for i in range(n+1):
        a=2*math.pi*i/n;cx=.0;R=.2155;x=R*math.cos(a);y=(R*math.sin(a) if math.sin(a)>=0 else R*1.05*math.sin(a))-.004*0
        Yc=5;pt=(x,py(Yc)+y);pt2=(x*1.045,py(Yc)+y*1.045)
        if prev:
            for (p0,p1,z0,z1) in((0,1,.012,.028),):
                A,B=prev,(pt,pt2);g.poly('chrome',[(A[0][0],A[0][1],.008),(B[0][0],B[0][1],.008),(B[0][0],B[0][1],.026),(A[0][0],A[0][1],.026)][::-1],None,True);g.poly('goldp',[(A[0][0],A[0][1],.026),(B[0][0],B[0][1],.026),(B[1][0],B[1][1],.022),(A[1][0],A[1][1],.022)][::-1],None,True);g.poly('bodyblue',[(A[1][0],A[1][1],.022),(B[1][0],B[1][1],.022),(B[1][0],B[1][1],.007),(A[1][0],A[1][1],.007)][::-1],None,True)
        prev=(pt,pt2)
    for sg in(-1,1):
        x0,x1=sorted((sg*.249,sg*.222));g.box('bodyblue',((x0+x1)/2,py(20),.022),(x1-x0,.50,.04),.008,skip='z');g.box('led',(sg*.2355,py(20),.0445),(.010,.46,.006),skip='z')
    g.box('bodyblue',(0,py(268),.03),(.24,.035,.06),.01,skip='z')
    # 下の操作部（手前に張り出す）
    zt,zb=.105,.075
    q('panel',-.253,.253,-505,-250,zb,zt)
    g.poly('silver',[(-.253,py(-250),zt),(.253,py(-250),zt),(.253,py(-243),.0),(-.253,py(-243),.0)])
    for sg in(-1,1):
        p=[(sg*.253,py(-505),zb),(sg*.253,py(-505),0),(sg*.253,py(-250),0),(sg*.253,py(-250),zt)];g.poly('body',p if sg<0 else p[::-1])
    g.poly('body',[(-.253,py(-505),0),(.253,py(-505),0),(.253,py(-505),zb),(-.253,py(-505),zb)])
    # PUSHボタンとハンドル
    def rot(o,x,Y,z):
        M=np.eye(4);M[:3,:3]=[[1,0,0],[0,0,-1],[0,1,0]];M[:3,3]=[x,py(Y),z];g.add(o,M)
    a=Geo();a.lathe('bodyblue',(0,0,0),[(.056,0),(.056,.018),(.049,.024)],28);a.lathe('led',(0,.0225,0),[(.049,.001),(.043,.003)],28);a.lathe('push',(0,.012,0),[(.043,.010),(.040,.024),(.028,.034),(0,.038)],28);rot(a,.0,-327,.092)
    b=Geo();b.lathe('chrome',(0,0,0),[(.046,0),(.046,.010),(.040,.016),(.040,.034),(.044,.040),(.044,.054),(.030,.062),(0,.066)],24);rot(b,.174,-353,.088)
    # ガラス
    q('gloss',-.206,.206,-200,205,.0245,.0245)
    return g
def chair():
    g=Geo();g.lathe('chrome',(0,0,0),[(.19,0),(.19,.008),(.05,.028),(.034,.05)],28);g.cyl('chrome',(0,.04,0),(0,.44,0),.03,16,caps=False);g.cyl('black_matte',(0,.40,0),(0,.455,0),.07,16)
    g.box('black_matte',(0,.468,0),(.40,.04,.40),.016)
    # 座面：ふっくら
    N=10
    def se(u,v,k,y):return None
    def cush(m,cy,w,d,h,e=3.2):
        rings=[(0,1.0,-.0),(.25,1.03,.2),(.55,1.0,.75),(.8,.86,1.0),(1.0,.0,1.06)];n=32;pr=None
        for t,s,hh in rings:
            cur=[]
            for i in range(n):
                a=2*math.pi*i/n;c,q=math.cos(a),math.sin(a);r=(abs(c)**e+abs(q)**e)**(-1/e);cur.append((c*r*w/2*s,cy+hh*h,q*r*d/2*s))
            if pr:
                for i in range(n):
                    j=(i+1)%n;p=[pr[i],pr[j],cur[j],cur[i]][::-1]
                    if s==0:p=[pr[i],pr[j],cur[i]][::-1]
                    g.poly(m,p,None,True)
            pr=cur
    cush('red',.485,.42,.42,.062)
    # 背もたれ（曲面）
    n=12;R=.30
    def bp(t,y,o):
        a=(t-.5)*1.5;q=(y-.60)/.42;w=1-.10*q*q;return (R*math.sin(a)*w*1.0+0,y,.215-(1-math.cos(a))*R*.62+ (y-.55)*.12+o)
    Y=[.60,.66,.76,.88,.98,1.03]
    for i in range(n):
        for a,b in zip(Y,Y[1:]):
            m='black_shell'
            t0,t1=i/n,(i+1)/n;g.poly(m,[bp(t0,a,.028),bp(t1,a,.028),bp(t1,b,.028),bp(t0,b,.028)],None,True);mm='red' if .10<(t0+t1)/2<.90 and .65<(a+b)/2<.99 else 'black_shell'
            g.poly(mm,[bp(t1,a,0),bp(t0,a,0),bp(t0,b,0),bp(t1,b,0)],None,True)
    for i in range(n):
        for y,f in((Y[0],0),(Y[-1],1)):
            p=[bp(i/n,y,0),bp((i+1)/n,y,0),bp((i+1)/n,y,.028),bp(i/n,y,.028)];g.poly('ring',p[::-1] if f else p,None,True)
    for t in(0,1):
        for a,b in zip(Y,Y[1:]):p=[bp(t,a,0),bp(t,b,0),bp(t,b,.028),bp(t,a,.028)];g.poly('ring',p if t else p[::-1],None,True)
    g.box('black_matte',(0,.535,.205),(.07,.17,.022),.006)
    return g
def datalamp():
    g=Geo();w,h=.50,.255;a=.0
    g.box('dl_body',(0,0,.03),(w,h,.09),.018);g.quad('dl_face',(-.225,-.088,.0765),(.45,0,0),(0,.176,0),[(0,0),(1,0),(1,1),(0,1)])
    g.box('dl_led',(0,.118,.055),(.44,.022,.05),.008);return g
MODELS=dict(slot=slot(),pachi=pachi(),chair=chair(),datalamp=datalamp())
# 実行時に置くもの：椅子の位置
for m in L['machines']:pass
if __name__=='__main__':
    for k,g in dict(hall=hall,ext=ext,lit=lit,glass=glass,**MODELS).items():print(k,g.tris(),g.mats)
    print(len(L['machines']),len(lamps))
    json.dump(L,open('layout.json','w'),separators=(',',':'))
