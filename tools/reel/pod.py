from kit import *
import mathutils
rng=np.random.default_rng(1); T=2*math.pi
# sea
bpy.ops.mesh.primitive_plane_add(size=1); sea=bpy.context.object; o=sea.modifiers.new('o','OCEAN'); o.geometry_mode='GENERATE'; o.repeat_x=5; o.repeat_y=5; o.resolution=o.viewport_resolution=12; o.spatial_size=60; sea.location=(0,0,0); o.size=1; o.wave_scale=.42; o.choppiness=.9; o.wind_velocity=7; o.wave_scale_min=.02; o.wave_alignment=.35; o.wave_direction=.6; o.random_seed=4
m=M('water'); n1=m.noise(1.8,7,.62); n2=m.noise(9,5,.6); far=m.N('ShaderNodeCameraData'); W=m.surf((.008,.030,.040),.09,m.bump(n1,.10,.55,m.bump(n2,.018,.5)),ior=1.333); sea.data.materials.append(W)
arr=[]
fr=obj('far',[(-4000,148,0),(4000,148,0),(4000,5000,0),(-4000,5000,0),(-4000,-200,-.6),(-148,-200,-.6),(-148,148,-.3),(148,-200,-.6),(4000,-200,-.6),(148,148,-.3)],[(0,1,2,3),(4,5,6,0),(7,8,1,9)],smooth=False); m=M('far'); W2=m.surf((.008,.030,.040),.16,m.bump(m.noise(.35,6,.6,stretch=(1,2.2,1)),1.1,.6,m.bump(m.noise(2,6),.12,.5)),ior=1.333); fr.data.materials.append(W2)
# orca: spindle body, dorsal fin, pale saddle behind it
m=M('orca'); sd=m.attr('sad').outputs['Fac']; OM=m.surf(m.mix(sd,(.0025,.003,.004),(.17,.19,.21)),.16,m.bump(m.noise(3,4),.01,.2),coat=.06,coatr=.2,spec=.22)
def orca(male,s):
    e=bpy.data.objects.new('orca',None); S.collection.objects.link(e); v=[];f=[]; n,q=60,40
    for i in range(n+1):
        t=i/n; x=3.1-6.2*t; R=.80*(math.sin(math.pi*min(1,t*1.0)**.72)**.62 if 0<t<1 else 0); R*=1-.30*max(0,t-.6)
        for j in range(q): a=T*j/q; v.append((x,R*.92*math.cos(a),R*math.sin(a)-.80))
    for i in range(n):
        for j in range(q): f.append((i*q+j,i*q+(j+1)%q,(i+1)*q+(j+1)%q,(i+1)*q+j))
    b=obj('body',v,f,[OM]); c=b.data.color_attributes.new('sad','FLOAT_COLOR','POINT'); c.data.foreach_set('color',np.array([[min(1,max(0,1.5-math.hypot((p.co.x+1.15)/.62,p.co.y/.42)*1.5))*(p.co.z>-.6)]*4 for p in b.data.vertices],np.float32).ravel()); b.parent=e
    H=1.55 if male else .82; ch=.95 if male else .78; sw=.62 if male else .66; v=[];f=[]; n,q=44,36
    for i in range(n+1):
        t=i/n; z=-.14+(H+.14)*t; lead=.42-sw*t**1.15-.10*t**4; trail=.42-ch*(1-.10*math.sin(math.pi*t))+(ch-.03)*t**(1.9 if male else 1.35)-sw*t**1.05-(.10 if male else .20)*t**3
        if trail>lead-.012: trail=lead-.012
        c_=lead-trail; th=.085*(1-t)**.7*min(1,c_*1.6)+.006
        for j in range(q): a=T*j/q; u=(1+math.cos(a))/2; w=math.sin(a)*(u**.35)*(1-u)**.25*1.15 if 0<u<1 else 0; v.append((trail+c_*u,th*w,z))
    for i in range(n):
        for j in range(q): f.append((i*q+j,i*q+(j+1)%q,(i+1)*q+(j+1)%q,(i+1)*q+j))
    d=obj('fin',v,f,[OM],sub=1); d.parent=e; e.scale=(s,s,s); return e
#      x, y, male, size, phase, heading
PODS=[(orca(1,1.12),2.4,0,.50,8),(orca(0,1.),-3.9,-3.0,.36,4),(orca(0,1.02),7.6,3.2,.62,12),(orca(0,.78),-1.6,3.9,.44,6),(orca(1,1.05),-9.0,9.5,.55,10)]
def pose(p):
    for e,x,y,ph,hd in PODS:
        u=(p-ph)*2.1; z=.30-1.0*u*u; e.location=(x-(p-.5)*7.0*-1,y,max(-3,z)); e.rotation_euler=(0,.26*u,math.radians(hd))
    for e,pl in zip(PODS,PL):
        if not pl: continue
        q,d=pl; age=(p-(e[3]-.16))/.42; s_=min(1,max(0,age)); q.hide_render=not 0<age<1; q.location=(e[0].location.x+1.5-s_*2.4,e[2],.9+1.15*s_**.6); q.scale=(.42+.85*s_,.42+.7*s_,.8+1.05*s_**.5); d.inputs[1].default_value=1.9*(1-s_)**1.3
    o.time=1+p*2.2
# breath: a tall soft plume that drifts and thins
def plume(k):
    m=bpy.data.materials.new('mist'); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); out=mk(t,'ShaderNodeOutputMaterial',{}); tc=mk(t,'ShaderNodeTexCoord',{}); mp=mk(t,'ShaderNodeMapping',{}); mp.inputs['Location'].default_value=(k*7,0,0); n=mk(t,'ShaderNodeTexNoise',{'i':{'Scale':2.6,'Detail':6,'Roughness':.62,'Distortion':.5}}); L=t.links.new; L(tc.outputs['Object'],mp.inputs[0]); L(mp.outputs[0],n.inputs['Vector'])
    ln=mk(t,'ShaderNodeVectorMath',{'operation':'LENGTH'}); L(tc.outputs['Object'],ln.inputs[0]); f=mk(t,'ShaderNodeMapRange',{'i':{'From Min':1.,'From Max':.15,'To Min':0,'To Max':1}}); L(ln.outputs['Value'],f.inputs[0]); a=mk(t,'ShaderNodeMath',{'operation':'ADD'}); L(f.outputs[0],a.inputs[0]); L(n.outputs[0],a.inputs[1]); b=mk(t,'ShaderNodeMapRange',{'i':{'From Min':.82,'From Max':1.45,'To Min':0,'To Max':1}}); L(a.outputs[0],b.inputs[0]); d=mk(t,'ShaderNodeMath',{'operation':'MULTIPLY'}); d.inputs[1].default_value=1; L(b.outputs[0],d.inputs[0]); v=mk(t,'ShaderNodeVolumePrincipled',{}); v.inputs['Anisotropy'].default_value=.55; v.inputs['Color'].default_value=(1,1,1,1); L(d.outputs[0],v.inputs['Density']); L(v.outputs[0],out.inputs['Volume'])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=1); q=bpy.context.object; q.data.materials.append(m); return q,d
PL=[plume(k) if on else None for k,on in enumerate((0,0,0,0,0))]
# islands on the skyline
m=M('isle'); IM=m.surf((.020,.032,.042),.95,spec=.05)
for k,(x0,x1,y,hh) in enumerate(((-900,-60,1500,95),(120,1100,1900,120),(-300,420,2600,150))):
    v=[];f=[];n=240
    for i in range(n+1): t=i/n; x=x0+(x1-x0)*t; h=hh*math.sin(math.pi*t)**.55*(.62+.45*MN.noise(Vector((t*3.1,k*4,0)))+.13*MN.noise(Vector((t*13,k,0)))+.030*MN.noise(Vector((t*90,k,0)))); v+=[(x,y,-2),(x,y,max(0,h))]
    for i in range(n): f.append((2*i,2*i+2,2*i+3,2*i+1))
    a=obj('isle',v,f,[IM],smooth=False)
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; t=w.node_tree; sk=t.nodes.new('ShaderNodeTexSky'); ty=[e.identifier for e in sk.bl_rna.properties['sky_type'].enum_items]; sk.sky_type='MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in ty else ty[0]; sk.sun_elevation=math.radians(2.6); sk.sun_rotation=math.radians(-13); sk.sun_disc=False
for k_,v_ in (('aerosol_density',1.6),('dust_density',1.6)):
    if hasattr(sk,k_): setattr(sk,k_,v_)
b=t.nodes.get('Background') or t.nodes.new('ShaderNodeBackground'); t.links.new(sk.outputs[0],b.inputs[0]); b.inputs[1].default_value=A.get('sky',.30)
sun=bpy.data.lights.new('s','SUN'); sun.energy=2.6; sun.angle=.02; sun.color=(1,.52,.24); so=bpy.data.objects.new('s',sun); az,el=math.radians(-13),math.radians(4); so.rotation_euler=Vector((math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el))).to_track_quat('Z','Y').to_euler(); S.collection.objects.link(so)
if __name__=='__main__':
    setup(A['size'],A['spp'],ev=A.get('ev',0)); cam.clip_end=9000
    for s in A['shots']: pose(s['p']); aim(s['cam'],s['look'],s.get('lens',50)); shoot(s['out'])
