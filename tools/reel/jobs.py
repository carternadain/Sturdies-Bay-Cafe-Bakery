# Writes one job file per scene. To remake the pictures (needs Python with bpy, numpy, scipy, pillow, opencv-python-headless):
#   python latte.py; python jobs.py
#   python sandwich.py J-bun.json; python cup.py J-cup-wide.json; python cup.py J-cup-tall.json; python pod.py J-pod-wide.json; python pod.py J-pod-tall.json
#   python pack.py cup-wide ../../images/reel/coffee 72      (bun -> sandwich 80, cup-tall -> coffee-tall 72, pod-wide -> pod, pod-tall -> pod-tall)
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
