import os,bpy,bmesh,numpy as np,math,sys,time,json
from mathutils import Vector,Matrix
A=json.load(open(sys.argv[1])); t0=time.time()
K=.1                       # 1 unit = 10 m
OE,ON=476975.,5413740.     # origin: end of the Sturdies Bay dock
E0,N1=458000.,5427000.
z=np.load('z.npy');col=np.load('col.npy');land=np.load('land.npy');forest=np.load('forest.npy');sd=np.load('sd.npy')
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
P=lambda e,n,h=0:Vector(((e-OE)*K,(n-ON)*K,h*K))
def ht(e,n): return float(z[int(np.clip((N1-n)/10,0,3599)),int(np.clip((e-E0)/10,0,3599))])

def img(name,a):
    h,w=a.shape[:2]; i=bpy.data.images.new(name,w,h,float_buffer=True,is_data=True); b=np.ones((h,w,4),np.float32); b[...,:a.shape[2]]=a; i.pixels.foreach_set(b[::-1].ravel()); i.pack() if 0 else None; return i
lum=col.mean(2,keepdims=True); C=np.where(land[...,None],np.minimum(lum+(col-lum)*.8,.16)*np.array([2.5,2.35,1.95]),col*np.array([1.9,2.2,2.3])); C*=np.where(land&(sd<35),.62+.38*np.clip(sd/35,0,1),1)[...,None]; C=np.clip(C,0,1)           # satellite reflectance is dark; bring to ground albedo
I_col=img('col',C.astype(np.float32))

def mat(n):
    m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); return m,t,lambda k,**q:mk(t,k,q)
def mk(t,k,q):
    n=t.nodes.new(k)
    for a,b in q.items():
        if a=='i':
            for x,y in b.items(): n.inputs[x].default_value=y
        else: setattr(n,a,b)
    return n
HAZE=A.get('haze',[.50,.56,.66]); HD=A.get('hazedist',2600)
HZ=[]
def finish(t,N,sh):   # air between camera and subject: exponential haze, warmer toward the sun
    cd=N('ShaderNodeCameraData'); m1=N('ShaderNodeMath',operation='DIVIDE'); m1.inputs[1].default_value=-HD; HZ.append(m1); ex=N('ShaderNodeMath',operation='EXPONENT'); inv=N('ShaderNodeMath',operation='SUBTRACT'); inv.inputs[0].default_value=1
    geo=N('ShaderNodeNewGeometry'); dt=N('ShaderNodeVectorMath',operation='DOT_PRODUCT'); dt.inputs[1].default_value=[-x for x in SUN]
    pw=N('ShaderNodeMath',operation='POWER',use_clamp=True); pw.inputs[1].default_value=6; mc=N('ShaderNodeMix',data_type='RGBA'); mc.inputs[6].default_value=(*HAZE,1); mc.inputs[7].default_value=(*A.get('glow',[1.5,1.0,.62]),1)
    em=N('ShaderNodeEmission',i={'Strength':A.get('hazepow',1.)}); mx=N('ShaderNodeMixShader'); lp=N('ShaderNodeLightPath'); mu=N('ShaderNodeMath',operation='MULTIPLY'); out=N('ShaderNodeOutputMaterial'); L=t.links.new
    L(cd.outputs['View Distance'],m1.inputs[0]);L(m1.outputs[0],ex.inputs[0]);L(ex.outputs[0],inv.inputs[1]);L(inv.outputs[0],mu.inputs[0]);L(lp.outputs['Is Camera Ray'],mu.inputs[1]);L(mu.outputs[0],mx.inputs[0])
    L(geo.outputs['Incoming'],dt.inputs[0]);mxx=N('ShaderNodeMath',operation='MAXIMUM'); mxx.inputs[1].default_value=0; L(dt.outputs['Value'],mxx.inputs[0]); L(mxx.outputs[0],pw.inputs[0]);L(pw.outputs[0],mc.inputs[0]);L(mc.outputs[2],em.inputs[0]);L(sh,mx.inputs[1]);L(em.outputs[0],mx.inputs[2]);L(mx.outputs[0],out.inputs[0])

az,el=math.radians(A['sun'][0]),math.radians(A['sun'][1]); SUN=(math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el))
def uvcoord(N,t):   # world position to photo position
    g=N('ShaderNodeNewGeometry'); m=N('ShaderNodeMapping'); m.inputs['Location'].default_value=((OE-E0)/36000,(ON-(N1-36000))/36000,0); m.inputs['Scale'].default_value=(1/3600,1/3600,1); t.links.new(g.outputs['Position'],m.inputs[0]); return g,m

# --- land ---
m_land,t,N=mat('land'); g,uv=uvcoord(N,t); L=t.links.new
tx=N('ShaderNodeTexImage',image=I_col,interpolation='Cubic',extension='EXTEND'); L(uv.outputs[0],tx.inputs[0])
ns=N('ShaderNodeTexNoise',i={'Scale':.8,'Detail':10,'Roughness':.62}); L(g.outputs['Position'],ns.inputs['Vector'])
rg=N('ShaderNodeMapRange',i={'From Min':.3,'From Max':.7,'To Min':.38,'To Max':1.5}); L(ns.outputs[0],rg.inputs[0]); mu=N('ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY'); mu.inputs[0].default_value=1; L(tx.outputs[0],mu.inputs[6]); L(rg.outputs[0],mu.inputs[7])
bp=N('ShaderNodeBump',i={'Strength':.55,'Distance':.9}); L(ns.outputs[0],bp.inputs['Height'])
b=N('ShaderNodeBsdfPrincipled',i={'Roughness':.95,'Specular IOR Level':.1}); L(mu.outputs[2],b.inputs['Base Color']); L(bp.outputs[0],b.inputs['Normal']); finish(t,N,b.outputs[0])
rng=np.random.default_rng(4)
from scipy import ndimage as ND
canopy=ND.gaussian_filter(forest.astype(np.float32),1.0)
def terrain(name,r0,r1,c0,c1,st,drop=0,cut=None):
    r=np.arange(r0,r1,st);c=np.arange(c0,c1,st);h=z[np.ix_(r,c)].copy(); h+=canopy[np.ix_(r,c)]*(8 if cut is None else 14)*(.55+.9*rng.random(h.shape))*(1 if cut is not None else .35)-drop
    if cut: a,b2,cc,dd=cut; RR,CC=np.meshgrid(r,c,indexing='ij'); h[(RR>a)&(RR<b2)&(CC>cc)&(CC<dd)]=-30
    X=(E0+c*10+5-OE)*K;Y=(N1-r*10-5-ON)*K; v=np.empty((len(r),len(c),3),np.float32); v[...,0]=X; v[...,1]=Y[:,None]; v[...,2]=h*K
    n=len(c); i=(np.arange(len(r)-1)[:,None]*n+np.arange(n-1)).ravel(); f=np.stack([i,i+n,i+n+1,i+1],1)
    m=bpy.data.meshes.new(name); m.vertices.add(v.size//3); m.vertices.foreach_set('co',v.ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index',f.ravel().astype(np.int32)); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start',np.arange(0,f.size,4,dtype=np.int32)); m.update(); m.shade_smooth(); m.materials.append(m_land)
    o=bpy.data.objects.new(name,m); S.collection.objects.link(o)
terrain('near',1000,1700,1500,2300,1); terrain('far',0,3600,0,3600,3,0,(1010,1690,1510,2290))

# --- sea ---
m_sea,t,N=mat('sea'); g,uv=uvcoord(N,t); L=t.links.new
tx=N('ShaderNodeTexImage',image=I_col,interpolation='Cubic',extension='EXTEND'); L(uv.outputs[0],tx.inputs[0]); hs=N('ShaderNodeHueSaturation',i={'Saturation':1.1,'Value':A.get('seaval',.9)}); L(tx.outputs[0],hs.inputs['Color'])
sep=N('ShaderNodeMapping'); sep.inputs['Scale'].default_value=(1,.45,1); sep.inputs['Rotation'].default_value=(0,0,.6); L(g.outputs['Position'],sep.inputs[0])
h=None
for sc,am in ((.05,1.8),(.35,.55),(1.7,.13),(6,.035)):
    nn=N('ShaderNodeTexNoise',i={'Scale':sc,'Detail':4,'Roughness':.6}); L(sep.outputs[0],nn.inputs['Vector']); mm=N('ShaderNodeMath',operation='MULTIPLY'); mm.inputs[1].default_value=am; L(nn.outputs[0],mm.inputs[0])
    if h is None: h=mm
    else: ad=N('ShaderNodeMath',operation='ADD'); L(h.outputs[0],ad.inputs[0]); L(mm.outputs[0],ad.inputs[1]); h=ad
bp=N('ShaderNodeBump',i={'Strength':A.get('chop',.35),'Distance':1.}); L(h.outputs[0],bp.inputs['Height'])
b=N('ShaderNodeBsdfPrincipled',i={'Roughness':A.get('searough',.12),'IOR':1.333}); L(hs.outputs[0],b.inputs['Base Color']); L(bp.outputs[0],b.inputs['Normal']); finish(t,N,b.outputs[0])
bpy.ops.mesh.primitive_plane_add(size=16000,location=(0,0,0)); bpy.context.object.data.materials.append(m_sea)

# --- trees: conifers and a few broadleaf, tinted by the photo ---
def treemat(n,br):
    m,t,N=mat(n); L=t.links.new; a=N('ShaderNodeAttribute',attribute_type='INSTANCER',attribute_name='tint'); oi=N('ShaderNodeObjectInfo'); r=N('ShaderNodeMapRange',i={'To Min':.65*br,'To Max':1.5*br}); L(oi.outputs['Random'],r.inputs[0]); mu=N('ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY'); mu.inputs[0].default_value=1; L(a.outputs['Color'],mu.inputs[6]); L(r.outputs[0],mu.inputs[7])
    b=N('ShaderNodeBsdfPrincipled',i={'Roughness':.8,'Specular IOR Level':.2}); L(mu.outputs[2],b.inputs['Base Color']); tr=N('ShaderNodeBsdfTranslucent'); L(mu.outputs[2],tr.inputs[0]); mx=N('ShaderNodeMixShader'); mx.inputs[0].default_value=.22; L(b.outputs[0],mx.inputs[1]); L(tr.outputs[0],mx.inputs[2]); finish(t,N,mx.outputs[0]); return m
m_tree=treemat('needle',1.25)
trees=bpy.data.collections.new('trees')
for s in range(6):
    R=np.random.default_rng(s); bm=bmesh.new(); H=1.
    if s<5:
        lay=16
        for k in range(lay):
            f=k/(lay-1); y=.10+.86*f; rad=(.20 if s%2 else .17)*(1-f)**.8+.012; q=9
            for j in range(q):
                a=j*2*math.pi/q+R.random()*.8+k; rr=rad*(.6+.65*R.random()); d=Vector((math.cos(a),math.sin(a),0)); sdv=Vector((-d.y,d.x,0))*rad*.40; top=Vector((0,0,y+.045)); tip=d*rr+Vector((0,0,y-.055*(1-f)-.01))
                v=[bm.verts.new(p) for p in (top,d*rr*.55+sdv+Vector((0,0,y-.012)),tip,d*rr*.55-sdv+Vector((0,0,y-.012)))]; bm.faces.new(v)
    else:
        for k in range(60):
            d=Vector(R.normal(0,1,3)).normalized(); c=Vector((d.x*.24,d.y*.24,.42+d.z*.27)); u=Vector(R.normal(0,1,3)).normalized(); a=(d+u*.8).normalized(); p1=a.orthogonal().normalized(); p2=a.cross(p1); q=.085+R.random()*.05
            bm.faces.new([bm.verts.new(c+(p1*math.cos(t_)+p2*math.sin(t_))*q*(.7+.6*R.random())) for t_ in [j*2*math.pi/6 for j in range(6)]])
    me=bpy.data.meshes.new(f't{s}'); bm.to_mesh(me); bm.free(); me.materials.append(m_tree); trees.objects.link(bpy.data.objects.new(f't{s}',me))
cx,cy,rad=A.get('trees',[0,0,330]); pts=[];tint=[];size=[]
scrub=land&(sd>9)&(col.max(2)<.085); r,c=np.nonzero(forest|scrub); e=(E0+c*10+5-OE)*K; n=(N1-r*10-5-ON)*K; q=np.hypot(e-cx,n-cy); ok=q<rad; r,c,e,n,q=r[ok],c[ok],e[ok],n[ok],q[ok]
dens=A.get('dens',1.5); cnt=rng.poisson(dens*np.where(forest[r,c],1,.45)*np.clip(1.25-q/rad,.35,1)); idx=np.repeat(np.arange(len(r)),cnt)
ex=e[idx]+rng.uniform(-.5,.5,len(idx)); ny=n[idx]+rng.uniform(-.5,.5,len(idx)); hh=ND.map_coordinates(z,[(-(ny/K+ON)+N1)/10-.5,(ex/K+OE-E0)/10-.5],order=1); sz=np.clip(rng.normal(24,7,len(idx)),9,42)*K*np.where(forest[r[idx],c[idx]],1,.55)
me=bpy.data.meshes.new('pts'); me.vertices.add(len(idx)); me.vertices.foreach_set('co',np.stack([ex,ny,hh*K-.05],1).astype(np.float32).ravel())
at=me.attributes.new('tint','FLOAT_COLOR','POINT'); cc=np.ones((len(idx),4),np.float32); cc[:,:3]=C[r[idx],c[idx]]; at.data.foreach_set('color',cc.ravel()); at=me.attributes.new('size','FLOAT','POINT'); at.data.foreach_set('value',sz.astype(np.float32)); at=me.attributes.new('spin','FLOAT_VECTOR','POINT'); sp=np.zeros((len(idx),3),np.float32); sp[:,2]=rng.uniform(0,6.28,len(idx)); at.data.foreach_set('vector',sp.ravel())
o=bpy.data.objects.new('forest',me); S.collection.objects.link(o)
gt=bpy.data.node_groups.new('g','GeometryNodeTree'); gt.interface.new_socket('G',in_out='INPUT',socket_type='NodeSocketGeometry'); gt.interface.new_socket('G',in_out='OUTPUT',socket_type='NodeSocketGeometry'); G=lambda k:gt.nodes.new(k)
gi,go,ip,ci=G('NodeGroupInput'),G('NodeGroupOutput'),G('GeometryNodeInstanceOnPoints'),G('GeometryNodeCollectionInfo'); ci.inputs['Collection'].default_value=trees; ci.inputs['Separate Children'].default_value=True; ip.inputs['Pick Instance'].default_value=True
def nat(nm,ty): a=G('GeometryNodeInputNamedAttribute'); a.data_type=ty; a.inputs[0].default_value=nm; return a.outputs[0]
gl=gt.links.new; gl(gi.outputs[0],ip.inputs['Points']); gl(ci.outputs[0],ip.inputs['Instance']); gl(nat('size','FLOAT'),ip.inputs['Scale']); er=G('FunctionNodeEulerToRotation'); gl(nat('spin','FLOAT_VECTOR'),er.inputs[0]); gl(er.outputs[0],ip.inputs['Rotation']); gl(ip.outputs[0],go.inputs[0]); o.modifiers.new('g','NODES').node_group=gt
print('trees',len(idx),'t',round(time.time()-t0,1))

# --- ferry, dock ---
def flat(n,c,r=.45,metal=0,em=0):
    m,t,N=mat(n); b=N('ShaderNodeBsdfPrincipled',i={'Base Color':(*c,1),'Roughness':r,'Metallic':metal,'Emission Color':(*c,1),'Emission Strength':em}); finish(t,N,b.outputs[0]); return m
WH=flat('white',(.80,.81,.80),.35); NV=flat('navy',(.012,.035,.10),.3); GL=flat('glass',(.02,.03,.04),.08); GY=flat('deck',(.20,.23,.24),.8); CO=flat('concrete',(.33,.32,.30),.9); WD=flat('wood',(.10,.07,.05),.9); OR=flat('orange',(.75,.16,.03),.5)
def slab(par,M,x,y,h0,h1,l,w,round_=0,taper=0,bev=.04):   # sizes in metres
    bm=bmesh.new(); seg=20; ring=[]
    pw=round_ or 0
    if pw:
        for i in range(64): a=i*2*math.pi/64; c,s=math.cos(a),math.sin(a); ring.append((math.copysign(abs(c)**(2/pw),c)*l/2,math.copysign(abs(s)**(2/pw),s)*w/2))
    else: ring=[(l/2,w/2),(-l/2,w/2),(-l/2,-w/2),(l/2,-w/2)]
    a=[bm.verts.new(((x+p[0]*(1-taper))*K,(y+p[1]*(1-taper))*K,h0*K)) for p in ring]; b=[bm.verts.new(((x+p[0])*K,(y+p[1])*K,h1*K)) for p in ring]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(len(ring)): j=(i+1)%len(ring); bm.faces.new((a[i],a[j],b[j],b[i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free(); me.materials.append(M); o=bpy.data.objects.new('p',me); S.collection.objects.link(o); o.parent=par
    return o
F=bpy.data.objects.new('ferry',None); S.collection.objects.link(F)
slab(F,NV,0,0,-2,5.2,107,23,4.2,.07); slab(F,WH,0,0,5.2,9.2,106,23.4,4.6); slab(F,GY,0,0,9.2,9.4,105,22.6,4.6)
for s_ in (-1,1):
    for i in range(15): slab(F,GL,-42+i*6,s_*11.68,6.4,8.2,4.2,.25)
slab(F,WH,0,0,9.4,12.6,74,20.5,7); slab(F,WH,0,0,12.6,12.9,78,22.5,7)
for s_ in (-1,1):
    for i in range(22): slab(F,GL,-33.6+i*3.2,s_*10.28,10.4,11.9,2.3,.2)
slab(F,WH,0,0,12.9,15.6,46,15,7); slab(F,GY,0,0,15.6,15.75,47,16,7)
for s_ in (-1,1):
    for i in range(13): slab(F,GL,-20+i*3.3,s_*7.53,13.6,15,2.2,.2)
    slab(F,WH,s_*30,0,12.9,16.6,8,17,5); slab(F,GL,s_*30,0,14.3,15.9,8.25,17.25,5); slab(F,WH,s_*30,0,16.6,16.9,9,18.4,5); slab(F,WH,s_*30,0,16.9,24,.5,.5)
    for x_ in (-12,0,12): slab(F,OR,x_,s_*9.4,13.2,14.9,7.5,2.4,3)
    slab(F,GY,s_*53,0,2.6,5.4,3,15)
slab(F,NV,0,0,15.7,21,8,5,3.4); slab(F,WH,0,0,18,19.4,8.2,5.2,3.4)
D=bpy.data.objects.new('dock',None); S.collection.objects.link(D); a=P(476690,5413985); b_=P(476975,5413740); d=(b_-a); D.location=(a+b_)/2; D.rotation_euler=(0,0,math.atan2(d.y,d.x)); LN=d.length/K
slab(D,CO,0,0,4.6,5.8,LN,11); [slab(D,WD,-LN/2+i*12,s_*4.6,-6,4.6,1.1,1.1) for i in range(int(LN/12)) for s_ in (-1,1)]
for x_,y_ in ((LN/2+14,-19),(LN/2+14,19),(LN/2+44,-21),(LN/2+44,21),(LN/2+80,-23),(LN/2+80,23)): slab(D,WD,x_,y_,-6,7.5,6,6,2.2)
slab(D,WH,LN/2-6,0,5.8,14,2,15); slab(D,WH,LN/2-40,9,4.6,10,20,8)
RF=[flat('roof%d'%i,c,.8) for i,c in enumerate(((.10,.10,.11),(.16,.13,.11),(.07,.09,.09),(.22,.21,.20)))]; WL=[flat('wall%d'%i,c,.8) for i,c in enumerate(((.62,.60,.55),(.36,.27,.20),(.45,.48,.48)))]
def house(e,n,l,w,h,a,i):
    g=ht(e,n)-1; bm=bmesh.new(); v=[bm.verts.new((x*l/2*K,y*w/2*K,zz*K)) for x,y,zz in ((-1,-1,0),(1,-1,0),(1,1,0),(-1,1,0),(-1,-1,h),(1,-1,h),(1,1,h),(-1,1,h),(-1,0,h+w*.3),(1,0,h+w*.3))]
    for q_ in ((0,1,5,4),(2,3,7,6),(1,2,6,9,5),(3,0,4,8,7)): bm.faces.new([v[k] for k in q_])
    o_=.8; u=[bm.verts.new((x*(l/2+o_)*K,y*K,zz*K)) for x,y,zz in ((-1,-w/2-o_,h-.45),(1,-w/2-o_,h-.45),(1,0,h+w*.3+.15),(-1,0,h+w*.3+.15),(1,w/2+o_,h-.45),(-1,w/2+o_,h-.45))]
    for q_ in ((0,1,2,3),(3,2,4,5)): bm.faces.new([u[k] for k in q_]).material_index=1
    me=bpy.data.meshes.new('h'); bm.to_mesh(me); bm.free(); me.materials.append(WL[i%3]); me.materials.append(RF[(i*7)%4]); o=bpy.data.objects.new('h',me); o.location=P(e,n,g); o.rotation_euler=(0,0,a); S.collection.objects.link(o)
bri=np.where(land&(sd>18),col.max(2),0); pk=(bri==ND.maximum_filter(bri,5))&(bri>.10); hr,hc=np.nonzero(pk); he=E0+hc*10+5; hn=N1-hr*10-5; kk=np.hypot(he-OE,hn-ON)<2600; HS=list(zip(he[kk],hn[kk])); hrng=np.random.default_rng(3)
for i,(e_,n_) in enumerate(HS): house(e_,n_,hrng.uniform(11,20),hrng.uniform(8,11),hrng.uniform(3.5,6),hrng.uniform(0,3.14),i)
print('houses',len(HS))
# wake: foam trail and spreading arms
m_f,t,N=mat('foam'); L=t.links.new; u=N('ShaderNodeUVMap',uv_map='UVMap'); sp=N('ShaderNodeSeparateXYZ'); L(u.outputs[0],sp.inputs[0]); g=N('ShaderNodeNewGeometry'); nn=N('ShaderNodeTexNoise',i={'Scale':2.2,'Detail':9,'Roughness':.72}); L(g.outputs['Position'],nn.inputs['Vector'])
def M(op,x,y=None,cl=False):
    n=N('ShaderNodeMath',operation=op,use_clamp=cl)
    for i,v in enumerate((x,y)):
        if v is None: continue
        if isinstance(v,(int,float)): n.inputs[i].default_value=v
        else: L(v,n.inputs[i])
    return n.outputs[0]
ac=M('ABSOLUTE',M('SUBTRACT',M('MULTIPLY',sp.outputs[0],2),1)); ag=sp.outputs[1]
core=M('SUBTRACT',1,M('DIVIDE',ac,.24),True); arm=M('SUBTRACT',1,M('DIVIDE',M('ABSOLUTE',M('SUBTRACT',ac,.82)),.16),True); body=M('ADD',M('MULTIPLY',core,.95),M('MULTIPLY',arm,.34)); fade=M('POWER',M('SUBTRACT',1,ag,True),2.2)
al=M('MULTIPLY',M('SUBTRACT',M('ADD',M('MULTIPLY',body,fade),nn.outputs[0]),.78,True),3.2,True)
b=N('ShaderNodeBsdfPrincipled',i={'Base Color':(.82,.86,.86,1),'Roughness':.7}); tr=N('ShaderNodeBsdfTransparent'); mx=N('ShaderNodeMixShader'); L(al,mx.inputs[0]); L(tr.outputs[0],mx.inputs[1]); L(b.outputs[0],mx.inputs[2]); out=N('ShaderNodeOutputMaterial'); L(mx.outputs[0],out.inputs[0])
wk=bpy.data.objects.new('wake',bpy.data.meshes.new('wake')); S.collection.objects.link(wk)
def wake(trail):
    path=[Vector(((e-OE)*K,(n-ON)*K,0)) for e,n in trail]; bm=bmesh.new(); ul=bm.loops.layers.uv.new('UVMap'); n=len(path)-1; q=0; rows=[]
    for i,p in enumerate(path):
        dd=(path[min(i+1,n)]-path[max(i-1,0)]).normalized(); q+=(p-path[i-1]).length if i else 0; w=1.25+q*.15; sv=Vector((-dd.y,dd.x,0))*w
        rows.append((bm.verts.new(p+sv+Vector((0,0,.03))),bm.verts.new(p+Vector((0,0,.03))),bm.verts.new(p-sv+Vector((0,0,.03))),i/n))
    for a,b in zip(rows,rows[1:]):
        for k in (0,1):
            f=bm.faces.new((a[k],a[k+1],b[k+1],b[k]))
            for lp,uvv in zip(f.loops,((k/2,a[3]),(k/2+.5,a[3]),(k/2+.5,b[3]),(k/2,b[3]))): lp[ul].uv=uvv
    me=wk.data; me.clear_geometry(); bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(m_f); me.update()

# --- light, sky, camera ---
W=bpy.data.worlds.new('w'); S.world=W; W.use_nodes=True; t=W.node_tree; sk=t.nodes.new('ShaderNodeTexSky'); ty=[e.identifier for e in sk.bl_rna.properties['sky_type'].enum_items]; sk.sky_type='MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in ty else ty[0]
sk.sun_elevation=el; sk.sun_rotation=az; sk.sun_disc=False; sk.altitude=300
for k,v in (('aerosol_density',A.get('aer',1.2)),('dust_density',A.get('aer',1.2)),('air_density',1.)):
    if hasattr(sk,k): setattr(sk,k,v)
bg=t.nodes['Background'] if 'Background' in t.nodes else t.nodes.new('ShaderNodeBackground'); t.links.new(sk.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=A.get('sky',.12)
sun=bpy.data.lights.new('sun','SUN'); sun.energy=A.get('sunpow',5); sun.angle=math.radians(.7); sun.color=A.get('suncol',(1,.72,.46)); so=bpy.data.objects.new('sun',sun); so.rotation_euler=Vector(SUN).to_track_quat('Z','Y').to_euler(); S.collection.objects.link(so)
cam=bpy.data.cameras.new('c'); cam.lens=A.get('lens',35); cam.clip_end=20000; cam.clip_start=.5; co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co
def aim(c,l): co.location=P(*c); co.rotation_euler=(P(*l)-co.location).to_track_quat('-Z','Y').to_euler()
S.render.engine='CYCLES'; cy=S.cycles; cy.device='CPU'; cy.samples=A.get('spp',32); cy.use_denoising=True; cy.max_bounces=5; cy.use_adaptive_sampling=True; cy.adaptive_threshold=A.get('noise',.05); cy.sample_clamp_indirect=4
S.render.resolution_x,S.render.resolution_y=A['size']; S.render.resolution_percentage=100; S.view_settings.view_transform='AgX'; S.view_settings.look=A.get('look_','AgX - Medium High Contrast'); S.view_settings.exposure=A.get('ev',0); S.render.image_settings.file_format='PNG'; 0
if A.get('save'): bpy.ops.wm.save_as_mainfile(filepath=A['save'])
S.render.use_persistent_data=True
for sh in A['shots']:
    if os.path.exists(sh['out']): continue
    t1=time.time(); aim(sh['cam'],sh['look'])
    for m_ in HZ: m_.inputs[1].default_value=-HD*(1+max(0,sh['cam'][2]-350)/900)
    cam.lens=sh.get('lens',A.get('lens',35))
    if 'ferry' in sh: a,b,h=sh['ferry']; F.location=((a-OE)*K,(b-ON)*K,0); F.rotation_euler=(0,0,math.radians(h)); wake(sh['trail'])
    S.render.filepath=sh['out']; bpy.ops.render.render(write_still=True); print('shot',sh['out'].split('/')[-1],round(time.time()-t1,1),flush=True)
