import sys; from lib import *; import time
# uso: objs.py <objeto> <px> <spp> <salida> [cuadros]
name,PX,spp,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
s=reset(PX,PX,spp,exp=.35,threads=2); s.render.film_transparent=True; s.render.image_settings.color_mode='RGBA'
s.world.node_tree.nodes["Background"].inputs[1].default_value=.25
def studio(sc=1.):
    # cielo de estudio en franjas: los metales necesitan qué reflejar
    w=s.world.node_tree; tc=w.nodes.new("ShaderNodeTexCoord"); sx=w.nodes.new("ShaderNodeSeparateXYZ"); r=w.nodes.new("ShaderNodeValToRGB"); w.links.new(tc.outputs["Generated"],sx.inputs[0]); w.links.new(sx.outputs[0],r.inputs[0]); w.links.new(r.outputs[0],w.nodes["Background"].inputs[0])
    e=r.color_ramp.elements; e[0].position=0; e[0].color=(.9,.95,1,1); e[1].position=1; e[1].color=(.25,.8,.1,1)
    for q,c in((.12,(.02,.03,.03,1)),(.42,(.02,.02,.02,1)),(.5,(1.3,1.3,1.25,1)),(.58,(.02,.02,.02,1)),(.86,(.02,.04,.02,1))): x=e.new(q); x.color=c
    w.nodes["Background"].inputs[1].default_value=.8
    spot((-2.2*sc,-1.8*sc,2.6*sc),(0,0,0),150*sc*sc,(1,1,1),1.6*sc); spot((2.4*sc,1.2*sc,.7*sc),(0,0,0),150*sc*sc,(.36,1,.08),1.0*sc); spot((-1.4*sc,2.2*sc,1.2*sc),(0,0,0),110*sc*sc,(.9,.97,1),.9*sc)
    if name=="tarjetas": w.nodes["Background"].inputs[1].default_value=.3
    spot((1.8*sc,-2.4*sc,-.6*sc),(0,0,0),18*sc*sc,(.7,1,.6),2*sc)
if name=="balon-giro":
    studio(.11*2.2/1.0) ; b=ball(); c=cam(150,8,False); look(c,(0,-1.02,.12),(0,0,0)); base=Quaternion((.3,.55,.2),.8)
    os.makedirs(out,exist_ok=True)
    for f in range(36): b.rotation_quaternion=Quaternion((0,1,0),2*math.pi*f/36)@base; shoot(f"{out}/{f:02d}.png")
elif name=="balon": studio(.24); b=ball(); c=cam(85,8,False); look(c,(0,-1.02,.12),(0,0,0)); b.rotation_quaternion=Quaternion((.25,.6,.3),.9); shoot(out)
elif name=="copa": studio(1.5); [setattr(o,"location",o.location+Vector((0,0,.7))) for o in bpy.data.objects if o.type=="LIGHT"]; R=trophy(); R.rotation_euler=(0,0,.45); c=cam(80,8,False); look(c,(0,-4.35,1.35),(0,0,.675)); shoot(out)
elif name=="tarjetas":
    studio(1.0)
    def card(col,loc,rot):
        bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.scale=(.62,.022,.86); bpy.ops.object.transform_apply(scale=True); m=o.modifiers.new("b","BEVEL"); m.width=.055; m.segments=6; m.limit_method='ANGLE'
        o.data.materials.append(simple("cd"+str(col),col,.6,0,0)); o.location=loc; o.rotation_euler=rot; bpy.ops.object.shade_smooth(); mm=o.modifiers.new("w","WEIGHTED_NORMAL")
    card((.95,.62,.0),(-.19,.10,.02),(-.12,-.20,.32)); card((.80,.008,.012),(.20,-.10,-.02),(-.06,.17,.18)); c=cam(80,8,False); look(c,(0,-3.7,.25),(0,0,0)); shoot(out)
elif name=="silbato":
    studio(1.0); body=simple("wb",(.012,.014,.013),.2,.0,1); vg=simple("wg",(.22,.85,.012),.25,0,1,VOLT,.12); met=simple("wm",(.9,.9,.88),.18,1)
    # contorno lateral extruido: cámara redonda y boquilla
    P=[(math.cos(a)*.5,math.sin(a)*.5) for a in np.linspace(math.radians(78),math.radians(352),60)]
    P+=[(.62,.02),(1.28,.10),(1.30,.13),(1.30,.41),(1.28,.44),(.42,.50),(.40,.36),(.27,.36),(.24,.50)]
    cu=bpy.data.curves.new("w","CURVE"); cu.dimensions='2D'; cu.fill_mode='BOTH'; cu.extrude=.23; cu.bevel_depth=.045; cu.bevel_resolution=6; sp=cu.splines.new("POLY"); sp.points.add(len(P)-1); sp.use_cyclic_u=True
    for q,(x,y) in zip(sp.points,P): q.co=(x,y,0,1)
    cu.materials.append(vg); o=link(bpy.data.objects.new("w",cu)); o.rotation_euler=(math.pi/2,0,0); R=bpy.data.objects.new("root",None); link(R); o.parent=R
    for y in(-.285,.285):
        for r,m,d in((.36,body,.03),(.12,vg,.045)):
            bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=r,depth=d,location=(0,y,0),rotation=(math.pi/2,0,0)); q=bpy.context.object; q.data.materials.append(m); mo=q.modifiers.new("b","BEVEL"); mo.width=.012; mo.segments=4; q.parent=R; bpy.ops.object.shade_smooth(); q.modifiers.new("w","WEIGHTED_NORMAL")
    ringo=[( -.60+.13*math.cos(a),0,.30+.13*math.sin(a)) for a in np.linspace(0,2*np.pi,9)[:-1]]; tube(ringo,.024,met,True).parent=R; tube([(-.40,-.0,.24),(-.47,0,.33),(-.53,0,.27)],.03,met).parent=R
    R.rotation_euler=(.12,-.30,-.42); R.location=(-.28,0,-.05); c=cam(80,8,False); look(c,(0,-6.2,1.5),(0,0,.0)); shoot(out)
elif name=="playera":
    from jersey import jersey; studio(.55); s.world.node_tree.nodes["Background"].inputs[1].default_value=.35; R=jersey(3); R.rotation_euler=(.02,0,-.30); c=cam(80,8,False); look(c,(0,-2.25,.12),(0,0,-.015)); shoot(out)
