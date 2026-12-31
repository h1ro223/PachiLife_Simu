# 材質: (色 or テクスチャ, 1枚の大きさm, 粗さ, 金属, 色味)
hx=lambda h:tuple((int(h[i:i+2],16)/255)**2.2 for i in(1,3,5))
M=dict(
 floor=('floor',2.4,.07,0),floor_black=('black',2.4,.06,0),mat=('#3a2a26',0,.95,0),ceil=('#c9683f',0,.75,0),ceil_white=('#fff4e4',0,.9,0),trim=('#fff6ea',0,.6,0),trim_dark=('#1c1a1a',0,.4,.6),
 wall=('wall',2,.85,0),wall_stone=('stone',2.4,.45,0),wood_dark=('wood_dark',2,.32,0),wood_light=('wood_light',2,.45,0),wood_slat=('wood_dark',1,.35,0),stone_dark=('black',2,.12,0),
 ex_back=('#5a5048',0,.7,0),cap_in=('#1d0f0a',0,.35,0),
 kick=('#0d0c0c',0,.5,0),gold=('#d9a860',0,.25,1),goldp=('#e0b25a',0,.25,1),ledge=('#191517',0,.22,0),black_gloss=('#0c0b0d',0,.14,0),black_matte=('#141315',0,.65,0),panel_up=('#4a2c22',0,.3,0),dark=('#050505',0,.9,0),grey=('#8a8a8c',0,.6,0),
 chrome=('#d8dade',0,.16,1),glass_door=('#33404a',0,.1,0),red_gloss=('#b01420',0,.18,0),white_gloss=('#e9e9ea',0,.22,0),blue_gloss=('#1a4a9a',0,.2,0),counter_top=('black',1.5,.1,0),
 box_side0=('#c98a4a',0,.6,0),box_side1=('#d8d2c4',0,.6,0),box_side2=('#7a3a2a',0,.6,0),box_side3=('#5a86a8',0,.6,0),leather=('#8a3a22',0,.42,0),pot=('#e6e0d6',0,.35,0),soil=('#2a1c12',0,1,0),stem=('#5a4a2a',0,.8,0),leaf=('leaf',1,.45,0),
 fac_tile=('factile',1.6,.5,0),fac_dark=('#26211f',0,.5,.2),fac_metal=('#3a3432',0,.35,.7),sign_box=('#120d0c',0,.3,0),ex_inner=('#cfc4b0',0,.8,0),shutter=('#8f9498',0,.5,.5),pave=('pave',2.4,.7,0),curb=('#9a958c',0,.8,0),tactile=('#d8a818',0,.7,0),asphalt=('asphalt',3,.8,0),line=('#d8d8d4',0,.7,0),
 bld0=('#4a4c56',0,.8,0),bld1=('#5c534a',0,.8,0),bld2=('#3c4650',0,.8,0),bld_shop=('#1a1c22',0,.6,0))
