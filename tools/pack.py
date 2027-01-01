# 素材をゲーム用に変換して並べる
import os, json, hashlib, sys
from PIL import Image
R='/home/claude/pachilife_simu/';A='/home/claude/work/art/out/';T='/home/claude/work/bl/tex/'
def w(src,dst,q=88,size=None,lossless=False):
    i=Image.open(src);i=i.convert('RGBA' if i.mode=='RGBA' and lossless is None else i.mode if i.mode in('RGB','RGBA') else 'RGB')
    if size:i=i.resize(size,Image.LANCZOS)
    i.save(R+'assets/'+dst,quality=q,method=6)
if 'tex' in sys.argv or len(sys.argv)<2:
    for n in('floor','black','wood_dark','wood_light','wall','stone','factile','pave','asphalt','leaf'):Image.open(T+n+'.jpg').save(R+f'assets/tex/{n}.jpg',quality=86,optimize=True)
    for n in('aime','gogo','funky2','god'):Image.open(A+f'slot_{n}.png').convert('RGB').save(R+f'assets/tex/slot_{n}.webp',quality=90,method=6)
    Image.open(A+'poster.png').convert('RGB').save(R+'assets/tex/poster.webp',quality=90,method=6);Image.open(A+'pachi.png').convert('RGB').save(R+'assets/tex/pachi.webp',quality=90,method=6);Image.open(A+'lcd.png').convert('RGB').save(R+'assets/tex/lcd.webp',quality=88,method=6)
    for n in 'af':Image.open(A+f'reel_{n}.png').convert('RGB').save(R+f'assets/tex/reel_{n}.webp',quality=90,method=6)
    Image.open(A+'gogo.png').save(R+'assets/tex/gogo.webp',quality=92,method=6)
fs=[];h=hashlib.sha1()
for b,_,f in sorted(os.walk(R)):
    if '/.git' in b or '/tools' in b:continue
    for n in sorted(f):
        p=os.path.relpath(os.path.join(b,n),R)
        if p.startswith('assets/') and n!='manifest.json' and '/font/' not in p and '/snd/' not in p or p.startswith('machines/juggler/') and n.split('.')[-1] in('mp3','png') and not p.endswith('Guide/Reel.png'):
            s=os.path.getsize(R+p);fs.append([p,s]);h.update(open(R+p,'rb').read())
json.dump(dict(v=h.hexdigest()[:10],total=sum(s for _,s in fs),files=fs),open(R+'assets/manifest.json','w'),separators=(',',':'),ensure_ascii=False);print(len(fs),sum(s for _,s in fs)/1e6,'MB')
