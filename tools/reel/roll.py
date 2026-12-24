# The cinnamon bun for the menu: a real bun's surface over a 3D spiral (textures and heights from buntex.py)
from kit import *
TX=HERE+'/tex/'; Z=np.load(TX+'roll.npz'); HM,RR,(CX,CY)=Z['h'],Z['R'],Z['c']; U=2/RR.mean(); T=1.05
NA,NT,NS=720,300,90; an=np.linspace(0,2*np.pi,NA,endpoint=False)
def sample(x,y): x=np.clip(x,0,1278.9); y=np.clip(y,0,1278.9); i,j=y.astype(int),x.astype(int); a,b=y-i,x-j; return (HM[i,j]*(1-a)+HM[i+1,j]*a)*(1-b)+(HM[i,j+1]*(1-a)+HM[i+1,j+1]*a)*b
v=[];side=[]
g=1-(1-np.linspace(.002,1,NT))**1.25          # rings: finer towards the edge
for q in g:           # top
    r=RR*q; x,y=CX+r*np.cos(an),CY+r*np.sin(an); dome=T*(.52+.48*(1-q**4.5)**.55); fade=np.clip((1-q)/.10,0,1)**.7; z=dome+.10*(1-q*q)+(sample(x,y)-.30)*fade
    v.append(np.stack([(x-CX)*U,-(y-CY)*U,z],1)); side.append(np.full(NA,np.clip((q-.955)/.035,0,1)))
for t in np.linspace(0,1,NS)[1:]:      # rounded side down to the base
    r=RR*(1+.030*math.sin(math.pi*min(1,t*1.25))-.10*max(0,t-.6)**1.6*2.2); z=T*.52*(1-t); w=np.array([MN.noise(Vector((3*math.cos(a),3*math.sin(a),z*2.2))) for a in an])*.045*math.sin(math.pi*t)
    rr=r*U+w; v.append(np.stack([rr*np.cos(an),-rr*np.sin(an),np.full(NA,z)],1)); side.append(np.ones(NA))
n=len(v); v=np.concatenate(v); side=np.concatenate(side); f=[]
for i in range(n-1):
    for j in range(NA): k=(j+1)%NA; f.append((i*NA+j,(i+1)*NA+j,(i+1)*NA+k,i*NA+k))
f.append(tuple(range(NA))[::-1]); me=bpy.data.meshes.new('roll'); me.from_pydata(v.tolist(),[],f); me.validate(); me.update(); me.shade_smooth()
at=me.attributes.new('side','FLOAT','POINT'); at.data.foreach_set('value',side.astype(np.float32)); roll=bpy.data.objects.new('roll',me); S.collection.objects.link(roll)
m=M('roll'); L=m.L
def tex(name,vec,**k): t=m.N('ShaderNodeTexImage',image=bpy.data.images.load(TX+name),interpolation='Cubic',**k); L(vec,t.inputs[0]); return t
mp=m.N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/(U*1280),1/(U*1280),0); mp.inputs['Location'].default_value=(CX/1280,1-CY/1280,0); L(m.tc.outputs['Object'],mp.inputs[0]); top=tex('roll.png',mp.outputs[0],extension='EXTEND').outputs[0]
mc=m.N('ShaderNodeMapping'); mc.inputs['Scale'].default_value=(.30,.30,.30); L(m.tc.outputs['Object'],mc.inputs[0]); cr=tex('crust.png',mc.outputs[0],projection='BOX',projection_blend=.4,extension='MIRROR').outputs[0]
sx=m.N('ShaderNodeSeparateXYZ'); L(m.tc.outputs['Object'],sx.inputs[0]); tone=m.ramp(m.math('ADD',m.math('DIVIDE',sx.outputs[2],T*.62),m.math('MULTIPLY',m.math('SUBTRACT',m.noise(2.2,5),.5),.55)),[(.0,(.62,.40,.22)),(.25,(.98,.80,.56)),(.5,(.86,.62,.38)),(.9,(.52,.29,.15))])
cr=m.mix(1,cr,tone,'MULTIPLY'); s=m.attr('side').outputs['Fac']; s=m.math('ADD',s,m.math('MULTIPLY',m.math('MULTIPLY',m.math('SUBTRACT',m.noise(7,5),.5),1.6),m.math('MULTIPLY',s,m.math('MULTIPLY',m.math('SUBTRACT',1,s),4))),clamp=True); col=m.mix(s,top,cr)
bw=m.N('ShaderNodeRGBToBW'); L(col,bw.inputs[0]); m.surf(col,m.math('ADD',.38,m.math('MULTIPLY',m.noise(6,4),.2)),m.bump(bw.outputs[0],.02,.4,m.bump(m.noise(16,7,.65),.02,.35)),sss=.10,sssr=(1,.45,.18),sscale=.07,coat=.22,coatr=.22)
roll.data.materials.append(m.m)
ms=M('sugar'); ms.surf((.90,.885,.85),.42,ms.bump(ms.noise(9,4),.03,.4),sss=.35,sssr=(1,.9,.75),sscale=.03,coat=.15); rg=np.random.default_rng(3); bm0=bmesh.new(); bmesh.ops.create_icosphere(bm0,subdivisions=3,radius=1); I=np.array([x.co for x in bm0.verts]); IF=[[x.index for x in fa.verts] for fa in bm0.faces]; gv=[];gf=[]
for x,y,r in Z['grains']:         # pearl sugar, grain by grain where the photo has it
    d=rg.normal(size=(11,3)); d/=np.linalg.norm(d,axis=1)[:,None]; q=I*np.minimum(1,(.52/np.maximum(I@d.T,1e-3)).min(1))[:,None]; s=np.clip(r*1.75,4.5,19)*rg.uniform(.7,1.25)*U; q=q*s*rg.uniform(.7,1.3,3); q=np.array(Matrix.Rotation(rg.uniform(0,6.3),3,Vector(rg.normal(size=3)).normalized())@Matrix.Identity(3))@q.T
    rr=math.hypot(x-CX,y-CY)/np.interp(math.atan2(y-CY,x-CX)%(2*np.pi),an,RR); 
    if rr>.95: continue
    z=T*(.52+.48*(1-rr**4.5)**.55)+.10*(1-rr*rr)+(sample(np.array([x]),np.array([y]))[0]-.30)*min(1,(1-rr)/.10)**.7; k=len(gv); gv+=(q.T+np.array([(x-CX)*U,-(y-CY)*U,z+s*.24])).tolist(); gf+=[[i+k for i in t] for t in IF]
gr=obj('sugar',gv,gf,[ms.m],smooth=False); gr.parent=roll
world((1,.975,.94),.8); light((-4.5,-5.5,6),(0,0,.6),3.0,520,(1,.94,.86)); light((6,-4,2.5),(0,0,.6),5,110,(.95,.97,1)); light((0,-8,-1.5),(0,0,.4),5,110,(1,.95,.88)); light((3,7,5),(0,0,.8),4,190,(1,.96,.9))
if __name__=='__main__':
    setup(A['size'],A['spp'],True,look='None',noise=A.get('noise',.05)); S.view_settings.view_transform='Khronos PBR Neutral'
    for s in A['shots']: roll.rotation_euler=(0,0,s.get('spin',0)); aim(s['cam'],s['look'],s.get('lens',70)); shoot(s['out'])
