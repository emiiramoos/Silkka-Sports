from lib import *; import cv2
from PIL import Image, ImageDraw, ImageFilter
SZ=.84; K=3000; k=K/SZ
def poly(neck):
    R=[(.085,.345),(.225,.300),(.372,.118),(.282,.048),(.236,.150),(.228,-.05),(.236,-.20),(.246,-.372),(.12,-.384),(0,-.386)]
    n=[(.085*math.cos(a),.345-neck*math.sin(a)**.9) for a in np.linspace(math.pi/2,0,24)][:-1]
    r=n+R; return r+[(-x,y) for x,y in r[::-1]]
def px(P): return [((x/SZ+.5)*K,(.5-y/SZ)*K) for x,y in P]
def tex():
    if os.path.exists(T+"jf.png"): return
    for nm,neck in(("f",.078),("b",.022)):
        m=Image.new("L",(K,K)); ImageDraw.Draw(m).polygon(px(poly(neck)),fill=255); m=m.filter(ImageFilter.GaussianBlur(9)).point(lambda v:255 if v>127 else 0).filter(ImageFilter.GaussianBlur(1.2)); A=np.asarray(m,np.float32)/255
        Y,X=np.mgrid[0:K,0:K].astype(np.float32); x=(X/K-.5)*SZ; y=(.5-Y/K)*SZ; ax=np.abs(x)
        c=np.zeros((K,K,3),np.float32)+np.array([15,18,16],np.float32)
        # franjas diagonales tono sobre tono que se encienden hacia abajo
        st=((x*0+ax*.62+y)*26)%1; fade=np.clip((.02-y)/.42,0,1); c+=((st<.42)*(.10+.62*fade**1.6))[...,None]*np.array([26,96,10],np.float32)
        v=np.array([139,251,27],np.float32)
        def put(mask,col,a=1.): c[:]=c*(1-(mask*a)[...,None])+col*(mask*a)[...,None]
        side=((ax>.222-.02*np.clip(-y,0,1))&(y<.13)&((ax<.234)|(y<.03))).astype(np.float32); put(side,v)
        # puños: franja paralela a la boca de la manga
        d=((ax-.372)*(.048-.118)-(y-.118)*(.282-.372))/math.hypot(.09,.07); put(((np.abs(d)<.016)&(y>.03)&(ax>.25)).astype(np.float32),v); put(((np.abs(np.abs(d)-.026)<.0025)&(y>.03)&(ax>.24)).astype(np.float32),np.array([235,240,232],np.float32))
        a=np.sqrt((x/.085)**2+((y-.345)/neck)**2); t=.16; put(((a>.9)&(a<1+t*(.078/max(neck,.045)) )&(y<.352)&(ax<.105)).astype(np.float32),v)
        put((y<-.374).astype(np.float32),v)
        im=Image.fromarray(np.clip(c,0,255).astype(np.uint8))
        if nm=="f":
            w=Image.open(T+"silkka-wordmark.png").convert("L").point(lambda q:min(255,q*2)); bb=w.getbbox(); w=w.crop(bb); W=int(.27*k); w=w.resize((W,int(w.height*W/w.width)),3); im.paste((240,246,238),(int((.5)*K-W/2),int((.5-.055/SZ)*K)),w)
            s=Image.open(T+"silkka-icon.png").convert("L"); W=int(.062*k); s=s.resize((W,int(s.height*W/s.width)),3); im.paste((139,251,27),(int((.5+.105/SZ)*K-W/2),int((.5-.200/SZ)*K)),s)
        im.putalpha(m); im.save(T+f"j{nm}.png")
def jersey(seed=1,name="playera"):
    tex(); r=np.random.default_rng(seed); n=300; R=bpy.data.objects.new(name,None); link(R)
    def noise(sx,sy,ang=0):
        q=cv2.GaussianBlur(r.normal(0,1,(n*2,n*2)).astype(np.float32),(0,0),sigmaX=sx,sigmaY=sy); q=cv2.warpAffine(q,cv2.getRotationMatrix2D((n,n),ang,1),(2*n,2*n))[n//2:n//2+n,n//2:n//2+n]; return q/q.std()
    g=np.linspace(-.5,.5,n)*SZ; X,Y=np.meshgrid(g,g[::-1]); ax=np.abs(X)
    vert=noise(5,34); dl=noise(5,30,38); dr=noise(5,30,-38); fine=noise(3,9,20)
    low=np.clip((.12-Y)/.45,0,1); dg=np.where(X>0,dl,dr)
    fold=.0075*vert*low+.0060*dg*np.exp(-((ax-.17)**2/.012+(Y-.10)**2/.02))+.0045*dg*(ax>.2)+.0016*fine
    for nm,h,sg in(("f",.082,-1),("b",.040,1)):
        A=np.asarray(Image.open(T+f"j{nm}.png").getchannel("A").resize((n,n)),np.uint8); d=cv2.distanceTransform((A>127).astype(np.uint8),cv2.DIST_L2,5)*SZ/n; d=cv2.GaussianBlur(d,(0,0),2)
        z=sg*(h*(1-np.exp(-d/.055))+fold*np.clip(d/.03,0,1))
        v=np.stack([X,z,Y],-1).reshape(-1,3); I=np.arange(n*n).reshape(n,n); f=np.stack([I[1:,:-1],I[1:,1:],I[:-1,1:],I[:-1,:-1]],-1).reshape(-1,4)
        dil=cv2.dilate((A>0).astype(np.uint8),np.ones((7,7))); f=f[dil[:-1,:-1].reshape(-1)>0]
        uv=np.stack([X/SZ+.5,Y/SZ+.5],-1).reshape(-1,2)
        q=N("j"+nm); b=q.bsdf(Roughness=.62,Sheen_Weight=.35,Sheen_Roughness=.4); im=q.img(f"j{nm}.png"); im.image.alpha_mode='CHANNEL_PACKED'; q.l(im.outputs[0],b.inputs["Base Color"]); q.l(im.outputs[1],b.inputs["Alpha"])
        tc=q.n("TexCoord"); w=q.n("TexNoise"); w.inputs["Scale"].default_value=700; q.l(tc.outputs["Object"],w.inputs[0]); bm=q.n("Bump"); bm.inputs["Strength"].default_value=.12; bm.inputs["Distance"].default_value=.001; q.l(w.outputs[0],bm.inputs["Height"]); q.l(bm.outputs[0],b.inputs["Normal"])
        sp=q.n("SeparateColor"); q.l(im.outputs[0],sp.inputs[0]); e=q.math("MULTIPLY",q.math("GREATER_THAN",q.math("SUBTRACT",sp.outputs[1],sp.outputs[2]),.45),.10); b.inputs["Emission Color"].default_value=VOLT; q.l(e,b.inputs["Emission Strength"])
        o=mesh(nm,v,f,q.m,True,uv); o.parent=R
    return R
def hanger(R):
    m=simple("hg",(.75,.77,.75),.2,1); a=np.linspace(-1,1,15); tube([(.19*t,0,.336-.045*abs(t)**1.6) for t in a],.007,m).parent=R
    tube([(0,0,.335),(0,0,.40),(.022,0,.425),(.0,0,.452),(-.024,0,.432)],.0035,m).parent=R
