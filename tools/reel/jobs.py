# Writes one job file per scene. To remake the pictures (needs Python with bpy, numpy, scipy, pillow, opencv-python-headless):
#   python textures.py; python settle.py; python jobs.py
#   python sandwich.py J-sandwich.json; python cup.py J-coffee-wide.json; python cup.py J-coffee-tall.json; python pod.py J-pod-wide.json; python pod.py J-pod-tall.json
#   python where.py P-coffee-wide.json; python where.py P-coffee-tall.json      (exact motion for the coffee, where the camera moves fastest)
#   python pack.py coffee-wide ../../images/reel/latte 72      (coffee-tall -> latte-tall 74, sandwich -> egg-sandwich 78, pod-wide -> jpod, pod-tall -> jpod-tall)
import json,os,plan
d=os.path.dirname(os.path.abspath(__file__))+'/out'; os.makedirs(d,exist_ok=True)
def order(n):  # coarse to fine, so a partial run is still usable
    o=[]; s=n-1
    for k in (16,8,4,2,1): o+=[i for i in list(range(0,n,k))+[n-1] if i not in o]
    return o
def job(name,n,size,spp,noise,f): json.dump(dict(size=size,spp=spp,noise=noise,shots=[f(i/(n-1),f'{d}/{name}-{i:03d}.png') for i in order(n)]),open(f'J-{name}.json','w'))
job('sandwich',48,[880,1100],14,.05,plan.bun)
job('coffee-wide',56,[1440,810],11,.07,lambda p,o:plan.cup('wide',p,o)); job('coffee-tall',44,[576,1024],11,.07,lambda p,o:plan.cup('tall',p,o))
job('pod-wide',40,[1280,720],12,.07,lambda p,o:plan.pod('wide',p,o)); job('pod-tall',32,[576,1024],12,.07,lambda p,o:plan.pod('tall',p,o))
for kind,n,w,h in (('wide',56,360,202),('tall',44,144,256)): json.dump(dict(name='coffee-'+kind,kind=kind,n=n,size=[w,h],**{'from':0,'by':1}),open(f'P-coffee-{kind}.json','w'))
