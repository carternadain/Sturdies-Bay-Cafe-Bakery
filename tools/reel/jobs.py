import json,os,plan
d=os.path.dirname(os.path.abspath(__file__))+'/out'
def order(n):  # coarse to fine, so a partial run is still usable
    o=[]; s=n-1
    for k in (16,8,4,2,1): o+=[i for i in list(range(0,n,k))+[n-1] if i not in o]
    return o
def job(name,n,size,spp,noise,f): json.dump(dict(size=size,spp=spp,noise=noise,shots=[f(i/(n-1),f'{d}/{name}-{i:03d}.png') for i in order(n)]),open(f'J-{name}.json','w'))
job('bun',48,[800,1000],14,.06,plan.bun)
job('cup-wide',60,[1280,720],12,.07,lambda p,o:plan.cup('wide',p,o)); job('cup-tall',48,[576,1024],12,.07,lambda p,o:plan.cup('tall',p,o))
job('pod-wide',40,[1280,720],12,.07,lambda p,o:plan.pod('wide',p,o)); job('pod-tall',32,[576,1024],12,.07,lambda p,o:plan.pod('tall',p,o))
