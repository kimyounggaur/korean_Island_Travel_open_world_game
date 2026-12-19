"""Render the master GLB collection from three viewpoints using Blender Workbench.
blender -b -t 2 --python tools/art/review_pier_props.py
"""
import bpy, math
from mathutils import Vector
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
ASSETS=['pier_fender','pier_ladder','pier_lifebuoy','pier_rope','pier_sign','pier_lamp','pier_tide_post','pier_ramp']
OUT=ROOT/'art/review/pier-props'
OUT.mkdir(parents=True,exist_ok=True)
for name,direction in [('front',(0,-1,0)),('side',(1,0,0)),('three-quarter',(.75,-1,.56))]:
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    scene=bpy.context.scene
    scene.render.engine='BLENDER_WORKBENCH'
    scene.render.resolution_x=1600;scene.render.resolution_y=900
    scene.render.resolution_percentage=100
    shading=scene.display.shading
    shading.light='STUDIO';shading.studiolight_rotate_z=.4
    shading.color_type='VERTEX';shading.show_shadows=True
    shading.show_cavity=True;shading.cavity_type='BOTH'
    shading.curvature_ridge_factor=1.4;shading.curvature_valley_factor=1.15
    shading.show_specular_highlight=True;shading.background_type='WORLD'
    scene.world.color=(.20,.25,.24)
    view=Vector(direction).normalized()
    q=(-view).to_track_quat('-Z','Y')
    rx=q@Vector((1,0,0));ry=q@Vector((0,1,0))
    camdata=bpy.data.cameras.new('Review Camera');cam=bpy.data.objects.new('Review Camera',camdata)
    scene.collection.objects.link(cam);scene.camera=cam
    cam.location=view*25;cam.rotation_euler=q.to_euler()
    camdata.type='ORTHO';camdata.ortho_scale=14
    for i,asset in enumerate(ASSETS):
        bpy.ops.import_scene.gltf(filepath=str(ROOT/'art/masters'/f'{asset}.glb'))
        items=list(bpy.context.selected_objects)
        pts=[o.matrix_world@Vector(c) for o in items if o.type=='MESH' for c in o.bound_box]
        lo=Vector(tuple(min(v[k] for v in pts) for k in range(3)))
        hi=Vector(tuple(max(v[k] for v in pts) for k in range(3)))
        cen=(lo+hi)*.5
        scale=2.35/max(hi-lo)
        dest=rx*((i%4-1.5)*3.5)+ry*((.5-i//4)*3.8+.16)
        for obj in items:
            if obj.parent in items:continue
            obj.location=(obj.location-cen)*scale+dest
            obj.scale*=scale
        # Workbench labels positioned in camera space; object names are the
        # exact filenames and size is normalized for silhouette comparison.
        curve=bpy.data.curves.new(asset,'FONT')
        curve.body=asset.replace('pier_','');curve.align_x='CENTER';curve.align_y='CENTER';curve.size=.21
        label=bpy.data.objects.new(asset+' label',curve);scene.collection.objects.link(label)
        label.rotation_euler=q.to_euler()
        label.location=dest-ry*1.56+view*2.2
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.quality=88
    scene.render.filepath=str(OUT/f'{name}.jpg')
    bpy.ops.render.render(write_still=True)
