# For every frame, and halfway between frames, saves which point of the scene each spot of the picture shows.
# pack.py turns that into exact motion. usage: where.py P-job.json   {"name","kind","n","size":[w,h]}
import sys,os,json,numpy as np
import cup as scene
from kit import *
import plan
name,n=A['name'],A['n']; W,H=A['size']; d=HERE+'/where'; os.makedirs(d,exist_ok=True)
m=bpy.data.materials.new('pos'); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); g=t.nodes.new('ShaderNodeNewGeometry'); e=t.nodes.new('ShaderNodeEmission'); o=t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(g.outputs['Position'],e.inputs[0]); t.links.new(e.outputs[0],o.inputs[0])
for x in S.objects:      # one layer at a time: the cup, or everything but the cup
    if x.type!='MESH': continue
    x.is_holdout=False; x.visible_camera=True
    if (x in scene.CUPS)!=(A['layer']=='cup'): x.hide_render=True
bpy.context.view_layer.material_override=m; setup([W,H],1); c=S.cycles; c.use_denoising=False; c.use_adaptive_sampling=False; c.max_bounces=0; c.filter_width=.01; c.pixel_filter_type='BOX'
S.view_settings.view_transform='Raw'; S.view_settings.look='None'; f=S.render.image_settings; f.file_format='OPEN_EXR'; f.color_mode='RGB'; f.color_depth='32'
for w in list(S.world.node_tree.links): S.world.node_tree.links.remove(w)
for l in [x for x in S.objects if x.type=='LIGHT']: l.hide_render=True
for k in range(A.get('from',0),2*n-1,A.get('by',1)):
    out=f'{d}/{name}-{k:03d}.npz'
    if os.path.exists(out): continue
    s=plan.cup(A['kind'],k/2/(n-1),''); aim(s['cam'],s['look'],s['lens'],None,None,s['roll']); cam.shift_x,cam.shift_y=s['shift']; tmp=f'{d}/{name}-{k}.exr'; S.render.filepath=tmp; bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(tmp); im.colorspace_settings.name='Non-Color'; a=np.array(im.pixels[:],np.float32).reshape(H,W,-1)[::-1,:,:3]; bpy.data.images.remove(im); os.remove(tmp)
    np.savez_compressed(out,pos=a,mat=np.array(co.matrix_world),lens=s['lens'],shift=np.array(s['shift']))
print('done',name)
