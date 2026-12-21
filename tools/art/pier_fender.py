"""Generate the A006 game mesh and its original, painted PBR texture set.

Used by pier_props.py (Python >= 3.10, numpy, scipy, Pillow). Scratch marks,
grooves and the recessed zinc strap are part of the material. Tide wetness is
computed in the game. High-detail source sculpt is kept separately in
art/masters/pier_fender.glb.
"""
import math, struct, io, json
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

W,H=384,576
# Project the entire curved front strip, including shoulders, onto normalized arc-length coordinates.
path=[(-.21,0),(-.21,.068),(-.171,.144),(-.107,.186),(-.046,.20),(.046,.20),(.107,.186),(.171,.144),(.21,.068),(.21,0)]
curve=[0]
for p,q in zip(path,path[1:]):curve.append(curve[-1]+math.dist(p,q))
dist=curve[-1]
arc=[x/dist for x in curve]
def texture():
    R=np.random.default_rng(60016)
    Y,U=np.mgrid[0:H,0:W].astype(float)
    y=(Y+.5)/H*1.2
    u=(U+.5)/W
    x=(u-.5)*dist
    absx=np.abs(x)
    def blur(r):
        b=gaussian_filter(R.standard_normal((H,W)),r)
        return b/b.std()
    broad,grain,pore=blur(20),blur(2.2),blur(.3)
    alt=1.6*broad+1.7*grain+2.6*pore
    cloudy=np.exp(-((y-.651)/.24)**2-(x/.126)**2)
    edge=np.exp(-((absx-.224)/.011)**2)
    groove=np.exp(-((absx-.230)/.0043)**2)
    base=alt+cloudy*6+edge*10-groove*24
    col=np.stack([base+51,base+58,base+61],axis=-1)
    rough=.80-.22*cloudy+.008*grain
    steel=np.zeros_like(x)
    relief=.000035*broad+.00005*grain+.000033*pore-.002*groove
    def paint(c,t):
        nonlocal col
        t=np.clip(t,0,1)
        col=col*(1-t[...,None])+np.asarray(c)*t[...,None]
    trace=np.exp(-((y-1.058-.004*broad-.002*grain)/.006)**2)*(.08+.045*grain)
    paint([205,201,187],trace)
    # Real marks stay in the material. Dynamic water remains controlled by the game.
    for s in [-1,1]:
        X=x-s*.086
        drip=np.exp(-np.maximum(0,y-.086)/.058)*np.exp(-((X+.002*broad)/.012)**2)
        paint([130,71,37],(y>.083)*(.48+.21*grain)*drip)
    # A few clustered, broken dry-brush marks.
    d=4
    scratches=Image.new('L',(d*W,d*H),0)
    g=ImageDraw.Draw(scratches)
    for x0,y0,length,slope,opacity in [(-.011,.536,.078,-.08,.83),(.011,.544,.109,-.078,.89),(-.019,.551,.060,-.09,.69),(.035,.603,.091,.012,.67),(-.019,.693,.072,-.02,.68),(-.042,.698,.082,-.018,.76),(.020,.743,.030,-.024,.62),(-.002,.84,.057,.055,.67),(-.068,.41,.032,.12,.32),(.064,.468,.039,.15,.38)]:
        for _ in range(25):
            jitter=R.normal(0,.002)
            z=(R.random()-.5)*length
            travel=length*(.09+R.random()*.30)
            X0=(.5+(x0+z)/dist)*d*W
            Y0=(y0+slope*z+jitter)/1.2*d*H
            g.line([X0,Y0,X0+travel/dist*d*W,Y0+travel*slope*d*H/1.2],fill=int(255*opacity*R.uniform(.35,1)),width=R.integers(1,5).item())
    scratches=np.asarray(scratches.resize((W,H),Image.Resampling.LANCZOS))/255
    paint([230,218,191],scratches*(1.1+.27*pore))
    relief+=.000065*scratches
    # 8 cm zinc strap with weathered lips, oxide halos, two hex heads.
    d=np.abs(y-.082)
    band=d<.040
    paint([17,19,22],.84*np.exp(-((d-.043)/.004)**2))
    edge=38*np.exp(-((d-.037)/.0025)**2)-50*np.exp(-((d-.0396)/.0013)**2)
    metal=144+alt*1.1+edge+grain*4+4*np.cos(32*x)
    paint(np.stack([metal-2,metal+3,metal+5],axis=-1),band)
    rust=band*np.clip((.85*grain+.66*pore+2.35*np.exp(-((d-.036)/.008)**2)-1.27)*.48,0,1)
    paint([107,68,53],rust)
    steel[band]=.64;steel*=1-.75*rust
    rough[band]=.50+.035*grain[band]+.26*rust[band]
    relief+=band*.003
    for sign in [-1,1]:
        a=x-sign*.086;b=y-.082
        r=np.hypot(a,b);ang=np.arctan2(b,a)
        hex=r*np.cos((ang+math.pi/6)%(math.pi/3)-math.pi/6)
        wash=(r<.026)
        paint([77,39,21],(.86+.22*grain)*np.exp(-((r-.026)/.004)**2))
        paint([46,41,37],wash)
        paint([139,118,96],r<.023)
        paint([55,52,47],hex<.017)
        paint([204,205,198],hex<.015)
        paint([156,161,163],hex<.012)
        relief+=.0025*wash+.006*(hex<.015)
        steel[wash]=.58;rough[wash]=.42
    h=gaussian_filter(relief,.64)
    dy,dx=np.gradient(h,1.2/H,dist/W)
    N=np.stack([-dx,dy,np.ones_like(x)],axis=-1)
    N/=np.linalg.norm(N,axis=-1)[...,None]
    norm=(N*.5+.5)*255
    mr=np.stack([np.ones_like(x),rough,steel],axis=-1)*255
    return [Image.fromarray(np.uint8(np.clip(i,0,255))) for i in (col,norm,mr)]

def model(lod):
    if lod==0:
        sides=path; us=arc; heights=[0,.036,.65,1.164,1.2]
    if lod==1:
        sides=[(-.21,0),(-.21,.092),(-.136,.175),(0,.20),(.136,.175),(.21,.092),(.21,0)]
        us=[0,.13,.318,.5,.682,.87,1];heights=[0,.65,1.2]
    if lod==2:
        sides=[(-.21,0),(-.21,.20),(.21,.20),(.21,0)]
        us=[0,.23,.77,1];heights=[0,1.2]
    pos=[];uv=[];normal=[];color=[];ind=[]
    def vertex(p,t,n,a=1):
        idx=len(pos)
        pos.append(p);uv.append(t)
        normal.append(np.array(n)/np.linalg.norm(n));color.append([round(a*255)]*3+[255])
        return idx
    def tri(a,b,c):
        ind.extend([a,b,c])
    def quad(a,b,c,d):
        tri(a,b,c);tri(a,c,d)
    rings=[]
    for ht in heights:
        strip=[]
        for i,((x,z),u) in enumerate(zip(sides,us)):
            bevel=(ht in (0,1.2) and lod==0)
            indent=(.012*math.exp(-((x+.006)/.09)**2)) if ht==.65 and z>.14 and lod==0 else 0
            qx=x*(.926 if bevel else 1)
            qz=.100+(z-.100)*(.811 if bevel else 1)-indent
            dx,dz=np.subtract(sides[min(i+1,len(sides)-1)],sides[max(i-1,0)])
            nx,nz=np.array([-dz,dx])/math.hypot(dx,dz)
            if lod==2:
                nx,nz=[(-1,0),(-.57,.82),(.57,.82),(1,0)][i]
            if ht==.65 and abs(x)<.075:nx-=.12*math.copysign(1,x)
            n=[nx,((.67 if ht==0 else -.67) if bevel else 0),nz]
            strip.append(vertex([qx,-ht,qz],[u,ht/1.2],n, .86 if i in (0,len(sides)-1) else 1))
        rings.append(strip)
    for top,low in zip(rings,rings[1:]):
        for i in range(len(sides)-1):quad(low[i],low[i+1],top[i+1],top[i])
    # Back and ends sample separate clear zones of the same dry rubber material.
    backs=[]
    for h,row in zip(heights,rings):
        backs.append([vertex(pos[row[i]],[.258+.071*k,.210+.57*h/1.2],[0,0,-1],.71) for k,i in enumerate([0,-1])])
    for (a,b),(c,d) in zip(backs,backs[1:]):quad(a,b,d,c)
    for side,row in [(1,rings[0]),(-1,rings[-1])]:
        ends=[]
        for k in row:
            x,y,z=pos[k];ends.append(vertex(pos[k],[.50+.79*x,.158+.58*z],[0,side,0],.94 if side==1 else .70))
        for j in range(1,len(ends)-1):
            if side==1:tri(ends[0],ends[j],ends[j+1])
            else:tri(ends[0],ends[j+1],ends[j])
    return tuple(np.array(x) for x in (pos,normal,color,uv,ind))


def export(tex,quality=80,dims=(384,576)):
    D={'asset':{'version':'2.0','generator':'Incheon Island Voyage A006 1.0'},'scene':0,'scenes':[{'nodes':[0,1,2]}],
      'nodes':[],'meshes':[],'materials':[{'name':'A006 pressed rubber and galvanized strap',
       'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':2}},'normalTexture':{'index':1,'scale':.84}}],
      'samplers':[{'wrapS':33071,'wrapT':33071}],'images':[],'textures':[],
      'accessors':[],'bufferViews':[]}
    B=bytearray()
    def view(data,target=None):
        B.extend(bytes(-len(B)%4));v={'buffer':0,'byteOffset':len(B),'byteLength':len(data)}
        if target:v['target']=target
        D['bufferViews'].append(v);B.extend(data)
        return len(D['bufferViews'])-1
    def acc(a,c,t,normalized=False,minmax=False):
        a=a.astype({5126:'<f4',5123:'<u2',5121:'u1'}[c])
        v={'bufferView':view(a.tobytes(),34963 if t=='SCALAR' else 34962),'componentType':c,'type':t,'count':len(a)}
        if normalized:v['normalized']=True
        if minmax:v.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        D['accessors'].append(v);return len(D['accessors'])-1
    for i,(im,name) in enumerate(zip(tex,['Wear','Pressed relief','Metal roughness'])):
        dest=io.BytesIO()
        size=dims if i==0 else tuple(int(n*(.75 if i==1 else .625)) for n in dims)
        im.resize(size,Image.Resampling.LANCZOS).save(dest,'JPEG',optimize=True,quality=quality if i==0 else quality-5,subsampling=2 if i==0 else 0)
        D['images'].append({'bufferView':view(dest.getvalue()),'name':name,'mimeType':'image/jpeg'})
        D['textures'].append({'source':i,'sampler':0})
    for i in range(3):
        p,n,c,uv,ix=model(i)
        attrs={'POSITION':acc(p,5126,'VEC3',minmax=True),'NORMAL':acc(n,5126,'VEC3'),'COLOR_0':acc(c,5121,'VEC4',True),'TEXCOORD_0':acc(np.round(65535*uv),5123,'VEC2',True)}
        name='LOD'+str(i)
        D['nodes'].append({'name':name,'mesh':i})
        D['meshes'].append({'name':name,'primitives':[{'attributes':attrs,'indices':acc(ix,5123,'SCALAR'),'material':0}]})
    B.extend(bytes(-len(B)%4));D['buffers']=[{'byteLength':len(B)}]
    h=json.dumps(D,separators=(',',':')).encode()
    h+=b' '*(-len(h)%4)
    return struct.pack('<4sIII4s',b'glTF',2,len(h)+len(B)+28,len(h),b'JSON')+h+struct.pack('<I4s',len(B),b'BIN\x00')+B
def build_web(companion_bytes, budget=144*1024, reserve=3800):
    """Choose maximum JPEG quality while retaining the eight-asset budget."""
    tex=texture()
    for q in range(90,42,-1):
        b=export(tex,q)
        if len(b)+companion_bytes<=budget-reserve:
            return b,q
    raise RuntimeError('A006 texture compression budget exceeded')
