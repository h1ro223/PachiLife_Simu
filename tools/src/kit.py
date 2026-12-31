# 形を作る道具。座標は three.js と同じ（x右 / y上 / z手前）。単位 m
import math, json, numpy as np
ART=json.load(open('/home/claude/work/art/out/poster.json'))
class Geo:
    def __init__(s): s.v=[];s.f=[];s.m=[];s.uv=[];s.sm=[];s.mats=[]
    def mat(s,n):
        if n not in s.mats:s.mats.append(n)
        return s.mats.index(n)
    def poly(s,mat,pts,uv=None,smooth=False):
        b=len(s.v);s.v+=[tuple(p) for p in pts];s.f.append(tuple(range(b,b+len(pts))));s.m.append(s.mat(mat));s.sm.append(smooth)
        if uv is None:
            p=np.array(pts,float);n=np.zeros(3)
            for i in range(len(p)):
                a,c=p[i],p[(i+1)%len(p)];n+=np.cross(a,c)
            ax=int(np.argmax(np.abs(n)))
            uv=[(q[2],q[1]) if ax==0 else (q[0],q[2]) if ax==1 else (q[0],q[1]) for q in p]
        s.uv.append([tuple(u) for u in uv])
    def art(s,mat,name,o,r,u,inset=0.0):
        """絵を貼る四角。o=左下, r=右ベクトル, u=上ベクトル"""
        x,y,w,h=ART[name];e=1.5
        u0,u1=(x+e)/2048,(x+w-e)/2048;v1,v0=1-(y+e)/2048,1-(y+h-e)/2048
        o,r,u=map(np.array,(o,r,u))
        s.poly(mat,[o,o+r,o+r+u,o+u],[(u0,v0),(u1,v0),(u1,v1),(u0,v1)])
    def box(s,mat,c,d,b=0.0,skip='',mats=None):
        """面取りつきの箱。skip: 省く面 (x X y Y z Z)、mats: 面ごとの材質"""
        cx,cy,cz=c;h=[q/2 for q in d];b=min(b,min(h)*.98);mats=mats or {}
        F=[('X',0,1),('x',0,-1),('Y',1,1),('y',1,-1),('Z',2,1),('z',2,-1)]
        def P(sg,ax):
            p=[0,0,0]
            for i in range(3): p[i]=sg[i]*(h[i]-(0 if i==ax else b))
            return (cx+p[0],cy+p[1],cz+p[2])
        for n,ax,q in F:
            if n in skip: continue
            a1,a2=(ax+1)%3,(ax+2)%3;pts=[]
            for u,v in ((-1,-1),(1,-1),(1,1),(-1,1)):
                sg=[0,0,0];sg[ax]=q;sg[a1]=u;sg[a2]=v;pts.append(P(sg,ax))
            if q<0: pts.reverse()
            s.poly(mats.get(n,mat),pts)
        if b<=0:return
        for ax in range(3):        # 辺
            a1,a2=(ax+1)%3,(ax+2)%3;nm='xyz'
            for u in(-1,1):
                for v in(-1,1):
                    k1=nm[a1].upper() if u>0 else nm[a1];k2=nm[a2].upper() if v>0 else nm[a2]
                    if k1 in skip or k2 in skip: continue
                    A=[0,0,0];A[a1]=u;A[a2]=v
                    p=[]
                    for w,face in((-1,a1),(1,a1),(1,a2),(-1,a2)):
                        g=list(A);g[ax]=w;p.append(P(g,face))
                    if u*v>0:p.reverse()
                    # 向きをそろえる
                    q=np.array(p);n=np.cross(q[1]-q[0],q[2]-q[0]);
                    if n[a1]*u+n[a2]*v<0:p.reverse()
                    s.poly(mats.get(k1,mat),p)
        for X in(-1,1):
            for Y in(-1,1):
                for Z in(-1,1):
                    ks=['X' if X>0 else 'x','Y' if Y>0 else 'y','Z' if Z>0 else 'z']
                    if any(k in skip for k in ks):continue
                    sg=[X,Y,Z];p=[P(sg,0),P(sg,1),P(sg,2)];q=np.array(p);n=np.cross(q[1]-q[0],q[2]-q[0])
                    if n@np.array(sg)<0:p.reverse()
                    s.poly(mat,p)
    def quad(s,mat,o,r,u,uv=None):
        o,r,u=map(lambda q:np.array(q,float),(o,r,u));s.poly(mat,[o,o+r,o+r+u,o+u],uv)
    def cyl(s,mat,a,b,r,n=16,r2=None,caps=True,smooth=True):
        a,b=np.array(a,float),np.array(b,float);d=b-a;L=np.linalg.norm(d);d/=L;t=np.array([1,0,0]) if abs(d[0])<.9 else np.array([0,1,0])
        x=np.cross(t,d);x/=np.linalg.norm(x);y=np.cross(d,x);r2=r if r2 is None else r2
        c=[(math.cos(2*math.pi*i/n),math.sin(2*math.pi*i/n)) for i in range(n)]
        A=[a+(x*p+y*q)*r for p,q in c];B=[b+(x*p+y*q)*r2 for p,q in c]
        for i in range(n):
            j=(i+1)%n;U=2*math.pi*r*i/n;V=2*math.pi*r*(i+1)/n;s.poly(mat,[A[i],A[j],B[j],B[i]],[(U,0),(V,0),(V,L),(U,L)],smooth)
        if caps:
            if r2>1e-4:s.poly(mat,B)
            s.poly(mat,A[::-1])
    def lathe(s,mat,c,prof,n=24,smooth=True):
        """prof: [(半径,高さ)...] 下→上"""
        c=np.array(c,float)
        for (r0,y0),(r1,y1) in zip(prof,prof[1:]):
            for i in range(n):
                t0,t1=2*math.pi*i/n,2*math.pi*(i+1)/n
                p=[(r0,y0,t0),(r1,y1,t0),(r1,y1,t1),(r0,y0,t1)]
                q=[c+np.array([a*math.cos(t),y,a*math.sin(t)]) for a,y,t in p]
                if r0<1e-5:q=[q[0],q[1],q[2]]
                elif r1<1e-5:q=[q[0],q[1],q[3]]
                s.poly(mat,q,None,smooth)
    def add(s,o,M=None,mat=None):
        b=len(s.v);M=np.eye(4) if M is None else M
        s.v+=[tuple((M@np.array([*p,1]))[:3]) for p in o.v];s.f+=[tuple(i+b for i in f) for f in o.f];s.uv+=o.uv;s.sm+=o.sm;s.m+=[s.mat(mat or o.mats[k]) for k in o.m]
    def tris(s): return sum(len(f)-2 for f in s.f)
def T(x=0,y=0,z=0,ry=0,sc=1):
    c,k=math.cos(ry),math.sin(ry);return np.array([[c*sc,0,k*sc,x],[0,sc,0,y],[-k*sc,0,c*sc,z],[0,0,0,1]])
