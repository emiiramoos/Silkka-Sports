import sys; from lib import *; import time
# uso: shots.py <toma> <ancho> <alto> <spp> <cuadros: a-b[:paso] o lista> <dir> [hilos]
name,W,H,spp,fr,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5],sys.argv[6]; os.makedirs(out,exist_ok=True)
s=reset(W,H,spp,threads=int(sys.argv[7]) if len(sys.argv)>7 else 0)
def frames():
    for part in fr.split(","):
        if "-" in part: r,_,st=part.partition(":"); a,b=map(int,r.split("-")); yield from range(a,b+1,int(st or 1))
        else: yield int(part)
def keyed(fn,objs):
    """Llaves en tres cuadros para que Cycles calcule el barrido."""
    def go(f):
        for o in objs: o.animation_data_clear()
        for g in(f-1,f,f+1):
            fn(g)
            for o in objs:
                o.keyframe_insert("location",frame=g); o.keyframe_insert("rotation_quaternion",frame=g)
        s.frame_set(f); fn(f)
    return go
s.render.motion_blur_shutter=.5; s.view_settings.exposure=.25
def macro(ncyc):
    pitch(0.0); st=stadium(power=.42,led=2.4,flood=70); grass(0,0,1.0,330000); grass(0,0,5,260000,seed=2,dens=.6); b=ball(); 
    spot((-.7,1.1,.5),(0,0,.1),20,(.38,1,.08),.35); spot((.9,.9,.8),(0,0,.12),15,(.9,.97,1),.35); spot((-.5,-1.4,1.3),(0,0,.12),7.5,(1,.98,.95),.8)
    m=simple("drop",(.9,.95,.95),.05,em=(.8,1,.7),es=.5); return b,st,drops(160,m,.0022)
if name=="A":   # balon en el pasto, al final sale disparado
    b,st,(dr,put)=macro(0); c=cam(27,1.6); hitf=62; r=np.random.default_rng(9)
    P0=np.c_[r.normal(0,.06,160),r.normal(0,.06,160),r.uniform(.005,.03,160)]; V=np.c_[r.normal(-.6,.7,160),r.normal(.7,.6,160),r.uniform(.5,2.4,160)]
    base=Quaternion((.25,.6,.3),.9)
    def fn(f):
        t=f/72; k=max(0,(f-hitf)/24); b.location=(-k*5.2*k**.15 if k else 0,k*9.5,.115+k*3.4); b.rotation_quaternion=Quaternion((1,0,.25),-k*9)@Quaternion((0,0,1),.35*t)@base
        a=-1.30+.42*t; R=.50-.07*ease(t); look(c,(R*math.cos(a),R*math.sin(a),.062+.02*t),(R*math.cos(a)-math.cos(a)+.235*math.sin(a),R*math.sin(a)-math.sin(a)-.235*math.cos(a),.062+.27),focus=R-.09)
    def ex(f):
        k=max(0,(f-hitf)/24); put(P0*(1 if k else 0)+(V*k+np.array([0,0,-4.9*k*k]) if k else np.array([0,0,-1])))
    s.render.use_motion_blur=True; go=keyed(fn,[b,c])
elif name=="B": # vuelo con estela
    pitch(.0); stadium(power=.45,led=2.4,flood=60); b=ball(); b.active_material.node_tree.nodes["glow"].inputs[1].default_value=1.4; tr,tput=trail("t",1.3); tr2,tput2=trail("t2",3); c=cam(26,3.2); L=spot((0,0,0),(1,0,0),8,(.35,1,.08),.4); K=spot((0,0,0),(1,0,0),12,(1,1,1),.6)
    def pos(t): return np.array([6+38*t,-9+9.5*t+3.2*math.sin(t*2.6),1.1+7.0*t-6.2*t*t])
    def fn(f):
        t=f/60; p=pos(t); b.location=p; b.rotation_quaternion=Quaternion((.35,-1,.2),f*.42)
        o=lerp((.62,-.40,-.20),(.38,-.62,-.12),ease(t)); q=-np.array(o); q/=np.linalg.norm(q); side=np.cross(q,(0,0,1)); side/=np.linalg.norm(side); look(c,p+np.array(o),p+np.array(o)+q-side*.26+np.array((0,0,.10)),roll=.08*math.sin(t*3),focus=np.linalg.norm(o)-.09)
    def fn2(f):
        fn(f); p=pos(f/60)
        for o in(tr,tr2): o.location=p; o.rotation_mode='QUATERNION'
        L.rotation_mode=K.rotation_mode='QUATERNION'; L.location=p+np.array((-.5,.25,-.1)); L.rotation_quaternion=(Vector((.5,-.25,.1))).to_track_quat('-Z','Y'); K.location=p+np.array((.5,-.9,.9)); K.rotation_quaternion=(Vector((-.5,.9,-.9))).to_track_quat('-Z','Y')
    def ex(f):
        t=f/60; p=pos(t); P=[pos(t-.10+.10*i/20) for i in range(21)]; P=[q-p for q in P]; tput(P,.015,.082); tput2(P,.002,.034)
    s.render.use_motion_blur=True; go=keyed(fn2,[b,c,tr,tr2,L,K])
elif name in("C","gol"): # la red en camara lenta, vista desde atras
    pitch(0); stadium(power=.30,led=2.4,flood=60); grass(54.2,0,3.4,300000,h=.035,dens=.55); net,lines=goal(); b=ball(); m=simple("drop",(.9,.95,.95),.05,em=(.75,1,.6),es=1.6); dr,put=drops(260,m,.0042); c=cam(50,2.4)
    spot((55.8,2.6,2.8),(54.4,.3,1.4),70,(.40,1,.10),1.2); spot((53,-3.2,3.6),(54.4,.3,1.4),190,(1,.98,.95),1.2)
    hit=np.array([54.5,.35,1.55]); th=.20; N_=72 if name=="C" else 168; r=np.random.default_rng(11)
    D=r.normal(0,1,(260,3)); D/=np.linalg.norm(D,axis=1)[:,None]; D[:,0]=np.abs(D[:,0])*.8; sp=r.uniform(.5,3.2,260)[:,None]
    def T(f): u=f/N_; return u*1.15      # segundos lentos
    def depth(t):
        k=max(0,t-th); return .95*math.sin(min(k*5.2,math.pi*.5))*math.exp(-max(0,k-.3)*2.6)+.10*math.exp(-k)*(k>0)
    def bp(t):
        if t<th: return hit+np.array([-.115,0,0])+np.array([-9.5,-1.9,-.3])*(th-t)
        k=t-th; return hit+np.array([depth(t)-.115,0.10*k,-max(0,k-.34)**2*2.4])
    def fn(f):
        t=T(f); b.location=bp(t); b.rotation_quaternion=Quaternion((.2,1,.3),t*7 if t<th else th*7+(t-th)*2.2)
        a=f/N_; look(c,lerp((58.0,-1.5,.75),(57.7,-.95,.62),a),lerp((54.2,-.12,1.62),(54.2,-.02,1.60),a),focus=3.1)
    def ex(f):
        t=T(f); k=max(0,t-th); net_push(net,lines,bp(t) if k else hit,(depth(t)*1.0 if k else 0,0,-.05*k),sig=.40+.25*min(k,1),rip=.075*math.exp(-k*1.5)*(k>0),t=k)
        put(hit+D*sp*k*(1-.25*k)+np.array([.25,0,-2.0*k*k]) if k else np.zeros((260,3))-5, max(0,1-k*.8))
    s.render.use_motion_blur=True; go=keyed(fn,[b,c])
elif name in("D","aerea"): # estadio desde arriba con la estrella encendida
    p,star=pitch(0); st=stadium(power=.55,led=3.2,crowd=1.9); c=cam(24,8,False); N_=72 if name=="D" else 192
    def fn(f):
        t=f/N_
        if name=="D": a=-math.pi/2-.42+.34*t; R=lerp((24,),(50,),ease(t))[0]; h=lerp((15,),(40,),ease(t))[0]; look(c,(R*math.cos(a),R*math.sin(a),h),lerp((-3,2,0),(-9,7,0),t))
        else: a=-math.pi/2+.16*math.sin(2*math.pi*t); R=50; look(c,(R*math.cos(a),R*math.sin(a),37+3*math.cos(2*math.pi*t)),(0,9,0))
    def ex(f):
        t=f/N_; star.inputs[1].default_value=(1.9*ease(t*3.2)+.5*math.sin(t*9)*(t>.3)) if name=="D" else 1.5+.5*math.sin(4*math.pi*t)
    go=lambda f:fn(f)
elif name=="saque": # punto de saque, camara a ras; se repite sin corte
    b,st,(dr,put)=macro(0); put(np.zeros((160,3))-5); c=cam(27,1.6); N_=192; base=Quaternion((.25,.6,.3),.9)
    def fn(f):
        t=2*math.pi*f/N_; b.location=(0,0,.115); b.rotation_quaternion=base; a=-1.35+.16*math.sin(t); R=.52+.03*math.cos(t); look(c,(R*math.cos(a),R*math.sin(a),.07+.012*math.cos(t)),(R*math.cos(a)-math.cos(a)+.24*math.sin(a),R*math.sin(a)-math.sin(a)-.24*math.cos(a),.07+.27),focus=R-.09)
    ex=lambda f:None; go=lambda f:fn(f)
if name=="trofeo": # la copa en el pasto; media vuelta = misma silueta, se repite sin corte
    pitch(0); stadium(power=.5,led=2.6,flood=60); grass(0,0,1.3,300000); grass(0,0,5,240000,seed=2,dens=.6); R=trophy(); R.scale=(.5,)*3; R.location=(0,0,.012); N_=192
    spot((-1.4,1.7,.9),(0,0,.4),55,(.40,1,.08),.6); spot((1.6,1.5,1.4),(0,0,.4),60,(.95,.98,1),.6); spot((-1.3,-1.9,1.5),(0,0,.4),34,(1,.97,.92),1.1); spot((1.5,-1.2,.5),(0,0,.4),12,(1,.95,.85),.5)
    c=cam(30,1.8)
    def fn(f):
        t=f/N_; R.rotation_euler=(0,0,.35+math.pi*t); a=-1.45+.07*math.sin(2*math.pi*t); Q=1.32; q=Vector((math.cos(a),math.sin(a),0)); sd=Vector((-math.sin(a),math.cos(a),0)); look(c,q*Q+Vector((0,0,.17)),q*Q-q-sd*.265+Vector((0,0,.17+.21)),focus=Q-.12)
    ex=lambda f:None; go=lambda f:fn(f)
elif name=="tunel":
    import lib; lib.HOLE=3.2; pitch(0); stadium(power=.8,led=3,flood=60); N_=168
    wall=simple("tw",(.012,.014,.013),.35,0,.3); fl_=simple("tf",(.010,.012,.011),.30,0,.25); hw,ht,y0,y1=1.7,2.7,-43.2,-76
    def quad(v,m,uv=None): return mesh("q",v,[(0,1,2,3)],m,uv=uv)
    quad([(-hw,y1,.012),(hw,y1,.012),(hw,y0,.012),(-hw,y0,.012)],fl_); quad([(-hw,y1,ht),(hw,y1,ht),(hw,y0,ht),(-hw,y0,ht)],wall)
    L=[m for m in bpy.data.materials if m.name=="led"][0]
    for sx in(-1,1):
        quad([(sx*hw,y1,0),(sx*hw,y0,0),(sx*hw,y0,ht),(sx*hw,y1,ht)],wall); x=sx*(hw-.012); n=(y0-y1)/8.6
        quad([(x,y1,1.05),(x,y0,1.05),(x,y0,1.62),(x,y1,1.62)],L,uv=[(0,0),(n,0),(n,1),(0,1)] if sx<0 else [(0,0),(-n,0),(-n,1),(0,1)])
    bar=emis("bar",(1,.99,.95),16); vb=emis("vb",VOLT,9)
    for i,y in enumerate(np.arange(y1+1,y0,3.6)):
        quad([(-hw,y,ht-.01),(hw,y,ht-.01),(hw,y+.09,ht-.01),(-hw,y+.09,ht-.01)],bar)
        for sx in(-1,1): quad([(sx*(hw-.01),y,0),(sx*(hw-.01),y+.05,0),(sx*(hw-.01),y+.05,ht),(sx*(hw-.01),y,ht)],bar if i%2 else vb)
    # marco de la salida
    for v in ([(-hw-9,y0,ht),(hw+9,y0,ht),(hw+9,y0,ht+.5),(-hw-9,y0,ht+.5)],): quad(v,wall)
    c=cam(24,5.6,False)
    def fn(f): t=f/N_; y=-70+19*t; look(c,(.10*math.sin(t*9),y,1.42+.022*math.sin(t*40)),(.0,y+6,1.50+.25*t),roll=.006*math.sin(t*20))
    ex=lambda f:None; go=lambda f:fn(f)
elif name=="vestuario": # playera colgada en el vestidor, vaiven suave
    from jersey import jersey,hanger; wd=simple("wd",(.016,.019,.017),.42,0,.25); fl_=simple("vf",(.012,.014,.013),.22,0,.4); wl=simple("vw",(.010,.012,.011),.6)
    def box(a,b_,m): (x,y,z),(X,Y,Z)=a,b_; return mesh("b",[(x,y,z),(X,y,z),(X,Y,z),(x,Y,z),(x,y,Z),(X,y,Z),(X,Y,Z),(x,Y,Z)],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m)
    box((-9,-6,-.05),(9,1.2,0),fl_); box((-9,1.0,0),(9,1.1,3.4),wl); box((-9,.18,.42),(9,.62,.48),wd); box((-9,.42,2.06),(9,1.0,2.12),wd)
    vb=emis("vv",VOLT,7); wb=emis("vw2",(1,.98,.94),11); J=[]; stp=.86
    for i in range(-4,6):
        x=(i-.5)*stp; box((x-.02,.42,.48),(x+.02,1.0,2.06),wd); box((x-.004,.412,.5),(x+.004,.42,2.04),vb); box((x+.12,.60,2.045),(x+stp-.12,.64,2.058),wb)
        if i!=0: j=jersey(i+20,"j%d"%i); hanger(j); j.location=(i*stp,.72,1.56); j.rotation_euler=(0,0,.10*math.sin(i*2.3))
    H_=jersey(3,"hero"); hanger(H_); H_.location=(0,.05,1.50); tube([(0,.05,1.95),(0,.05,3.4)],.004,simple("cb",(.5,.5,.5),.3,1))
    spot((-.9,-1.5,2.7),(0,0,1.45),40,(1,.98,.94),.5); spot((1.3,.1,1.7),(0,0,1.45),26,(.40,1,.08),.35); spot((-1.2,.35,1.3),(0,0,1.45),12,(.8,.95,1),.4)
    c=cam(38,2.0); N_=192
    def fn(f):
        t=2*math.pi*f/N_; H_.rotation_euler=(0,.012*math.sin(2*t),.10+.22*math.sin(t)); a=.05*math.sin(t+1); look(c,(-.62+a,-2.05,1.42),(-.34+a*.4,0,1.44),focus=2.05)
    ex=lambda f:None; go=lambda f:fn(f)
elif name=="entreno": # conos y balon al ras del pasto
    b,st,(dr,put)=macro(0); put(np.zeros((160,3))-5); N_=192; base=Quaternion((.25,.6,.3),.9)
    cv=simple("cv",(.24,.90,.012),.42,0,.2,VOLT,.10); cw=simple("cw",(.85,.87,.84),.45,0,.2)
    pr=[(.0,.228),(.012,.228),(.017,.222),(.020,.210),(.058,.024),(.062,.016),(.098,.013),(.102,.008),(.102,0)]
    for i in range(10):
        o=lathe([(r*1.0,z) for r,z in pr],cv if i%2==0 else cw); o.location=(.30+.20*i-(.16 if i%2 else 0),.34+.44*i,.004)
    b.location=(.05,.10,.115); b.rotation_quaternion=base; c=cam(28,2.0)
    def fn(f): t=2*math.pi*f/N_; look(c,(-.02+.05*math.sin(t),-.74+.02*math.cos(t),.13+.012*math.cos(t)),(-.20+.02*math.sin(t),.4,.21),focus=.85)
    ex=lambda f:None; go=lambda f:fn(f)
ex_=ex
for f in frames():
    t=time.time(); ex_(f); go(f); ex_(f); shoot(f"{out}/{name}{f:04d}.png"); print("F",name,f,round(time.time()-t,1),flush=True)
