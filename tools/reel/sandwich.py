from kit import *
rng=np.random.default_rng(3); T=2*math.pi
def fbm(p,o=4): return sum(MN.noise(p*2**i)/2**i for i in range(o))
def disc(name,mats,fn,nr=70,na=220,**k):   # polar sheet, fn(r01,a)->xyz
    v=[fn(i/nr,T*j/na) for i in range(nr+1) for j in range(na)]; f=[(i*na+j,i*na+(j+1)%na,(i+1)*na+(j+1)%na,(i+1)*na+j) for i in range(nr) for j in range(na)]; return obj(name,v,f,mats,**k)
def paint(o,name,fn):
    a=o.data.color_attributes.new(name,'FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.array([(*fn(v.co),1) for v in o.data.vertices],np.float32).ravel())
# --- bun ---
m=M('crust'); z=m.attr('bake').outputs['Fac']; n=m.noise(2.2,7,.6); q=m.math('ADD',z,m.math('MULTIPLY',m.math('SUBTRACT',n,.5),.55))
crust=m.ramp(q,[(.02,(.78,.50,.22)),(.22,(.60,.27,.07)),(.5,(.38,.125,.026)),(.95,(.20,.052,.010))]); wr=m.noise(9,9,.62,dist=.4)
CR=m.surf(crust,m.ramp(m.noise(5,5),[(.3,.26),(.7,.42)]),m.bump(wr,.014,.5,m.bump(m.noise(40,4),.004,.5)),sss=.16,sssr=(1,.45,.15),sscale=.09,coat=.35,coatr=.22)
m=M('crumb'); v1=m.vor(9,'SMOOTH_F1'); v2=m.vor(23); n=m.noise(3,8,.65); to=m.math('ADD',m.math('MULTIPLY',n,.75),m.math('MULTIPLY',v2,.5)); c=m.ramp(to,[(.25,(.86,.66,.38)),(.48,(.80,.50,.21)),(.68,(.55,.25,.075)),(.9,(.30,.11,.03))])
CB=m.surf(c,.75,m.bump(v1,.05,.7,m.bump(v2,.03,.7,m.bump(m.noise(30,6),.01,.7))),sss=.25,sssr=(1,.6,.3),sscale=.07,spec=.25)
def bun(top):
    H=.80 if top else .40; R=1.12; e=2.35 if top else 3.2
    def f(p,a,t): d=1+.022*fbm(Vector((math.cos(a),math.sin(a),p.z*.6+(3 if top else 9)))*1.1); q=Vector((p.x*d,p.y*d,p.z)); q.z+=(.030 if top else .015)*fbm(q*1.4+Vector((5,1,0)))*(1 if p.z*(1 if top else -1)>.03 else 0); return q
    s=1 if top else -1; prof=[(R*.93*math.sin(math.pi/2*(k/60))**1 if k<60 else 0,0) for k in range(1)]
    P=[]
    for k in range(61):
        th=math.pi/2*k/60; P.append((R*abs(math.sin(th))**(2/e),s*H*abs(math.cos(th))**(2/e)*1.0))
    P+= [(R*.995,-s*.03),(R*.97,-s*.055),(R*.93,-s*.062)]
    b=bpy.data.objects.new('bun_top' if top else 'bun_bottom',None); S.collection.objects.link(b)
    c=lathe('crust',P,220,[CR],fn=f); paint(c,'bake',lambda p:((max(0,p.z*s/H)**.75,)*3)); c.parent=b
    k=disc('crumb',[CB],lambda r,a:f(Vector((R*.945*r*math.cos(a),R*.945*r*math.sin(a),0)),a,0)+Vector((0,0,-s*.060+.016*fbm(Vector((r*math.cos(a),r*math.sin(a),s))*5)))); k.parent=b
    return b
BT,BB=bun(1),bun(0)
m=M('seed'); SD=m.surf(m.ramp(m.noise(3,3),[(.3,(.80,.62,.36)),(.7,(.70,.46,.20))]),.45,sss=.2,sssr=(1,.7,.4),sscale=.02)
sp=lathe('seed',[(.030*math.sin(math.pi*k/14)**(.8 if k>7 else 1.25),.058*math.cos(math.pi*k/14)) for k in range(15)],14,[SD]); sp.hide_render=True
dg=bpy.context.evaluated_depsgraph_get(); cr_=BT.children[0]; dg.update(); pts=[]
while len(pts)<120:
    a,rr=rng.random()*T,.98*math.sqrt(rng.random()); x,y=rr*math.cos(a),rr*math.sin(a)
    if any((x-u)**2+(y-w)**2<.0085 for u,w in pts): continue
    pts.append((x,y)); vs=[v for v in cr_.data.vertices if (v.co.x-x)**2+(v.co.y-y)**2<.0012 and v.co.z>.12]
    if not vs: continue
    loc,nor=vs[0].co.copy(),vs[0].normal.copy()
    if nor.z<0: nor=-nor
    if nor.z<.4: continue
    o=sp.copy(); o.hide_render=False; S.collection.objects.link(o); o.parent=BT; o.location=loc+nor*.004; q=nor.to_track_quat('X','Y')@Matrix.Rotation(rng.random()*T,4,'X').to_quaternion(); o.rotation_euler=q.to_euler(); o.scale=(.55,1,1)
# --- egg ---
def edge(a,k,amp): return 1+amp*fbm(Vector((math.cos(a)*1.3,math.sin(a)*1.3,k)),3)
m=M('white'); g=m.attr('rim').outputs['Fac']; lace=m.math('ADD',g,m.math('MULTIPLY',m.math('SUBTRACT',m.noise(8,7,.7),.5),.8)); c=m.ramp(lace,[(.35,(.90,.88,.82)),(.78,(.87,.79,.62)),(.92,(.62,.36,.13)),(1,(.33,.13,.04))])
EW=m.surf(c,.30,m.bump(m.noise(5,6,.6),.045,.5,m.bump(m.vor(13),.02,.35)),sss=.55,sssr=(1,.85,.65),sscale=.09,coat=.4,coatr=.12)
yc=Vector((.10,-.10,0))
def white(r,a):
    R=1.17*edge(a,2,.16); x,y=R*r*math.cos(a),R*r*math.sin(a); d=math.hypot(x-yc.x,y-yc.y); z=.075*(1-r**7)**.5+.085*math.exp(-(d/.52)**4)+.030*fbm(Vector((x,y,0))*2.4,3)*(1-r**6); return Vector((x,y,z-.13*max(0,r-.80)**1.2*3))
eg=bpy.data.objects.new('egg',None); S.collection.objects.link(eg); w=disc('white',[EW],white,90,260); w.data.color_attributes.new('rim','FLOAT_COLOR','POINT')
rr=np.array([math.hypot(v.co.x,v.co.y)/(1.17*edge(math.atan2(v.co.y,v.co.x),2,.16)) for v in w.data.vertices]); w.data.color_attributes['rim'].data.foreach_set('color',np.repeat(rr[:,None],4,1).astype(np.float32).ravel()); w.modifiers.new('t','SOLIDIFY').thickness=.035; w.parent=eg
m=M('yolk'); YK=m.surf(m.ramp(m.noise(2.5,4),[(.3,(.95,.36,.012)),(.7,(1.,.47,.03))]),.16,m.bump(m.noise(3,3),.02,.3),sss=.6,sssr=(1,.35,.04),sscale=.16,coat=.7,coatr=.05)
y=lathe('yolk',[(.43*math.sin(math.pi/2*k/40)**.92,.235*math.cos(math.pi/2*k/40)**.85) for k in range(41)],120,[YK]); y.location=yc+Vector((0,0,.135)); y.parent=eg
# --- cheese ---
m=M('cheese'); CH=m.surf(m.ramp(m.noise(1.8,3),[(.3,(.90,.36,.022)),(.7,(.94,.43,.035))]),.46,m.bump(m.noise(4,4),.02,.25),sss=.45,sssr=(1,.5,.12),sscale=.10,coat=.08,coatr=.3)
N=90; v=[];f=[]
for i in range(N+1):
    for j in range(N+1):
        u,w_=2*i/N-1,2*j/N-1; L=1.0; x,y_=u*L,w_*L; k=max(abs(u),abs(w_)); c_=max(0,math.hypot(x,y_)-.98); wob=.02*fbm(Vector((x,y_,4))*2); dz=-.80*c_**1.3; s=1-.10*c_; v.append((x*s,y_*s,dz+wob))
for i in range(N):
    for j in range(N): a=i*(N+1)+j; f.append((a,a+1,a+N+2,a+N+1))
ch=obj('cheese',v,f,[CH]); so=ch.modifiers.new('t','SOLIDIFY'); so.thickness=.07; bv=ch.modifiers.new('b','BEVEL'); bv.width=.022; bv.segments=4; bv.limit_method='ANGLE'; ch.rotation_euler.z=.5
# --- bacon ---
m=M('bacon'); at=m.attr('uvw'); vec=at.outputs['Vector']; st=m.noise(1,6,.55,vec=vec,dist=.7,stretch=(.55,5.2,1)); big=m.noise(2.5,5,.6)
c=m.ramp(st,[(.34,(.80,.47,.24)),(.42,(.62,.22,.09)),(.48,(.30,.045,.018)),(.70,(.14,.017,.007))]); c=m.mix(m.ramp(big,[(.5,0.),(.75,.55)]),c,(.16,.04,.012))
BA=m.surf(c,.24,m.bump(st,.05,.55,m.bump(m.noise(14,7,.7),.02,.6)),sss=.18,sssr=(1,.3,.12),sscale=.06,coat=.55,coatr=.12,trans=.06)
bc=bpy.data.objects.new('bacon',None); S.collection.objects.link(bc)
for k in range(3):
    n,q=170,26; v=[];f=[];uv=[]; ph=rng.random()*6
    for i in range(n+1):
        for j in range(q+1):
            s=i/n*2-1; w_=j/q*2-1; L=1.20-.05*abs(k-1); wd=.30*(1+.16*MN.noise(Vector((s*2.2,k*5,0)))+.05*MN.noise(Vector((s*7,k*5,j>q/2))))
            z=.085*math.sin(s*8.5+ph+w_*.5)*(1+.4*MN.noise(Vector((s*3,k,1))))+.05*w_*math.sin(s*13+ph*2)+.02*fbm(Vector((s*5,w_*2,k))); x=s*L*.985; y_=w_*wd+.07*math.sin(s*2.3+ph)
            drop=max(0,math.hypot(x,(k-1)*.56)-1.02); v.append((x,y_+(k-1)*.56,z-.9*drop**1.3)); uv.append((s*2.4+k*9,w_*.62+k*3,k))
    for i in range(n):
        for j in range(q): a=i*(q+1)+j; f.append((a,a+1,a+q+2,a+q+1))
    o=obj('strip',v,f,[BA]); 
    assert len(o.data.vertices)==len(uv); a=o.data.attributes.new('uvw','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',np.array(uv,np.float32).ravel()); so=o.modifiers.new('t','SOLIDIFY'); so.thickness=.045; o.parent=bc
bc.rotation_euler.z=-.35
# --- greens ---
m=M('leaf'); g=m.attr('rim').outputs['Fac']; wv=m.N('ShaderNodeVectorMath',operation='ADD'); nv=m.N('ShaderNodeTexNoise',i={'Scale':3.,'Detail':4}); m.L(m.tc.outputs['Object'],nv.inputs['Vector']); m.L(m.tc.outputs['Object'],wv.inputs[0]); m.L(nv.outputs[1],wv.inputs[1]); ve=m.vor(4.2,'DISTANCE_TO_EDGE',vec=wv.outputs[0]); vn=m.ramp(ve,[(0,1.),(.055,0.)]); c=m.ramp(m.math('ADD',g,m.math('MULTIPLY',m.math('SUBTRACT',m.noise(4,5),.5),.35)),[(.25,(.50,.62,.20)),(.60,(.20,.38,.045)),(.95,(.060,.19,.014))]); c=m.mix(m.math('MULTIPLY',vn,.26),c,(.62,.74,.34))
LF=m.surf(c,.34,m.bump(ve,.05,.6,m.bump(m.noise(16,5),.012,.5)),sss=.1,sssr=(.4,1,.2),sscale=.03,coat=.0,coatr=.3,trans=.30)
gr=bpy.data.objects.new('greens',None); S.collection.objects.link(gr)
for k,(ox,oy,sc) in enumerate(((-.18,.12,1.0),(.20,-.12,.96))):
    def leaf(r,a):
        R=1.20*sc*edge(a,20+k*4,.16); e=r**5; w_=math.sin(a*8+k*2+2.2*MN.noise(Vector((math.cos(a),math.sin(a),k))*1.6)); w2=math.sin(a*21+k+3*MN.noise(Vector((math.cos(a),math.sin(a),k+8))*2.5)); z=e*(.135*w_+.055*w2)+.03*fbm(Vector((r*math.cos(a),r*math.sin(a),k*3))*2)-.16*max(0,r-.72)**1.1; rr=R*r*(1+e*.05*w2); return Vector((rr*math.cos(a)+ox,rr*math.sin(a)+oy,z+k*.045))
    o=disc('leaf',[LF],leaf,60,420); q=o.data.color_attributes.new('rim','FLOAT_COLOR','POINT'); q.data.foreach_set('color',np.array([[min(1,math.hypot(v.co.x-ox,v.co.y-oy)/(1.2*sc))]*4 for v in o.data.vertices],np.float32).ravel()); so=o.modifiers.new('t','SOLIDIFY'); so.thickness=.014; o.parent=gr
#            layer: closed height, lifted height, tilt, turn
LAY=[(BB,0,-.75,0,0),(gr,.10,.32,.05,.5),(bc,.23,1.12,-.05,-.3),(ch,.36,1.98,.06,.4),(eg,.45,2.80,-.05,-.4),(BT,.62,4.05,.05,.5)]
rest={o:o.rotation_euler.copy() for o,*_ in LAY}
def pose(k,spin=0):
    for i,(o,a,b,t,tu) in enumerate(LAY):
        q=min(1,max(0,k*1.35-(len(LAY)-1-i)*.07)); e=q*q*(3-2*q); o.location=(0,0,a+(b-a)*e); r=rest[o]; o.rotation_euler=(r.x+t*e,r.y+t*.7*e,r.z+tu*e+spin)
world((1,.985,.96),.42)
light((-5,-4,6.5),(0,0,1),2.6,560,(1,.90,.78)); light((6,-3,3),(0,0,1.4),5,110,(.93,.97,1)); light((2,7,5),(0,0,1.5),5,45,(1,.95,.88))
if __name__=='__main__':
    setup(A['size'],A['spp'],True,ev=A.get('ev',0))
    for s in A['shots']: pose(s['open'],s.get('spin',0)); aim(s['cam'],s['look'],s.get('lens',70)); shoot(s['out'])
