import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rng=np.random.default_rng(7)
star=Image.open("tex/silkka-icon.png").convert("L"); word=Image.open("tex/silkka-wordmark.png").convert("L")
word=word.point(lambda v:min(255,v*2))
# ---- balon equirectangular
W,H=6144,3072
p=(1+5**.5)/2
ico=np.array([(0,s1,s2*p) for s1 in(1,-1) for s2 in(1,-1)]+[(s1,s2*p,0) for s1 in(1,-1) for s2 in(1,-1)]+[(s2*p,0,s1) for s1 in(1,-1) for s2 in(1,-1)],float)
ico/=np.linalg.norm(ico[0])
hexc=[]
for i in range(12):
  for j in range(i):
    for k in range(j):
      if min(ico[i]@ico[j],ico[j]@ico[k],ico[i]@ico[k])>.4: c=ico[i]+ico[j]+ico[k]; hexc.append(c/np.linalg.norm(c))
hexc=np.array(hexc); assert len(hexc)==20
C=np.vstack([ico/2.32744,hexc/2.26728])*2.3
lon=(np.arange(W)+.5)/W*2*np.pi-np.pi; lat=np.pi/2-(np.arange(H)+.5)/H*np.pi
col=np.zeros((H,W,3),np.float32); hgt=np.zeros((H,W),np.float32); st=np.asarray(star.resize((522,459)),np.float32)/255
for y0 in range(0,H,256):
  la=lat[y0:y0+256,None]; d=np.stack([np.cos(la)*np.cos(lon)[None],np.cos(la)*np.sin(lon)[None],np.repeat(np.sin(la),W,1)],-1).astype(np.float32)
  s=d@C.T.astype(np.float32); o=np.argpartition(s,-2,-1)[...,-2:]; a=np.take_along_axis(s,o,-1)
  sw=a[...,0]>a[...,1]; top=np.where(sw,o[...,0],o[...,1]); gap=np.abs(a[...,0]-a[...,1])
  pent=top<12
  c=np.where(pent[...,None],np.array([.012,.014,.013]),np.array([.80,.82,.79]))
  # filo verde dentro del pentagono
  ring=pent&(gap>.040)&(gap<.060); c[ring]=(.25,.93,.012)
  for i in range(12):
    m=top==i
    if not m.any(): continue
    n=ico[i]; ref=ico[np.argsort(-(ico@n))[1]]; u=ref-n*(ref@n); u/=np.linalg.norm(u); v=np.cross(n,u)
    px=(d[m]@v)/.215; py=(d[m]@u)/.215*1.14
    ix=((px+1)/2*521).round().astype(int); iy=((1-(py+1)/2)*458).round().astype(int); ok=(ix>=0)&(ix<522)&(iy>=0)&(iy<459)
    k=np.zeros(len(ix)); k[ok]=st[iy[ok],ix[ok]]
    c[m]=c[m]*(1-k[:,None])+np.array([.25,.93,.012])*k[:,None]
  seam=np.clip(gap/.022,0,1)
  c=c*(.12+.88*seam[...,None])
  col[y0:y0+256]=c; hgt[y0:y0+256]=np.sqrt(np.clip(gap/.05,0,1))
def srgb(x): return np.where(x<.0031308,x*12.92,1.055*np.power(np.clip(x,0,1),1/2.4)-.055)
Image.fromarray((srgb(col)*255).astype(np.uint8)).save("tex/ball.png")
h=hgt+rng.normal(0,.012,hgt.shape); Image.fromarray((np.clip(h/1.1,0,1)*255).astype(np.uint8)).save("tex/ballh.png")
# ---- cancha 120x80 m a 50 px/m: R=lineas, G=estrella
k=50; im=Image.new("L",(120*k,80*k)); D=ImageDraw.Draw(im); lw=6
X=lambda x:(x+60)*k; Y=lambda y:(y+40)*k
def rect(a,b,c,d): D.rectangle([X(a),Y(b),X(c),Y(d)],outline=255,width=lw)
rect(-52.5,-34,52.5,34); D.line([X(0),Y(-34),X(0),Y(34)],fill=255,width=lw)
D.ellipse([X(-9.15),Y(-9.15),X(9.15),Y(9.15)],outline=255,width=lw)
for s in(-1,1):
  a,b=sorted((s*52.5,s*36)); rect(a,-20.16,b,20.16); a,b=sorted((s*52.5,s*47)); rect(a,-9.16,b,9.16)
  D.ellipse([X(s*41.5)-9,Y(0)-9,X(s*41.5)+9,Y(0)+9],fill=255)
  ang=53.1; q=(180-ang,180+ang) if s>0 else (-ang,ang); D.arc([X(s*41.5-9.15),Y(-9.15),X(s*41.5+9.15),Y(9.15)],q[0],q[1],fill=255,width=lw)
  a,b=sorted((s*52.5,s*52.5))
D.ellipse([X(0)-9,Y(0)-9,X(0)+9,Y(0)+9],fill=255)
g=Image.new("L",im.size); sz=int(15*k); s2=star.resize((sz,int(sz*918/1044))); g.paste(s2,(60*k-sz//2,40*k-s2.height//2))
Image.merge("RGB",(im,g,g.filter(ImageFilter.GaussianBlur(45)))).save("tex/pitch.png")
# ---- publico 60 m x 30 m a 40 px/m
k=40; A=np.zeros((30*k,60*k,3),np.float32)+.006
pal=np.array([[.30,.30,.30],[.05,.05,.06],[.10,.45,.02],[.02,.02,.02],[.25,.20,.14],[.12,.13,.16],[.35,.34,.32]])
for row in range(33):
  y=int(row*.9*k)
  for i in range(110):
    if rng.random()<.10: continue
    x=int((i*.545+rng.normal(0,.06))*k); c=pal[rng.integers(len(pal))]*rng.uniform(.4,1.2)
    A[y+12:y+30,x+2:x+16]=c; A[y+3:y+12,x+5:x+13]=np.array([.30,.19,.12])*rng.uniform(.5,1.1)
Image.fromarray((srgb(A)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)).save("tex/crowd.png")
# celulares
E=np.zeros((30*k,60*k),np.uint8)
for _ in range(95): y,x=rng.integers(4,30*k-4),rng.integers(4,60*k-4); E[y-3:y+3,x-2:x+2]=rng.integers(120,255)
Image.fromarray(E).save("tex/phones.png")
# ---- valla LED
L=Image.new("L",(4096,256)); w=word.resize((1100,int(1100*366/2448))); s3=star.resize((190,167))
for i in range(3): L.paste(w,(60+i*1365,46)); L.paste(s3,(1200+i*1365-20,44))
L.save("tex/led.png")
