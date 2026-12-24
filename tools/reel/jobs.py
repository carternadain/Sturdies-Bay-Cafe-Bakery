# Writes one job file per scene. To remake the pictures (needs Python with bpy, numpy, scipy, pillow, opencv-python-headless):
#   python textures.py; python settle.py; python buntex.py; python jobs.py
#   python sandwich.py J-sandwich.json; python pod.py J-pod-wide.json; python cup.py J-plate.json; python roll.py J-roll.json
#   The coffee has two layers, so the cup's movement never touches the beans. For wide and tall:
#     python cup.py J-coffee-wide.json; python cup.py J-Lcup-wide.json; python cup.py J-Lbeans-wide.json      (everything, the cup alone, the beans behind it)
#     python compose.py wide coffee-wide; python where.py P-pour-wide.json; python where.py P-pour-wide-front.json
#     python pack.py pour-wide ../../images/reel/pour 74; python pack.py pour-wide-front ../../images/reel/pour/front 78
#   python pack.py sandwich ../../images/reel/egg-sandwich 78      (pod-wide -> jpod, pod-tall -> jpod-tall, plate -> cup 80, roll -> cinnamon-bun 80)
import json,math,os,plan
d=os.path.dirname(os.path.abspath(__file__))+'/out'; os.makedirs(d,exist_ok=True)
def order(n):  # coarse to fine, so a partial run is still usable
    o=[]; s=n-1
    for k in (16,8,4,2,1): o+=[i for i in list(range(0,n,k))+[n-1] if i not in o]
    return o
def job(name,n,size,spp,noise,f,**more): json.dump(dict(size=size,spp=spp,noise=noise,**more,shots=[f(i/(n-1),f'{d}/{name}-{i:03d}.png') for i in order(n) if more.get('layer')!='beans' or i/(n-1)<.91]),open(f'J-{name}.json','w'))      # past .91 only milk is in view
job('sandwich',48,[880,1100],14,.05,plan.bun)
job('coffee-wide',56,[1440,810],11,.07,lambda p,o:plan.cup('wide',p,o)); job('coffee-tall',44,[576,1024],11,.07,lambda p,o:plan.cup('tall',p,o))
job('pod-wide',40,[1280,720],12,.07,lambda p,o:plan.pod('wide',p,o)); job('pod-tall',32,[576,1024],12,.07,lambda p,o:plan.pod('tall',p,o))
for kind,n,size,small in (('wide',56,[1440,810],[360,202]),('tall',44,[576,1024],[144,256])):
    job('Lcup-'+kind,n,size,11,.07,lambda p,o:dict(plan.cup(kind,p,o),near=6),layer='cup'); job('Lbeans-'+kind,n,size,11,.07,lambda p,o:dict(plan.cup(kind,p,o),near=70),layer='beans')
    for tail,layer in (('','beans'),('-front','cup')): json.dump(dict(name=f'pour-{kind}{tail}',kind=kind,layer=layer,n=n,size=small),open(f'P-pour-{kind}{tail}.json','w'))
def orbit(turn,up,r,c): t,u=math.radians(turn),math.radians(up); return dict(cam=[c[0]+r*math.sin(t)*math.cos(u),c[1]-r*math.cos(t)*math.cos(u),c[2]+r*math.sin(u)],look=c,lens=72)
job('plate',22,[900,720],14,.05,lambda p,o:dict(orbit(-26+44*p,19+17*p,11.9,[.12,0,.85]),out=o),layer='plate')      # the menu's cup and bun
job('roll',22,[900,720],16,.05,lambda p,o:dict(orbit(0,24+19*p,11.4,[0,0,.45]),spin=1.15-1.05*p,out=o))
