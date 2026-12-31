from gen import *
import struct
from scipy.spatial import cKDTree
OUT='/home/claude/pachilife_simu/assets/people/';os.makedirs(OUT,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
BIN=bytearray();H={}
def put(a):
    global BIN
    while len(BIN)%4:BIN+=b'\0'
    o=len(BIN);BIN+=a.tobytes();return o
q16=lambda p:np.clip(np.round(p/2.2*32767),-32767,32767).astype('<i2')
def pad(a,k):return np.concatenate([a,np.zeros((len(a),k-a.shape[1]),a.dtype)],1)
def rec(name,P,N,C,A,pid,I,frames=None):
    c=np.concatenate([np.clip(C,0,1),np.clip(A,0,1)[:,None]],1);d=dict(n=len(P),t=len(I)*3,pos=put(pad(q16(P),4)),nor=put(pad(np.clip(np.round(N*127),-127,127).astype('i1'),4)),col=put((c*255).astype('u1')),pid=put(pid.astype('u1')),idx=put(I.astype('<u2').ravel()))
    if frames:d['f']=len(frames);d['fp']=put(np.concatenate([pad(q16(p),4) for p,n in frames]));d['fn']=put(np.concatenate([pad(np.clip(np.round(n*127),-127,127).astype('i1'),4) for p,n in frames]))
    H[name]=d;print(name,len(P),len(I),len(BIN))
def trin(P,I):
    n=np.zeros_like(P);f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]])
    for k in range(3):np.add.at(n,I[:,k],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
slot=lambda **k:(lambda v:sit(v,**k))
HS=((.160,1.005,.345),(-.040,1.005,.360));HP=((.13,.70,.26),(-.175,.845,.385))
for i,(k,kw) in enumerate((('m1',dict(lean=5)),('m2',dict(lean=1,look=12)),('m3',dict(lean=9,look=5)),('m4',dict(lean=-1,look=14)),('f1',dict(lean=3)),('f2',dict(lean=7)))):
    p=make(k,S[k],slot(hands=HS,**kw),7400,i+1);rec('s_'+k,*pack(p,ao(p)))
for i,(k,kw) in enumerate((('m1',dict(lean=0,look=8)),('m3',dict(lean=4)),('f1',dict(lean=1,look=6)),('m4',dict(lean=-4,look=12)))):
    p=make(k,S[k],slot(hands=HP,**kw),7400,i+11);rec('p_'+k,*pack(p,ao(p)))
# 立ち
S['st1']=dict(sex='female',v=body('female','young','average',h=1.62),hair='long',loose=.010,mask=True,skin=(.92,.72,.60),hlen=.10);S['st2']=dict(sex='male',v=body('male','young','average',h=1.74),hair='short',loose=.010,skin=(.82,.60,.47))
S['st1']['fine']=S['st2']['fine']=True;S['w1']=dict(S['m1'],fine=True);S['w2']=dict(S['f1'],fine=True)
HC=((.12,.98,.22),(-.12,.98,.22))
p=make('st',S['st1'],lambda v:stand(v,HC),8000,31);rec('t_st1',*pack(p,ao(p)))
p=make('st',S['m2'],lambda v:stand(v),7000,32);rec('t_m2',*pack(p,ao(p)))
# 歩き：同じ形のまま16コマ
NF=16
for k,sd in(('st2',41),('w1',42),('w2',43)):
    raw=[make(k,S[k],lambda v,a=a:walk(v,a),None,sd) for a in np.arange(NF)/NF*2*math.pi]
    v=S[k]['v'];p=build(k,raw[4],7000,S[k],v,None);A=ao(p);P,N,C,A,pid,I=pack(p,A);bd=[];o=0
    for j,(nm,pp,nn,tr,cc) in enumerate(p):
        us=np.unique(np.concatenate([np.array(f) for f in raw[4][j][2]]));q=raw[4][j][1][us];d,ix=cKDTree(q).query(pp,k=4);w=1/(d+1e-4)**2;w/=w.sum(1,keepdims=True);bd.append((us[ix],w,pp-np.einsum('vk,vkj->vj',w,q[ix])))
    fr=[]
    for r in raw:
        X=np.concatenate([np.einsum('vk,vkj->vj',w,r[j][1][ix])+rs for j,(ix,w,rs) in enumerate(bd)]);fr.append((X,trin(X,I)))
    rec('w_'+dict(st2='st2',w1='m1',w2='f1')[k],P,N,C,A,pid,I,fr)
h=json.dumps(H,separators=(',',':')).encode();h+=b' '*((4-len(h)%4)%4);open(OUT+'people.bin','wb').write(struct.pack('<I',len(h))+h+bytes(BIN));print(os.path.getsize(OUT+'people.bin'))
