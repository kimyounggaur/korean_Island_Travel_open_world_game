"""Generate eight original tide-pier props as deterministic compact GLB files.

Uses existing harbor Mesh helpers. Web: one mesh/material per LOD, self-contained
small painted palette texture and quantized vertex pigment/UV. Master: higher
segments, bevels and surface details. Run python tools/art/pier_props.py.
"""
import io, json, math, struct, hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from harbor import Mesh, v, rgb, X, Y, Z, T

ROOT = Path(__file__).resolve().parents[2]
RUBBER, STEEL, RUST, CREAM, TEAL, ORANGE, HEMP, WOOD, DARK = map(rgb, [
    '323b3c','71858a','8c5845','f4e5c8','2e8287','e86835','c29b6a','b18760','6f5039'
])

def box(m, x,y,z,w,h,l,c, tile=1, bevel=0):
    m.box(v(x,y,z),(w,h,l),c,tile,bevel)

def rod(m,a,b,r,c,edges=6,tile=2,cap=True):
    m.path([v(*a),v(*b)],r,c,tile,edges,cap=cap)

def panel(m, x,y,z,w,h,c):
    # Fixed front-facing plane, used in far LOD for very thin objects.
    m.face([v(x-w/2,y-h/2,z),v(x+w/2,y-h/2,z),v(x+w/2,y+h/2,z),v(x-w/2,y+h/2,z)],c,1)

def fender(m):
    box(m,0,-.6,.10,.42,1.2,.20,RUBBER,2,m.detail(.042,.032,.012,0))
    if m.lod <= 0:
        for y in (-.15,-1.05):
            box(m,0,y,.184,.22,.105,.022,STEEL*.80,2,.008 if m.master else 0)
        for y in (-.3,-.6,-.9):
            if m.master:
                box(m,0,y,.162,.39,.018,.03,RUBBER*.70,2)
    if m.master:
        for y in (-.15,-1.05):
            for x in (-.073,.073):
                rod(m,(x,y,.195),(x,y,.204),.023,RUST,8)
    elif m.lod == 1:
        # Raised shoulder visually retains the rubber mounting geometry.
        box(m,0,-.6,.175,.27,.80,.044,RUBBER*.78,2)

def ladder(m):
    if m.lod == 2:
        # The far silhouette is open. No opaque backing over the water.
        for x in (-.30,.30): panel(m,x,-1.1,.09,.08,3.2,STEEL)
        for y in (-.34,-1.08,-1.82,-2.56): panel(m,0,y,.09,.60,.06,STEEL*.83)
        return
    for x in (-.30,.30):
        box(m,x,-1.1,.08,.076,3.20,.10,STEEL,2,m.detail(.018,0,0,0))
        if m.master:
            for y in (-.12,-1.4,-2.55): box(m,x,y,.02,.14,.12,.04,RUST,2,.01)
    ys = m.detail(np.linspace(-2.55,-.15,10),np.linspace(-2.55,-.15,10),[-2.5,-1.7,-.9,-.1],[])
    for y in ys:
        # Two triangles per face rather than a thick block in web LOD1.
        if m.lod == 1:
            box(m,0,y,.08,.60,.055,.07,STEEL*.85,2)
        elif m.lod == 0:
            box(m,0,y,.08,.60,.055,.07,STEEL*.85,2)
        else:
            box(m,0,y,.08,.60,.063,.082,STEEL*.91,2,.009)
            for x in (-.18,-.06,.06,.18): box(m,x,y+.034,.08,.015,.007,.074,RUBBER,2)
    if m.master:
        for x in (-.30,.30):
            box(m,x,.46,.035,.075,.04,.15,STEEL,2,.015)

def torus(m, major, minor, sides, ring, horizontal=False, col=ORANGE, stripes=False, y0=0, ratio=1):
    # Shared indexed vertices across the tube. Four cream panels are integral
    # to the ring surface, with color assigned per sector.
    for i in range(sides):
        a=2*math.pi*i/sides; b=2*math.pi*(i+1)/sides
        c=CREAM if stripes and i % max(1,sides//4) == 0 else col
        for j in range(ring):
            d=2*math.pi*j/ring; e=2*math.pi*(j+1)/ring
            def p(t,q):
                R=major+minor*math.cos(q)
                if horizontal: return v(R*math.cos(t), y0+minor*math.sin(q), R*math.sin(t)*ratio)
                return v(R*math.cos(t), R*math.sin(t), minor*math.sin(q))
            pts=[p(a,d),p(b,d),p(b,e),p(a,e)]
            # Match normals to the radial outside; reverse horizontal ring winding.
            if horizontal: pts=pts[::-1]
            m.face(pts,c*(1.04 if j%ring==0 else .92),1 if not horizontal else 3)

def lifebuoy(m):
    # In far distance the ring remains a hole cut through a broad flat annulus.
    if m.lod==2:
        for i in range(12):
            a=T*i/12;b=T*(i+1)/12
            def p(r,t): return v(r*math.cos(t),r*math.sin(t),.02)
            m.face([p(.23,a),p(.38,a),p(.38,b),p(.23,b)],CREAM if i%3==0 else ORANGE)
        return
    torus(m,.295,.080,m.detail(40,16,12,8),m.detail(10,5,3,3),stripes=True)
    if m.master:
        # A fine hanging line follows the outer contour.
        pts=[v(.382*math.cos(T*i/40),.382*math.sin(T*i/40),.01) for i in range(41)]
        m.path(pts,.008,HEMP,3,6,cap=False)

def rope(m):
    if m.lod==2:
        # Low, elliptical ring with visible opening; lying on the deck.
        for i in range(8):
            a=T*i/8;b=T*(i+1)/8
            def p(r,t): return v(r*math.cos(t),.09,r*math.sin(t)*.84)
            m.face([p(.18,a),p(.18,b),p(.31,b),p(.31,a)],HEMP,3)
        return
    torus(m,.245,.05,m.detail(24,16,8,8),m.detail(7,4,3,1),True,HEMP,y0=.06,ratio=.84)
    if m.lod<=0:
        # Free end rests on the inside; keeping the playable deck clear.
        m.path([v(.14,.06,.13),v(.07,.065,.06),v(-.08,.07,-.04),v(-.12,.05,-.12)],.033,HEMP*.87,3,m.detail(8,4,4,3))
    if m.master:
        torus(m,.19,.035,26,6,True,HEMP*.9,y0=.105,ratio=.82)
        pts=[v(.245*math.cos(T*i/64),.10+.018*math.sin(T*i/8),.209*math.sin(T*i/64)) for i in range(65)]
        m.path(pts,.015,HEMP*1.1,3,5,cap=False)

def sign(m):
    if m.lod==2:
        panel(m,0,1.34,.08,1.4,1.02,TEAL)
        panel(m,0,1.34,.083,1.24,.86,CREAM)
        for x in (-.57,.57): panel(m,x,.42,.02,.12,.84,DARK)
        return
    for x in (-.57,.57):
        box(m,x,.59,0,.12,1.18,.12,DARK,0,m.detail(.016,0,0,0))
    box(m,0,1.34,0,1.40,1.02,.16,TEAL,0,m.detail(.024,.012,0,0))
    if m.lod == 1:
        panel(m,0,1.34,.081,1.22,.84,CREAM)
    else:
        box(m,0,1.34,.074,1.22,.84,.032,CREAM,1)
        if m.master:
            for x in (-.61,.61):
                for y in (.92,1.76): rod(m,(x,y,.08),(x,y,.09),.017,RUST,8)
            # Blank panel with a wooden inset trim, no fabricated lettering.
            box(m,0,.941,.10,1.18,.025,.018,TEAL,0)

def lamp(m):
    if m.lod == 2:
        panel(m,0,1.5,0,.11,3,STEEL)
        box(m,0,3.18,0,.48,.44,.48,CREAM,1)
        return
    # Metal pole and a shallow rain shield.
    rod(m,(0,0,0),(0,2.96,0),.064,STEEL,m.detail(14,6,4,4))
    if m.lod == 1:
        box(m,0,3.12,0,.27,.31,.27,CREAM,1)
        box(m,0,3.34,0,.48,.12,.48,TEAL,2)
    else:
        box(m,0,.05,0,.29,.10,.29,STEEL*.73,2,m.detail(.018,0,0,0))
        box(m,0,3.12,0,.27,.31,.27,CREAM,1,m.detail(.025,0,0,0))
        box(m,0,3.32,0,.48,.16,.48,TEAL,2,m.detail(.025,.018,0,0))
        box(m,0,2.93,0,.33,.055,.33,STEEL*.85,2)
        if m.master:
            for x in (-.145,.145):
                for z in (-.145,.145): box(m,x,3.12,z,.018,.31,.018,STEEL,2)

def tide_post(m):
    if m.lod == 2:
        box(m,0,0,0,.20,10,.20,CREAM,1)
        return
    box(m,0,0,0,.20,10,.20,CREAM,1)
    # Bands laid as colored surface patches (no z-fighting; all four sides in
    # masters, front and sides are visible in web from the boat).
    levels = m.detail(range(-5,5),range(-5,5,2),range(-4,5,4),[])
    for y in levels:
        for a in range(4 if m.lod<=0 else 2):
            t=T*a/4
            x,z=.101*math.sin(t),.101*math.cos(t)
            u=v(math.cos(t),0,-math.sin(t))
            p=v(x,y+.23,z)
            m.face([p-u*.10-Y*.23,p+u*.10-Y*.23,p+u*.10+Y*.23,p-u*.10+Y*.23], TEAL if y>=0 else DARK,1)
    if m.master:
        for y in np.linspace(-4.9,4.9,50):
            if abs(y-round(y))<.06: continue
            panel(m,.035,y,.102,.13,.016,DARK)

def ramp(m):
    if m.lod==2:
        box(m,0,-.08,.50,2,.16,1,WOOD,0)
        return
    if m.lod==1:
        # One support block, three visible strips on top without raised faces.
        box(m,0,-.08,.50,2,.16,1,WOOD,0)
        for x in (-.88,0,.88):
            m.face([v(x-.018,.001,0),v(x-.018,.001,1),v(x+.018,.001,1),v(x+.018,.001,0)],DARK,0)
        return
    count = m.detail(16,12,8,4)
    for i in range(count):
        x=-1+(i+.5)*2/count
        box(m,x,-.08,.5,2/count-.006,.16,1,WOOD*m.rng.uniform(.87,1.06),0,m.detail(.006,0,0,0))
    for z in (.05,.95):
        # Underside transverse iron: top surface stays exactly at local y=0.
        box(m,0,-.135,z,2,.05,.09,STEEL*.85,2)
        if m.master:
            for i in range(count):
                x=-1+(i+.5)*2/count
                rod(m,(x,-.14,z),(x,-.16,z),.01,RUST,6)

ASSETS = {
 'pier_fender':('고무 완충재',fender,[96,40,12],14),
 'pier_ladder':('접안 사다리',ladder,[160,72,20],17),
 'pier_lifebuoy':('구명환',lifebuoy,[180,72,24],20),
 'pier_rope':('정박 밧줄',rope,[156,64,16],18),
 'pier_sign':('선착장 안내판',sign,[100,44,12],16),
 'pier_lamp':('선착장 가로등',lamp,[160,64,16],20),
 'pier_tide_post':('수위 기둥',tide_post,[96,36,12],16),
 'pier_ramp':('목재 경사로',ramp,[192,76,20],23)
}

def palette(master):
    # Low-frequency wood/oak, paint, metal, hemp. Tiny web atlas; master uses
    # higher-resolution original material patterns. All pigments are vertices.
    n=256 if master else 8
    rng=np.random.default_rng(305)
    y,x=np.mgrid[:n,:n]
    noise=rng.normal(0,5,(n,n))
    tiles=[]
    for k in range(4):
        stripe = 7*np.sin((x*.35+y*.07)*2*math.pi) if k==3 else (9*np.sin(y*.8+np.sin(x*.09)) if k==0 else 0)
        val=np.clip(239+noise+stripe,180,255).astype('uint8')
        tiles.append(np.repeat(val[:,:,None],3,axis=2))
    out=io.BytesIO()
    Image.fromarray(np.vstack([np.hstack(tiles[:2]),np.hstack(tiles[2:])])).save(out,'JPEG',quality=78 if master else 55,optimize=True)
    return out.getvalue()

def write(name, models, path, master):
    data=bytearray()
    doc={'asset':{'version':'2.0','generator':'Island Voyage Pier Props 1.0'},'scene':0,'scenes':[{'nodes':list(range(len(models)))}],
      'nodes':[], 'materials':[{'name':'Painted pier surfaces','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'roughnessFactor':.79,'metallicFactor':.04},'doubleSided':True}],
      'textures':[{'source':0}],'images':[],'bufferViews':[],'accessors':[],'meshes':[]}
    def view(b,t=None):
        data.extend(b'\0'*(-len(data)%4))
        d={'buffer':0,'byteOffset':len(data),'byteLength':len(b)}
        if t: d['target']=t
        doc['bufferViews'].append(d);data.extend(b);return len(doc['bufferViews'])-1
    def acc(a,ctype,kind,norm=False,index=False,minmax=False):
        a=np.ascontiguousarray(a)
        d={'bufferView':view(a.tobytes(),34963 if index else 34962),'componentType':ctype,'count':len(a),'type':kind}
        if norm:d['normalized']=True
        if minmax:d.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        doc['accessors'].append(d);return len(doc['accessors'])-1
    doc['images'].append({'mimeType':'image/jpeg','bufferView':view(palette(master))})
    for i,m in enumerate(models):
        a=np.asarray(m.vertices,dtype='<f4')
        ix=np.asarray(m.indices,dtype='<u2')
        cols=np.round(np.column_stack([a[:,6:9],np.ones(len(a))])*255).astype('uint8')
        # Collapse identical vertices with their attributes. Keep split normals
        # and vertices at painted seams. Float32 normals require no extension.
        uv=np.round(a[:,9:11]*65535).astype('<u2')
        key=np.concatenate([a[:,:6],cols.astype('float32'),uv.astype('float32')],axis=1)
        _, keep, remap=np.unique(key,axis=0,return_index=True,return_inverse=True)
        a=a[keep];cols=cols[keep];uv=uv[keep]
        ix=remap[ix].astype('<u2')
        attrs={'POSITION':acc(a[:,:3],5126,'VEC3',minmax=True),'NORMAL':acc(a[:,3:6],5126,'VEC3'),
               'COLOR_0':acc(cols,5121,'VEC4',True),'TEXCOORD_0':acc(uv,5123,'VEC2',True)}
        label=name if master else 'LOD'+str(i)
        doc['meshes'].append({'name':label,'primitives':[{'attributes':attrs,'indices':acc(ix,5123,'SCALAR',index=True),'material':0}]})
        doc['nodes'].append({'name':label,'mesh':i})
    data.extend(b'\0'*(-len(data)%4));doc['buffers']=[{'byteLength':len(data)}]
    h=json.dumps(doc,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
    blob=struct.pack('<4sIII4s',b'glTF',2,len(data)+len(h)+28,len(h),b'JSON')+h+struct.pack('<I4s',len(data),b'BIN\0')+data
    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(blob)
    return len(blob)

def main():
    manifest_path=ROOT/'art/manifest.json'
    manifest=json.loads(manifest_path.read_text(encoding='utf-8'))
    manifest=[r for r in manifest if r['id'] not in ASSETS]
    total=0
    for name,(label,fn,cap,size_kb) in ASSETS.items():
        row={'id':name,'label':label}
        for master in (False,True):
            meshes=[]
            for lod in [-1] if master else [0,1,2]:
                m=Mesh(lod);fn(m);meshes.append(m)
            ts=[len(m.indices)//3 for m in meshes]
            if not master:
                assert ts[0]>ts[1]>ts[2]>0, (name,ts)
                assert all(a<=b for a,b in zip(ts,cap)),(name,ts,cap)
            p=ROOT/('art/masters' if master else 'public/models')/(name+'.glb')
            size=write(name,meshes,p,master)
            if not master:total+=size
            print('master' if master else 'web', name,ts,size)
            row['master' if master else 'web']={'path':p.relative_to(ROOT).as_posix(),'bytes':size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'images':1,'animations':[],'triangles':ts[0] if master else ts}
        manifest.append(row)
    print('Total web',total, 'target',144*1024)
    assert total<=144*1024,(total,144*1024)
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

if __name__=='__main__':main()
