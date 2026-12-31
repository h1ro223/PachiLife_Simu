# 精肉店のバイト用の絵（背景・お肉・お客さん）を作る
import sys;sys.path.insert(0,'/home/claude/work/bl');sys.path.insert(0,'/home/claude/work/hum')
import numpy as np, math, os, json, random
from PIL import Image
OUT='/home/claude/pachilife_simu/assets/job/';TMP='/home/claude/work/job/';os.makedirs(TMP,exist_ok=True);os.makedirs(OUT,exist_ok=True)
import tex as TXM
from tex import fn,mix,c,smp
N=512
def meats():
    TXM.N=512;Y,X=np.mgrid[0:N,0:N].astype(float);n=lambda b,s,ax=1,ay=1:fn(N,b,s,ax,ay)
    def sv(a,nm):Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).save(TMP+nm+'.png')
    base=lambda h:np.broadcast_to(c(h),(N,N,3))
    # 豚バラ：赤身と脂の層
    t=(Y+n(3,1)*22+n(2.2,2)*5)/N;l=np.sin(t*2*np.pi*4.5)+.35*n(2.4,3);o=mix(base('#d9747a'),c('#fbeee6'),1/(1+np.exp(-(l-.15)*7)));o=o*(1+n(1.2,4)*.03)[...,None];sv(o,'m0')
    # 牛：赤に細かいサシ
    v=np.exp(-np.abs(smp(n(2.3,11),X+n(3,12)*20,Y+n(3,13)*20))*11);v2=np.exp(-np.abs(n(1.9,14))*16)*.6;o=mix(base('#a81f28'),c('#f6e0d6'),np.clip(v*.8+v2*.5,0,1));e=np.clip((np.abs(Y/N-.5)-.41+n(3,15)*.02)*22,0,1);o=mix(o,c('#fbf0e4'),e);sv(o*(1+n(1,16)*.03)[...,None],'m1')
    # 鶏：淡いピンク＋黄色い皮
    o=mix(base('#eeb9a6'),c('#e0907e'),.5+.3*n(3,21)+.15*n(1.6,22,1,.2));o=mix(o,c('#f6e2b8'),np.clip((n(3,23)-.75)*2,0,1));sv(o,'m2')
    # ひき肉：つぶつぶ
    o=mix(base('#c24a48'),c('#f3d6cc'),np.clip(.32+.34*n(1.0,31),0,1));sv(o,'m3')
    # 豚こま
    v=np.clip(n(2.6,41)*.9-.55,0,1);o=mix(base('#e08b8a'),c('#fbeee8'),v);o=mix(o,c('#cc6a6c'),np.clip(n(2.4,42)*.4-.1,0,1));sv(o,'m4')
meats()
import bpy;from kit import *;import bl
from mathutils import Vector
from gen import *
def mat(n,col=None,tex=None,rough=.4,metal=0,emit=0,ss=0,scale=1):
    m=bl.mk(n,tex=tex,col=col,rough=rough,metal=metal,emit=emit,ecol=col if emit else None,scale=scale);b=m.node_tree.nodes['Principled BSDF']
    if ss:b.inputs['Subsurface Weight'].default_value=ss;b.inputs['Subsurface Radius'].default_value=(.02,.006,.004);b.inputs['Coat Weight'].default_value=.35;b.inputs['Coat Roughness'].default_value=.2
    return m
hx=bl.hx
def slice_geo(kind,r,small=False):
    """薄切り肉1枚（波うちと折れ）。中心原点・上向き"""
    g=[];nx,nz=(34,22);L,W=[(.17,.055),(.13,.085),(.10,.075),(.09,.07),(.085,.05)][kind];
    if small:L*=.45;W*=.55
    ph=[r.uniform(0,6.28) for _ in range(8)];am=[.010,.013,.0,.0,.012][kind];th=[.0022,.002,.024,.022,.0024][kind];V=[];F=[];U=[]
    fold=r.uniform(-.2,.35) if kind in(0,1,4) else 9
    for s in(1,-1):
        for j in range(nz+1):
            for i in range(nx+1):
                u,v=i/nx*2-1,j/nz*2-1;a=math.atan2(v,u);rr=1+.05*math.sin(a*3+ph[0])+.05*math.sin(a*5+ph[1])
                if kind in(2,3,4):k=max(abs(u),abs(v));q=(u*u+v*v)**.5+1e-6;u2,v2=u/q*k,v/q*k;u,v=(u2*.75+u*.25)*rr,(v2*.75+v*.25)*rr
                x,z=u*L/2*(1+.05*math.sin(v*4+ph[2])),v*W/2*(1+.10*math.sin(u*5+ph[3]));ed=max(0,1-max(abs(i/nx*2-1),abs(j/nz*2-1))**(5 if th>.01 else 12));y=am*(math.sin(x*70+ph[4])*.6+math.sin(x*120+z*60+ph[5])*.35+math.sin(z*80+ph[6])*.4)
                if kind==2:y+=.006*math.sin(x*90+ph[4])*math.cos(z*70+ph[5])
                if kind==3:y+=.004*(math.sin(x*900+z*200)+math.sin(z*800-x*300+ph[2]))*.28
                y+=s*th*ed
                if u>fold and fold<8:  # 折り返し
                    t=(u-fold)*L/2;R=.008;an=min(math.pi,t/R);xx=fold*L/2+R*math.sin(an);yy=R*(1-math.cos(an));rest=max(0,t-math.pi*R);x=xx-rest;y=y*(1 if an<1.5 else .6)+yy
                V.append((x,y,z));U.append((i/nx*.96+.02,j/nz*W/L*1.4+ph[7]*.05))
    o=(nx+1)*(nz+1)
    for s in(0,1):
        for j in range(nz):
            for i in range(nx):
                a=s*o+j*(nx+1)+i;q=(a,a+nx+1,a+nx+2,a+1);F.append(q if s==0 else q[::-1])
    for i in range(nx):F+= [(i+1,i,i+o,i+1+o),(nz*(nx+1)+i,nz*(nx+1)+i+1,nz*(nx+1)+i+1+o,nz*(nx+1)+i+o)]
    for j in range(nz):a=j*(nx+1);b=a+nx;F+=[(a,a+nx+1,a+nx+1+o,a+o),(b+nx+1,b,b+o,b+nx+1+o)]
    me=bpy.data.meshes.new('s');me.from_pydata([(x,-z,y) for x,y,z in V],[],F);uv=me.uv_layers.new(name='uv0');uv.data.foreach_set('uv',np.array([U[k] for f in F for k in f],'f').ravel());me.polygons.foreach_set('use_smooth',[True]*len(F));me.materials.append(mat('meat%d'%kind,tex=TMP+'m%d.png'%kind,rough=.42,ss=.12));me.update();return me
def obj(me,x=0,y=0,z=0,ry=0,rx=0,sc=1):
    o=bpy.data.objects.new('o',me);bpy.context.scene.collection.objects.link(o);o.location=(x,-z,y);o.rotation_euler=(rx,0,ry);o.scale=(sc,)*3;return o
def setup(sp,world=(.9,.85,.8),ws=.6):
    sc=bpy.context.scene;w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;b=w.node_tree.nodes['Background'];b.inputs[0].default_value=(*world,1);b.inputs[1].default_value=ws;sc.render.engine='CYCLES';sc.cycles.samples=sp;sc.cycles.use_denoising=True;sc.cycles.max_bounces=6;sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.render.image_settings.file_format='PNG'
def cam(p,q,fov,res,path,film=False,ex=0,vert=False):
    sc=bpy.context.scene;cd=bpy.data.cameras.new('c');o=bpy.data.objects.new('cam',cd);sc.collection.objects.link(o);P=Vector((p[0],-p[2],p[1]));Q=Vector((q[0],-q[2],q[1]));o.location=P;o.rotation_euler=(Q-P).to_track_quat('-Z','Y').to_euler();cd.sensor_fit='VERTICAL';cd.angle=math.radians(fov);cd.clip_start=.02;cd.dof.use_dof=bool(vert);cd.dof.focus_distance=vert or 1;cd.dof.aperture_fstop=.62;sc.camera=o;sc.render.resolution_x,sc.render.resolution_y=res;sc.render.film_transparent=film;sc.render.image_settings.color_mode='RGBA' if film else 'RGB';sc.view_settings.exposure=ex;sc.render.filepath=path;bpy.context.view_layer.update()
    from bpy_extras.object_utils import world_to_camera_view as W
    pj=lambda x,y,z:(lambda k:(k.x*res[0],(1-k.y)*res[1]))(W(sc,o,Vector((x,-z,y))));bpy.ops.render.render(write_still=True);return pj
def area(x,y,z,e,s,col=(1,.9,.78),look=None):
    l=bpy.data.lights.new('l','AREA');l.energy=e;l.size=s;l.color=col;o=bpy.data.objects.new('l',l);bpy.context.scene.collection.objects.link(o);o.location=(x,-z,y)
    if look:o.rotation_euler=(Vector((look[0],-look[2],look[1]))-o.location).to_track_quat('-Z','Y').to_euler()
what=sys.argv[1:]
R=random.Random(4)
if 'meat' in what:
    A=Image.new('RGBA',(1280,1200))
    for k in range(5):
        for v in range(4):
            bl.clean();setup(40,ws=.55);area(.3,.8,.3,9,.5,look=(0,0,0));area(-.5,.6,-.4,4,.4,(1,.95,.9),look=(0,0,0))
            if k==3:
                for q in range(9):obj(slice_geo(3,R,True),R.uniform(-.03,.03),.012+R.uniform(0,.014),R.uniform(-.022,.022),R.uniform(0,6),0,.8)
            else:
                me=slice_geo(k,R);P=np.array([x.co[:] for x in me.vertices]);m0=(P.max(0)+P.min(0))/2;[setattr(x,'co',(x.co[0]-m0[0],x.co[1]-m0[1],x.co[2])) for x in me.vertices];obj(me,0,.012,0,R.uniform(-.35,.35)+(math.pi if v%2 else 0))
            cam((0,.45,.62),(0,0.008,0),[8.0,6.6,7.6,6.6,4.8][k],(320,240),TMP+'s.png',True,ex=.25);A.paste(Image.open(TMP+'s.png').convert('RGBA'),(v*320,k*240))
    A.save(OUT+'meat.webp',quality=90,method=6);A.save('/home/claude/work/shots/meat.png')
if 'cust' in what:
    import colorsys
    C=[('m1',0,'#28405e','#15151a',.15),('f1',0,'#c7a98a','#2a1a12',-.12),('f2',0,'#7a5a86','#6b5f58',.1),('m3',0,'#6a6e5a','#8a857d',-.1),('m4',0,'#b0492e','#120d0a',.12),('m2',0,'#3a3a40','#1a1410',-.08)]
    A=Image.new('RGBA',(1536,1280))
    for i,(k,_,tc,hc,ry) in enumerate(C):
        bl.clean();setup(56,(.95,.88,.8),.55);cfg=dict(S[k]);cfg['hlen']=.0
        if k in('f1','m4'):cfg['mask']=(k=='m4')
        P=make('c',cfg,lambda v:stand(v),60000,i+3)
        cols={'top':hx(tc),'bottom':(.04,.04,.05),'shoe':(.1,.1,.1),'hair':hx(hc),'mask':(.9,.9,.92),'cap':hx('#2a3a5a')}
        for nm,p,n,tr,cc in P:
            cr,sr=math.cos(ry),math.sin(ry);me=bpy.data.meshes.new(nm);me.from_pydata([(a*cr+b*sr,-(b*cr-a*sr),h) for a,h,b in p],[],[tuple(map(int,q)) for q in tr]);me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
            if nm in cols:m=mat(nm,col=cols[nm],rough=.5 if nm=='hair' else .85)
            else:
                at=me.color_attributes.new('c','FLOAT_COLOR','POINT');at.data.foreach_set('color',np.concatenate([cc,np.ones((len(cc),1))],1).astype('f').ravel());m=mat(nm,col=(1,1,1),rough=.5);t=m.node_tree;q=t.nodes.new('ShaderNodeVertexColor');q.layer_name='c';g=t.nodes.new('ShaderNodeGamma');g.inputs[1].default_value=2.2;t.links.new(q.outputs[0],g.inputs[0]);t.links.new(g.outputs[0],t.nodes['Principled BSDF'].inputs['Base Color']);t.nodes['Principled BSDF'].inputs['Subsurface Weight'].default_value=.08;t.nodes['Principled BSDF'].inputs['Subsurface Radius'].default_value=(.02,.008,.005)
            if nm in('hair','top') and not m.node_tree.nodes.get('DT'):
                t=m.node_tree;gc=t.nodes.new('ShaderNodeTexCoord');gc.name='DT';mp=t.nodes.new('ShaderNodeMapping');t.links.new(gc.outputs['Object'],mp.inputs[0]);bs=t.nodes['Principled BSDF'];bu=t.nodes.new('ShaderNodeBump')
                if nm=='hair':
                    mp.inputs['Scale'].default_value=(260,120,9);nt=t.nodes.new('ShaderNodeTexNoise');nt.inputs['Scale'].default_value=1;t.links.new(mp.outputs[0],nt.inputs[0]);bu.inputs['Strength'].default_value=.9;bu.inputs['Distance'].default_value=.004;t.links.new(nt.outputs[0],bu.inputs['Height']);bs.inputs['Roughness'].default_value=.42
                else:
                    nt=t.nodes.new('ShaderNodeTexNoise');nt.inputs['Scale'].default_value=9;nt.inputs['Detail'].default_value=3;t.links.new(mp.outputs[0],nt.inputs[0]);bu.inputs['Strength'].default_value=.55;bu.inputs['Distance'].default_value=.03;t.links.new(nt.outputs[0],bu.inputs['Height'])
                    if i in(1,0,3,5):   # ボーダー・チェック・ジャケット
                        sx=t.nodes.new('ShaderNodeSeparateXYZ');t.links.new(mp.outputs[0],sx.inputs[0]);mx=t.nodes.new('ShaderNodeMix');mx.data_type='RGBA';mx.inputs[6].default_value=(*cols['top'],1);mx.inputs[7].default_value=(*{1:(.03,.05,.12),0:(.55,.50,.42),3:(.02,.02,.02),5:(.45,.44,.42)}[i],1)
                        def band(o,f,w):
                            a=t.nodes.new('ShaderNodeMath');a.operation='MULTIPLY';a.inputs[1].default_value=f;t.links.new(sx.outputs[o],a.inputs[0]);b=t.nodes.new('ShaderNodeMath');b.operation='FRACT';t.links.new(a.outputs[0],b.inputs[0]);d=t.nodes.new('ShaderNodeMath');d.operation='LESS_THAN';d.inputs[1].default_value=w;t.links.new(b.outputs[0],d.inputs[0]);return d
                        if i==1:t.links.new(band(2,22,.42).outputs[0],mx.inputs[0])
                        elif i==0:
                            a,b=band(2,13,.14),band(0,13,.14);q=t.nodes.new('ShaderNodeMath');q.operation='ADD';q.use_clamp=True;t.links.new(a.outputs[0],q.inputs[0]);t.links.new(b.outputs[0],q.inputs[1]);h=t.nodes.new('ShaderNodeMath');h.operation='MULTIPLY';h.inputs[1].default_value=.75;t.links.new(q.outputs[0],h.inputs[0]);t.links.new(h.outputs[0],mx.inputs[0])
                        else:
                            a=t.nodes.new('ShaderNodeMath');a.operation='ABSOLUTE';t.links.new(sx.outputs[0],a.inputs[0]);b=t.nodes.new('ShaderNodeMath');b.operation='LESS_THAN';b.inputs[1].default_value=.009;t.links.new(a.outputs[0],b.inputs[0]);t.links.new(b.outputs[0],mx.inputs[0])
                        t.links.new(mx.outputs[2],bs.inputs['Base Color'])
                t.links.new(bu.outputs[0],bs.inputs['Normal'])
            me.materials.append(m);o=bpy.data.objects.new(nm,me);bpy.context.scene.collection.objects.link(o)
        area(.8,2.4,1.8,60,1.2,look=(0,1.4,0));area(-1.6,2,-.6,45,.8,(1,.75,.5),look=(0,1.4,0));top=S[k]['v'][FG_idx['body']][:,1].max()
        cam((0,top-.16,2.6),(0,top-.30,0),19,(512,640),TMP+'c.png',True,ex=.2);A.paste(Image.open(TMP+'c.png').convert('RGBA'),((i%3)*512,(i//3)*640))
    A.save(OUT+'cust.webp',quality=90,method=6);A.save('/home/claude/work/shots/cust.png')
if 'bg' in what:
    bl.clean();sp=int(what[what.index('bg')+1]);g=Geo();E=Geo()
    # 作業台・はかり
    g.box('steel',(0,.90,.12),(4.4,.05,.86),.006);g.box('white',(0,.985,-.06),(.40,.10,.34),.02);g.box('white',(0,1.03,.10),(.34,.03,.06),.01)
    g.box('steel2',(0,1.052,-.075),(.42,.012,.30),.006);[g.box('steel2',(x,1.066,z),(a,.02,b),.004) for x,z,a,b in((0,-.222,.42,.008),(-.207,-.075,.008,.30),(.207,-.075,.008,.30))]
    g.poly('black',[(-.12,.955,.118),(.12,.955,.118),(.12,1.02,.098),(-.12,1.02,.098)])
    # 肉のトレー5つ（手前）
    for k in range(5):
        x=(k-2)*.46;z=.33
        for d,e in(((0,0,0),(.40,.012,.27)),((0,.02,-.135),(.40,.045,.008)),((0,.02,.135),(.40,.045,.008)),((-.2,.02,0),(.008,.045,.27)),((.2,.02,0),(.008,.045,.27))):g.box('tray',(x+d[0],.935+d[1],z+d[2]),e,.004)
    # ショーケースの上（お客さん側）
    g.box('glasscase',(0,1.10,-.62),(4.4,.03,.42),.008);g.box('woodtop',(0,1.135,-.80),(4.4,.045,.16),.01);g.box('white',(0,.62,-.60),(4.4,.9,.40),.01)
    for i,x in enumerate((-1.15,-.62,.62,1.15)):g.box('card',(x,1.18,-.66),(.16,.10,.006),.002)
    # 向かいの商店街
    g.quad('ground',(-9,0,-1),(18,0,0),(0,0,-9))
    r=random.Random(8);x=-8
    while x<8:
        w=r.uniform(1.9,2.8);cl=r.choice(['s0','s1','s2','s3']);g.box(cl,(x+w/2,3.0,-6.2),(w-.06,1.0,.3),.01);g.box('wallb',(x+w/2,4.6,-6.3),(w-.06,2.2,.2),.01);E.quad('shop%d'%r.randrange(3),(x+.1,.1,-6.35),(w-.26,0,0),(0,2.3,0));E.quad('sign',(x+w*.2,2.78,-6.04),(w*.6,0,0),(0,.42,0))
        for q in range(5):g.box(r.choice(['s0','s1','s2','s3','card']),(x+.3+q*w/6,r.uniform(.4,.7),-5.9),(w/8,r.uniform(.2,.5),.3),.02)
        g.box('wood',(x+w/2,.22,-5.9),(w-.3,.42,.5),.01)          # 陳列台
        for q in range(3):
            g.box('wood',(x+w/2,.75+q*.5,-6.30),(w-.4,.03,.16),.004)
            for u in range(9):g.box(r.choice(['s0','s1','s2','s3','card']),(x+.35+u*(w-.7)/8,.86+q*.5,-6.28),(.10,r.uniform(.14,.28),.10),.01)
        for q in range(3):E.lathe('bulb',(x+w*(.25+.25*q),2.05,-5.6),[(.0,0),(.05,.04),(.05,.08),(0,.12)],10)
        # しま模様のひさし
        for q in range(8):g.poly('aw0' if q%2 else 'aw1',[(x+q*(w-.06)/8,2.35,-5.2),(x+(q+1)*(w-.06)/8,2.35,-5.2),(x+(q+1)*(w-.06)/8,2.62,-6.05),(x+q*(w-.06)/8,2.62,-6.05)])
        x+=w
    for i in range(9):   # ちょうちん
        X=-3.2+i*.8;E.lathe('lantern' if i%2 else 'lantern2',(X,1.98,-2.6),[(.05,0),(.11,.05),(.13,.13),(.11,.21),(.05,.26)],18)
    for z in(-3,-5):E.box('tube',(0,4.6,z),(9,.05,.12))
    g.box('wallw',(-2.35,1.8,-.4),(.1,3.6,2.4));g.box('wallw',(2.35,1.8,-.4),(.1,3.6,2.4));g.box('wood',(0,2.86,-.9),(4.8,.34,.16),.01);E.box('tube2',(0,2.62,-.35),(3.2,.03,.05))
    MT=dict(steel=((.42,.43,.45),.30,1),steel2=((.75,.76,.78),.22,1),white=((.86,.86,.84),.3,0),black=((.01,.02,.012),.2,0),tray=((.82,.84,.86),.3,.2),glasscase=((.7,.78,.8),.08,.3),woodtop=((.42,.24,.12),.35,0),card=((.95,.9,.75),.6,0),ground=((.30,.27,.25),.5,0),s0=((.45,.08,.05),.5,0),s1=((.05,.18,.32),.5,0),s2=((.08,.28,.14),.5,0),s3=((.6,.36,.08),.5,0),wallb=((.4,.36,.32),.8,0),aw0=((.85,.82,.78),.7,0),aw1=((.6,.1,.08),.7,0),wallw=((.75,.7,.62),.7,0),wood=((.25,.13,.07),.5,0))
    EM2=dict(shop0=((1,.62,.30),.62),shop1=((1,.74,.45),.75),shop2=((.95,.52,.26),.5),sign=((1,.86,.6),1.5),bulb=((1,.80,.5),14),lantern=((1,.28,.12),2.4),lantern2=((1,.78,.5),2.6),tube=((1,.93,.82),7),tube2=((1,.95,.88),14))
    def mesh(G):
        me=bpy.data.meshes.new('g');me.from_pydata([(v[0],-v[2],v[1]) for v in G.v],[],G.f);uv=me.uv_layers.new(name='uv0');uv.data.foreach_set('uv',np.array([u for f in G.uv for u in f],'f').ravel())
        for n in G.mats:
            if n in MT:q=MT[n];me.materials.append(mat('J'+n,col=q[0],rough=q[1],metal=q[2]))
            else:q=EM2[n];me.materials.append(mat('J'+n,col=q[0],emit=q[1]))
        me.polygons.foreach_set('material_index',G.m);me.polygons.foreach_set('use_smooth',G.sm);return me
    obj(mesh(g));obj(mesh(E));area(0,2.5,.5,38,1.6,look=(0,.9,0));area(0,2.6,-1.2,26,1.4,(1,.86,.7),look=(0,1.2,-2))
    for k in range(5):
        x0=(k-2)*.46;n=[34,34,16,46,56][k]
        for q in range(n):
            if k in(0,1):x=x0-.10+.20*(q%2);z=.22+.21*((q//2)/(n/2-1));y=.952+.004*(q%3);obj(slice_geo(k,R),x,y,z,R.uniform(-.12,.12)+math.pi/2*0,-.45 if False else 0,1.0)
            else:obj(slice_geo(k,R,k==3),x0+R.uniform(-.13,.13),.95+R.uniform(0,.045),.33+R.uniform(-.075,.075),R.uniform(0,6.3))
    setup(sp,(.5,.45,.42),.35);J={}
    for key,res,p,q,fov in(('l',(1600,900),(0,1.62,1.02),(0,1.16,-.6),50),('p',(1000,1700),(0,1.70,1.12),(0,1.11,-.5),66)):
        pj=cam(p,q,fov,res,TMP+f'bg_{key}.png',ex=.02,vert=1.18);Image.open(TMP+f'bg_{key}.png').convert('RGB').save(OUT+f'bg_{key}.webp',quality=90,method=6);Image.open(TMP+f'bg_{key}.png').convert('RGB').save(f'/home/claude/work/shots/bg_{key}.png')
        a,b=pj(0,1.06,-.075),pj(.21,1.06,-.075);L0,L1=pj(-.115,1.018,.099),pj(.115,.957,.118);cb,ct=pj(0,.95,-1.45),pj(0,1.72,-1.45);ed=pj(0,1.158,-.88)
        J[key]=dict(pan=[round(a[0]),round(a[1]),round((b[0]-a[0])*2)],lcd=[round(L0[0]),round(L0[1]),round(L1[0]-L0[0]),round(L1[1]-L0[1])],cust=[round(cb[0]),round(cb[1]),round((cb[1]-ct[1])*1.12)],edge=round(ed[1]))
    json.dump(J,open(OUT+'job.json','w'));print(J)
