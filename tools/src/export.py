import sys
from bl import *
from bake import prep
from PIL import Image
from scipy import ndimage as nd
OUT='/home/claude/pachilife_simu/assets/hall/';os.makedirs(OUT,exist_ok=True)
def den(a,name):
    """OIDNでノイズを取る（無ければ軽いぼかし）"""
    c=np.nan_to_num(a[...,:3].astype('f4'));al=a[...,3]
    try:
        import oidn
        d=oidn.NewDevice();oidn.CommitDevice(d);f=oidn.NewFilter(d,'RTLightmap');src=np.ascontiguousarray(np.maximum(c,0),'f4');out=np.zeros_like(src);H,W=src.shape[:2]
        oidn.SetSharedFilterImage(f,'color',src,oidn.FORMAT_FLOAT3,W,H);oidn.SetSharedFilterImage(f,'output',out,oidn.FORMAT_FLOAT3,W,H);oidn.CommitFilter(f);oidn.ExecuteFilter(f);print('oidn',oidn.GetDeviceError(d),out.mean(),src.mean());assert out.mean()>0
        return out
    except Exception as e:
        print('no oidn',e)
        # 輝度の近い近傍だけを平均する簡易バイラテラル（島の外は無視）
        L=np.log1p(c*4);out=np.zeros_like(c);W=np.zeros(c.shape[:2]+(1,),'f4');m=(al>0).astype('f4')[...,None]
        base=nd.gaussian_filter(L*m,(1.2,1.2,0))/np.maximum(nd.gaussian_filter(m,(1.2,1.2,0)),1e-3)
        for dy in range(-3,4):
            for dx in range(-3,4):
                s=np.roll(c,(dy,dx),(0,1));sm=np.roll(m,(dy,dx),(0,1));sb=np.roll(base,(dy,dx),(0,1))
                w=np.exp(-(dx*dx+dy*dy)/7.)*np.exp(-((sb-base)**2).sum(-1,keepdims=True)/.012)*sm;out+=s*w;W+=w
        return np.where(W>1e-4,out/np.maximum(W,1e-4),c)
def lm(name):
    a=np.load(f'lm_{name}.npy').astype('f4');c=den(a,name);S=4.0
    e=np.clip(c/S,0,1);e=np.where(e<=.0031308,e*12.92,1.055*e**(1/2.4)-.055)
    Image.fromarray((e*255+.5).astype('uint8')).save(OUT+f'lm_{name}.webp',quality=93,method=6);print(name,a.shape,os.path.getsize(OUT+f'lm_{name}.webp'))
def ex(objs,f):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT+f,export_format='GLB',use_selection=True,export_materials='PLACEHOLDER' if False else 'EXPORT',export_image_format='NONE',export_yup=True,export_apply=False,export_normals=True,export_texcoords=True,export_animations=False)
    print(f,os.path.getsize(OUT+f))
if __name__=='__main__':
    what=sys.argv[1] if len(sys.argv)>1 else 'all'
    if what in('all','geo'):
        bpy.ops.wm.open_mainfile(filepath='/home/claude/work/bl/scene.blend');D=bpy.data.objects;bpy.data.objects.remove(D['lit']);obj('lit',mesh('lit',HL.lit));ex([D[k] for k in('hall','ext','lit','glass')],'hall.glb')
        clean();obs=[]
        for k,g in HL.MODELS.items():
            me=mesh(k,g,'aime' if k=='slot' else 'ryu4');bpy.context.view_layer.update();o=obj(k,me);import bmesh;bm=bmesh.new();bm.from_mesh(me);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(me);bm.free();obs.append(o)
        ex(obs,'models.glb');json.dump(HL.L,open(OUT+'layout.json','w'),separators=(',',':'))
    if what in('all','lm'):lm('hall');lm('ext')
