"""Original Seungbong B assets. Blender 4.3+. Metres, GLB +Y up/+Z forward.
Run blender -b -t 4 --python tools/art/seungbong-production.py -- [start] [end].
No real coordinates or external art; no audio generation.
"""
import bpy, math, random, sys, json, struct, pathlib
import numpy as np
from mathutils import Vector
from math import sin,cos,pi
OUT=pathlib.Path(__file__).resolve().parents[2]/'art/seungbong/production'; OUT.mkdir(exist_ok=True,parents=True)
TX=OUT/'textures';TX.mkdir(exist_ok=True); R=random.Random(1225)
def srgb(x):return np.array([int(x[i:i+2],16)/255 for i in (0,2,4)],dtype='float32')
def lin(x):
 c=srgb(x);return tuple(np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4))+(1,)
def image(n,a,cs):
 size=a.shape[0];i=bpy.data.images.new(n,width=size,height=size,alpha=False);i.colorspace_settings.name=cs
 px=np.ones((size,size,4),dtype='float32');px[:,:,:3]=a;i.pixels.foreach_set(px.ravel());i.filepath_raw=str(TX/(n+'.png'));i.file_format='PNG';i.save();i.pack();return i
M={}
def mat(n,c,rough=.75,metal=0,texture=None,emission=0):
 m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=lin(c);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;m.diffuse_color=lin(c)
 if emission:b.inputs['Emission Color'].default_value=lin(c);b.inputs['Emission Strength'].default_value=emission
 if texture:
  size=128 if texture=='cloth' else 256;x,y=np.meshgrid(np.arange(size)/size,np.arange(size)/size);no=np.random.default_rng(sum(map(ord,n))).random((size,size))-.5
  if texture=='wood':h=.09*np.sin(2*pi*(x*21+.5*np.sin(2*pi*y*1.8)+y*.12))+.04*np.sin(2*pi*(x*46+y*.3))+.05*no
  elif texture=='cloth':h=.045*np.sin(x*2*pi*33)*np.sin(y*2*pi*34)+.027*no
  else:h=.14*no+.05*np.sin(2*pi*(x*5+y*8))+.04*np.sin(2*pi*(x*27-y*31))
  color=np.clip(srgb(c)[None,None,:]*(1+h[:,:,None]),0,1);gy,gx=np.gradient(h);normal=np.stack((-gx*1.5,-gy*1.5,np.ones_like(h)),axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
  a=m.node_tree.nodes.new('ShaderNodeTexImage');a.image=image(n+'_base',color,'sRGB');m.node_tree.links.new(a.outputs['Color'],b.inputs['Base Color'])
  a=m.node_tree.nodes.new('ShaderNodeTexImage');a.image=image(n+'_normal',normal*.5+.5,'Non-Color');d=m.node_tree.nodes.new('ShaderNodeNormalMap');d.inputs['Strength'].default_value=.4;m.node_tree.links.new(a.outputs['Color'],d.inputs['Color']);m.node_tree.links.new(d.outputs['Normal'],b.inputs['Normal'])
 M[n]=m
for v in [('navy','244554',.9,0,'cloth'),('dark','173443',.88),('white','F4EBD3',.83,0,'cloth'),('wood','BB8758',.76,0,'wood'),('lightWood','D4AA74',.74,0,'wood'),('darkWood','79543C',.86,0,'wood'),('bark','735C4A',.9,0,'wood'),('orange','EA8041',.52),('copper','BC864C',.29,.75),('bronze','8D6749',.46,.75),('steel','A4AEAA',.3,.8),('black','29363A',.64),('rope','B5A085',.93,0,'cloth'),('glass','95CDCB',.24,.12),('green','496E55',.9),('green2','77935E',.93),('green3','344F41',.88),('wetSand','9F8670',.33,0,'sand'),('sand','C4A78A',.84,0,'sand'),('stone','A79B98',.85,0,'stone'),('stone2','89817B',.9),('stone3','D1BFB0',.76),('foam','EAF3E7',.62),('sea','77A8AC',.33),('paper','E8D6AC',.9),('ink','4A625E',.8),('skin','D8A385',.69),('skinShade','BC806C',.72),('grayHair','7C7D71',.9),('hair','392F2A',.85),('brownHair','694A38',.85),('ochre','B68543',.85,0,'cloth'),('blue','3B6973',.85,0,'cloth'),('apron','88633F',.88,0,'cloth'),('red','B9634F',.84),('rose','D79D92',.83),('cream','E3C18A',.88),('dog','BB8759',.88),('dogDark','835D42',.9),('cat','A9ACB1',.92),('catDark','717881',.92),('catWhite','E8DED1',.9),('yellow','EBD6A4',.61),('leafRed','C57D52',.86),('leafGold','DEA55E',.87),('flower','E9BAB1',.82)]:mat(*v)
mat('lamp','F4CD84',.39,0,None,2)
def apply(o,n,m):
 o.name=n
 if m:o.data.materials.append(M[m])
 return o
def smooth(o):
 for p in o.data.polygons:p.use_smooth=True
 return o
def box(n,c,d,m,r=.008,rot=None):
 bpy.ops.mesh.primitive_cube_add(size=1,location=c);o=bpy.context.object;o.dimensions=d;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);apply(o,n,m)
 if rot:o.rotation_euler=rot
 if r:
  v=o.modifiers.new('soft_edges','BEVEL');v.width=min(r,min(d)*.22);v.segments=2;v.limit_method='ANGLE';v=o.modifiers.new('weighted_normals','WEIGHTED_NORMAL');v.keep_sharp=True
 return o
def sph(n,c,d,m,seg=18):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=12,radius=1,location=c);o=bpy.context.object;o.scale=d;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);return smooth(apply(o,n,m))
def cyl(n,a,b,r,m,r2=None,seg=16):
 a,b=Vector(a),Vector(b);v=b-a;bpy.ops.mesh.primitive_cone_add(vertices=seg,radius1=r,radius2=r if r2 is None else r2,depth=v.length,location=(a+b)/2);o=bpy.context.object;o.rotation_euler=v.to_track_quat('Z','Y').to_euler();return smooth(apply(o,n,m))
def beam(n,a,b,w,m='wood',depth=None):
 a,b=Vector(a),Vector(b);o=box(n,(a+b)/2,(w,depth or w,(b-a).length),m);o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler();return o
def path(n,pts,r,m):
 cu=bpy.data.curves.new(n,'CURVE');cu.dimensions='3D';cu.bevel_depth=r;cu.bevel_resolution=2;cu.use_fill_caps=True;sp=cu.splines.new('POLY');sp.points.add(len(pts)-1)
 for p,v in zip(sp.points,pts):p.co=(*v,1)
 o=bpy.data.objects.new(n,cu);bpy.context.collection.objects.link(o);o.data.materials.append(M[m]);bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH');return smooth(bpy.context.object)
def mesh(n,verts,faces,m,uv=None,sh=False):
 me=bpy.data.meshes.new(n);me.from_pydata(verts,[],faces);me.update();o=bpy.data.objects.new(n,me);bpy.context.collection.objects.link(o);o.data.materials.append(M[m])
 if uv is not None:
  layer=me.uv_layers.new(name='UVMap')
  for i,l in enumerate(me.loops):layer.data[i].uv=uv[l.vertex_index]
 if sh:smooth(o)
 return o
def lathe(n,p,m,segments=32):
 verts=[];uv=[]
 for j,(z,r) in enumerate(p):
  for i in range(segments+1):a=2*pi*i/segments;verts.append((r*cos(a),r*sin(a),z));uv.append((i/segments,j/(len(p)-1)))
 f=[];st=segments+1
 for j in range(len(p)-1):
  for i in range(segments):a=j*st+i;f.append((a,a+1,a+1+st,a+st))
 return mesh(n,verts,f,m,uv,True)
def torus(n,c,r,t,m,rot=(0,0,0)):
 bpy.ops.mesh.primitive_torus_add(major_segments=40,minor_segments=10,location=c,major_radius=r,minor_radius=t,rotation=rot);return smooth(apply(bpy.context.object,n,m))
def empty(n,c=(0,0,0)):
 o=bpy.data.objects.new(n,None);bpy.context.collection.objects.link(o);o.location=c;o.empty_display_size=.03;return o
def parent(o,p):
 bpy.context.view_layer.update();mx=o.matrix_world.copy();o.parent=p;o.matrix_world=mx
def attach(p,*obs):
 for o in obs:parent(o,p)
def bolt(c,r=.012):return sph('bolt',c,(r,r,r*.65),'steel',10)
def wave(y,z,x0,x1,a=.025,m='white',r=.005,n='wave_stitch'):
 return path(n,[(x0+(x1-x0)*i/40,y,z+a*sin(4*pi*i/40)) for i in range(41)],r,m)
def slab(n,w,d,z,t,m='wood',count=7,along='Y'):
 for i in range(count):
  if along=='Y':box(n+'_%02d'%i,((i+.5)*w/count-w/2,0,z),(w/count-.007,d,t),m if i%3 else 'lightWood',.006)
  else:box(n+'_%02d'%i,(0,(i+.5)*d/count-d/2,z),(w,d/count-.007,t),m if i%3 else 'lightWood',.006)
def seat(z,y=0):
 empty('SeatPelvis',(0,y,z+.095));empty('FootL',(.14,y-.34,.03));empty('FootR',(-.14,y-.34,.03));empty('SeatSurface',(0,y,z))
def bench(w=1.6):
 slab('seat',w,.46,.42,.048,count=4,along='X')
 for x in [-w*.37,w*.37]:
  for y in [-.15,.15]:box('leg',(x,y,.20),(.07,.075,.4),'darkWood');box('shoe',(x,y,.026),(.09,.1,.05),'bronze')
  beam('brace',(x,-.15,.13),(x,.15,.35),.035,'darkWood');beam('back_post',(x,.16,.37),(x,.24,.84),.067,'darkWood');bolt((x,-.16,.446))
 for z in [.61,.755]:box('back',(0,.215,z),(w,.047,.12),'wood',.016,(-.09,0,0))
 seat(.444)
def anim(o,n,keys):
 o.animation_data_create();o.rotation_mode='XYZ'
 for f,r in keys:o.rotation_euler=r;o.keyframe_insert(data_path='rotation_euler',frame=f)
 a=o.animation_data.action;a.name=n;t=o.animation_data.nla_tracks.new();t.name=n;t.strips.new(n,1,a);o.animation_data.action=None;o.rotation_euler=(0,0,0)
def clear():
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 for ds in [bpy.data.meshes,bpy.data.curves,bpy.data.armatures,bpy.data.actions]:
  for a in list(ds):
   if a.users==0:ds.remove(a)
 bpy.context.scene.cursor.location=(0,0,0);bpy.context.scene.render.fps=24
def model(i):
 if i==1:
  # Tensioned canopy with convex pitch, four independent rope eyelets and hinged hem.
  vs=[];uv=[]
  for a in range(25):
   x=-2.2+4.4*a/24
   for b in range(13):y=-1.6+3.2*b/12;vs.append((x,y,2.47+.18*(1-abs(y)/1.6)+.035*sin(pi*x/2.2)));uv.append((a/24,b/12))
  f=[(a*13+b,a*13+b+1,(a+1)*13+b+1,(a+1)*13+b) for a in range(24) for b in range(12)];m=mesh('tensioned_navy_canvas',vs,f,'navy',uv);th=m.modifiers.new('canvas_thickness','SOLIDIFY');th.thickness=.014
  for y in [-1.6,1.6]:path('bound_long_seam',[(v[0],y,2.47+.035*sin(pi*v[0]/2.2)) for v in vs[::13]],.014,'white')
  for x in [-2.17,2.17]:
   for y in [-1.56,1.56]:torus('tie_eyelet',(x,y,2.47),.025,.007,'bronze');empty('TieSocket'+str(x)+str(y),(x,y,2.47))
  pivot=empty('HemPivot',(0,-1.60,2.47));v=[];uv=[]
  for j in range(33):
   x=-2.2+4.4*j/32;v += [(x,-1.604,2.47+.035*sin(pi*x/2.2)),(x,-1.604-.018*cos(j*.5),2.08+.024*cos(j*.75))];uv += [(j/32,1),(j/32,0)]
  hem=mesh('lower_15_percent',v,[(2*j,2*j+1,2*j+3,2*j+2) for j in range(32)],'navy',uv);s=hem.modifiers.new('hem_thickness','SOLIDIFY');s.thickness=.009;attach(pivot,hem,wave(-1.64,2.21,-2.06,2.06,.022,r=.008))
  anim(pivot,'wind',[(1,(0,0,0)),(45,(.11,0,0)),(89,(-.06,0,0)),(133,(0,0,0))])
  anim(pivot,'settle',[(1,(.11,0,0)),(30,(.025,0,0)),(48,(0,0,0))])
 elif i==2:
  box('timber_post',(0,0,1.22),(.19,.19,2.44),'wood',.02);box('foot_plinth',(0,0,.09),(.28,.28,.18),'stone',.012)
  for z in [.15,2.31]:
   box('metal_collar',(0,0,z),(.203,.203,.055),'bronze',.007)
   for x in [-.07,.07]:bolt((x,-.108,z))
  empty('CanopySocket',(0,0,2.44))
 elif i in (3,40):bench(1.60 if i==3 else 1.82)
 elif i==4:
  torus('orange_lifebuoy',(0,0,.34),.276,.064,'orange',(pi/2,0,0))
  for k in range(4):
   a=pi/4+k*pi/2
   # White safety band curved on ring surface
   pts=[(.277*cos(a+j*.018),0,.34+.277*sin(a+j*.018)) for j in range(-7,8)];path('reflective_band',pts,.065,'white')
   b=(.342*cos(a),-.01,.34+.342*sin(a));torus('rope_loop',b,.020,.005,'rope',(pi/2,0,0))
  path('grab_rope',[(.365*cos(2*pi*i/80),-.005,.34+.365*sin(2*pi*i/80)) for i in range(81)],.011,'rope');empty('MountSocket',(0,.06,.34))
 elif i==5:
  for j in range(3):
   x=(j-1)*.11;L=.11+j*.025
   vs=[(x,0,.1)]+[(x+.06*sin(-1.3+k*2.6/16),-.018+.006*cos(k*pi/2),.1-L*cos(-1.3+k*2.6/16)) for k in range(17)]
   p=mesh('shell_fan',vs,[(0,k,k+1) for k in range(1,17)],'paper');t=p.modifiers.new('shell','SOLIDIFY');t.thickness=.009
   for k in range(1,17,2):path('shell_rib',[vs[0],vs[k]],.0025,'white')
   cyl('cord',(x,0,.1),(x,0,.20+.025*j),.002,'rope')
  empty('HangSocket',(0,0,.25))
 elif i==6:
  torus('wind_chime_hanger',(0,0,.42),.025,.004,'bronze',(pi/2,0,0));cyl('suspension',(0,0,.42),(0,0,.34),.004,'rope')
  disk=cyl('ceiling_disc',(0,0,.30),(0,0,.317),.080,'wood',seg=32)
  for k in range(5):
   x=.058*cos(k*2*pi/5);y=.058*sin(k*2*pi/5)
   cyl('cord',(x,y,.309),(x,y,.265),.002,'rope');o=lathe('open_resonator',[(.025+k*.018,.011),(.25,.011),(.25,.008),(.025+k*.018,.008),(.025+k*.018,.011)],'copper',24);o.location.x=x;o.location.y=y
  empty('ClapperPivot',(0,0,.3));empty('ClapperContact',(0,0,.13))
 elif i==7:
  pivot=empty('ClapperPivot',(0,0,.31));o=cyl('pendulum_cord',(0,0,.31),(0,0,.11),.0035,'rope');b=sph('clapper',(0,0,.11),(.027,.027,.024),'wood',18);pend=box('wind_catcher',(0,0,.03),(.05,.009,.07),'navy',.01);attach(pivot,o,b,pend);empty('ClapperContact',(0,0,.11));anim(pivot,'wind',[(1,(0,0,0)),(24,(.17,0,0)),(48,(-.15,0,0)),(72,(0,0,0))])
 elif i==8:
  for x in [-.27,.27]:box('sign_leg',(x,0,.45),(.07,.07,.90),'darkWood')
  box('return_board',(0,0,1.0),(.8,.045,.35),'wood',.02);box('paint_plate',(0,-.026,1.0),(.735,.008,.28),'navy',.01)
  path('left_arrow',[(-.27,-.034,1.0),(.24,-.034,1.0)],.019,'white');path('arrowhead',[(-.1,-.034,1.10),(-.27,-.034,1),(-.1,-.034,.9)],.019,'white')
  for x in [-.35,.35]:bolt((x,-.036,1.11),.012)
 elif i==9:
  # Actual design envelope; depth X (3.6), front width Z in runtime mapping.
  for x in [-2.20,2.20]:
   for y in [-1.59,1.59]:
    box('column',(x,y,1.23),(.20,.20,2.46),'darkWood',.015);box('stone_foot',(x,y,.08),(.32,.32,.16),'stone')
  for j in range(12):box('back_board',(-2.31,(-1.56+j*.285),1.19),(.08,.275,2.36),'wood',.007)
  for y in [-1.69,1.69]:
   for j in range(12):box('side_board',(-2.18+j*.187,y,1.15),(.179,.10,2.28),'wood',.006)
  for y in [-.8,.8]:box('side_shed_roof',(0,y,2.52),(4.8,1.8,.12),'navy',.012,(.11 if y<0 else -.11,0,0))
  for y in [-1.62,1.62]:box('roof_fascia',(0,y,2.46),(4.8,.12,.19),'darkWood')
  for x in [-2.16,2.16]:beam('roof_brace',(x,-1.65,2.42),(x,.02,2.71),.12,'darkWood');beam('roof_brace',(x,.02,2.71),(x,1.65,2.42),.12,'darkWood')
  slab('raised_floor',4.46,3.3,.13,.085,count=18);empty('WorktableAnchor',(-1.2,0,.18));empty('FrontFace',(0,-1.69,0));empty('FoundationDatum',(0,0,0))
 elif i==10:
  slab('worktop',2.15,.72,.82,.06,count=6,along='X')
  for x in [-.94,.94]:
   for y in [-.25,.25]:box('work_leg',(x,y,.4),(.11,.11,.79),'darkWood',.008);box('iron_shoe',(x,y,.04),(.13,.13,.07),'bronze')
  for y in [-.24,.24]:box('long_apron',(0,y,.68),(1.96,.08,.12),'wood')
  slab('lower_shelf',1.93,.54,.22,.055,count=4,along='X')
  for j in range(3):empty(f'SampleSocket{j+1}',((j-1)*.54,-.03,.85));torus('socket_inlay',((j-1)*.54,-.03,.852),.057,.004,'bronze')
  empty('TopDatum',(0,0,.85))
 elif i==11:
  box('tool_board',(0,0,.57),(1.35,.056,1.14),'wood')
  for x in [-.66,.66]:box('frame',(x,-.04,.57),(.04,.04,1.14),'darkWood')
  for j in range(6):
   for k in range(5):sph('peg_hole',((j-2.5)*.18,-.033,.2+k*.175),(.014,.003,.014),'darkWood',10)
  for x in [-.4,0,.4]:
   cyl('handle',(x,-.072,.24),(x,-.072,.56),.025,'darkWood');box('tool_head',(x,-.073,.63),(.12,.045,.15),'steel',.005)
  path('hanging_saw',[(-.33,-.08,.96),(.34,-.08,.96),(.24,-.08,.85),(-.27,-.08,.85),(-.33,-.08,.96)],.012,'steel')
 elif i==12:
  box('specimen_base',(0,0,.033),(.8,.29,.062),'wood',.014)
  for j in [-1,0,1]:
   c=(j*.24,0,.12);o=lathe('sample_riser',[(0,.076),(.03,.076),(.09,.044),(.11,.044),(.11,0)],'darkWood');o.location.x=c[0];torus('socket_ring',(c[0],0,.113),.045,.006,'bronze');empty(f'SampleSocket{j+2}',(c[0],0,.115))
 elif i==13:
  # Semicircular stage inside declared envelope, front edge straight.
  rx,ry=1.90,2.60;vs=[(0,-ry,.12)]+[(rx*cos(a*pi/42),-ry+2*ry*sin(a*pi/42),.12) for a in range(43)]
  vs += [(x,y,0) for x,y,z in vs];N=len(vs)//2
  f=[tuple(range(N)),tuple(range(N,2*N))[::-1]]+[(j,(j+1)%N,(j+1)%N+N,j+N) for j in range(N)];mesh('semicircular_deck',vs,f,'wood',[(x/3.8+.5,(y+2.6)/5.2) for x,y,z in vs])
  for j in range(1,11):
   y=-ry+j*.44;w=2*rx*math.sqrt(max(0,1-((y+ry)/(2*ry))**2));box('surface_seam',(0,y,.124),(w,.009,.008),'darkWood',0)
  path('rounded_stage_edge',[(rx*cos(a*pi/42),-ry+2*ry*sin(a*pi/42),.105) for a in range(43)],.019,'darkWood');empty('PerformerStand',(0,0,.12));empty('SeatFront',(0,-2.35,.12))
 elif i==14:
  for x in [-1.85,1.85]:box('curtain_post',(x,0,1.12),(.13,.13,2.24),'darkWood')
  for j in range(30):
   x0=-1.84+j*3.68/30;x1=x0+3.68/30;v=[(x0,.02+.04*sin(j*.75),.42),(x1,.02+.04*sin((j+1)*.75),.42),(x1,.02+.04*sin((j+1)*.75),2.18),(x0,.02+.04*sin(j*.75),2.18)];o=mesh('backdrop_fold',v,[(0,1,2,3)],'navy',[(j/30,0),((j+1)/30,0),((j+1)/30,1),(j/30,1)]);s=o.modifiers.new('fabric','SOLIDIFY');s.thickness=.01
  cyl('curtain_rod',(-1.9,0,2.19),(1.9,0,2.19),.033,'bronze');wave(-.055,.65,-1.77,1.77,.045,r=.01)
 elif i==15:
  pts=[(-1.9+3.8*j/80,0,2.3-.22*sin(pi*j/80)) for j in range(81)];path('black_cord',pts,.007,'black')
  for j in range(15):
   x=-1.9+3.8*(j+.5)/15;z=2.3-.22*sin(pi*(j+.5)/15);cyl('lamp_socket',(x,0,z),(x,0,z-.04),.021,'bronze');sph('glowing_bulb',(x,0,z-.068),(.0375,.0375,.047),'lamp',16)
  empty('StringSocketL',pts[0]);empty('StringSocketR',pts[-1])
 elif i==16:bench(.65)
 elif i==17:
  for x in [-.70,.70]:
   for y in [-.29,.29]:box('marimba_leg',(x,y,.36),(.07,.07,.72),'darkWood');box('rubber_foot',(x,y,.02),(.095,.095,.04),'black')
  for y in [-.31,.31]:box('frame_rail',(0,y,.73),(1.6,.08,.11),'wood')
  for j in range(9):
   x=(j-4)*.16;L=.33-j*.024;cyl('resonator_'+str(j),(x,0,.74-L),(x,0,.74),.044,'copper',seg=20);cyl('resonator_end',(x,0,.74-L),(x,0,.74-L+.011),.047,'bronze')
  empty('BarAssemblySocket',(0,0,.80))
 elif i==18:
  notes=['C3','F3','G3','B3','C4','D4','E4','G4','A4']
  for j,n in enumerate(notes):
   x=(j-4)*.16;dep=.70-j*.04;box('Tonebar_'+n,(x,0,.829),(.147,dep,.063),'darkWood' if j%3==1 else 'wood',.012)
   for y in [-dep*.28,dep*.28]:bolt((x,y,.863),.009)
   empty('Strike_'+n,(x,-.04,.86))
  empty('BarAssemblySocket',(0,0,.8))
 elif i in [19,20]:
  cyl('mallet_shaft',(0,0,.0),(0,0,.344),.012,'lightWood',.009);sph('yarn_head',(0,0,.345),(.035,.035,.035),'navy' if i==19 else 'red',22);torus('thread_wrap',(0,0,.345),.034,.0025,'white');empty('GripSocket',(0,0,.095));empty('StrikeTip',(0,0,.38))
 elif i==21:
  lathe('bell_body',[(0,.071),(.009,.071),(.020,.064),(.039,.051),(.063,.037),(.087,.025),(.098,.018),(.105,.012),(.105,.004),(.09,.009),(.065,.018),(.039,.033),(.017,.051),(.009,.059),(0,.061),(0,.071)],'copper',54);torus('bell_rim',(0,0,.006),.068,.005,'bronze');cyl('clapper_rod',(0,0,.086),(0,0,.026),.003,'bronze');sph('clapper',(0,0,.021),(.012,.012,.012),'bronze');empty('HandleSocket',(0,0,.105));empty('RestSocket',(0,0,0))
 elif i in [22,23,24]:
  matn=['wood','navy','green'][i-22];lathe('shared_grip_profile',[(0,.02),(.014,.023),(.04,.021),(.072,.026),(.10,.027),(.115,.016),(.119,.002)],matn,32)
  for z in [.008,.107]:torus('grip_ferrule',(0,0,z),.021 if z<.01 else .019,.0026,'bronze')
  if i==23:
   for z in [.05,.08]:path('wave_inlay',[(.026*cos(a),.026*sin(a),z+.006*sin(2*a)) for a in [j*2*pi/64 for j in range(65)]],.0017,'white')
  if i==24:
   for a in [0,pi/2,pi,3*pi/2]:
    for sg in [-1,1]:path('pine_inlay',[(.026*cos(a),.026*sin(a),.04),(.026*cos(a+sg*.36),.026*sin(a+sg*.36),.068),(.026*cos(a+sg*.6),.026*sin(a+sg*.6),.08)],.0017,'white')
  empty('GripSocket',(0,0,0));empty('HandSocket',(0,0,.065));empty('DisplaySocket',(0,0,0))
 elif i in (25,26):
  h=5.8 if i==25 else 3.5
  pts=[(0,0,0),(.04,.03,h*.24),(-.07,.05,h*.48),(.18,.10,h*.69),(.34,.05,h*.86)]
  for j in range(4):cyl('bark_trunk',pts[j],pts[j+1],h*(.044-.008*j),'bark',h*(.044-.008*(j+1)),14)
  for j in range(10):
   a=j*2.399;z=h*(.39+j*.047);r=h*(.29-j*.008);end=(r*cos(a)+.12,r*sin(a)*.78,z+.09*h);cyl('branch',(.15,0,z),end,h*.012,'bark',h*.003,9)
   for k in range(3):
    c=(end[0]+R.uniform(-.10,.13)*h,end[1]+R.uniform(-.1,.1)*h,end[2]+R.uniform(-.03,.05)*h)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1,location=c);o=apply(bpy.context.object,'irregular_pine_crown',['green','green3','green2'][(j+k)%3]);o.scale=(h*.14,h*.12,h*.073)
    for v in o.data.vertices:v.co*=1+R.uniform(-.13,.13)
  sph('crown_top',(.34,.05,h*.9),(h*.17,h*.135,h*.10),'green2')
  for a in [0,1.4,2.8,4.4]:cyl('root_flare',(0,0,.13),(h*.12*cos(a),h*.12*sin(a),.025),h*.025,'bark',.012)
 elif i==27:
  cyl('twig',(0,0,.02),(0,.02,.24),.008,'bark',.002,10)
  for j in range(18):
   a=j*2.4;z=.035+.20*j/18;L=.11+R.random()*.055
   cyl('needle',(0,0,z),(L*cos(a),L*sin(a),z+.07),.002,'green2' if j%3==0 else 'green',.0007,5)
 elif i==28:
  for j in range(20):
   a=j*2.4;h=R.uniform(.16,.35);x=R.uniform(-.045,.045);y=R.uniform(-.045,.045);w=.009
   p=(x+.11*cos(a),y+.11*sin(a),h)
   mesh('blade',[(x-w,y,0),(x+w,y,0),(x+.05*cos(a)+w*.4,y+.05*sin(a),h*.61),p,(x+.05*cos(a)-w*.4,y+.05*sin(a),h*.61)],[(0,1,2,3,4)],['green','green2','green3'][j%3])
 elif i==29:
  slab('deck',2.20,2.0,.105,.06,count=10)
  for x in [-.87,.87]:box('joist',(x,0,.044),(.13,2.0,.085),'darkWood')
  for x in [-.94,.94]:
   for y in [-.86,.86]:bolt((x,y,.137),.011)
  empty('WalkSurface',(0,0,.135));empty('JoinFront',(0,-1,.135));empty('JoinBack',(0,1,.135))
 elif i==30:
  # Rise 0.16 over 2m, no assumed collision; markers match end height.
  for j in range(10):
   x=(j+.5)*.22-1.1;box('ramp_plank',(x,0,.155),(.213,2.006,.06),'wood',.006,(math.atan(.08),0,0))
  for x in [-.88,.88]:beam('ramp_joist',(x,-1,.043),(x,1,.203),.105,'darkWood')
  empty('JoinFront',(0,-1,.105));empty('JoinBack',(0,1,.265));empty('WalkSurface',(0,0,.185))
 elif i==31:
  for y in [-1,0,1]:box('rail_post',(0,y,.53),(.10,.10,1.06),'darkWood',.009);box('post_cap',(0,y,1.073),(.13,.13,.045),'wood',.012);bolt((0,y,.18),.012)
  for z in [.48,.92]:box('continuous_guard',(0,0,z),(.078,2.0,.085),'wood',.012)
  empty('RailStart',(0,-1,0));empty('RailEnd',(0,1,0))
 elif i==32:
  box('end_post',(0,0,.54),(.16,.16,1.08),'darkWood',.018);box('cap',(0,0,1.09),(.21,.21,.05),'wood',.015);box('white_safety_band',(0,0,.76),(.171,.171,.09),'white',.003);bolt((0,-.091,.19),.019);empty('RailSocket',(0,0,.92))
 elif i==33:
  for j in range(33):
   a=j*2.399;r=.048*math.sqrt(j+1);w=R.uniform(.015,.07);c=(r*cos(a),r*sin(a),w*.40)
   sph('rounded_pebble',c,(w,w*R.uniform(.65,.9),w*R.uniform(.45,.65)),['stone','stone2','stone3'][j%3],12)
 elif i==34:
  box('wet_sand_material_sample',(0,0,.015),(.9,.7,.03),'wetSand',.006)
  for j in range(18):
   c=(R.uniform(-.4,.4),R.uniform(-.28,.28),.032);sph('micro_grain',c,(.010,.008,.003),'sand',8)
 elif i==35:
  vs=[];uv=[]
  for j in range(61):
   x=-1.0+2*j/60;w=.07+.045*sin(j*.34);y=.04*sin(j*.22)
   vs += [(x,y-w,.006),(x,y,.018),(x,y+w,.004)];uv += [(j/60,0),(j/60,.5),(j/60,1)]
  mesh('sinuous_foam_strip',vs,[(3*j+k,3*j+k+1,3*j+k+4,3*j+k+3) for j in range(60) for k in range(2)],'foam',uv,True)
  for j in range(28):sph('broken_bubble',(R.uniform(-.98,.98),R.uniform(-.10,.10),.014),(R.uniform(.009,.028),.012,.006),'white',10)
 elif i==36:
  for x in [-.34,.34]:box('notice_leg',(x,0,.45),(.078,.10,.9),'darkWood')
  box('observation_board',(0,0,.99),(.9,.055,.5),'wood',.018);box('blue_plate',(0,-.035,.99),(.835,.007,.43),'navy',.008)
  for j in range(3):wave(-.045,.90+j*.075,-.31,.31,.020,r=.008)
  for x in [-.395,.395]:
   for z in [.80,1.19]:bolt((x,-.042,z),.01)
 elif i==37:
  pivot=empty('ChairPivot',(0,0,.045));before=set(bpy.context.scene.objects);slab('curved_seat',.56,.50,.427,.047,count=5,along='X')
  for x in [-.27,.27]:
   path('rocker_runner',[(x,-.38+.76*j/35,.045+.14*((j-17.5)/17.5)**2) for j in range(36)],.034,'darkWood')
   for y in [-.17,.17]:beam('stile',(x,y,.11),(x,y,.431),.065,'wood')
   beam('back_rail',(x,.19,.38),(x,.32,.96),.067,'darkWood');box('arm_rest',(x,-.012,.66),(.092,.58,.067),'wood',.022);beam('arm_support',(x,-.22,.4),(x,-.22,.65),.045,'wood')
  for j in range(6):box('back_slats',((j-2.5)*.093,.255,.74),(.078,.045,.38),'wood',.012,(-.22,0,0))
  seat(.45);attach(pivot,*[o for o in bpy.context.scene.objects if o not in before and o!=pivot]);anim(pivot,'rock',[(1,(0,0,0)),(35,(.07,0,0)),(70,(-.07,0,0)),(105,(0,0,0))]);anim(pivot,'settle',[(1,(.07,0,0)),(25,(-.016,0,0)),(48,(0,0,0))])
 elif i==38:
  pivot=empty('SwingPivot',(0,0,2.25));before=set(bpy.context.scene.objects);slab('swing_seat',.80,.40,.427,.046,count=4,along='X')
  for x in [-.33,.33]:
   for y in [-.15,.15]:
    cyl('braided_rope',(x,y,.45),(x,0,2.25),.014,'rope',seg=10);torus('rope_knot',(x,y,.457),.023,.006,'rope')
   torus('steel_hanger',(x,0,2.24),.025,.008,'steel',(pi/2,0,0))
  seat(.45);attach(pivot,*[o for o in bpy.context.scene.objects if o not in before and o!=pivot]);anim(pivot,'swing',[(1,(0,0,0)),(35,(.16,0,0)),(70,(-.16,0,0)),(105,(0,0,0))]);anim(pivot,'settle',[(1,(.16,0,0)),(30,(-.035,0,0)),(60,(0,0,0))])
 elif i==39:
  for x in [-1.22,1.22]:
   for y in [-.95,.95]:
    beam('angled_frame',(x,y,.025),(x,0,2.30),.14,'darkWood');box('foot',(x,y,.065),(.23,.25,.13),'stone')
   beam('side_brace',(x,-.53,1.12),(x,.53,1.12),.09,'wood')
  box('upper_beam',(0,0,2.36),(2.68,.18,.18),'wood',.015)
  for x in [-.33,.33]:torus('anchor_eye',(x,0,2.25),.035,.011,'bronze',(pi/2,0,0));empty('SwingMount'+str(x),(x,0,2.25))
 elif i in (41,42,43):human(i)
 elif i==44:
  box('linen_cover',(0,0,.025),(.19,.25,.05),'green',.012);box('page_block',(0,-.004,.052),(.177,.232,.017),'paper',.004)
  for j in range(7):box('short_rule',(0,-.071+j*.022,.062),(.13,.002,.0014),'ink',0)
  for j in range(6):torus('binding_ring',(-.087,-.09+j*.036,.05),.012,.0025,'bronze',(pi/2,0,0))
  empty('HandSocket',(0,0,.037))
 elif i in (45,46):animal(i==46)
 elif i==47:
  sph('linen_cushion',(0,0,.071),(.245,.195,.071),'navy');path('piping',[(.245*cos(a),.195*sin(a),.071) for a in [j*2*pi/80 for j in range(81)]],.007,'white');empty('PetCenter',(0,0,.13))
 elif i==48:
  lathe('woven_basket',[(0,.20),(.025,.25),(.13,.28),(.17,.26),(.17,.23),(.11,.24),(.03,.2),(0,.2)],'rope',50)
  for z in [.04,.07,.10,.13,.16]:torus('woven_rib',(0,0,z),.25+z*.16,.009,'wood')
  sph('bed_pad',(0,0,.085),(.228,.228,.065),'navy');empty('PetCenter',(0,0,.15))
 elif i==50:
  for y in [-.012,.012]:box('clip_jaw',(0,y,.044),(.029,.015,.087),'wood',.003,(.10 if y<0 else -.1,0,0))
  torus('spring',(0,0,.047),.014,.003,'steel',(0,pi/2,0));empty('ClipSocket',(0,0,.016))
 elif i==51:
  for x in [-1.1,1.1]:box('line_post',(x,0,1.11),(.06,.06,2.22),'wood');empty('LineSocket'+str(x),(x,0,2.18))
  path('sagging_display_line',[(-1.1+2.2*j/40,0,2.18-.12*sin(pi*j/40)) for j in range(41)],.008,'rope')
  for j in range(3):empty('Clip'+str(j+1),(-.66+j*.66,0,2.18-.12*sin(pi*(j+1)/4)))
 elif i==52:
  box('radio_wood_shell',(0,0,.19),(.51,.20,.37),'wood',.044);box('faceplate',(0,-.108,.19),(.457,.019,.313),'navy',.023);box('speaker_grille',(-.12,-.122,.19),(.23,.011,.22),'black',.022)
  for j in range(6):box('grille_slit',(-.12,-.130,.112+j*.031),(.185,.009,.010),'bronze',.004)
  box('frequency_panel',(.135,-.125,.27),(.14,.016,.10),'paper',.009)
  for j in range(8):box('tuner_tick',(.075+j*.017,-.136,.27),(.003,.003,.068 if j%2 else .086),'ink',0)
  for x in [.095,.19]:
   cyl('knob',(x,-.116,.115),(x,-.16,.115),.034,'darkWood',seg=24);cyl('knob_inset',(x,-.158,.115),(x,-.164,.115),.024,'bronze',seg=24)
  beam('carry_handle',(-.125,0,.39),(.125,0,.39),.035,'darkWood');cyl('antenna',(.21,.02,.37),(.35,.025,.64),.007,'steel');empty('PowerControl',(.095,-.16,.115));empty('TuningControl',(.19,-.16,.115));empty('RadioMount',(0,0,0))
 elif i==61:
  for j in range(9):
   a=j*2.399;x=.29*cos(a)*(.7+j/18);y=.19*sin(a);h=.17+.07*(j%3);cyl('stem',(x,y,0),(x,y,h),.008,'green',.005,8)
   for k in range(5):sph('spring_petal',(x+.035*cos(k*2*pi/5),y+.035*sin(k*2*pi/5),h),(.026,.026,.016),'flower' if j%2 else 'white',12)
   sph('flower_center',(x,y,h+.015),(.02,.02,.015),'leafGold',12)
 elif i==62:
  for x in [-1,1]:box('festival_pole',(x,0,.91),(.058,.058,1.82),'wood');sph('cap',(x,0,1.83),(.039,.039,.039),'copper',14)
  path('flag_line',[(-1+2*j/40,0,1.8-.11*sin(pi*j/40)) for j in range(41)],.005,'rope')
  for j in range(9):
   x=-.86+j*.215;z=1.8-.11*sin(pi*(x+1)/2);o=mesh('pennant',[(x,0,z),(x+.17,0,z-.008),(x+.085,-.02,z-.30)],[(0,1,2)],['navy','orange','white','sea'][j%4],[(0,1),(1,1),(.5,0)]);s=o.modifiers.new('cloth','SOLIDIFY');s.thickness=.004
 elif i==63:
  for j in range(20):
   a=j*2.399;d=math.sqrt(j+1)*.065;x=d*cos(a);y=d*sin(a);w=R.uniform(.025,.047);L=R.uniform(.065,.12);z=.009
   pts=[(x-w,y,z),(x,y-L/2,z+.004),(x+w,y,z),(x,y+L/2,z+.012)]
   o=mesh('fallen_leaf',pts,[(0,1,2),(0,2,3)],['leafRed','leafGold','ochre'][j%3],[(0,.5),(.5,0),(1,.5),(.5,1)]);o.rotation_euler[2]=0
   path('leaf_vein',[(x,y-L/2,z+.005),(x,y+L/2,z+.014)],.0016,'wood')
 elif i==64:
  cyl('star_hanger',(0,0,.47),(0,0,.36),.005,'rope');v=[(0,0,.23)]+[(.17*(1 if j%2==0 else .45)*sin(j*pi/5),0,.23+.17*(1 if j%2==0 else .45)*cos(j*pi/5)) for j in range(10)]
  o=mesh('star_lamp',v,[(0,j+1,(j+1)%10+1) for j in range(10)],'lamp');m=o.modifiers.new('star_volume','SOLIDIFY');m.thickness=.055
  path('bronze_star_frame',v[1:]+[v[1]],.009,'bronze');empty('CommonSeasonSocket',(0,0,.47))
 else:raise Exception('Unknown model '+str(i))
# Original articulated characters with skinned individual segments. Design front is -Y
# in Blender, converted to +Z by glTF export. Animation action trajectories are
# authored visuals only; no music is generated and strike timing follows runtime.
class Rig:
 def __init__(self,n,defs,scale):
  self.n=n;self.bones=defs;self.scale=scale;self.parts=[]
 def v(self,p):return tuple(x*self.scale for x in p)
 def add(self,o,b):self.parts.append((o,b));return o
 def S(self,n,p,s,m,b):return self.add(sph(n,self.v(p),self.v(s),m,20),b)
 def B(self,n,p,s,m,b):return self.add(box(n,self.v(p),self.v(s),m,.008),b)
 def C(self,n,a,z,r,m,b,r2=None):return self.add(cyl(n,self.v(a),self.v(z),r*self.scale,m,None if r2 is None else r2*self.scale,16),b)
 def finish(self):
  bpy.ops.object.select_all(action='DESELECT');ad=bpy.data.armatures.new(self.n+'_Skeleton');arm=bpy.data.objects.new(self.n+'_Rig',ad);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
  for n,(p,a,z) in self.bones.items():
   b=ad.edit_bones.new(n);b.head=self.v(a);b.tail=self.v(z)
   if p:b.parent=ad.edit_bones[p]
  bpy.ops.object.mode_set(mode='OBJECT');arm.select_set(False)
  for o,n in self.parts:
   bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
   for m in list(o.modifiers):
    try:bpy.ops.object.modifier_apply(modifier=m.name)
    except RuntimeError:pass
   o.vertex_groups.new(name=n).add(list(range(len(o.data.vertices))),1.0,'REPLACE')
  bpy.ops.object.select_all(action='DESELECT')
  for o,n in self.parts:o.select_set(True)
  bpy.context.view_layer.objects.active=self.parts[0][0];bpy.ops.object.join();body=bpy.context.object;body.name=self.n+'_SkinnedMesh';bpy.ops.object.origin_set(type='ORIGIN_CURSOR');mod=body.modifiers.new('Armature','ARMATURE');mod.object=arm;body.parent=arm
  bpy.ops.object.select_all(action='DESELECT');return arm
def clip(a,n,frames,poses):
 a.animation_data_create();d=a.animation_data;d.action=None
 for pb in a.pose.bones:pb.rotation_mode='XYZ'
 for f,p in zip(frames,poses):
  for pb in a.pose.bones:
   pb.rotation_euler=tuple(x*pi/180 for x in p.get(pb.name,(0,0,0)));pb.location=(0,0,0);pb.keyframe_insert(data_path='rotation_euler',frame=f,group=pb.name)
 ac=d.action;ac.name=n;track=d.nla_tracks.new();track.name=n;track.strips.new(n,1,ac);d.action=None
 for pb in a.pose.bones:pb.rotation_euler=(0,0,0);pb.location=(0,0,0)
def human(i):
 n,col,hair,height={41:('baram','blue','grayHair',1.74),42:('haesol','ochre','hair',1.62),43:('yeoul','white','brownHair',1.67)}[i]
 d={}
 def b(n,p,a,z):d[n]=(p,a,z)
 b('Pelvis',None,(0,0,.87),(0,0,1.0));b('Spine','Pelvis',(0,0,1.0),(0,0,1.18));b('Chest','Spine',(0,0,1.18),(0,0,1.33));b('Neck','Chest',(0,0,1.33),(0,0,1.42));b('Head','Neck',(0,0,1.42),(0,0,1.62))
 for side,s in [('L',1),('R',-1)]:
  b('UpperArm'+side,'Chest',(s*.205,0,1.26),(s*.27,0,1.015));b('Forearm'+side,'UpperArm'+side,(s*.27,0,1.015),(s*.29,-.028,.82));b('Hand'+side,'Forearm'+side,(s*.29,-.028,.82),(s*.29,-.045,.735));b('Thigh'+side,'Pelvis',(s*.09,0,.87),(s*.095,0,.49));b('Calf'+side,'Thigh'+side,(s*.095,0,.49),(s*.095,0,.10));b('Foot'+side,'Calf'+side,(s*.095,0,.10),(s*.095,-.14,.055))
 g=Rig(n,d,height/1.70);S,B,C=g.S,g.B,g.C
 S('hip',(0,0,.90),(.174,.108,.115),'dark','Pelvis');S('shirt',(0,0,1.025),(.172,.115,.15),col,'Spine');S('chest',(0,0,1.21),(.214,.122,.159),col,'Chest');B('belt',(0,-.015,.965),(.31,.19,.036),'darkWood','Pelvis')
 S('collar',(0,-.012,1.322),(.093,.076,.039),'white','Chest');C('neck',(0,0,1.325),(0,0,1.437),.055,'skin','Neck',.058)
 S('head',(0,-.016,1.512),(.112,.096,.142),'skin','Head');S('hair_cap',(0,.006,1.575),(.114,.102,.089),hair,'Head')
 for j in range(7):
  a=-1.3+j*.43;S('hair_tuft',(.085*sin(a),-.083+.026*cos(a),1.59+.015*cos(a)),(.038,.025,.037),hair,'Head')
 for s in [-1,1]:
  S('ear',(s*.106,-.008,1.51),(.024,.022,.037),'skinShade','Head');S('eye',(s*.047,-.101,1.538),(.022,.013,.012),'white','Head');S('iris',(s*.047,-.112,1.538),(.009,.006,.011),'black','Head');S('brow',(s*.047,-.104,1.56),(.023,.008,.005),hair,'Head');S('cheek',(s*.071,-.093,1.5),(.026,.012,.012),'skinShade','Head')
 S('nose',(0,-.114,1.516),(.017,.021,.024),'skin','Head');S('mouth',(0,-.102,1.477),(.023,.009,.004),'skinShade','Head')
 if i==41:
  S('beard',(0,-.062,1.46),(.067,.035,.034),hair,'Head');S('moustache',(0,-.107,1.493),(.036,.010,.008),hair,'Head')
  for s in [-1,1]:g.add(torus('spectacle',g.v((s*.045,-.119,1.539)),.025*g.scale,.003*g.scale,'bronze',(pi/2,0,0)),'Head');B('vest_panel',(s*.086,-.10,1.15),(.121,.035,.25),'dark','Chest')
  B('glass_bridge',(0,-.121,1.541),(.025,.007,.007),'bronze','Head')
  for z in [1.16,1.1,1.04]:S('vest_button',(0,-.131,z),(.009,.008,.01),'copper','Chest')
 elif i==42:
  B('apron_bib',(0,-.124,1.17),(.22,.035,.21),'apron','Chest');B('apron_skirt',(0,-.104,.91),(.30,.034,.28),'apron','Pelvis');B('work_pocket',(0,-.127,.91),(.175,.025,.12),'darkWood','Pelvis');S('hair_bun',(0,.10,1.55),(.065,.065,.067),hair,'Head')
 else:
  S('scarf',(0,-.038,1.316),(.103,.088,.043),'red','Chest');B('scarf_tail',(.065,-.126,1.23),(.075,.026,.15),'red','Chest');S('hair_back',(0,.072,1.48),(.12,.066,.115),hair,'Head');B('notebook_pocket',(-.087,-.128,1.117),(.11,.028,.13),'green','Chest');B('shoulder_bag',(.17,.04,.975),(.13,.143,.20),'darkWood','Pelvis')
 for side,s in [('L',1),('R',-1)]:
  a=(s*.205,0,1.26);e=(s*.27,0,1.015);w=(s*.29,-.028,.82)
  C('upper_sleeve',a,e,.061,col,'UpperArm'+side,.046);S('shoulder',a,(.072,.070,.078),col,'UpperArm'+side);C('fore_sleeve',e,(s*.281,-.017,.9),.045,col,'Forearm'+side,.041);C('arm_skin',(s*.281,-.017,.9),w,.037,'skin','Forearm'+side,.028);S('hand',(s*.29,-.041,.783),(.039,.032,.058),'skin','Hand'+side);S('thumb',(s*.264,-.063,.792),(.015,.017,.032),'skin','Hand'+side)
  a=(s*.09,0,.87);k=(s*.095,0,.49);f=(s*.095,0,.10)
  C('thigh',a,k,.071,'dark','Thigh'+side,.060);S('knee',k,(.06,.063,.067),'dark','Calf'+side);C('trouser',k,f,.060,'dark','Calf'+side,.044);S('shoe',(s*.095,-.047,.058),(.068,.123,.056),'darkWood','Foot'+side);B('sole',(s*.095,-.05,.019),(.131,.235,.027),'black','Foot'+side)
  for y in [-.05,-.08,-.11]:B('lace',(s*.095,y,.095),(.065,.012,.008),'white','Foot'+side)
  if i==41:
   C('mallet_shaft',(s*.29,-.042,.79),(s*.29,-.39,.79),.012,'lightWood','Hand'+side);S('mallet_head',(s*.29,-.39,.79),(.036,.036,.036),'white','Hand'+side)
 arm=g.finish()
 # Named contact nodes nested under bones; transforms remain bind-space local.
 for name,bn in [('EyeTarget','Head'),('HandSocketL','HandL'),('HandSocketR','HandR'),('NeckSocket','Neck')]:
  o=empty(name);o.parent=arm;o.parent_type='BONE';o.parent_bone=bn;o.location=(0,0,0)
 walk={'ThighL':(26,0,0),'ThighR':(-26,0,0),'CalfL':(24,0,0),'CalfR':(8,0,0),'UpperArmL':(-15,0,0),'UpperArmR':(15,0,0)}
 walk2={k[:-1]+('L' if k.endswith('R') else 'R'):v for k,v in walk.items()};greet={'UpperArmR':(65,0,-35),'ForearmR':(35,0,10),'HandR':(0,0,-18),'Head':(6,4,0)}
 clip(arm,'idle',[1,31,61],[{}, {'Chest':(2,0,0),'Head':(1,3,0)},{}]);clip(arm,'walk',[1,7,13,19,25],[walk,{},walk2,{},walk]);clip(arm,'turn',[1,15,31],[{}, {'Pelvis':(0,22,0),'Chest':(0,16,0),'Head':(0,17,0)},{}]);clip(arm,'greet',[1,13,23,33,48],[{},greet,{**greet,'HandR':(0,0,22)},greet,{}]);clip(arm,'speak',[1,15,30,45],[{}, {'Head':(6,7,0),'UpperArmL':(12,0,12)}, {'Head':(-3,-6,0)},{}]);clip(arm,'return',[1,20,40],[greet,{'Head':(10,0,0)},{}])
 if i==41:
  ready={'UpperArmL':(35,0,0),'UpperArmR':(35,0,0),'ForearmL':(55,0,0),'ForearmR':(55,0,0)};l={**ready,'ForearmL':(-8,0,0),'HandL':(12,0,0)};r={**ready,'ForearmR':(-8,0,0),'HandR':(12,0,0)}
  clip(arm,'prepare',[1,25],[{},ready]);clip(arm,'play_alternating',[1,4,8,12,16,20,24],[ready,l,ready,r,ready,l,ready]);clip(arm,'play_together',[1,4,10],[ready,{**r,'ForearmL':(-8,0,0),'HandL':(12,0,0)},ready]);clip(arm,'lift_mallet',[1,18],[l,ready]);clip(arm,'wait_one_beat',[1,31,61],[ready,{**ready,'Head':(0,8,0)},ready]);clip(arm,'lower_mallet',[1,30],[ready,{}])
 elif i==42:
  p={'UpperArmR':(42,0,0),'ForearmR':(60,0,-12),'Head':(13,0,0)};clip(arm,'hold_sample',[1,20,40],[{},p,p]);clip(arm,'place_sample',[1,20,40],[p,{'ForearmR':(14,0,0),'Chest':(12,0,0)},{}])
 else:
  p={'UpperArmR':(33,0,0),'UpperArmL':(33,0,0),'ForearmR':(58,0,0),'ForearmL':(58,0,0),'Head':(16,0,0)};clip(arm,'open_notebook',[1,24],[{},p]);clip(arm,'close_notebook',[1,24],[p,{}]);clip(arm,'look_distance',[1,24,48],[{}, {'Head':(-10,8,0),'UpperArmR':(43,0,0),'ForearmR':(22,0,0)},{}])
def animal(cat):
 name='gureum' if cat else 'morae';d={}
 def b(n,p,a,z):d[n]=(p,a,z)
 b('Pelvis',None,(0,.16,.27),(0,0,.29));b('Spine','Pelvis',(0,0,.29),(0,-.18,.31));b('Head','Spine',(0,-.18,.31),(0,-.28,.39));b('Tail','Pelvis',(0,.22,.3),(0,.37,.4));b('TailTip','Tail',(0,.37,.4),(0,.43,.53))
 for side,s in [('L',1),('R',-1)]:
  b('Ear'+side,'Head',(s*.083,-.28,.43),(s*.10,-.27,.54))
  for typ,y in [('Fore',-.145),('Hind',.16)]:b(typ+'Leg'+side,'Spine' if typ=='Fore' else 'Pelvis',(s*.095,y,.25),(s*.095,y,.105));b(typ+'Paw'+side,typ+'Leg'+side,(s*.095,y,.105),(s*.095,y-.045,.025))
 g=Rig(name,d,.75 if cat else 1);S,C=g.S,g.C;fur='cat' if cat else 'dog';dark='catDark' if cat else 'dogDark';white='catWhite' if cat else 'cream'
 S('chest',(0,-.08,.285),(.113,.214,.116),fur,'Spine');S('rear',(0,.15,.265),(.121,.142,.111),fur,'Pelvis');S('bib',(0,-.19,.283),(.082,.083,.1),white,'Spine');S('head',(0,-.277,.375),(.113,.115,.106),fur,'Head');S('muzzle',(0,-.365,.34),(.081,.06,.05),white,'Head');S('nose',(0,-.41,.365),(.027,.025,.02),'black','Head')
 for side,s in [('L',1),('R',-1)]:
  S('eye',(s*.06,-.371,.399),(.018,.009,.02),'black','Head');S('glint',(s*.057,-.378,.407),(.005,.003,.005),'white','Head')
  if cat:C('ear_outer',(s*.077,-.274,.425),(s*.101,-.27,.548),.048,dark,'Ear'+side,.005);S('ear_inner',(s*.088,-.3,.478),(.028,.018,.044),'rose','Ear'+side)
  else:S('ear_flop',(s*.108,-.276,.392),(.041,.038,.091),dark,'Ear'+side);S('ear_inner',(s*.121,-.294,.385),(.023,.019,.064),'skinShade','Ear'+side)
  for typ,y in [('Fore',-.145),('Hind',.16)]:
   a=(s*.095,y,.25);z=(s*.095,y,.105);C('leg',a,z,.044,fur,typ+'Leg'+side,.032);S('joint',a,(.062,.066,.071),fur,typ+'Leg'+side);C('ankle',z,(s*.095,y-.01,.045),.029,white,typ+'Paw'+side,.027);S('paw',(s*.095,y-.028,.033),(.041,.064,.032),white,typ+'Paw'+side)
 C('tail',(0,.22,.30),(0,.37,.4),.038,fur,'Tail',.025);C('tailtip',(0,.37,.4),(0,.43,.53),.025,dark,'TailTip',.013);S('tail_end',(0,.43,.53),(.016,.016,.019),dark,'TailTip')
 if cat:
  for s in [-1,1]:
   for j in range(3):g.add(path('whisker',[g.v((s*.044,-.402,.35)),g.v((s*.12,-.414,.355+(j-1)*.018))],.0008,'white'),'Head')
 arm=g.finish();f={'ForeLegL':(25,0,0),'ForeLegR':(-25,0,0),'HindLegL':(-25,0,0),'HindLegR':(25,0,0)};back={k:(-v[0],0,0) for k,v in f.items()};lay={'ForeLegL':(55,0,0),'ForeLegR':(55,0,0),'HindLegL':(-51,0,0),'HindLegR':(-51,0,0),'Head':(10,0,0)}
 clip(arm,'idle',[1,35,61],[{}, {'Tail':(0,9,12),'Head':(1,5,0)},{}]);clip(arm,'walk',[1,7,13,19,25],[f,{},back,{},f]);clip(arm,'prick_ears',[1,18,36],[{}, {'EarL':(10,0,12),'EarR':(-8,0,-10),'Head':(-9,0,0)},{}]);clip(arm,'lie_down',[1,24,48],[{},lay,lay]);clip(arm,'curl',[1,24,60],[{}, {**lay,'Head':(10,16,0),'Tail':(30,0,10),'TailTip':(35,0,0)},lay]);clip(arm,'yield',[1,18,36],[{}, {'Head':(0,0,-18),'Spine':(0,0,-12),'ForeLegL':(22,0,0)},{}])
NAMES=['canopy','timber_post','bench','lifebuoy','shell_ornament','wind_chime','clapper','return_sign','workshop','worktable','toolboard','sample_stand','half_round_stage','backdrop','string_lights','chair','marimba_frame','tonebars','left_mallet','right_mallet','handbell','handle_grain','handle_wave','handle_pine','large_pine','small_pine','needle_bundle','grass','flat_deck','ramp','rail','end_post','pebbles','wet_sand','foam_strip','observation_board','rocking_chair','swing','swing_support','rest_bench','baram','haesol','yeoul','notebook','morae','gureum','cushion','pet_bed','beach_illustration','clip','display_line','radio','wave_icon','pine_icon','pebble_icon','wetstep_icon','breaker_icon','chime_icon','cricket_icon','answer_embroidery','spring_flowers','summer_flags','autumn_leaves','winter_lamp']
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [];lo=int(args[0]) if args else 1;hi=int(args[1]) if len(args)>1 else 64
for i in range(lo,hi+1):
 if i==49 or 53<=i<=60:continue
 clear();R.seed(1225+i);model(i);bpy.context.scene.frame_set(1);fn=OUT/f'sb_{i:02d}_{NAMES[i-1]}.glb'
 bpy.ops.export_scene.gltf(filepath=str(fn),export_format='GLB',export_yup=True,export_apply=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_materials='EXPORT',export_image_format='AUTO')
 print('PRODUCED',i,fn.stat().st_size,flush=True)
