# The breakfast sandwich: simple shapes wearing surfaces cut from real photos (textures.py)
from kit import *
rng=np.random.default_rng(3); T=2*math.pi; TX=HERE+'/tex/'
def fbm(p,o=4): return sum(MN.noise(p*2**i)/2**i for i in range(o))
def link(o,coll=None): S.collection.objects.link(o); return o
def empty(n): return link(bpy.data.objects.new(n,None))
class PM(M):     # photo material helpers
    def img(s,f,vec,ext='EXTEND'):
        n=s.N('ShaderNodeTexImage',image=bpy.data.images.load(TX+f,check_existing=True),interpolation='Cubic',extension=ext); s.L(vec,n.inputs[0]); return n
    def lin(s,ax,ay,az,o,src=None):   # o + ax*x + ay*y + az*z of the object position
        n=s.N('ShaderNodeVectorMath',operation='DOT_PRODUCT'); s.L(src or s.tc.outputs['Object'],n.inputs[0]); n.inputs[1].default_value=(ax,ay,az); return s.math('ADD',n.outputs['Value'],o)
    def uv(s,u,v): c=s.N('ShaderNodeCombineXYZ'); s.L(u,c.inputs[0]); s.L(v,c.inputs[1]); return c.outputs[0]
    def grade(s,c,gain=(1,1,1),sat=1,gam=1):
        h=s.N('ShaderNodeHueSaturation',i={'Saturation':sat}); s.L(c,h.inputs['Color']); g=s.N('ShaderNodeGamma',i={'Gamma':gam}); s.L(h.outputs[0],g.inputs[0]); return s.mix(1,g.outputs[0],gain,'MULTIPLY')
    def lum(s,c): n=s.N('ShaderNodeRGBToBW'); s.L(c,n.inputs[0]); return n.outputs[0]
def paint(o,name,fn):
    a=o.data.color_attributes.new(name,'FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.array([(*fn(v.co),1) for v in o.data.vertices],np.float32).ravel())
def disc(name,mats,fn,nr=70,na=220,a0=0,**k):
    v=[fn(i/nr,a0+T*j/na) for i in range(nr+1) for j in range(na)]; f=[(i*na+j,i*na+(j+1)%na,(i+1)*na+(j+1)%na,(i+1)*na+j) for i in range(nr) for j in range(na)]; return obj(name,v,f,mats,**k)
# --- bun: the crust photo is projected straight on from the front, with a second patch for the crown
def crustmat(f,cx,cy,k,x0,y0,w,h,gain):
    m=PM(f); u=m.lin(.975/k/w,0,0,(cx-x0)/w); v=m.lin(0,0,1/k/h,1-(cy-y0)/h); a=m.img(f,m.uv(u,v)).outputs[0]
    b=m.img('crust.png',m.uv(m.lin(.62,.1,0,.30),m.lin(-.1,.95,0,.36)),'REPEAT').outputs[0]
    c=m.mix(m.attr('crown').outputs['Fac'],a,b); l=m.lum(c); c=m.grade(c,gain,1.0,1.06)
    return m.surf(c,.40,m.bump(l,.035,.55,m.bump(m.noise(38,5),.004,.4)),sss=.10,sssr=(1,.45,.15),sscale=.05,coat=.12,coatr=.3,spec=.4)
CT=crustmat('bun_top.png',2683,1112,.001438,1800,540,1760,960,(1.0,.94,.84)); CBt=crustmat('bun_bot.png',2603,2098,.001444,1760,1960,1700,560,(1.0,.93,.82))
m=PM('crumb'); n=m.noise(2.6,8,.62); fine=m.noise(26,6,.7); p1=m.ramp(m.vor(17,'SMOOTH_F1'),[(.10,0.),(.34,1.)]); p2=m.ramp(m.vor(41),[(.08,0.),(.30,1.)])
rim=m.attr('rim').outputs['Fac']; to=m.math('ADD',m.math('MULTIPLY',n,.9),m.math('ADD',m.math('MULTIPLY',m.math('POWER',rim,5),.42),m.math('MULTIPLY',fine,.22)))
c=m.ramp(to,[(.40,(1.,.72,.42)),(.66,(1.,.58,.27)),(.86,(.80,.40,.13)),(1.08,(.42,.16,.04))]); c=m.mix(m.math('SUBTRACT',1,m.math('MULTIPLY',p1,p2)),c,m.mix(1,c,(.95,.88,.78),'MULTIPLY'))
CB=m.surf(c,.8,m.bump(p1,.022,.8,m.bump(p2,.010,.8,m.bump(fine,.012,.6))),sss=.22,sssr=(1,.6,.3),sscale=.05,spec=.2)
def bun(top):
    H,R,e=(.70,1.12,2.45) if top else (.498,1.07,2.05); s=1 if top else -1
    def f(p,a,t): d=1+.012*fbm(Vector((math.cos(a),math.sin(a),p.z*.6+(3 if top else 9)))*1.1); q=Vector((p.x*d,p.y*d,p.z)); q.z+=.018*fbm(q*1.6+Vector((5,1,0)))*(1 if p.z*s>.05 else 0); return q
    P=[(R*math.sin(math.pi/2*k/70)**(2/e),s*H*math.cos(math.pi/2*k/70)**(2/e)) for k in range(71)]+[(R*.997,-s*.03),(R*.975,-s*.055),(R*.93,-s*.062)]
    b=empty('bun_top' if top else 'bun_bottom'); c=lathe('crust',P,240,[CT if top else CBt],fn=f)
    paint(c,'crown',lambda p:((np.clip((.74-math.hypot(p.x,p.y)/R)/.30,0,1) if top else 0,)*3)); c.parent=b
    k=disc('crumb',[CB],lambda r,a:f(Vector((R*.952*r*math.cos(a),R*.952*r*math.sin(a),0)),a,0)+Vector((0,0,-s*.060+.020*(1-r**5)*fbm(Vector((r*math.cos(a),r*math.sin(a),s))*4)))); paint(k,'rim',lambda p:((math.hypot(p.x,p.y)/R,)*3)); k.parent=b
    return b
BT,BB=bun(1),bun(0)
# --- egg: the photo looks down at 45 degrees, so it is projected back along that line onto the white and the yolk
K=1.17/1365; C45=math.sqrt(.5); ol=np.load(TX+'egg_outline.npy'); ox,oy=(ol[:,0]-1640)*K,(1840-ol[:,1])*K/C45; oa=np.arctan2(oy,ox); oi=np.argsort(oa); oa=oa[oi]; orr=np.hypot(ox,oy)[oi]
def er(a): a=(a+math.pi)%T-math.pi; return float(np.interp(a,oa,orr,period=T))
def eggmat(yolk):
    m=PM('egg'+str(yolk)); u=m.lin(1/K/2960,0,0,(1640-150)/2960); v=m.lin(0,C45/K/2140,C45/K/2140,1-(1840-760)/2140); c=m.img('egg.png',m.uv(u,v)).outputs[0]; l=m.lum(c)
    if yolk: return m.surf(m.grade(c,(1.06,.95,.74),1.12,1.05),.20,m.bump(l,.012,.25),sss=.35,sssr=(1,.4,.05),sscale=.10,coat=.45,coatr=.08)
    return m.surf(m.mix(m.ramp(m.attr('edge').outputs['Fac'],[(.90,0.),(.985,.75)]),m.grade(c,(1.42,1.39,1.30),.9,.80),(.62,.36,.13)),.34,m.bump(l,.05,.55),sss=.30,sssr=(1,.85,.65),sscale=.06,coat=.25,coatr=.15)
yx,yy,yr=.043,.150,.515
def white(r,a):
    R=er(a)*(.985+.035*fbm(Vector((math.cos(a)*3,math.sin(a)*3,2)),3)); x,y=R*r*math.cos(a),R*r*math.sin(a); d=math.hypot(x-yx,y-yy); z=.040*max(0,1-r**10)**.5+.075*math.exp(-(d/.62)**6)+.035*fbm(Vector((x,y,0))*2.8,3)*(1-r**8); return Vector((x,y,z-1.5*max(0,r-.70)**1.7*(1+.8*MN.noise(Vector((math.cos(a)*2.2,math.sin(a)*2.2,6))))+.06*max(0,r-.6)*MN.noise(Vector((math.cos(a)*6,math.sin(a)*6,1)))*2))
eg=empty('egg'); w=disc('white',[eggmat(0)],white,90,260); w.modifiers.new('t','SOLIDIFY').thickness=.012; paint(w,'edge',lambda p:((math.hypot(p.x,p.y)/(er(math.atan2(p.y,p.x))*1.0),)*3)); w.parent=eg
y=lathe('yolk',[(yr*math.sin(math.pi/2*k/40)**.90,.205*math.cos(math.pi/2*k/40)**.9) for k in range(41)],120,[eggmat(1)],fn=lambda p,a,t:p+Vector((yx,yy,.125))); y.parent=eg
# --- cheese ---
m=PM('cheese'); CH=m.surf(m.ramp(m.noise(1.8,4),[(.3,(.90,.36,.022)),(.7,(.95,.45,.045))]),.48,m.bump(m.noise(3,4),.03,.3,m.bump(m.noise(60,3),.002,.3)),sss=.5,sssr=(1,.5,.12),sscale=.09,coat=.06,coatr=.3)
N=90; v=[];f=[]
for i in range(N+1):
    for j in range(N+1):
        x,y_=2*i/N-1,2*j/N-1; c_=max(0,math.hypot(x,y_)-.90); wob=.030*fbm(Vector((x,y_,4))*1.7); v.append((x*(1-.13*c_),y_*(1-.13*c_),-1.05*c_**1.28+wob))
for i in range(N):
    for j in range(N): a=i*(N+1)+j; f.append((a,a+1,a+N+2,a+N+1))
ch=obj('cheese',v,f,[CH]); so=ch.modifiers.new('t','SOLIDIFY'); so.thickness=.055; bv=ch.modifiers.new('b','BEVEL'); bv.width=.02; bv.segments=4; bv.limit_method='ANGLE'; ch.rotation_euler.z=.42
# --- bacon: one real rasher per strip
bc=empty('bacon')
def bacmat(k):
    m=PM('bacon'+k); uv=m.attr('uvw').outputs['Vector']; c=m.img(f'bacon_{k}.png',uv).outputs[0]; l=m.lum(c); return m.surf(m.grade(c,(1.35,1.18,1.05),1.02,1.0),.30,m.bump(l,.05,.7),sss=.10,sssr=(1,.3,.12),sscale=.04,coat=.25,coatr=.15,trans=.05)
for k in range(3):
    n,q=360,44; v=[];f=[];uv=[]; ph=rng.random()*9
    for i in range(n+1):
        for j in range(q+1):
            s=i/n*2-1; w_=j/q*2-1; wd=.305*(1+.13*MN.noise(Vector((s*2.2,k*5,j>q/2)))+.05*MN.noise(Vector((s*8,k*5,(j>q/2)+3))))
            z=.105*MN.noise(Vector((s*3.3,ph,w_*.35)))+.060*math.sin(s*6.2+ph+1.5*MN.noise(Vector((s*1.7,k,9))))+.045*w_*MN.noise(Vector((s*4.2,k*3,5)))*2+.030*MN.noise(Vector((s*11,w_*2.2,k)))+.012*MN.noise(Vector((s*30,w_*6,k))); L=1.24-.05*abs(k-1); x=s*L; y_=w_*wd+.06*math.sin(s*2.3+ph)
            drop=max(0,math.hypot(x,(k-1)*.56)-1.0); v.append((x*(1-.05*drop),y_+(k-1)*.56,z-.85*drop**1.25)); uv.append((s*.5+.5,w_*.47+.5,0))
    for i in range(n):
        for j in range(q): a=i*(q+1)+j; f.append((a,a+1,a+q+2,a+q+1))
    o=obj('strip',v,f,[bacmat('abc'[k])]); assert len(o.data.vertices)==len(uv); a=o.data.attributes.new('uvw','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',np.array(uv,np.float32).ravel()); so=o.modifiers.new('t','SOLIDIFY'); so.thickness=.03; o.parent=bc
bc.rotation_euler.z=-.22
# --- lettuce: a ruffled skirt cut to the outline of the real leaves
m=PM('leaf'); uv=m.attr('uvw').outputs['Vector']; t=m.img('leaf.png',uv,'REPEAT'); l=m.lum(t.outputs[0]); c=m.grade(t.outputs[0],(1.35,1.30,1.05),1.0,1.0)
b=m.N('ShaderNodeBsdfPrincipled',i={'Roughness':.42,'Specular IOR Level':.35}); m.L(c,b.inputs['Base Color']); m.L(m.bump(l,.03,.5),b.inputs['Normal']); tr=m.N('ShaderNodeBsdfTranslucent'); m.L(c,tr.inputs[0]); mx=m.N('ShaderNodeMixShader'); mx.inputs[0].default_value=.38; m.L(b.outputs[0],mx.inputs[1]); m.L(tr.outputs[0],mx.inputs[2]); tp=m.N('ShaderNodeBsdfTransparent'); m2=m.N('ShaderNodeMixShader'); m.L(t.outputs[1],m2.inputs[0]); m.L(tp.outputs[0],m2.inputs[1]); m.L(mx.outputs[0],m2.inputs[2]); m.L(m2.outputs[0],m.out.inputs[0]); LF=m.m
gr=empty('greens')
m=PM('bed'); c=m.img('bed.png',m.uv(m.lin(.42,.06,0,.5),m.lin(-.10,.80,.35,.5)),'MIRROR').outputs[0]; l=m.lum(c); BD=m.surf(m.grade(c,(1.30,1.25,1.0)),.42,m.bump(l,.08,.8),coat=.05,trans=.25)
bd=disc('bed',[BD],lambda r,a:Vector((1.04*r*math.cos(a),1.04*r*math.sin(a),.05+.17*fbm(Vector((r*math.cos(a)*1.9,r*math.sin(a)*1.9,8)),4)-.10*r**4)),90,260); bd.parent=gr
for k,(shift,sc,zz) in enumerate(((.10,1.,.0),(.43,.95,-.035),(.77,1.03,.03))):
    nr,na=70,520; v=[];f=[];uv=[]
    for i in range(nr+1):
        for j in range(na+1):
            r=i/nr; a=math.pi/2+T*j/na; e=max(0,r-.35)/.65; q=Vector((math.cos(a),math.sin(a),k*7)); ru=.55*MN.noise(q*3.6)+.45*MN.noise(q*8)+.22*MN.noise(q*18+Vector((0,0,r*2)))
            R=.25+1.27*r*sc; dr=max(0,R-.93); z=zz+(.46 if ru>0 else .24)*ru*e**1.5-.42*dr**1.1; R2=R-.34*dr**1.35+.10*e*MN.noise(q*7+Vector((3,3,3))); v.append((R2*math.cos(a+.05*e*MN.noise(q*11)),R2*math.sin(a+.05*e*MN.noise(q*11))+j*1e-6,z)); uv.append((j/na+shift,.005+.985*(r*.49/.58 if r<.58 else .49+(r-.58)*.51/.42),0))
    for i in range(nr):
        for j in range(na): a=i*(na+1)+j; f.append((a,a+1,a+na+2,a+na+1))
    me=bpy.data.meshes.new('leaf'); me.from_pydata(v,[],f); me.shade_smooth(); me.materials.append(LF); a=me.attributes.new('uvw','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',np.array(uv,np.float32).ravel()); o=link(bpy.data.objects.new('leaf',me)); o.parent=gr
#            layer: closed height, lifted height, tilt, turn
LAY=[(BB,0,-.62,0,0),(gr,.12,.42,.03,.12),(bc,.24,1.22,-.03,-.10),(ch,.36,2.02,.04,.22),(eg,.44,2.78,.02,-.06),(BT,.585,3.98,.04,.05)]
rest={o:o.rotation_euler.copy() for o,*_ in LAY}
def pose(k,spin=0):
    for i,(o,a,b,t,tu) in enumerate(LAY):
        q=min(1,max(0,k*1.35-(len(LAY)-1-i)*.07)); e=q*q*(3-2*q); o.location=(0,0,a+(b-a)*e); r=rest[o]; o.rotation_euler=(r.x+t*e,r.y+t*.7*e,r.z+tu*e+spin)
world((1,.975,.94),.85)
light((-4.5,-5.5,6),(0,0,1.2),3.4,500,(1,.94,.86)); light((6,-4,2.5),(0,0,1.4),5,130,(.95,.97,1)); light((0,-8,-1.5),(0,0,.8),5,150,(1,.95,.88)); light((0,-9,4.5),(0,0,0),3,170,(1,.93,.84)); light((3,7,5),(0,0,1.5),4,160,(1,.96,.9))
if __name__=='__main__':
    setup(A['size'],A['spp'],True,ev=A.get('ev',0),look='None'); S.cycles.transparent_max_bounces=14
    S.view_settings.view_transform='Khronos PBR Neutral'
    for s in A['shots']: pose(s['open'],s.get('spin',0)); aim(s['cam'],s['look'],s.get('lens',70)); shoot(s['out'])
