import os,sys,math,io,urllib.request,numpy as np
from concurrent.futures import ThreadPoolExecutor as T
os.environ['GDAL_DISABLE_READDIR_ON_OPEN']='EMPTY_DIR'; os.environ['GDAL_HTTP_MULTIPLEX']='NO'
import rasterio
from rasterio.windows import from_bounds
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from PIL import Image
E0,E1,N0,N1=458000,494000,5391000,5427000   # metres, UTM 10N
S='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/10/U/DV/2025/8/S2C_10UDV_20250822_0_L2A/'
def band(n):
    with rasterio.open('/vsicurl/'+S+n+'.tif') as d:
        a=d.read(window=from_bounds(E0,N0,E1,N1,d.transform)); np.save(n+'.npy',a); return n,a.shape,a.dtype,float(a.mean())
def dem():
    z=13;n=2**z
    from rasterio.warp import transform_bounds
    w,s,e,no=transform_bounds('EPSG:32610','EPSG:4326',E0,N0,E1,N1)
    tx=lambda lon:(lon+180)/360*n; ty=lambda lat:(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
    X=range(int(tx(w)),int(tx(e))+1);Y=range(int(ty(no)),int(ty(s))+1)
    def g(q):
        for k in range(3):
            try: return q,np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{q[0]}/{q[1]}.png',timeout=20).read())).convert('RGB')).astype(np.float32)
            except Exception as x: err=x
        raise err
    M=np.zeros((len(Y)*256,len(X)*256),np.float32)
    with T(16) as p:
        for (x,y),a in p.map(g,[(x,y) for x in X for y in Y]): i=(y-Y[0])*256;j=(x-X[0])*256; M[i:i+256,j:j+256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    R=20037508.342789244;px=2*R/n/256
    out=np.zeros((3600,3600),np.float32)
    reproject(M,out,src_transform=from_origin(X[0]*256*px-R,R-Y[0]*256*px,px,px),src_crs='EPSG:3857',dst_transform=from_origin(E0,N1,10,10),dst_crs='EPSG:32610',resampling=Resampling.cubic)
    np.save('dem.npy',out); return 'dem',out.shape,out.min(),out.max()
with T(4) as p:
    for f in [p.submit(band,'TCI'),p.submit(band,'B08'),p.submit(band,'B03'),p.submit(dem)]: print(f.result())
