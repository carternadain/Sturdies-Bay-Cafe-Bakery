# the ferry from the Blender scene as a small 3D model for the page: ferry.bin = vertices (x,y,z in cm int16, normal int8 x3, openness uint8, material uint8, pad x2... 12 bytes), then uint16 triangles
import bpy,bmesh,numpy as np,math,json,sys,os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
K=.1; bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; MATS=[]
def flat(n,c,r=.45,metal=0,em=0): m=bpy.data.materials.new(n); MATS.append((n,c,r)); return m
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),sys.argv[2])).read()
a=src.index("WH=flat('white'"); b=src.index("D=bpy.data.objects.new('dock'"); exec(src[a:b])
names=[m[0] for m in MATS]; V=[];T=[];NR=[];MI=[]
bpy.context.view_layer.update()
bm=bmesh.new()
lay=bm.faces.layers.int.new('m')
for o in F.children_recursive:
    b2=bmesh.new(); b2.from_mesh(o.data); mi=names.index(o.data.materials[0].name)
    vs=[bm.verts.new((o.matrix_world@v.co)/K) for v in b2.verts]
    for v,w in zip(b2.verts,vs): v.index
    b2.verts.index_update()
    for f in b2.faces:
        try: g=bm.faces.new([vs[v.index] for v in f.verts]); g[lay]=mi
        except ValueError: pass
    b2.free()
bmesh.ops.triangulate(bm,faces=bm.faces[:]); bm.normal_update()
# leave out what can't be seen: underwater faces and the undersides
tris=[(np.array([v.co for v in f.verts]),np.array(f.normal),f[lay]) for f in bm.faces if max(v.co.z for v in f.verts)>-.5 and f.calc_area()>1e-4]
bv=BVHTree.FromBMesh(bm); rng=np.random.default_rng(1); u=rng.random((48,2)); th=np.arccos(np.sqrt(u[:,0])); ph=2*np.pi*u[:,1]; hemi=np.stack([np.sin(th)*np.cos(ph),np.sin(th)*np.sin(ph),np.cos(th)],1)
key={}; out=[]; idx=[]
for p,n,m in tris:
    c=p.mean(0); t=np.cross(n,[0,0,1] if abs(n[2])<.9 else [1,0,0]); t/=np.linalg.norm(t); bt=np.cross(n,t); D=hemi@np.stack([t,bt,n])
    for q in p:
        w=q+(c-q)*min(.25,.35/max(np.linalg.norm(c-q),1e-6))+n*.06; hit=0
        for d in D:
            r=bv.ray_cast(Vector(w),Vector(d),22.); 
            if r[0] is not None: hit+=1-.5*r[3]/22
        ao=1-hit/len(D); k=(*np.round(q*100).astype(int),*np.round(n*127).astype(int),int(round(ao*51)),m)
        if k not in key: key[k]=len(out); out.append((*k[:6],int(round(ao*255)),m))
        idx.append(key[k])
print('tris',len(tris),'verts',len(out)); assert len(out)<65536
a=np.zeros(len(out),np.dtype([('p','<i2',3),('n','i1',3),('o','u1'),('m','u1'),('z','u1')])); 
for i,o in enumerate(out): a[i]=(o[:3],o[3:6],o[6],o[7],0)
open(sys.argv[1],'wb').write(np.uint32([len(out),len(idx)]).tobytes()+a.tobytes()+np.uint16(idx).tobytes()); print(os.path.getsize(sys.argv[1]),'bytes'); print(json.dumps([[n,*c,r] for n,c,r in MATS]))
