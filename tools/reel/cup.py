# A latte in a bed of roasted beans: photo surfaces, beans settled by settle.py
from kit import *
rng=np.random.default_rng(5); TX=HERE+'/tex/'
def ceramic():
    m=M('ceramic'); bv=m.N('ShaderNodeBevel',samples=6,i={'Radius':.085}); c=m.mix(m.noise(1.3,3),(.86,.845,.81),(.88,.865,.83))
    return m.surf(c,.16,m.bump(m.noise(1.4,3),.03,.22,m.bump(m.noise(45,3),.0015,.25,bv.outputs[0])),sss=.12,sssr=(1,.8,.6),sscale=.06,coat=.5,coatr=.06)
CE=ceramic()
def smooth(pts,n=70):   # Catmull-Rom through the profile
    P=[Vector((*p,0)) for p in pts]; P=[P[0]*2-P[1]]+P+[P[-1]*2-P[-2]]; o=[]; k=len(P)-3
    for j in range(n+1):
        u=j/n*k; i=min(int(u),k-1); t=u-i; a,b,c,d=P[i:i+4]; q=.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3); o.append((max(q.x,0),q.y))
    return o
out=[(0,.10),(.55,.10),(.78,.06),(.84,.0),(.93,.03),(1.0,.14),(1.30,.50),(1.55,1.05),(1.66,1.62),(1.70,1.98)]; inn=[(1.70,1.98),(1.675,2.03),(1.63,1.99),(1.57,1.62),(1.45,1.08),(1.18,.55),(.75,.27),(0,.22)]
cup=lathe('cup',smooth(out,80)+smooth(inn,70)[1:],128,[CE]); cup.location.z=0
# handle: a flattened tube along a curve
path=[Vector(p) for p in ((1.50,0,1.58),(1.98,0,1.70),(2.36,0,1.62),(2.44,0,1.24),(2.20,0,.93),(1.78,0,.86),(1.30,0,.93))]
def cr(P,u):
    k=len(P)-1; i=min(int(u*k),k-1); t=u*k-i; g=lambda j:P[max(0,min(k,j))]; a,b,c,d=g(i-1),g(i),g(i+1),g(i+2); return .5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3)
v=[];f=[];n=60;q=24
for i in range(n+1):
    u=i/n; p=cr(path,u); d=(cr(path,min(1,u+.01))-cr(path,max(0,u-.01))).normalized(); s=Vector((0,1,0)); t=d.cross(s); fl=1+.42*(abs(2*u-1)**5)
    for j in range(q): a=2*math.pi*j/q; v.append(p+s*math.cos(a)*.19*fl+t*math.sin(a)*.105*fl)
for i in range(n):
    for j in range(q): f.append((i*q+j,i*q+(j+1)%q,(i+1)*q+(j+1)%q,(i+1)*q+j))
h=obj('handle',v,f,[CE])


def img(m,f,vec,ext='EXTEND'): n=m.N('ShaderNodeTexImage',image=bpy.data.images.load(TX+f,check_existing=True),interpolation='Cubic',extension=ext); m.L(vec,n.inputs[0]); return n.outputs[0]
def lum(m,c): n=m.N('ShaderNodeRGBToBW'); m.L(c,n.inputs[0]); return n.outputs[0]
# coffee: a real pour, seen from straight above in the photo, on a surface that climbs the cup wall a little
CR=1.60; ART=math.radians(A.get('art',-14))
m=M('coffee'); mp=m.N('ShaderNodeMapping'); mp.inputs['Location'].default_value=(.5,.5,0); mp.inputs['Scale'].default_value=(1/(2*CR),1/(2*CR),1); m.L(m.tc.outputs['Object'],mp.inputs[0]); c=img(m,'latte.png',mp.outputs[0])
g=m.N('ShaderNodeGamma',i={'Gamma':1.22}); m.L(c,g.inputs[0]); c=m.mix(1,g.outputs[0],(1.,.93,.86),'MULTIPLY'); bub=m.ramp(m.vor(34),[(0,.0),(.22,1)])
CM=m.surf(c,.30,m.bump(lum(m,c),.010,.35,m.bump(bub,.003,.25,m.bump(m.noise(1.1,3),.02,.25))),sss=.18,sssr=(.9,.5,.25),sscale=.05,coat=.30,coatr=.10)
cf=lathe('coffee',[(0,0),(.6,0),(1.2,.0),(1.48,.006),(1.56,.022),(1.60,.06)],128,[CM]); cf.location.z=1.72; cf.rotation_euler.z=ART
# beans: each kind wears one real bean, seam photo on the flat side, back photo on the round side
CREASE=['c0','c1','c2','c3','c4','c5','c6']; ROUND=['r0','r1','r2','r3','r4']
def bean(k):
    r=np.random.default_rng(k); lx,ly,lz=.34+r.normal(0,.014),.235+r.normal(0,.012),.125; v=[];f=[];nu,nv=56,44
    for i in range(nu):
        a=2*math.pi*i/nu
        for j in range(nv+1):
            b=-math.pi/2+math.pi*j/nv; x,y,zz=math.cos(b)*math.cos(a),math.cos(b)*math.sin(a),math.sin(b); X=lx*math.copysign(abs(x)**.92,x); Y=ly*y; Z=lz*zz*(1.25 if zz>0 else .55)
            if zz<0: c=Y-.010*math.sin(X*9+k); g=math.exp(-(c/.020)**2)*max(0,1-(abs(X)/lx)**6); Z+=g*.060+.014*math.exp(-(c/.07)**2)
            q=Vector((X,Y,Z)); q+=q.normalized()*(.010*MN.noise(q*7+Vector((k*7,0,0)))+.004*MN.noise(q*19+Vector((k*7,3,0)))); v.append(q)
    for i in range(nu):
        for j in range(nv): a_,b_=i*(nv+1)+j,((i+1)%nu)*(nv+1)+j; f.append((a_,b_,b_+1,a_+1))
    return v,f
def beanmat(k):
    m=M(f'bean{k}'); mp=m.N('ShaderNodeMapping'); mp.inputs['Location'].default_value=(.5,.5,0); mp.inputs['Scale'].default_value=(.94/.68,.94/.47,1); m.L(m.tc.outputs['Object'],mp.inputs[0])
    a,b=img(m,f'bean_{CREASE[k%7]}.png',mp.outputs[0]),img(m,f'bean_{ROUND[(k*3)%5]}.png',mp.outputs[0]); sx=m.N('ShaderNodeSeparateXYZ'); m.L(m.tc.outputs['Object'],sx.inputs[0]); w=m.ramp(m.math('ADD',m.math('MULTIPLY',sx.outputs[2],12),.5),[(.2,0.),(.8,1.)]); c=m.mix(w,a,b)
    oi=m.N('ShaderNodeObjectInfo'); h=m.N('ShaderNodeHueSaturation',i={'Saturation':.80}); m.L(c,h.inputs['Color']); m.L(m.math('ADD',.80,m.math('MULTIPLY',oi.outputs['Random'],.55)),h.inputs['Value']); c=h.outputs[0]; l=lum(m,c); geo=m.N('ShaderNodeNewGeometry'); vl=m.N('ShaderNodeVectorMath',operation='LENGTH'); m.L(geo.outputs['Position'],vl.inputs[0]); far=m.ramp(m.math('DIVIDE',vl.outputs['Value'],14),[(.42,1.),(.82,.02)]); c=m.mix(1,c,far,'MULTIPLY')
    return m.surf(m.mix(1,c,(.74,.64,.56),'MULTIPLY'),m.math('ADD',.27,m.math('MULTIPLY',m.noise(11,4),.28)),m.bump(l,.030,.75,m.bump(m.noise(9,6,.65),.022,.45,m.bump(m.noise(34,6,.7),.006,.55))),coat=.12,coatr=.25,spec=.45)
protos=[obj(f'b{k}',*bean(k),[beanmat(k)]) for k in range(14)]
for o in protos: o.hide_render=True; o.location=(0,0,-50)
def drop(M4):
    o=protos[rng.integers(14)].copy(); o.hide_render=False; S.collection.objects.link(o); o.matrix_world=M4; return o
M4=np.load(HERE+'/beans.npy'); n=0
for a in M4: drop(Matrix(a.tolist())); n+=1
for rep in range(3):          # farther out, where it is soft and dim, the same settled beans again
    for a in M4:
        x,y=a[0,3],a[1,3]; r=math.hypot(x,y)
        if r<2.4 or (rep==2 and rng.random()<.35): continue
        q=14.25-r; th=math.atan2(y,x)+rep*2.1+.7; b=Matrix.Rotation(rep*2.1+.7,4,'Z')@Matrix(a.tolist()); b.translation=Vector((q*math.cos(th),q*math.sin(th),a[2,3])); drop(b); n+=1
m=M('table'); geo=m.N('ShaderNodeNewGeometry'); vl=m.N('ShaderNodeVectorMath',operation='LENGTH'); m.L(geo.outputs['Position'],vl.inputs[0]); fl=m.surf(m.mix(m.ramp(m.math('DIVIDE',vl.outputs['Value'],14),[(.4,0.),(.85,1.)]),(.016,.009,.005),(0,0,0)),.9,m.bump(m.noise(4,8),.02,.3),spec=0); bpy.ops.mesh.primitive_plane_add(size=200); bpy.context.object.data.materials.append(fl)
# light: a real room for the reflections (dimmed), a window to the left, a low cool fill; the camera sees black beyond the beans
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; t=w.node_tree; t.nodes.clear(); L=t.links.new; o=mk(t,'ShaderNodeOutputWorld',{}); bg=mk(t,'ShaderNodeBackground',{}); L(bg.outputs[0],o.inputs[0]); tc=mk(t,'ShaderNodeTexCoord',{}); mp=mk(t,'ShaderNodeMapping',{}); mp.inputs['Rotation'].default_value=(0,0,math.radians(A.get('room',120)))
e=mk(t,'ShaderNodeTexEnvironment',{}); import glob; e.image=bpy.data.images.load(glob.glob(sys.prefix+'/lib/python*/site-packages/bpy/*/datafiles/studiolights/world/interior.exr')[0]); L(tc.outputs['Generated'],mp.inputs[0]); L(mp.outputs[0],e.inputs[0]); L(e.outputs[0],bg.inputs[0]); lp=mk(t,'ShaderNodeLightPath',{}); k=mk(t,'ShaderNodeMath',{'operation':'MULTIPLY'}); k0=mk(t,'ShaderNodeMath',{'operation':'SUBTRACT'}); k0.inputs[0].default_value=1; L(lp.outputs['Is Camera Ray'],k0.inputs[1]); L(k0.outputs[0],k.inputs[0]); k.inputs[1].default_value=A.get('env',.22); L(k.outputs[0],bg.inputs[1])
for dx,dy in ((-1,-1),(1,-1),(-1,1),(1,1)):      # four panes
    c=Vector((-7.6,-1.2,6.4)); d=(Vector((0,-.4,.8))-c).normalized(); s=d.cross(Vector((0,0,1))).normalized(); u=s.cross(d); light(c+s*dx*1.05+u*dy*1.35,Vector((0,-.4,.8))+s*dx*1.05+u*dy*1.35,1.9,A.get('key',330),(1,.90,.78),2.5)
light((7,-5,3),(0,0,1),5,A.get('fill',150),(.72,.86,1))
LAYER=A.get('layer','all'); CUPS=[cup,h,cf]      # 'beans': cup unseen but still shading them; 'cup': see-through picture, beans in front cut out of it; 'plate': the cup alone
if LAYER=='beans':
    for o in CUPS: o.visible_camera=False
elif LAYER in ('cup','plate'):
    for o in S.objects:
        if o.type=='MESH' and o not in CUPS:
            if LAYER=='cup': o.is_holdout=True
            else: o.hide_render=True
if LAYER=='plate':      # for the menu: on a saucer, in the same bright light as the sandwich and the bun
    gz=M('glaze'); sp=gz.ramp(gz.vor(26),[(.0,1.),(.10,0.)]); gc=gz.mix(gz.noise(2.2,5),(.020,.070,.105),(.040,.115,.155)); gz.surf(gz.mix(gz.math('MULTIPLY',sp,.35),gc,(.30,.36,.36)),.24,gz.bump(gz.noise(2.0,3),.03,.25),coat=.6,coatr=.08)
    sc=lathe('saucer',smooth([(0,.05),(.9,.05),(1.02,-.02),(1.12,.05),(1.6,.15),(2.10,.36),(2.32,.47),(2.38,.52),(2.32,.535),(2.05,.43),(1.6,.24),(1.05,.15),(.98,.10),(0,.10)],150),160,[gz.m]); sc.location.z=-.09
    for l in [x for x in S.objects if x.type=='LIGHT']: l.hide_render=True
    k.inputs[1].default_value=A.get('env',.42)
    light((-4.5,-5.5,6),(0,0,1.2),2.6,A.get('key',250),(1,.97,.93)); light((3,7,5),(0,0,1.5),4,90,(1,.98,.95)); light((0,-8,-1.5),(0,0,.8),5,30,(1,.97,.93))
if __name__=='__main__':
    print('beans',n); setup(A['size'],A['spp'],LAYER in ('cup','plate'),ev=A.get('ev',0),noise=A.get('noise',.05),**(dict(look='None') if LAYER=='plate' else {}))
    if LAYER=='plate': S.view_settings.view_transform='Khronos PBR Neutral'
    for s in A['shots']:
        aim(s['cam'],s['look'],s.get('lens',70),s.get('f'),s.get('focus'),s.get('roll',0)); cam.shift_x,cam.shift_y=s.get('shift',(0,0))
        if s.get('near') is not None:      # only the part of the picture around the cup
            from bpy_extras.object_utils import world_to_camera_view as wv
            bpy.context.view_layer.update(); q=np.array([wv(S,co,o.matrix_world@v.co) for o in (cup,h) for v in o.data.vertices]); q=q[q[:,2]>.05]; m=s['near']; W,H=A['size']; r=S.render
            x0,x1,y0,y1=q[:,0].min()-m/W,q[:,0].max()+m/W,q[:,1].min()-m/H,q[:,1].max()+m/H; r.use_border=True; r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=[min(1,max(0,x)) for x in (x0,x1,y0,y1)]
        shoot(s['out'])
