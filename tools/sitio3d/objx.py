from PIL import Image, ImageEnhance; import os
M=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","apps","web","public","media","")
def g(p,s=1.28,c=1.10,b=1.05):
    i=Image.open(p).convert("RGBA"); a=i.getchannel("A"); r=i.convert("RGB"); r=ImageEnhance.Brightness(ImageEnhance.Contrast(ImageEnhance.Color(r).enhance(s)).enhance(c)).enhance(b); r.putalpha(a); return r
for n in("silbato","copa","tarjetas","balon","playera"):
    p=f"out/obj/{n}.png"
    if not os.path.exists(p): print("falta",n); continue
    i=g(p); bb=i.getchannel("A").point(lambda v:255 if v>8 else 0).getbbox(); i=i.crop((max(0,bb[0]-6),max(0,bb[1]-6),bb[2]+6,bb[3]+6)); i.save(M+n+".webp",quality=86,method=6); print(n,i.size,os.path.getsize(M+n+".webp")//1024)
o=Image.new("RGBA",(1800,1800)); bb=Image.open("out/obj/giro/00.png").getchannel("A").getbbox(); print(bb); cx=(bb[0]+bb[2])/2; cy=(bb[1]+bb[3])/2; r=max(bb[2]-bb[0],bb[3]-bb[1])/2+1
for k in range(36): o.paste(g(f"out/obj/giro/{k:02d}.png").crop((int(cx-r),int(cy-r),int(cx+r),int(cy+r))).resize((300,300),3),(k%6*300,k//6*300))
o.resize((1200,1200),3).save(M+"balon-giro.webp",quality=82,method=6); print(os.path.getsize(M+"balon-giro.webp")//1024)
