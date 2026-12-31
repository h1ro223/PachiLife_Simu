import sys,time
from bl import *
import bmesh
def prep(o,ang=66,mar=.0012):
    me=o.data;bm=bmesh.new();bm.from_mesh(me);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=2e-4);bm.to_mesh(me);bm.free()
    if 'lm' not in me.uv_layers:me.uv_layers.new(name='lm')
    me.uv_layers.active=me.uv_layers['lm'];bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(ang),island_margin=mar,area_weight=0,correct_aspect=False,scale_to_bounds=False);bpy.ops.object.mode_set(mode='OBJECT')
def bake(o,res,spp,name):
    im=bpy.data.images.new('lm_'+name,res,res,float_buffer=True,alpha=True);im.colorspace_settings.name='Non-Color'
    for m in o.data.materials:
        n=m.node_tree.nodes;t=n.get('BAKE') or n.new('ShaderNodeTexImage');t.name='BAKE';t.image=im;n.active=t;t.select=True
    sc=bpy.context.scene;sc.cycles.samples=spp;sc.render.bake.margin=8;sc.render.bake.margin_type='EXTEND';sc.render.bake.use_clear=True
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;o.data.uv_layers.active=o.data.uv_layers['lm']
    # 金属の面は拡散光が0になるので、焼く間だけ金属を切る
    sv=[]
    for m in o.data.materials:
        b=m.node_tree.nodes['Principled BSDF'];sv.append((b,b.inputs['Metallic'].default_value));b.inputs['Metallic'].default_value=0
    t0=time.time();bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=8,use_clear=True)
    for b,v in sv:b.inputs['Metallic'].default_value=v
    a=np.empty(res*res*4,'f');im.pixels.foreach_get(a);a=a.reshape(res,res,4)[::-1];np.save(f'lm_{name}.npy',a.astype('f2'));print('BAKED',name,time.time()-t0,'mean',a[...,:3].mean(),'cover',(a[...,3]>0).mean(),'p99',np.percentile(a[...,:3],[50,90,99,99.9]))
if __name__=='__main__':
    q=float(sys.argv[1]) if len(sys.argv)>1 else 1
    O=build();prep(O['hall']);prep(O['ext'],mar=.004)
    # 椅子を退けた床も自然に見えるよう、椅子は焼き込みに含める（実行時も固定）
    bpy.ops.wm.save_as_mainfile(filepath='/home/claude/work/bl/scene.blend')
    bake(O['hall'],int(2048*q),int(sys.argv[2]) if len(sys.argv)>2 else 64,'hall');bake(O['ext'],int(1024*q),int(sys.argv[2]) if len(sys.argv)>2 else 64,'ext')
