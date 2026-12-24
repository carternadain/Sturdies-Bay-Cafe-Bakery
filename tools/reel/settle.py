# Drops the beans around the cup and lets them come to rest; saves where they landed
from kit import *
import numpy as np
rng=np.random.default_rng(11); R=A.get('spread',7.2); N=A.get('beans',1500)
S.gravity=(0,0,-9.8*6); bpy.ops.rigidbody.world_add(); W=S.rigidbody_world; W.substeps_per_frame=6; W.solver_iterations=12; W.point_cache.frame_end=130
def body(o,kind,shape,fr=.55,re=.05,mass=.2):
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.rigidbody.object_add(type=kind); b=o.rigid_body; b.collision_shape=shape; b.friction=fr; b.restitution=re; b.mass=mass; b.collision_margin=.004; b.use_margin=True; b.linear_damping=.12; b.angular_damping=.35; o.select_set(False)
bpy.ops.mesh.primitive_plane_add(size=60); body(bpy.context.object,'PASSIVE','BOX',.9)
bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=1,depth=1); me=bpy.context.object; bpy.data.objects.remove(me)
cup=lathe('cup',[(0,0),(.92,0),(1.02,.14),(1.32,.5),(1.57,1.05),(1.68,1.62),(1.72,2.0),(1.72,6),(0,6)],64,[]); body(cup,'PASSIVE','CONVEX_HULL')
wall=lathe('wall',[(R+.2,-1),(R+.2,20)],64,[]); body(wall,'PASSIVE','MESH')
v=[];f=[];nu,nv=14,8
for i in range(nu):
    a=2*math.pi*i/nu
    for j in range(nv+1): b=-math.pi/2+math.pi*j/nv; x,y,z=math.cos(b)*math.cos(a),math.cos(b)*math.sin(a),math.sin(b); v.append((.34*math.copysign(abs(x)**.92,x),.235*y,.125*z*(1.25 if z>0 else .55)))
for i in range(nu):
    for j in range(nv): f.append((i*(nv+1)+j,((i+1)%nu)*(nv+1)+j,((i+1)%nu)*(nv+1)+j+1,i*(nv+1)+j+1))
p=obj('bean',v,f); B=[]
for i in range(N):
    while 1:
        r=R*math.sqrt(rng.random()); 
        if r>2.15: break
    a=rng.random()*6.283; o=p.copy(); o.data=p.data; S.collection.objects.link(o); o.location=(r*math.cos(a),r*math.sin(a),.4+(i//220)*.62+rng.random()*.35); o.rotation_euler=tuple(rng.random(3)*6.28); B.append(o)
bpy.data.objects.remove(p)
for o in B: o.select_set(True)
bpy.context.view_layer.objects.active=B[0]; body(B[0],'ACTIVE','CONVEX_HULL')
for o in B: o.select_set(True)
bpy.context.view_layer.objects.active=B[0]; bpy.ops.rigidbody.object_settings_copy() if hasattr(bpy.ops.rigidbody,'object_settings_copy') else [body(o,'ACTIVE','CONVEX_HULL') for o in B[1:]]
t=time.time()
for fr in range(1,131): S.frame_set(fr)
dg=bpy.context.evaluated_depsgraph_get(); M4=np.array([np.array(o.evaluated_get(dg).matrix_world) for o in B]); print('settled',round(time.time()-t,1),'z',M4[:,2,3].min().round(2),np.percentile(M4[:,2,3],[50,95]).round(2)); np.save('beans.npy',M4)
