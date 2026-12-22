import bpy, numpy as np, math, os, sys
from mathutils import Vector, Quaternion, Matrix
T=os.path.join(os.path.dirname(os.path.abspath(__file__)),"tex","")
HOLE=0
VOLT=(.25,.93,.012,1)
rng=np.random.default_rng(3)
def reset(w=1920,h=1080,spp=32,exp=0.0,threads=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles
    c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.06; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'
    c.max_bounces=3; c.diffuse_bounces=2; c.glossy_bounces=2; c.transparent_max_bounces=6; c.sample_clamp_indirect=4; c.caustics_reflective=c.caustics_refractive=False
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.fps=24; s.render.use_persistent_data=True
    s.view_settings.view_transform='AgX'
    try: s.view_settings.look='AgX - Punchy'
    except Exception as e: print(e)
    s.view_settings.exposure=exp
    w_=bpy.data.worlds.new("w"); s.world=w_; w_.use_nodes=True
    bg=w_.node_tree.nodes.get("Background") or w_.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value=(.10,.16,.20,1); bg.inputs[1].default_value=.012
    if threads: s.render.threads_mode='FIXED'; s.render.threads=threads
    return s
def link(o): bpy.context.scene.collection.objects.link(o); return o
def mesh(name,v,f,mat=None,smooth=False,uv=None):
    m=bpy.data.meshes.new(name); v=np.asarray(v,np.float32); f=np.asarray(f,np.int32); n=f.shape[1]
    m.vertices.add(len(v)); m.vertices.foreach_set("co",v.ravel()); m.loops.add(f.size); m.loops.foreach_set("vertex_index",f.ravel())
    m.polygons.add(len(f)); m.polygons.foreach_set("loop_start",np.arange(0,f.size,n,dtype=np.int32))
    if uv is not None: l=m.uv_layers.new(name="UVMap"); l.data.foreach_set("uv",np.asarray(uv,np.float32)[f.ravel()].ravel())
    m.update(calc_edges=True); m.validate()
    if smooth: m.polygons.foreach_set("use_smooth",np.ones(len(m.polygons),bool))
    if mat: m.materials.append(mat)
    return link(bpy.data.objects.new(name,m))
class N:
    def __init__(s,name):
        s.m=bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.out=s.t.nodes.new("ShaderNodeOutputMaterial")
    def n(s,k,**p):
        x=s.t.nodes.new("ShaderNode"+k)
        for a,b in p.items(): setattr(x,a,b)
        return x
    def l(s,a,b): s.t.links.new(a,b)
    def img(s,f,space="sRGB",vec=None,**p):
        x=s.n("TexImage",**p); x.image=bpy.data.images.load(T+f,check_existing=True); x.image.colorspace_settings.name=space
        if vec: s.l(vec,x.inputs[0])
        return x
    def math(s,op,a,b=None,c=None):
        x=s.n("Math",operation=op)
        for i,v in enumerate((a,b,c)):
            if v is None: continue
            if isinstance(v,(int,float)): x.inputs[i].default_value=v
            else: s.l(v,x.inputs[i])
        return x.outputs[0]
    def bsdf(s,**p):
        x=s.n("BsdfPrincipled")
        for a,b in p.items(): x.inputs[a.replace("_"," ")].default_value=b
        s.l(x.outputs[0],s.out.inputs[0]); return x
def simple(name,col,rough=.5,metal=0,coat=0,em=None,es=0):
    q=N(name); b=q.bsdf(Base_Color=(*col[:3],1),Roughness=rough,Metallic=metal,Coat_Weight=coat)
    if em: b.inputs["Emission Color"].default_value=(*em[:3],1); b.inputs["Emission Strength"].default_value=es
    return q.m
def emis(name,col,st):
    q=N(name); e=q.n("Emission"); e.inputs[0].default_value=(*col[:3],1); e.inputs[1].default_value=st; q.l(e.outputs[0],q.out.inputs[0]); return q.m
def ball(r=.11,name="ball",wet=True):
    q=N("ballm"); tc=q.n("TexCoord"); b=q.bsdf(Roughness=.32,Coat_Weight=.55,Coat_Roughness=.12)
    c=q.img("ball.png",vec=tc.outputs["Object"],projection='SPHERE'); q.l(c.outputs[0],b.inputs["Base Color"])
    h=q.img("ballh.png","Non-Color",vec=tc.outputs["Object"],projection='SPHERE'); bm=q.n("Bump"); bm.inputs["Strength"].default_value=.9; bm.inputs["Distance"].default_value=.022*r/.11*.35
    q.l(h.outputs[0],bm.inputs["Height"]); q.l(bm.outputs[0],b.inputs["Normal"])
    # filos verdes con un toque de luz propia
    sep=q.n("SeparateColor"); q.l(c.outputs[0],sep.inputs[0]); g=q.math("GREATER_THAN",q.math("SUBTRACT",sep.outputs[1],sep.outputs[2]),.45)
    b.inputs["Emission Color"].default_value=VOLT; ge=q.n("Math",operation="MULTIPLY"); q.l(g,ge.inputs[0]); ge.inputs[1].default_value=.35; ge.name="glow"; q.l(ge.outputs[0],b.inputs["Emission Strength"])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=192,ring_count=96,radius=1); o=bpy.context.object; o.name=name; o.scale=(r,)*3
    bpy.ops.object.shade_smooth(); o.data.materials.append(q.m); o.rotation_mode='QUATERNION'; return o
def pitch(star=1.2):
    q=N("pitch"); g=q.n("NewGeometry"); sx=q.n("SeparateXYZ"); q.l(g.outputs["Position"],sx.inputs[0])
    cx=q.n("CombineXYZ"); q.l(q.math("ADD",q.math("DIVIDE",sx.outputs[0],120),.5),cx.inputs[0]); q.l(q.math("ADD",q.math("DIVIDE",sx.outputs[1],80),.5),cx.inputs[1])
    im=q.img("pitch.png","Non-Color",vec=cx.outputs[0],extension='CLIP'); sc=q.n("SeparateColor"); q.l(im.outputs[0],sc.inputs[0])
    stripe=q.math("GREATER_THAN",q.math("SINE",q.math("MULTIPLY",sx.outputs[0],math.pi/5.25)),0)
    nz=q.n("TexNoise"); nz.inputs["Scale"].default_value=14; nz.inputs["Detail"].default_value=8; q.l(g.outputs["Position"],nz.inputs["Vector"])
    big=q.n("TexNoise"); big.inputs["Scale"].default_value=.35; q.l(g.outputs["Position"],big.inputs["Vector"])
    v=q.math("MULTIPLY",q.math("ADD",.62,q.math("MULTIPLY",stripe,.42)),q.math("ADD",.35,q.math("ADD",q.math("MULTIPLY",nz.outputs[0],.75),q.math("MULTIPLY",big.outputs[0],.5))))
    base=q.n("Mix",data_type='RGBA',blend_type='MIX'); base.inputs[6].default_value=(0,0,0,1); base.inputs[7].default_value=(.040,.125,.022,1); q.l(v,base.inputs[0])
    w=q.n("Mix",data_type='RGBA'); q.l(q.math("MULTIPLY",sc.outputs[0],.85),w.inputs[0]); q.l(base.outputs[2],w.inputs[6]); w.inputs[7].default_value=(.72,.76,.70,1)
    b=q.bsdf(Roughness=.75,Specular_IOR_Level=.25); q.l(w.outputs[2],b.inputs["Base Color"])
    bm=q.n("Bump"); bm.inputs["Strength"].default_value=.6; bm.inputs["Distance"].default_value=.03; q.l(nz.outputs[0],bm.inputs["Height"]); q.l(bm.outputs[0],b.inputs["Normal"])
    st=q.n("Math",operation="MULTIPLY"); st.name="star"; st.inputs[1].default_value=star
    q.l(q.math("ADD",q.math("MULTIPLY",sc.outputs[1],q.math("ADD",.35,nz.outputs[0])),q.math("MULTIPLY",sc.outputs[2],.10)),st.inputs[0])
    b.inputs["Emission Color"].default_value=VOLT; q.l(st.outputs[0],b.inputs["Emission Strength"])
    o=mesh("pitch",[(-140,-120,0),(140,-120,0),(140,120,0),(-140,120,0)],[(0,1,2,3)],q.m); return o,st
def ring(off,z,n=240,a=63,b=43.5,r=17):
    A,B,R=a+off,b+off,r+off; pts=[]; 
    per=[2*(A-R),math.pi/2*R,2*(B-R),math.pi/2*R]*2
    # recorrido uniforme por parametro angular (mismas columnas en todos los anillos)
    k=n//8; 
    def arc(cx,cy,a0): return [(cx+R*math.cos(a0+math.pi/2*i/k),cy+R*math.sin(a0+math.pi/2*i/k)) for i in range(k)]
    def seg(p,q): return [(p[0]+(q[0]-p[0])*i/k,p[1]+(q[1]-p[1])*i/k) for i in range(k)]
    pts+=seg((A,-(B-R)),(A,B-R))+arc(A-R,B-R,0)+seg((A-R,B),(-(A-R),B))+arc(-(A-R),B-R,math.pi/2)+seg((-A,B-R),(-A,-(B-R)))+arc(-(A-R),-(B-R),math.pi)+seg((-(A-R),-B),(A-R,-B))+arc(A-R,-(B-R),1.5*math.pi)
    pts.append(pts[0]); return np.array([(x,y,z) for x,y in pts])
def strip(name,o0,z0,o1,z1,mat,rep=60.):
    hole=HOLE if name in('led1','lip','t1') else 0
    p,q=ring(o0,z0),ring(o1,z1); n=len(p); u=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]); H=math.hypot(o1-o0,z1-z0)
    k=round(u[-1]/rep)/u[-1]; u=-u; uv=np.vstack([np.c_[u*k,np.zeros(n)],np.c_[u*k,np.full(n,H/30. if rep==60. else 1)]])
    f=[(i,i+1,n+i+1,n+i) for i in range(n-1) if not (hole and p[i,1]<0 and abs(p[i,0]+p[i+1,0])/2<hole)]; return mesh(name,np.vstack([p,q]),f,mat,uv=uv)
def stadium(led=5,flood=55,power=1.0,crowd=1.0):
    q=N("crowd"); uv=q.n("UVMap"); b=q.bsdf(Roughness=.9); c=q.img("crowd.png",vec=uv.outputs[0]); dk=q.n('Mix',data_type='RGBA',blend_type='MULTIPLY'); dk.inputs[0].default_value=1; dk.inputs[7].default_value=(.55,.60,.62,1); q.l(c.outputs[0],dk.inputs[6]); q.l(dk.outputs[2],b.inputs['Base Color']); ph=q.img("phones.png","Non-Color",vec=uv.outputs[0])
    e=q.n("Mix",data_type='RGBA',blend_type='ADD'); e.inputs[0].default_value=1; q.l(c.outputs[0],e.inputs[6]); m2=q.n("Mix",data_type='RGBA',blend_type='MULTIPLY'); m2.inputs[0].default_value=1; m2.inputs[7].default_value=(60,66,72,1); q.l(ph.outputs[0],m2.inputs[6]); q.l(m2.outputs[2],e.inputs[7])
    q.l(e.outputs[2],b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value=.085*crowd; crowdm=q.m; crowde=b.inputs["Emission Strength"]
    conc=simple("conc",(.007,.008,.008),.7); dark=simple("dark",(.004,.005,.005),.45)
    q=N("led"); uv=q.n("UVMap"); im=q.img("led.png","Non-Color",vec=uv.outputs[0]); e=q.n("Emission"); e.inputs[0].default_value=VOLT; mm=q.n("Math",operation="MULTIPLY_ADD"); mm.inputs[1].default_value=led; mm.inputs[2].default_value=.05; q.l(im.outputs[0],mm.inputs[0]); q.l(mm.outputs[0],e.inputs[1]); q.l(e.outputs[0],q.out.inputs[0]); ledm=q.m
    strip("led1",0,0,0,1.0,ledm,16.); strip("lip",0,1.0,3,1.4,conc); strip("t1",3,1.4,24,12,crowdm); strip("wall",24,12,24,15.2,dark)
    strip("led2",23.6,15.2,23.6,16.6,ledm,22.4); strip("t2",24,16.6,45,34,crowdm); strip("back",45,34,49,44,dark); strip("roof",49,44,17,40.5,dark); strip("rooftop",50,46,17,41,conc)
    fl=emis("flood",(1,.98,.93),flood); lamps=[]
    P=ring(17.4,40.2,n=240)[:-1]; vs=[];fs=[]
    for i in range(0,240,2):
        if i%30 in (0,2,28): continue
        p=P[i]; d=Vector((-p[0],-p[1],-55)).normalized(); r=d.cross(Vector((0,0,1))).normalized(); u=r.cross(d)
        for a in(-.9,0,.9):
            for c in(0,.9):
                o=Vector(p)+r*a+u*(c-.4); k=len(vs)
                for t in range(8): vs.append(o+(r*math.cos(t*math.pi/4)+u*math.sin(t*math.pi/4))*.34)
                fs.append(tuple(range(k,k+8)))
    f=mesh("floods",[tuple(v) for v in vs],fs,fl); f.visible_diffuse=False
    for i in range(15,240,30):
        p=ring(15,39.5)[i]; L=bpy.data.lights.new("a","AREA"); L.shape='RECTANGLE'; L.size=22; L.size_y=2.5; L.energy=42000*power; L.color=(1,.985,.95)
        o=link(bpy.data.objects.new("a",L)); o.location=p; o.rotation_euler=(Vector((p[0]*-.15,p[1]*-.15,0))-Vector(p)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=False; lamps.append(o)
    return dict(lamps=lamps,led=mm,crowd=crowde,flood=fl.node_tree.nodes)
def grass(cx,cy,rad,n=260000,h=.032,seed=1,dens=.5):
    r=np.random.default_rng(seed); R=rad*r.random(n)**dens; a=r.random(n)*2*np.pi; x=cx+R*np.cos(a); y=cy+R*np.sin(a)
    H=h*r.uniform(.55,1.15,n); W=.0016*r.uniform(.7,1.3,n)*(1+R/rad*2.2); th=r.random(n)*np.pi; lean=r.normal(0,.38,(n,2))
    dx,dy=np.cos(th)*W,np.sin(th)*W; z=np.zeros(n); v=np.stack([np.c_[x-dx,y-dy,z],np.c_[x+dx,y+dy,z],np.c_[x+dx*.7+lean[:,0]*H*.35,y+dy*.7+lean[:,1]*H*.35,H*.6],np.c_[x-dx*.7+lean[:,0]*H*.35,y-dy*.7+lean[:,1]*H*.35,H*.6],np.c_[x+lean[:,0]*H,y+lean[:,1]*H,H]],1).reshape(-1,3)
    b=np.arange(n)*5; f=np.vstack([np.c_[b,b+1,b+2],np.c_[b,b+2,b+3],np.c_[b+3,b+2,b+4]])
    q=N("blade"); g=q.n("NewGeometry"); ri=g.outputs["Random Per Island"]; mx=q.n("Mix",data_type='RGBA'); mx.inputs[6].default_value=(.018,.075,.010,1); mx.inputs[7].default_value=(.085,.23,.030,1); q.l(ri,mx.inputs[0])
    sx=q.n("SeparateXYZ"); q.l(g.outputs["Position"],sx.inputs[0]); cxz=q.n("CombineXYZ"); q.l(q.math("ADD",q.math("DIVIDE",sx.outputs[0],120),.5),cxz.inputs[0]); q.l(q.math("ADD",q.math("DIVIDE",sx.outputs[1],80),.5),cxz.inputs[1]); im=q.img("pitch.png","Non-Color",vec=cxz.outputs[0]); sc=q.n("SeparateColor"); q.l(im.outputs[0],sc.inputs[0])
    w=q.n("Mix",data_type='RGBA'); q.l(q.math("MULTIPLY",sc.outputs[0],.9),w.inputs[0]); q.l(mx.outputs[2],w.inputs[6]); w.inputs[7].default_value=(.75,.78,.72,1)
    b=q.bsdf(Roughness=.38,Specular_IOR_Level=.5); q.l(w.outputs[2],b.inputs["Base Color"]); tr=q.n("BsdfTranslucent"); q.l(w.outputs[2],tr.inputs[0]); ms=q.n("MixShader"); ms.inputs[0].default_value=.35; q.l(b.outputs[0],ms.inputs[1]); q.l(tr.outputs[0],ms.inputs[2]); q.l(ms.outputs[0],q.out.inputs[0])
    return mesh("grass",v,f,q.m)
def spot(loc,target,power,color,size=1.,name="s"):
    L=bpy.data.lights.new(name,"AREA"); L.size=size; L.energy=power; L.color=color; o=link(bpy.data.objects.new(name,L)); o.location=loc
    o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=False; return o
def cam(lens=50,f=2.8,dof=True):
    c=bpy.data.cameras.new("c"); c.lens=lens; c.clip_end=600; c.clip_start=.01; c.dof.use_dof=dof; c.dof.aperture_fstop=f; o=link(bpy.data.objects.new("c",c)); bpy.context.scene.camera=o; o.rotation_mode='QUATERNION'; return o
def look(o,loc,target,roll=0,focus=None):
    loc,target=Vector(loc),Vector(target); o.location=loc; q=(target-loc).to_track_quat('-Z','Y'); o.rotation_quaternion=q@Quaternion((0,0,1),roll); o.data.dof.focus_distance=focus or (target-loc).length
def goal(x=52.5,depth=2.0,s=.12):
    white=simple("post",(.8,.82,.8),.3,0,.4); rope=simple("rope",(.75,.78,.75),.6,em=(1,1,1),es=.04)
    def tube(a,b,r=.06):
        a,b=Vector(a),Vector(b); bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=r,depth=(b-a).length,location=(a+b)/2); o=bpy.context.object; o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler(); bpy.ops.object.shade_smooth(); o.data.materials.append(white)
    W,H=3.66,2.44; tube((x,-W,0),(x,-W,H+.05)); tube((x,W,0),(x,W,H+.05)); tube((x,-W-.06,H),(x,W+.06,H))
    for y in(-W,W): tube((x+depth,y,0),(x+depth,y,H*.88),.025); tube((x,y,H),(x+depth,y,H*.88),.02)
    ys=np.arange(-W,W+.001,2*W/61); zs=np.linspace(0,1,21); ds=np.linspace(0,1,17)
    lines=[]
    def fine(p,n): p=np.array(p,float); t=np.linspace(0,len(p)-1,n); i=np.minimum(t.astype(int),len(p)-2); return p[i]+(p[i+1]-p[i])*(t-i)[:,None]
    H2=H*.88; prof=lambda y:[(x,y,H),(x+depth,y,H2),(x+depth,y,0)]
    for y in ys: lines.append(np.vstack([fine(prof(y)[:2],14),fine(prof(y)[1:],22)[1:]]))
    for z in zs: lines.append(fine([(x+depth,-W,z*H2),(x+depth,W,z*H2)],61))
    for d in ds[:-1]: lines.append(fine([(x+d*depth,-W,H+(H2-H)*d),(x+d*depth,W,H+(H2-H)*d)],61))
    for y in(-W,W):
        for d in ds: lines.append(fine([(x+d*depth,y,0),(x+d*depth,y,H+(H2-H)*d)],18))
        for z in zs: lines.append(fine([(x,y,z*H2),(x+depth,y,z*H2)],16))
    cu=bpy.data.curves.new("net","CURVE"); cu.dimensions='3D'; cu.bevel_depth=.0042; cu.bevel_resolution=0; cu.materials.append(rope)
    for l in lines: sp=cu.splines.new("POLY"); sp.points.add(len(l)-1); sp.points.foreach_set("co",np.c_[l,np.ones(len(l))].astype(np.float32).ravel())
    o=link(bpy.data.objects.new("net",cu)); return o,lines
def net_push(net,lines,hit,push,sig=.55,rip=0,t=0,x=52.5,depth=2.0,drop=0):
    """Empuja la red alrededor del balón. `push` = vector; `rip` = amplitud de la onda que se va por la malla."""
    hit=np.array(hit); push=np.array(push)
    for sp,l in zip(net.data.splines,lines):
        d=np.linalg.norm(l-hit,axis=1); w=np.exp(-(d/sig)**1.35); free=np.clip((l[:,0]-x)/.5,0,1)*np.clip(l[:,2]/.25,0,1)
        wave=rip*np.sin(d*5.5-t*16)*np.exp(-d*.55)*np.clip(t*9-d*1.2,0,1)
        p=l+(w*free)[:,None]*push+np.c_[wave*free,np.zeros((len(l),2))]; p[:,2]+=.035*np.sin(l[:,1]*2.1+1)*free*-1
        sp.points.foreach_set("co",np.c_[p,np.ones(len(p))].astype(np.float32).ravel())
    net.data.update_tag()
def drops(n,mat,r=.006):
    bm=__import__('bmesh').new(); __import__('bmesh').ops.create_icosphere(bm,subdivisions=2,radius=1); v0=np.array([v.co[:] for v in bm.verts]); f0=np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free(); q=len(v0)
    rs=r*np.random.default_rng(5).uniform(.4,1.5,n); f=(f0[None]+np.arange(n)[:,None,None]*q).reshape(-1,3); o=mesh("drops",np.random.default_rng(1).random((n*q,3)),f,mat,True); o["n"]=n
    def put(P,k=1.0): o.data.vertices.foreach_set("co",(P[:,None]+v0[None]*(rs*k)[:,None,None]).astype(np.float32).ravel()); o.data.update()
    return o,put
def trail(name,strength=6):
    q=N("trail"); uv=q.n("UVMap"); sx=q.n("SeparateXYZ"); q.l(uv.outputs[0],sx.inputs[0]); lw=q.n("LayerWeight"); lw.inputs[0].default_value=.5
    a=q.math("MULTIPLY",q.math("POWER",sx.outputs[0],2.2),q.math("POWER",q.math("SUBTRACT",1,lw.outputs[1]),1.6)); e=q.n("Emission"); e.inputs[0].default_value=VOLT; e.inputs[1].default_value=strength
    t=q.n("BsdfTransparent"); m=q.n("MixShader"); q.l(a,m.inputs[0]); q.l(t.outputs[0],m.inputs[1]); q.l(e.outputs[0],m.inputs[2]); q.l(m.outputs[0],q.out.inputs[0])
    n,k=48,16; f=[(i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j) for i in range(n-1) for j in range(k)]; uv=np.array([(i/(n-1),0) for i in range(n) for j in range(k)])
    o=mesh(name,np.random.default_rng(0).random((n*k,3)),f,q.m,True,uv); o.visible_shadow=False
    def put(P,r0,r1):
        P=np.asarray(P); tt=np.linspace(0,1,n); i=tt*(len(P)-1); i0=np.minimum(i.astype(int),len(P)-2); C=P[i0]+(P[i0+1]-P[i0])*(i-i0)[:,None]; d=np.gradient(C,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9
        s=np.cross(d,(0,0,1.)); s/=np.linalg.norm(s,axis=1)[:,None]+1e-9; u=np.cross(s,d); th=np.arange(k)/k*2*np.pi; R=(r0+(r1-r0)*tt)[:,None,None]
        V=C[:,None]+R*(s[:,None]*np.cos(th)[None,:,None]+u[:,None]*np.sin(th)[None,:,None]); o.data.vertices.foreach_set("co",V.astype(np.float32).ravel()); o.data.update()
    return o,put
def ease(t): t=min(max(t,0),1); return t*t*(3-2*t)
def lerp(a,b,t): return tuple(np.array(a)*(1-t)+np.array(b)*t)
def shoot(path): bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)

def lathe(prof,mat,n=128):
    p=np.array(prof,float); k=len(p); a=np.arange(n)/n*2*np.pi; v=np.stack([p[:,0][:,None]*np.cos(a),p[:,0][:,None]*np.sin(a),np.repeat(p[:,1][:,None],n,1)],-1).reshape(-1,3)
    f=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(k-1) for j in range(n)]; o=mesh("lathe",v,f,mat,True); return o
def smoothprof(pts,n=90):
    from mathutils.geometry import interpolate_bezier
    p=np.array(pts,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; q=np.linspace(0,t[-1],n)
    def cr(c):
        m=np.gradient(c,t); i=np.clip(np.searchsorted(t,q,side="right")-1,0,len(t)-2); h=t[i+1]-t[i]; u=(q-t[i])/h
        return (2*u**3-3*u**2+1)*c[i]+(u**3-2*u**2+u)*h*m[i]+(-2*u**3+3*u**2)*c[i+1]+(u**3-u**2)*h*m[i+1]
    return np.c_[np.maximum(cr(p[:,0]),0),cr(p[:,1])]
def tube(pts,r,mat,cyc=False):
    cu=bpy.data.curves.new("tb","CURVE"); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=10; cu.materials.append(mat); sp=cu.splines.new("BEZIER"); sp.bezier_points.add(len(pts)-1); cu.resolution_u=24
    for b,p in zip(sp.bezier_points,pts): b.co=p; b.handle_left_type=b.handle_right_type='AUTO'
    sp.use_cyclic_u=cyc; return link(bpy.data.objects.new("tb",cu))
def trophy():
    gold=simple("gold",(1,.60,.17),.17,1); green=simple("green",(.20,.80,.01),.22,.0,1,VOLT,.25); blk=simple("base",(.008,.010,.009),.18,0,1)
    R=bpy.data.objects.new("root",None); link(R)
    cup=lathe(smoothprof([(.0,.62),(.10,.63),(.22,.70),(.33,.86),(.375,1.05),(.385,1.22),(.42,1.33),(.435,1.345),(.42,1.35),(.375,1.24),(.36,1.05),(.31,.88),(.20,.74),(.0,.70)],140),gold)
    stem=lathe(smoothprof([(.0,.64),(.055,.62),(.05,.56),(.085,.52),(.085,.50),(.048,.46),(.045,.38),(.07,.31),(.16,.265),(.20,.25),(.20,.235),(.0,.235)],120),gold)
    band=lathe([(.379,1.09),(.392,1.09),(.394,1.13),(.383,1.13)],green)
    b1=lathe([(0,.235),(.225,.235),(.24,.22),(.24,.05),(.255,.04),(.27,.03),(.27,0),(0,0)],blk); ed=lathe([(.241,.12),(.2425,.12),(.2425,.135),(.241,.135)],green); ed2=lathe([(.24,.185),(.2415,.185),(.2415,.19),(.24,.19)],green)
    parts=[cup,stem,band,b1,ed,ed2]
    for sgn in(-1,1): parts.append(tube([(sgn*.385,0,1.22),(sgn*.54,0,1.25),(sgn*.61,0,1.10),(sgn*.52,0,.93),(sgn*.36,0,.88),(sgn*.27,0,.80)],.021,gold))
    for o in parts:
        o.parent=R
        if o.type=="MESH": m=o.modifiers.new("e","EDGE_SPLIT"); m.split_angle=math.radians(40)
    # estrella en relieve al frente
    from PIL import Image
    return R
