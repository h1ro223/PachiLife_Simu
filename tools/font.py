# 見出し用フォントを、ゲーム内で使っている文字だけにして作り直す（見出しの文言を増やした時に実行）
import glob, re, io, sys
from fontTools.ttLib import TTFont
from fontTools import subset, merge
R=__file__.rsplit('/',2)[0]+'/';D=sys.argv[1] if len(sys.argv)>1 else '/home/claude/work/art/node_modules/@fontsource/dela-gothic-one/files/'
T=set(''.join(open(R+f,encoding='utf8').read() for f in('index.html','script.js','style.css')))|set('0123456789')
fs=[];left=set(map(ord,T))
for f in sorted(glob.glob(D+'*-400-normal.woff2')+glob.glob(D+'*japanese-400-normal-*.woff2')):
    t=TTFont(f);c=set(t.getBestCmap())&left
    if not c:continue
    left-=c;o=subset.Options();o.layout_features=[];o.hinting=False;o.notdef_outline=True;s=subset.Subsetter(o);s.populate(unicodes=c);s.subset(t);t.flavor=None;p=f'/tmp/f{len(fs)}.ttf';t.save(p);fs.append(p)
m=merge.Merger().merge(fs);m.flavor='woff2';m.save(R+'assets/font/dela.woff2');print(len(m.getBestCmap()),'文字', ''.join(chr(c) for c in left if c>0x3000)[:80])
