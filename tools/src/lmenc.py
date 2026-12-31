import numpy as np,oidn,os
from PIL import Image
OUT='/home/claude/pachilife_simu/assets/hall/'
for n in('hall','ext'):
    a=np.load(f'lm_{n}.npy').astype('f4');src=np.ascontiguousarray(np.maximum(np.nan_to_num(a[...,:3]),0));out=np.zeros_like(src);H,W=src.shape[:2]
    d=oidn.NewDevice();oidn.CommitDevice(d);f=oidn.NewFilter(d,'RTLightmap');oidn.SetSharedFilterImage(f,'color',src,oidn.FORMAT_FLOAT3,W,H);oidn.SetSharedFilterImage(f,'output',out,oidn.FORMAT_FLOAT3,W,H);oidn.CommitFilter(f);oidn.ExecuteFilter(f);print(n,out.mean(),src.mean())
    e=np.clip(out/4.0,0,1);e=np.where(e<=.0031308,e*12.92,1.055*e**(1/2.4)-.055);Image.fromarray((e*255+.5).astype('uint8')).save(OUT+f'lm_{n}.webp',quality=94,method=6,exact=True);print(os.path.getsize(OUT+f'lm_{n}.webp'))
