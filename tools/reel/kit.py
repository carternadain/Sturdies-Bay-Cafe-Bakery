import bpy,bmesh,numpy as np,math,sys,time,json,os
from mathutils import Vector,Matrix,noise as MN
A=json.load(open(sys.argv[1])) if len(sys.argv)>1 else {}
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; HERE=os.path.dirname(os.path.abspath(__file__))
def mk(t,k,q):
    n=t.nodes.new(k)
    for a,b in q.items():
        if a=='i':
            for x,y in b.items(): n.inputs[x].default_value=y
        else: setattr(n,a,b)
    return n
class M:   # tiny material builder
    def __init__(s,name):
        s.m=bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.out=s.N('ShaderNodeOutputMaterial'); s.tc=s.N('ShaderNodeTexCoord')
    def N(s,k,**q): return mk(s.t,k,q)
    def L(s,a,b): s.t.links.new(a,b)
    def noise(s,scale,detail=6,rough=.6,vec=None,dist=0,stretch=None):
        v=vec or s.tc.outputs['Object']
        if stretch: mp=s.N('ShaderNodeMapping',i={'Scale':stretch}); s.L(v,mp.inputs[0]); v=mp.outputs[0]
        n=s.N('ShaderNodeTexNoise',i={'Scale':scale,'Detail':detail,'Roughness':rough,'Distortion':dist}); s.L(v,n.inputs['Vector']); return n.outputs[0]
    def vor(s,scale,feature='F1',vec=None,rnd=1):
        n=s.N('ShaderNodeTexVoronoi',feature=feature,i={'Scale':scale,'Randomness':rnd}); s.L(vec or s.tc.outputs['Object'],n.inputs['Vector']); return n.outputs['Distance']
    def ramp(s,f,stops):
        r=s.N('ShaderNodeValToRGB'); e=r.color_ramp.elements
        while len(e)<len(stops): e.new(.5)
        for x,(p,c) in zip(e,stops): x.position=p; x.color=(*c,1) if not isinstance(c,(int,float)) else (c,c,c,1)
        s.L(f,r.inputs[0]); return r.outputs[0]
    def math(s,op,a,b=None,clamp=False):
        n=s.N('ShaderNodeMath',operation=op,use_clamp=clamp)
        for i,v in enumerate((a,b)):
            if v is None: continue
            if isinstance(v,(int,float)): n.inputs[i].default_value=v
            else: s.L(v,n.inputs[i])
        return n.outputs[0]
    def mix(s,f,a,b,mode='MIX'):
        n=s.N('ShaderNodeMix',data_type='RGBA',blend_type=mode)
        for i,v in ((0,f),(6,a),(7,b)):
            if isinstance(v,(int,float)): n.inputs[i].default_value=v
            elif isinstance(v,tuple): n.inputs[i].default_value=(*v,1)
            else: s.L(v,n.inputs[i])
        return n.outputs[2]
    def bump(s,h,dist,strength=1,prev=None):
        b=s.N('ShaderNodeBump',i={'Strength':strength,'Distance':dist}); s.L(h,b.inputs['Height'])
        if prev: s.L(prev,b.inputs['Normal'])
        return b.outputs[0]
    def attr(s,n): a=s.N('ShaderNodeAttribute',attribute_name=n); return a
    def surf(s,col,rough=.5,normal=None,sss=0,sssr=(1,.4,.2),sscale=.1,coat=0,coatr=.1,trans=0,spec=.5,ior=1.45):
        b=s.N('ShaderNodeBsdfPrincipled'); I=b.inputs
        for nm,v in (('Base Color',col),('Roughness',rough),('Coat Weight',coat),('Subsurface Weight',sss)):
            if isinstance(v,tuple): I[nm].default_value=(*v,1)
            elif isinstance(v,(int,float)): I[nm].default_value=v
            else: s.L(v,I[nm])
        I['Subsurface Radius'].default_value=sssr; I['Subsurface Scale'].default_value=sscale; I['Coat Roughness'].default_value=coatr; I['Specular IOR Level'].default_value=spec; I['IOR'].default_value=ior
        if normal: s.L(normal,I['Normal'])
        o=b.outputs[0]
        if trans:
            tr=s.N('ShaderNodeBsdfTranslucent'); mx=s.N('ShaderNodeMixShader'); mx.inputs[0].default_value=trans
            if isinstance(col,tuple): tr.inputs[0].default_value=(*col,1)
            else: s.L(col,tr.inputs[0])
            s.L(o,mx.inputs[1]); s.L(tr.outputs[0],mx.inputs[2]); o=mx.outputs[0]
        s.L(o,s.out.inputs[0]); return s.m
def obj(name,v,f,mats=(),smooth=True,sub=0,coll=None):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v],[],[tuple(int(i) for i in x) for x in f]); me.update()
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    if smooth: me.shade_smooth()
    for m in mats: me.materials.append(m)
    o=bpy.data.objects.new(name,me); (coll or S.collection).objects.link(o)
    if sub: d=o.modifiers.new('s','SUBSURF'); d.levels=d.render_levels=sub
    return o
def lathe(name,prof,seg,mats,sub=0,fn=None):
    n=len(prof); v=[]; f=[]
    for j in range(seg):
        a=2*math.pi*j/seg
        for i,(r,z) in enumerate(prof):
            p=Vector((r*math.cos(a),r*math.sin(a),z)); v.append(fn(p,a,i/(n-1)) if fn else p)
    for j in range(seg):
        for i in range(n-1): a,b=j*n+i,((j+1)%seg)*n+i; f.append((a,b,b+1,a+1))
    return obj(name,v,f,mats,sub=sub)
def light(loc,target,size,power,col=(1,1,1),sy=None):
    l=bpy.data.lights.new('a','AREA'); l.size=size; l.energy=power; l.color=col
    if sy: l.shape='RECTANGLE'; l.size_y=sy
    o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(o); return o
def world(c,s=1):
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; b=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); b.inputs[0].default_value=(*c,1); b.inputs[1].default_value=s
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co; cam.clip_start=.01; cam.clip_end=500
def aim(loc,look,lens=70,fstop=None,focus=None,roll=0):
    co.location=loc; co.rotation_euler=((Vector(look)-Vector(loc)).to_track_quat('-Z','Y')@Matrix.Rotation(roll,4,'Z').to_quaternion()).to_euler(); cam.lens=lens; cam.dof.use_dof=bool(fstop)
    if fstop: cam.dof.aperture_fstop=fstop; cam.dof.focus_distance=focus if focus else (Vector(look)-Vector(loc)).length
def setup(size,spp,transparent=False,noise=.03,look='AgX - Medium High Contrast',ev=0):
    S.render.engine='CYCLES'; c=S.cycles; c.device='CPU'; c.samples=spp; c.use_denoising=True; c.use_adaptive_sampling=True; c.adaptive_threshold=noise; c.max_bounces=7; c.transparent_max_bounces=6; c.sample_clamp_indirect=3; c.caustics_reflective=c.caustics_refractive=False
    S.render.resolution_x,S.render.resolution_y=size; S.render.resolution_percentage=100; S.render.film_transparent=transparent; S.view_settings.view_transform='AgX'; S.view_settings.look=look; S.view_settings.exposure=ev; S.render.image_settings.file_format='PNG'; S.render.image_settings.color_mode='RGBA' if transparent else 'RGB'; S.render.use_persistent_data=True
def shoot(p):
    if os.path.exists(p): return
    t=time.time(); S.render.filepath=p; bpy.ops.render.render(write_still=True); print('shot',os.path.basename(p),round(time.time()-t,1),flush=True)
