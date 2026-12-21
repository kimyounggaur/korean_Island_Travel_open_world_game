"""A007 game-ready mooring bollard. Python 3 + NumPy + Pillow.
1 unit = metre; Y-up; +Y is vertical. No external textures are required.
Run: python build_game_asset.py
"""
from pathlib import Path
import math,struct,json,hashlib,io
import numpy as np
from PIL import Image
OUT=Path(__file__).resolve().parents[2]/'public'/'models'
TAU=math.tau
S=512
# Atlas islands (x, y, width, height). Four texel gutters ensure mip safety.
ISLANDS={'body':(8,8,496,232),'crown':(8,250,176,176),'foot':(196,250,176,176),'edge':(384,250,120,80),'bolt':(384,344,120,82),'bottom':(384,440,120,64)}
def sat(x):return np.clip(x,0,1)
def smooth(v):t=sat(v);return t*t*(3.-2.*t)
def bell(v):return np.exp(-(v*v))
def norm(a):
 a=np.asarray(a);return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-20)
def rgba(c):return np.array(c,dtype=np.float64)
def mix(a,b,t):return np.asarray(a)*(1-t[...,None])+np.asarray(b)*t[...,None]
PAINT=rgba([39,64,69]);METAL=rgba([154,151,134]);OXIDE=rgba([122,68,39])
def noise(u,v,scale_x,scale_y,rng):
 w,h=int(scale_x),int(scale_y)
 g=rng.uniform(-1,1,(h+1,w));g=np.pad(g,((0,0),(0,1)),mode='wrap')
 x,y=u*w,v*h
 i,j=np.clip(np.floor(x).astype(int),0,w-1),np.clip(np.floor(y).astype(int),0,h-1)
 a,b=smooth(x-i),smooth(y-j)
 return (g[j,i]*(1-a)+g[j,i+1]*a)*(1-b)+(g[j+1,i]*(1-a)+g[j+1,i+1]*a)*b
def atlas():
 C=np.empty((S,S,3),np.uint8); C[:]=[39,64,69]
 M=np.empty_like(C);M[:]=[255,168,48]
 N=np.empty_like(C);N[:]=[128,128,255]
 for key,(x,y,w,h) in ISLANDS.items():
  rng=np.random.default_rng(7007+len(key)*7)
  u,v=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h)
  a=noise(u,v,8,6,rng);b=noise(u,v,35,22,rng);c=noise(u,v,97,68,rng);d=noise(u,v,210,111,rng)
  grain=.38*a+.36*b+.20*c+.06*d
  chip=smooth((.21*a+.46*b+.46*c+.12*d-.25)*2.4)
  sharp=smooth((.54*b+.46*c+.18*d-.40)*2.7)
  xw=(u-.5)*469;zw=(v-.5)*467
  exposed=np.zeros_like(u);rust=np.zeros_like(u);ao=np.ones_like(u)
  if key=='body':
   yy=50+(1-v)*370
   sinw=2.1*noise(u,v*0+.3,17,3,rng)
   wear1=bell((yy-300-sinw)/11.7); wear2=bell((yy-254+.67*sinw)/10.2)
   scuff=np.maximum(wear1,wear2)
   thin=np.maximum(bell((yy-301-sinw)/2.2),bell((yy-253+.67*sinw)/2.7))
   polish=sat(.58+.38*noise(u,v,21,2,rng)+.15*c)
   rims=np.maximum.reduce([bell((yy-399-1.5*b)/8.6),bell((yy-350-b)/5.5),bell((yy-67-2*b)/5)])
   exposed=sat((.55*scuff+.44*thin)*polish+rims*(.35*chip+.45*sharp))
   rust=sat((.65*rims+.25*bell((yy-53)/12))*chip+.2*sharp)
   rust*=1.-scuff*.88
   ao=1-.21*bell((yy-331)/15)-.35*bell((yy-51)/13)
   height=.29*b+.22*c+.12*d-.39*chip*rims+.18*scuff
  elif key=='crown':
   r=np.hypot((u-.5)*384,(v-.5)*384);rim=bell((r-178-2*b)/13)
   exposed=sat(.69*rim*chip+.29*sharp);rust=sat((.55*rim+.16)*sharp)
   height=.31*b+.22*c+.1*d-.25*rim*chip
  elif key=='foot':
   r=np.hypot(xw,zw);bolt=np.hypot(abs(xw)-181,abs(zw)-181)
   rim=np.maximum(bell((abs(xw)-224)/13),bell((abs(zw)-223)/13))
   halo=bell((bolt-31)/8)
   heel=bell((r-176)/16)
   nutangle=np.arctan2(zw-np.sign(zw)*181,xw-np.sign(xw)*181)
   fac=np.cos(math.pi/6)/np.cos(np.mod(nutangle+math.pi/6,math.pi/3)-math.pi/6)
   baked_washer=(1-smooth((bolt-28)/2))*1.
   baked_nut=(1-smooth((bolt-22*fac)/2))*1.
   baked_head=(1-smooth((bolt-12)/2))*1.
   exposed=sat(.61*rim*chip+.18*heel*chip+.33*baked_washer+.4*baked_nut+.35*baked_head)
   rust=sat((.32*rim+.76*halo+.37*heel)*chip)
   ao=1-.29*heel-.34*halo-.18*rim
   height=.25*b+.18*c+.11*d+.25*baked_washer+.16*baked_nut+.19*baked_head
  elif key=='edge':
   rim=np.maximum(bell((v-.04)/.14),bell((v-.95)/.20))
   exposed=sat(.62*rim*chip+.22*sharp);rust=sat(.69*rim*chip+.17*sharp)
   ao=.79+.21*(1-v);height=.27*b+.22*c+.13*d-.25*chip*rim
  elif key=='bolt':
   exposed=sat(.69+.18*b+.11*c);rust=sat(.35*chip+.22*bell((v-.9)/.16))
   ao=.8+.2*(1-v);height=.25*b+.23*c+.14*d
  else:
   exposed=.05+0*u;rust=.09+0*u;ao=.71+0*u;height=.2*b+.1*c
  color=mix(PAINT,METAL,sat(exposed));color=mix(color,OXIDE,sat(rust*.90))
  color=(color+(13*grain+3*d)[...,None])*ao[...,None]
  rough=sat(.68-.27*exposed+.18*rust+.09*b+.06*c)
  met=sat(.20+.64*exposed-.23*rust+.05*b)
  mr=np.stack((ao,rough,met),axis=-1)*255.
  dy,dx=np.gradient(height)
  slope=1.44 if key!='bolt' else 1.2
  normal=norm(np.stack((-slope*dx,slope*dy,np.ones_like(dx)),axis=-1))*.5+.5
  for dst,arr in [(C,color),(M,mr),(N,normal*255.)]:
   padded=np.pad(np.clip(arr,0,255).astype(np.uint8),((4,4),(4,4),(0,0)),mode='edge')
   dst[y-4:y+h+4,x-4:x+w+4]=padded
 def jpeg(a,q):
  b=io.BytesIO();Image.fromarray(a).save(b,format='JPEG',quality=q,subsampling=2,optimize=True);return b.getvalue()
 return jpeg(C,74),jpeg(M,65),jpeg(N,58)
def uv(key,u,v):
 x,y,w,h=ISLANDS[key];return ((x+.5+(w-1)*u)/S,(y+.5+(h-1)*v)/S)
class Mesh:
 def __init__(self,name):self.name=name;self.p=[];self.n=[];self.uv=[];self.tr=[]
 def add(self,p,n,t):self.p.append(tuple(p));self.n.append(tuple(norm(n)));self.uv.append(tuple(t));return len(self.p)-1
 def fan(self,row,flip=False):
  # Angular order CCW viewed from above, because X=sin(a), Z=cos(a).
  for i in range(1,len(row)-1):self.tr.append((row[0],row[i+1],row[i]) if flip else (row[0],row[i],row[i+1]))
 def lathe(self,path,sectors,at=(0,0),material='body',rotate=0,hard=False,bottom=True,top=True):
  # Path in ascending Y. Normals are analytic averages across adjacent rings.
  path=np.array(path,float)*.001;at=np.asarray(at)
  n=sectors
  def pts(i,j):
   y,r=path[j]; t=i*TAU/n+rotate
   return np.array([at[0]+r*math.sin(t),y,at[1]+r*math.cos(t)])
  d=np.diff(path,axis=0)
  profile=norm(np.stack((d[:,0],-d[:,1]),axis=1))
  P=norm(np.vstack((profile[0],norm(profile[1:]+profile[:-1]),profile[-1])))
  if hard:
   for i in range(n):
    phi=rotate+TAU*(i+.5)/n
    rr=[]
    for j,(y,r) in enumerate(path):
     normal=[P[j,0]*math.sin(phi),P[j,1],P[j,0]*math.cos(phi)]
     t=(1.-(y-path[0,0])/(path[-1,0]-path[0,0]))
     rr.append([self.add(pts(k,j),normal,uv(material,k/n,t)) for k in (i,i+1)])
    for a,b in zip(rr[:-1],rr[1:]):self.tr.extend([(a[0],a[1],b[0]),(b[0],a[1],b[1])])
  else:
   rows=[]
   for j,(y,r) in enumerate(path):
    rr=[]
    for i in range(n+1):
     phi=rotate+TAU*i/n
     normal=[P[j,0]*math.sin(phi),P[j,1],P[j,0]*math.cos(phi)]
     tex_v=1-sat((y-.05)/.37) if material=='body' else 1.-(y-path[0,0])/(path[-1,0]-path[0,0])
     rr.append(self.add(pts(i,j),normal,uv(material,i/n,tex_v)))
    rows.append(rr)
   for a,b in zip(rows[:-1],rows[1:]):
    for k in range(n):self.tr.extend([(a[k],a[k+1],b[k]),(b[k],a[k+1],b[k+1])])
  for j,enabled,key,up in [(0,bottom,'bottom',-1),(len(path)-1,top,'crown' if material=='body' else material,1)]:
   if not enabled:continue
   r=path[j,1]; fan=[]
   for i in range(n):
    p=pts(i,j);u,v=((p[[0,2]]-at)/(.192 if material=='body' else r))*.5+.5
    fan.append(self.add(p,[0,up,0],uv(key,u,v)))
   self.fan(fan,flip=up<0)
 def plate(self,bevel=False,flat=False):
  hx,hz=.2345,.2335
  dims=[(0,0.007 if bevel else 0),(0.006,0),(0.044,0),(0.050,.009)] if bevel else [(0,0),(.050,0)]
  # For far LOD use a raised plane with the exact perimeter to avoid z-fighting.
  if flat:dims=[(.010,0)]
  def outline(inset):
   x,z=hx-inset,hz-inset;b=.010 if bevel else 0
   return [(x-b,z),(x,z-b),(x,-z+b),(x-b,-z),(-x+b,-z),(-x,-z+b),(-x,z-b),(-x+b,z)] if bevel else [(x,z),(x,-z),(-x,-z),(-x,z)]
  rings=[[(x,y,z)for x,z in outline(b)]for y,b in dims];count=len(rings[0])
  for j in range(len(rings)-1):
   a,b=rings[j],rings[j+1]
   for i in range(count):
    k=(i+1)%count
    normal=norm(np.cross(np.subtract(a[k],a[i]),np.subtract(b[i],a[i])))
    us=0 if abs(normal[0])>.5 else 2
    side=[]
    for p in (a[i],a[k],b[i],b[k]):side.append(self.add(p,normal,uv('edge',.5+p[us]/.47,1-p[1]/.050)))
    u,v,w,z=side;self.tr.extend([(u,v,w),(w,v,z)])
  for i in [len(rings)-1]+([] if flat else [0]):
   top=i==len(rings)-1
   row=[self.add(p,[0,1 if top else -1,0],uv('foot' if top else 'bottom',.5+p[0]/.469,.5+p[2]/.467))for p in rings[i]]
   self.fan(row,flip=not top)
 def far_cast(self):
  # 4→4→4→6 sides. A triangular fan bridges the unequal last rings.
  profile=[(0,178,4),(190,110,4),(322,110,4),(420,192,6)]
  rings=[]; angles=[]
  for j,(y,r,n) in enumerate(profile):
   row=[];aa=np.arange(n+1)/n
   prev=profile[max(j-1,0)];next_=profile[min(j+1,3)]
   # Furthest level still receives normals and a painted PBR atlas.
   dy=next_[0]-prev[0];dr=next_[1]-prev[1]
   for t in aa:
    phi=t*TAU;p=(r*.001*math.sin(phi),y*.001,r*.001*math.cos(phi))
    row.append(self.add(p,(dy*math.sin(phi),-dr,dy*math.cos(phi)),uv('body',t,1-sat((y-50)/370))))
   angles.append(aa);rings.append(row)
  for j in range(3):
   a,b=rings[j:j+2];aa,bb=angles[j:j+2];i=k=0
   while i<len(a)-1 or k<len(b)-1:
    if k==len(b)-1 or (i<len(a)-1 and aa[i+1]<=bb[k+1]):self.tr.append((a[i],a[i+1],b[k]));i+=1
    else:self.tr.append((a[i],b[k+1],b[k]));k+=1
  top=[]
  for idx in rings[-1][:-1]:
   p=self.p[idx];top.append(self.add(p,(0,1,0),uv('crown',.5+p[0]/.384,.5+p[2]/.384)))
  self.fan(top)
 def arrays(self):
  return np.array(self.p,'<f4'),np.array(self.n,'<f4'),np.array(self.uv,'<f4'),np.array(self.tr,'<u2')
def meshes():
 A=Mesh('LOD0');A.plate(True)
 A.lathe([(48,176),(68,179.8),(94,142),(161,115),(217,110),(322,110),(336,122.5),(348,186),(383,192),(409,172),(420,70)],16)
 for x in (-.181,.181):
  for z in (-.181,.181):
   A.lathe([(49,30),(55,30),(56,24),(76,24),(79,18),(86,11)],6,(x,z),'bolt',17*x+9*z,True,bottom=False)
 B=Mesh('LOD1');B.plate()
 B.lathe([(48,176),(73,178),(163,110),(322,110),(348,188),(396,192),(420,70)],6)
 C=Mesh('LOD2');C.plate(flat=True);C.far_cast()
 return [A,B,C]
def build():
 views=[];access=[];buf=bytearray();gmesh=[];nodes=[];stats=[]
 def bv(data,target=0):
  while len(buf)%4:buf.append(0)
  d={'buffer':0,'byteOffset':len(buf),'byteLength':len(data)}
  if target:d['target']=target
  views.append(d);buf.extend(data);return len(views)-1
 def acc(data,comp,type_,target):
  idx=bv(data.tobytes(),target)
  d={'bufferView':idx,'componentType':comp,'count':len(data),'type':type_}
  if type_=='VEC3' and target==34962:
   d['min']=data.min(axis=0).astype(float).tolist();d['max']=data.max(axis=0).astype(float).tolist()
  elif type_=='SCALAR':d['min']=[int(data.min())];d['max']=[int(data.max())]
  access.append(d);return len(access)-1
 for i,m in enumerate(meshes()):
  p,n,tex,tr=m.arrays();tri=len(tr);budgets=[680,100,32]
  assert tri<=budgets[i],(i,tri,budgets[i])
  assert len(p)<65536 and len(tr)>=1
  assert np.isfinite(p).all() and np.isfinite(n).all() and np.isfinite(tex).all()
  assert np.max(abs(np.linalg.norm(n,axis=1)-1))<1e-5
  assert np.min(np.linalg.norm(np.cross(p[tr[:,1]]-p[tr[:,0]],p[tr[:,2]]-p[tr[:,0]]),axis=-1))>1e-10
  pos=acc(p,5126,'VEC3',34962);normal=acc(n,5126,'VEC3',34962);uvref=acc(tex,5126,'VEC2',34962);ind=acc(tr.reshape(-1),5123,'SCALAR',34963)
  gmesh.append(dict(name=m.name,primitives=[{'attributes':{'POSITION':pos,'NORMAL':normal,'TEXCOORD_0':uvref},'indices':ind,'mode':4,'material':0}]))
  nodes.append(dict(name=m.name,mesh=i))
  # Check neck envelope over every relevant triangle edge, clipped against height band.
  rmax=0
  # exclude base and fasteners automatically by clipping band, sample all intersections
  for f in tr:
   ps=p[f]
   for y0 in (.217,.232,.254,.3,.322):
    good=ps[np.isclose(ps[:,1],y0,atol=1e-6)]
    for k in range(3):
     a,b=ps[k],ps[(k+1)%3]
     if (a[1]-y0)*(b[1]-y0)<-1e-14:
      good=np.vstack((good,a+(b-a)*((y0-a[1])/(b[1]-a[1]))))
    if len(good):rmax=max(rmax,np.linalg.norm(good[:,[0,2]],axis=1).max())
  assert rmax<=.110001,(i,rmax)
  stats.append(dict(lod=m.name,triangles=tri,vertices=len(p),bounds_m=[p.min(axis=0).tolist(),p.max(axis=0).tolist()],max_neck_radius_band_m=float(rmax),min_radial_clearance_mm=float((.113*math.cos(math.pi/20)-rmax)*1000),triangle_budget=budgets[i]))
 texbytes=atlas()
 images=[{'mimeType':'image/jpeg','name':name,'bufferView':bv(data)} for name,data in zip(('A007 Paint and corrosion','A007 AO / roughness / metallic','A007 Cast iron grain'),texbytes)]
 data={'asset':{'version':'2.0','generator':'A007 optimized game asset v1.0'},'scene':0,'scenes':[{'nodes':[0,1,2]}],'nodes':nodes,'meshes':gmesh,'materials':[{'name':'A007 painted cast iron','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':1},'metallicFactor':1,'roughnessFactor':1},'occlusionTexture':{'index':1,'strength':.65},'normalTexture':{'index':2,'scale':.8},'doubleSided':False}],'textures':[{'source':i,'sampler':0}for i in range(3)],'images':images,'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],'bufferViews':views,'accessors':access,'buffers':[{'byteLength':len(buf)}]}
 j=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
 j+=b' '*((-len(j))%4);buf.extend(b'\0'*((-len(buf))%4))
 file=struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(buf))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(buf),b'BIN\0')+buf
 assert len(file)<=120*1024,len(file)
 filename='mooring_bollard.glb'
 (OUT/filename).write_bytes(file)
 qa=dict(file=filename,byte_length=len(file),sha256=hashlib.sha256(file).hexdigest(),texture_atlas=512,texture_bytes=dict(zip(('baseColor','orm','normal'),map(len,texbytes))),lods=stats,format='glTF 2.0 / binary GLB; one indexed primitive per mesh; three embedded JPEGs',pivot='bottom center',unit='metre',axis='Y-up',far_note='Far LOD uses approximate plate plane and simplified 4-to-6-sided silhouette; no bolts, reduced foot thickness.')

 print(json.dumps(qa,indent=2))
if __name__=='__main__':build()
