import bpy, sys, json, math, numpy as np, os
import hall as HL; from kit import *; from mats import M, hx
from mathutils import Matrix, Vector
A='/home/claude/work/art/out/';TX='/home/claude/work/bl/tex/'
EM=dict(cove_in=((1,.8,.55),2),em_cove=((1,.80,.55),9),em_down=((1,.88,.72),12),em_brand=((1,.33,.13),6),em_seg=((1,.2,.1),4),em_shelf=((1,.86,.66),9),em_ring=((1,.84,.62),7),neon=((1,.36,.16),9),neon_w=((1,.9,.78),6),em_line=((1,.45,.2),8),em_shop0=((1,.85,.6),1.6),em_shop1=((.75,.88,1),1.4),em_shop2=((1,.7,.45),1.3),em_street=((1,.9,.75),14))
SLOTIMG=dict(aime='slot_aime',gogo='slot_gogo',funky2='slot_funky2',god='slot_god')
def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def img(p,cs='sRGB'):
    i=bpy.data.images.load(p,check_existing=True);i.colorspace_settings.name=cs;return i
def mk(name,tex=None,col=None,rough=.5,metal=0,scale=1,emit=0,ecol=None,alpha=False,lm=False):
    m=bpy.data.materials.get(name)
    if m:return m
    m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;b=n['Principled BSDF']
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    if tex:
        t=n.new('ShaderNodeTexImage');t.image=img(tex);uv=n.new('ShaderNodeUVMap');uv.uv_map='uv0';mp=n.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(1/scale,1/scale,1);l.new(uv.outputs[0],mp.inputs[0]);l.new(mp.outputs[0],t.inputs[0])
        if emit:
            b.inputs['Base Color'].default_value=(0,0,0,1)
            if ecol:
                x=n.new('ShaderNodeMix');x.data_type='RGBA';x.blend_type='MULTIPLY';x.inputs[0].default_value=1;l.new(t.outputs[0],x.inputs[6]);x.inputs[7].default_value=(*ecol,1);l.new(x.outputs[2],b.inputs['Emission Color'])
            else:l.new(t.outputs[0],b.inputs['Emission Color'])
            b.inputs['Emission Strength'].default_value=emit
        else:l.new(t.outputs[0],b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value=(*(col or (.5,.5,.5)),1)
        if emit:b.inputs['Base Color'].default_value=(0,0,0,1);b.inputs['Emission Color'].default_value=(*ecol,1);b.inputs['Emission Strength'].default_value=emit
    return m
def material(n,kind=None):
    if n in M:
        c,s,r,mt=M[n]
        return mk(n,tex=TX+c+'.jpg',scale=s,rough=r,metal=mt) if s else mk(n,col=hx(c),rough=r,metal=mt)
    if n in('neon','neon_w'):return mk(n,tex=A+'poster.png',emit=EM[n][1],ecol=EM[n][0])
    if n in EM:return mk(n,emit=EM[n][1],ecol=EM[n][0])
    if n=='art':return mk(n,tex=A+'poster.png',rough=.4)
    if n=='art_em':return mk(n,tex=A+'poster.png',emit=1.5)
    if n=='city':return mk(n,tex=A+'poster.png',emit=1.6)
    if n=='glass':
        m=mk(n,col=(1,1,1),rough=.02);m.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.08;return m
    if n=='panel':return mk('panel_'+kind,tex=A+('pachi.png' if kind[:3]=='ryu' else SLOTIMG[kind]+'.png'),emit=1.25)
    if n=='led':return mk('led_'+kind,emit=5,ecol=dict(aime=(1,.12,.06),gogo=(1,.15,.5),funky2=(1,.45,.1),god=(1,.75,.2),ryu4=(.1,.25,1),ryu1=(.1,.25,1))[kind])
    if n=='frame':return mk('frame_'+kind,col=dict(aime=(.35,.01,.01),gogo=(.45,.02,.2),funky2=(.03,.03,.04),god=(.6,.4,.06))[kind],rough=.2,metal=.3)
    s=dict(body=('#101014',.35,0),deck=('#17181c',.25,.2),deckplate=('#b9bcc4',.3,.8),btn=('#f2f2f2',.3,0),btn_ring=('#c9ccd2',.2,1),btn_red=('#e01020',.2,0),knob=('#0a0a0a',.15,0),bodyblue=('#0c1a6a',.25,.3),silver=('#c6cad4',.25,.8),push=('#a00c12',.12,0),gloss=('#000000',.05,0),red=('#a81822',.4,0),black_shell=('#0e0e10',.3,0),ring=('#e06a3a',.4,0),dl_body=('#101014',.3,0),dl_face=('#0a1020',.3,0),dl_led=('#ff6a3a',.3,0))[n]
    if n in('btn','dl_led','push','ring','dl_face'):return mk(n,emit=dict(btn=1.6,dl_led=2.2,push=1.2,ring=.7,dl_face=.9)[n],ecol=hx(s[0]) if n!='dl_face' else (.08,.14,.35))
    if n=='gloss':
        m=mk(n,col=(1,1,1),rough=.03);m.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.04;return m
    return mk(n,col=hx(s[0]),rough=s[1],metal=s[2])
def mesh(name,g,kind=None):
    me=bpy.data.meshes.new(name);me.from_pydata([(v[0],-v[2],v[1]) for v in g.v],[],g.f)
    uv=me.uv_layers.new(name='uv0');uv.data.foreach_set('uv',np.array([u for f in g.uv for u in f],'f').ravel())
    for n in g.mats:me.materials.append(material(n,kind))
    me.polygons.foreach_set('material_index',g.m);me.polygons.foreach_set('use_smooth',g.sm);me.update();return me
def obj(name,me,M4=None):
    o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o)
    if M4 is not None:
        C=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1.]]);o.matrix_world=Matrix((C@M4@np.linalg.inv(C)).tolist())
    return o
def build(lights=True):
    clean();sc=bpy.context.scene;O={}
    for k in('hall','ext','lit','glass'):O[k]=obj(k,mesh(k,getattr(HL,k)))
    me={}
    for m in HL.L['machines']:
        t=m['type'];key='pachi' if t[:3]=='ryu' else 'slot'
        if t not in me:me[t]=mesh(t,HL.MODELS[key],t)
        R=T(m['x'],HL.YB,m['z'],math.pi/2*m['d']);obj('m%d'%m['id'],me[t],R)
        if 'chair' not in me:me['chair']=mesh('chair',HL.MODELS['chair']);me['dl']=mesh('dl',HL.MODELS['datalamp'])
        obj('c%d'%m['id'],me['chair'],T(m['x']+m['d']*.62,0,m['z'],math.pi/2*m['d']));obj('d%d'%m['id'],me['dl'],T(m['x'],1.745,m['z'],math.pi/2*m['d']))
    if lights:
        for i,(x,y,z,p,c) in enumerate(HL.lamps):
            d=bpy.data.lights.new('l%d'%i,'SPOT');d.energy=p*46;d.color=c;d.spot_size=math.radians(110);d.spot_blend=.9;d.shadow_soft_size=.05;o=bpy.data.objects.new('l%d'%i,d);sc.collection.objects.link(o);o.location=(x,-z,y)
    w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.03,.045,.10,1);w.node_tree.nodes['Background'].inputs[1].default_value=1.0
    sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.max_bounces=6;sc.cycles.diffuse_bounces=4;sc.cycles.caustics_reflective=False;sc.cycles.caustics_refractive=False;sc.cycles.sample_clamp_indirect=4;sc.render.threads_mode='FIXED';sc.render.threads=2
    return O
def shoot(path,pos,look,fov=70,res=(960,600),spp=48,ex=0):
    sc=bpy.context.scene;c=bpy.data.cameras.new('c');o=bpy.data.objects.new('cam',c);sc.collection.objects.link(o);p=Vector((pos[0],-pos[2],pos[1]));q=Vector((look[0],-look[2],look[1]));o.location=p;o.rotation_euler=(q-p).to_track_quat('-Z','Y').to_euler();c.angle=math.radians(fov);c.clip_start=.02;sc.camera=o
    sc.render.resolution_x,sc.render.resolution_y=res;sc.cycles.samples=spp;sc.cycles.use_denoising=True;sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=ex;sc.render.filepath=path;sc.render.image_settings.file_format='PNG';bpy.ops.render.render(write_still=True);bpy.data.objects.remove(o)
VIEWS=dict(aisle=((-1.9,1.55,5.2),(-1.9,1.35,-4)),entry=((2.2,1.6,7.3),(1.2,1.4,-3)),counter=((2.2,1.6,3.6),(7,1.4,-.6)),out=((-1.5,1.6,16.5),(1.2,2.4,7)),seat=((-1.9,1.3,1.2),(-3.4,1.15,1.65)),pach=((-5.3,1.35,2.6),(-7,1.2,1.7)),back=((-.5,1.6,-6.6),(-4,1.4,4)))
if __name__=='__main__':
    a=sys.argv[1:];build()
    for k in(a[0].split(',') if a else VIEWS):shoot(f'/home/claude/work/shots/bl_{k}.png',*VIEWS[k],spp=int(a[1]) if len(a)>1 else 32,res=(800,500))
