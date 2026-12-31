from human import *
S={}
S['m1']=dict(sex='male',v=body('male','young','average',h=1.72),hair='short',loose=.020)
S['m2']=dict(sex='male',v=(body('male','young','max',h=1.70)*.45+body('male','young','average',h=1.70)*.55),hair='short',cap=True,loose=.018,beard=True,skin=(.76,.54,.41))
S['m3']=dict(sex='male',v=body('male','old','average',h=1.65),hair='short',loose=.016,skin=(.74,.53,.41),mask=True)
S['m4']=dict(sex='male',v=body('male','young','min',h=1.74),hair='short',loose=.024,mask=True,skin=(.83,.62,.48))
S['f1']=dict(sex='female',v=body('female','young','average',h=1.59),hair='long',loose=.017,mask=True,skin=(.88,.66,.54))
S['f2']=dict(sex='female',v=body('female','old','average',h=1.55),hair='short',loose=.018,skin=(.80,.60,.48))
if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t=sys.argv[1]
    P=make('m1',S['m1'],lambda v:sit(v,hands=((.160,1.005,.345),(-.040,1.005,.360))),7400);print([(p[0],len(p[1]),len(p[3])) for p in P])
    # 確認用レンダー
    PAL={'skin':None,'eye':None,'top':(.12,.2,.35),'bottom':(.05,.05,.07),'shoe':(.6,.6,.6),'hair':(.02,.015,.012),'mask':(.9,.9,.92),'cap':(.4,.05,.05)}
    def show(P,x,rot=0):
        for nm,p,n,tr,c in P:
            me=bpy.data.meshes.new(nm);cr,sr=math.cos(rot),math.sin(rot);me.from_pydata([(x+a*cr+b*sr,-(b*cr-a*sr),h) for a,h,b in p],[],[tuple(map(int,q)) for q in tr]);me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));at=me.color_attributes.new('c','FLOAT_COLOR','POINT');at.data.foreach_set('color',np.concatenate([c,np.ones((len(c),1))],1).astype('f').ravel())
            m=bpy.data.materials.new(nm);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=.7
            if PAL[nm]:b.inputs['Base Color'].default_value=(*PAL[nm],1)
            else:
                k=m.node_tree.nodes.new('ShaderNodeVertexColor');k.layer_name='c';g=m.node_tree.nodes.new('ShaderNodeGamma');g.inputs[1].default_value=2.2;m.node_tree.links.new(k.outputs[0],g.inputs[0]);m.node_tree.links.new(g.outputs[0],b.inputs['Base Color'])
            me.materials.append(m);o=bpy.data.objects.new(nm,me);bpy.context.scene.collection.objects.link(o)
    show(P,0);show(P,1.0,2.6);show(make('c',S['m2'],lambda v:sit(v),7400,2),7.0,2.4);show(make('f1',S['f1'],lambda v:sit(v),6500,2),2.0,.3);show(make('f1b',S['f1'],lambda v:sit(v),6500,2),3.0,3.0);show(make('w',S['m4'],lambda v:walk(v,1.0),6500,3),4.0,.6);show(make('s',S['m2'],lambda v:stand(v),6500,4),5.0,0);show(make('o',S['m3'],lambda v:sit(v),6500,5),6,2.2)
    sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=24;sc.cycles.use_denoising=True;w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.75,.7,1);w.node_tree.nodes['Background'].inputs[1].default_value=.7
    l=bpy.data.lights.new('l','AREA');l.energy=300;l.size=3;o=bpy.data.objects.new('l',l);o.location=(3,-3,4);sc.collection.objects.link(o)
    c=bpy.data.cameras.new('c');o=bpy.data.objects.new('c',c);sc.collection.objects.link(o);o.location=(3,-6.5,1.3) if t=='t' else (float(sys.argv[2]),-.95,float(sys.argv[3])) if t=='c' else (.75,-1.9,1.35);o.rotation_euler=(math.pi/2-(.05 if t=='t' else .12),0,0);c.lens=32;sc.camera=o;sc.render.resolution_x,sc.render.resolution_y=(1900,560) if t=='t' else (1400,900);sc.render.filepath='/home/claude/work/shots/hum.png';bpy.ops.render.render(write_still=True)
