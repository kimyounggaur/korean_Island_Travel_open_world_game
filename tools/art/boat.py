"""Procedural coastal launch for Incheon Island Voyage. Run with Python 3, NumPy and Pillow.
Right-handed, metres, waterline y=0, bow toward -Z. All shading maps are synthesized here.
"""
from collections import defaultdict
from pathlib import Path
from io import BytesIO
import math, json, struct, hashlib
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
TAU = math.tau
UP = np.array([0.,1.,0.])
ORIGIN = np.array([0.,3.18,.73])
IVORY, TEAL, BRASS, BLUE = 'f4efe4','2a6f7d','ae7c45','26435a'
LIGHT, OAK, DARK, STEEL = 'fdf6df','a97246','172d32','b3b5a7'
FIRE, RUBBER = 'ff6a3d','37343a'

def unit(v):
    return v / max(1e-7,np.linalg.norm(v))

def linear(c):
    if type(c) is str:
        a=np.asarray(list(bytes.fromhex(c)),dtype=float)/255.
        return np.where(a<.04045,a/12.92,((a+.055)/1.055)**2.4)
    return np.asarray(c)

def pig(c,f):
    return np.clip(linear(c)*f,0,1)

def maps(master):
    # Repeating enamel. Paint fades in broad washes, with a broken line of oxidation below each lip.
    n=768 if master else 320
    rng=np.random.default_rng(481)
    y,x=np.mgrid[:n,:n]/n
    def layer(sx,sy):
        tex=rng.random((sy,sx))
        im=Image.fromarray(np.tile(tex,(3,3)).astype('float32'))
        return np.asarray(im.resize((3*n,3*n),Image.Resampling.BICUBIC))[n:2*n,n:2*n]
    a,b,c,d=layer(9,10),layer(28,30),layer(66,43),layer(19,160)
    salt=rng.random((n,n))
    blot=(.29*a+.17*b+.25*c+.15*d+.14*salt)
    edge=(np.clip((.09-y)*11.,0,1)+np.clip((y-.91)*11.,0,1))
    stains=np.maximum(0,blot+.18*edge-.64)**1.28*3.
    for u,v,le in zip(rng.random(26),rng.choice([0,.06,.18,.55,.85],26),rng.uniform(.05,.72,26)):
        z=np.abs(x-u)
        drift=np.minimum(z,1-z)/(rng.uniform(.001,.013))
        stains+=np.exp(-drift**2-6.*np.maximum(0,y-v)/le)*np.clip(2.-np.maximum(0,v-y)*130,0,1)*(.21+.28*c)
    chips=np.clip((.32*c+.35*salt+.33*b+edge*.14+np.clip(stains*.58,0,.24)-.87)*8,0,1)
    enamel=np.array([.99,.982,.965])[None,None,:]-.067*(1-blot)[:,:,None]-.035*(1-salt)[:,:,None]
    enamel-=np.clip(stains,0,1)[:,:,None]*[.21,.39,.49]
    enamel-=chips[:,:,None]*[.45,.58,.63]
    # Grain for the deck. Direction follows the length of each board.
    grain=layer(118,6)*.55+layer(58,12)*.18+salt*.18+d*.09
    wood=np.stack([.75+.29*grain,.72+.32*grain,.67+.37*grain],axis=-1)
    relief=.005*(a*.7+b*.36+salt*.025-chips*.4)
    dy,dx=np.gradient(relief*n)
    v=np.stack([-dx,dy,np.full_like(dx,1.)],axis=-1)
    norm=v/np.linalg.norm(v,axis=-1)[:,:,None]*.5+.5
    orm=np.stack([np.ones_like(x),np.clip(.64+stains*.5+chips*.36+blot*.22,.2,1),np.ones_like(x)],axis=-1)
    for label,arr in [('Worn eggshell',enamel),('Cut oak',wood),('Hammered enamel',norm),('Salt roughness',orm)]:
        buf=BytesIO()
        im=Image.fromarray(np.uint8(np.clip(arr*255,0,255)))
        if label=='Hammered enamel':
            im=im.resize((n//2,n//2),Image.Resampling.LANCZOS)
            im.save(buf,format='PNG', optimize=True)
            yield label,'image/png',buf.getvalue()
        else:
            im.save(buf,format='JPEG',quality=93 if master else 85,subsampling=0)
            yield label,'image/jpeg',buf.getvalue()

# Every vertex is authored in local boat coordinates. Rigid group pivot offsets are applied only at export.
class Model:
    def __init__(self,lod):
        self.lod=lod
        self.master=(lod<0)
        self.fine=lod<1
        self.mid=lod==1
        self.far=lod==2
        self.parts=defaultdict(lambda: [[],[]])
        self.flag=False
        self.part='Launch'

    def res(self,m,n,f=4,e=3):
        return m if self.master else n if self.fine else f if self.mid else e

    def mesh(self,mat,vs,ns,tri,c,uv=None,fac=None):
        pos=np.asarray(vs,float).reshape(-1,3)
        norms=np.asarray(ns,float).reshape(-1,3)
        norms=norms/np.maximum(1.e-10,np.linalg.norm(norms,axis=1)[:,None])
        colors=np.broadcast_to(linear(c),(len(pos),3)).copy()
        if fac is not None: colors*=np.asarray(fac).reshape(-1,1)
        xy=np.zeros((len(pos),2)) if uv is None else np.asarray(uv).reshape(-1,2)
        verts,faces=self.parts[('Pennant' if self.flag else self.part,mat)]
        base=len(verts)
        verts.extend(np.concatenate([pos,norms,xy,colors],axis=-1))
        indices=np.asarray(tri,dtype=int).reshape(-1,3)
        a,b,c=pos[indices].transpose(1,0,2)
        flipped=np.sum(np.cross(b-a,c-a)*np.sum(norms[indices],axis=1),axis=1)<0
        indices[flipped]=indices[flipped,::-1]
        faces.extend(base+indices)

    def lathe(self,center,shape,color,mat='Enamel',segments=10,caps=True):
        x,y,z=center
        a=np.arange(segments)*TAU/segments
        rings=[np.stack([x+r*np.cos(a),np.full_like(a,y+h),z-r*np.sin(a)],axis=-1) for (h,r) in shape]
        self.loft(rings,color,mat,caps=caps)

    def loft(self,rings,c,mat='Enamel',caps=True,smooth=True,light=None,vt=None,repeat=2.7):
        # Rounded longitudinal sections, with optional separate top and bottom faces.
        rings=np.asarray(rings,dtype=float)
        count=len(rings[0])
        if light is None: light=np.ones(len(rings))
        if vt is None: vt=np.linspace(.98,.02,len(rings))
        for idx,(u,v) in enumerate(zip(rings[:-1],rings[1:])):
            delta=np.roll(u,-1,axis=0)-u
            tang=np.roll(v,-1,axis=0)-v
            n=np.cross(delta+tang,(v-u)+np.roll(v-u,-1,axis=0))
            n/=np.maximum(1.e-10,np.linalg.norm(n,axis=1)[:,None])
            cumulative=np.r_[0,np.cumsum(np.linalg.norm(delta,axis=-1))]/repeat
            if smooth:
                prev=np.roll(n,1,axis=0)
                n=np.where((np.sum(prev*n,axis=1)>.68)[:,None],n+prev,n)
                n/=np.maximum(1.e-10,np.linalg.norm(n,axis=1)[:,None])
                loop=np.arange(count+1)%count
                pts=np.stack([u[loop],v[loop]],axis=1)
                normals=np.stack([n[loop],n[loop]],axis=1)
                tex=[(s,h) for s in cumulative for h in (vt[idx],vt[idx+1])]
                ii=[(k,k+2,k+1,k+1,k+2,k+3) for k in range(0,count*2,2)]
                lum=[light[idx],light[idx+1]]*(count+1)
            else:
                pts=[];normals=[];tex=[];ii=[];lum=[]
                for i in range(count):
                    j=(i+1)%count
                    pts.extend([u[i],u[j],v[j],v[i]])
                    normals.extend([n[i]]*4)
                    tex.extend([(cumulative[i],vt[idx]),(cumulative[i+1],vt[idx]),(cumulative[i+1],vt[idx+1]),(cumulative[i],vt[idx+1])])
                    k=4*i;ii.append((k,k+1,k+2,k,k+2,k+3))
                    lum.extend([light[idx],light[idx],light[idx+1],light[idx+1]])
            self.mesh(mat,pts,normals,ii,c,tex,lum)
        if caps:
            for r,s,lum in [(rings[0],-1,light[0]),(rings[-1],1,light[-1])]:
                p=np.vstack([r.mean(axis=0),r])
                faces=[(0,i+1,(i+1)%count+1)[::s] for i in range(count)]
                self.mesh(mat,p,[UP*s]*len(p),faces,pig(c,lum),p[:,[0,2]]/1.25)

    def box(self,center,size,c,mat='Enamel',bev=0,corners=1):
        x,y,z=center; w,h,d=size
        def loop(height,shrink):
            return [(x+a,y+height,z+b) for a,b in rounded(w/2-shrink,d/2-shrink,max(0,bev-shrink*.4),corners)]
        if bev and self.fine:
            t=min(bev*.45,h*.32)
            rings=[loop(-h/2,t),loop(-h/2+t,0),loop(h/2-t,0),loop(h/2,t)]
            self.loft(rings,c,mat,True,False,[.72,.85,1.,1.])
        else:
            self.loft([loop(-h/2,0),loop(h/2,0)],c,mat,True,False,light=[.83,1.])

    def tube(self,path,r,c,mat='Metal',n=None,closed=False,caps=False,twist=0):
        if n is None:n=self.res(10,6,4,3)
        p=np.asarray(path,float)
        d=np.roll(p,-1,axis=0)-np.roll(p,1,axis=0)
        if not closed: d[0]=p[1]-p[0];d[-1]=p[-1]-p[-2]
        d/=np.linalg.norm(d,axis=-1)[:,None]
        vec=unit(np.cross(d[0],np.eye(3)[np.argmin(np.abs(d[0]))]))
        theta=np.arange(n)*TAU/n
        vs=[];ns=[];uv=[];tri=[];shade=[]
        for i,(point,t) in enumerate(zip(p,d)):
            vec=unit(vec-t*(t@vec))
            alt=np.cross(t,vec)
            a=theta+i*twist
            ns1=np.outer(np.cos(a),vec)+np.outer(np.sin(a),alt)
            rad=r if np.isscalar(r) else r[i]
            vs.extend(point+rad*ns1);ns.extend(ns1)
            uv.extend([(u/n,i/(len(p)-1)) for u in range(n)])
            shade.extend([1-.08*((j%2)==1 and twist!=0) for j in range(n)])
            if i<len(p)-1 or closed:
                for j in range(n):
                    u=i*n+j;v=i*n+(j+1)%n;c1=(i+1)%len(p)*n+j;c2=(i+1)%len(p)*n+(j+1)%n
                    tri.extend([(u,v,c1),(v,c2,c1)])
        self.mesh(mat,vs,ns,tri,c,uv,shade)
        if caps and not closed:
            for i,sg in [(0,-1),(-1,1)]:
                cap=vs[0:n] if i==0 else vs[-n:]
                self.mesh(mat,cap,[sg*d[i]]*n,[(0,j,j+1)[::sg] for j in range(1,n-1)],c)

    def ring(self,center,u,v,rad,thick,c,mat='Rubber',steps=22,edges=6,start=0,stop=TAU):
        closed=(start==0 and stop==TAU)
        a=np.linspace(start,stop,steps,endpoint=not closed)
        self.tube(np.array(center)+rad*(np.outer(np.cos(a),u)+np.outer(np.sin(a),v)),thick,c,mat,edges,closed)

def rounded(w,d,r,n=1):
    if r<=1.e-7:return [(w,d),(w,-d),(-w,-d),(-w,d)]
    r=min(r,w*.9,d*.9)
    out=[]
    for i,(x,z) in enumerate([(1,1),(1,-1),(-1,-1),(-1,1)]):
        for a in np.linspace(i*math.pi/2,(i+1)*math.pi/2,n+1):
            out.append((x*(w-r)+r*math.sin(a),z*(d-r)+r*math.cos(a)))
    return out

def hull(m):
    # The bow progressively flares above the waterline and rakes back under the keel.
    ws=np.array([[-3.10,.025],[-2.91,.305],[-2.56,.66],[-2.07,.927],[-1.4,1.077],[-.76,1.13],[.32,1.15],[1.18,1.138],[2.47,1.09],[2.92,1.055],[3.06,.995],[3.10,.88]])
    def half(z):return np.interp(z,ws[:,0],ws[:,1])
    def shear(z):return .76+.32*max(0,(-z+.43)/3.53)**2+.025*max(.0,z/3.1)**2
    zs=ws[:,0] if not m.far else ws[[0,2,4,6,9,11],0]
    if m.fine:zs=np.sort(np.r_[zs,(zs[1:]+zs[:-1])/2])
    pl=[(half(z),z) for z in reversed(zs)]+[(-half(z),z) for z in zs]
    def row(y,xscale=1,zscale=1,curv=0,rake=0):
        return [(x*xscale,y+(shear(z)-.76)*curv,z*zscale+rake*max(-z/3.1,0)**3) for x,z in pl]
    q=[row(-.68,.105,.82,rake=.5),row(-.47,.69,.945,rake=.29),row(-.21,.85,.974,rake=.18),row(.135,.935,.988,.06,.09)]
    if not m.far:m.loft(q,BLUE,'Enamel',False,True,[.42,.67,.77,.94])
    else:m.loft([q[1],q[-1]],BLUE,'Enamel',False)
    hi=row(.71,1,1,1)
    m.loft([q[-1],hi],IVORY,'Paint',False,True,[.84,.99],vt=[.91,.03])
    if m.far:
        m.loft([hi,row(.79,1.01,1,1)],'f7dbaf','Enamel')
        return
    outer=row(.80,1.015,1.004,1)
    inner=row(.80,.945,.975,1)
    m.loft([hi,row(.73,1.014,1.004,1),outer,inner],LIGHT,'Enamel',False,True,[.51,.82,1.,1.])
    m.loft([inner,row(.50,.906,.934,.17)],'c5a274','Enamel',False,True,[.89,.72])
    if m.fine:
        m.loft([row(.144,.937,.989,.06,.089),row(.178,.944,.991,.08,.081)],'bc8e51','Metal',False)
        m.loft([row(.68,1.002,1.001,1),row(.711,1.006,1.002,1)],'8a6949','Metal',False)
        m.loft([row(-.71,.095,.81,rake=.52),q[0]],'212f33','Rubber')
    deck=row(.523,.95,.954,.09)
    m.loft([row(.48,.94,.953,.09),deck],'9e6e48','Timber',True,True,[.7,.95])
    if m.fine:
        for k in range(-6,7):
            x=k*.151
            z0=np.interp((abs(x)+.078)/.94,ws[:7,1],ws[:7,0])*.947
            z1=2.916
            for a,b in zip([z0,-.79,1.53],[-.79,1.53,z1]):
                if a>=b or (abs(x)<.72 and a==-.79):continue
                m.box((x,.559,(a+b)/2),(.149,.042,b-a-.011),pig('c39866',.89+.14*abs(math.sin(2*x+a))),'Timber')
    if m.mid:
        m.box((0,.56,1.92),(1.925,.05,1.86),'bc8854','Timber')
    # A continuous bow rail and an opening on either side of the wheelhouse.
    for side in (-1,1):
        m.part=('BowRailL' if side<0 else 'BowRailR') if m.fine else 'Launch'
        way=[(side*half(z)*.974,shear(z)+.299,z) for z in [-2.98,-2.60,-2.1,-1.4,-.8,-.5]]
        m.tube(way,.026,'e1d6b9')
        for i in ([0,2,4,5] if m.fine else [0,5]):
            x,y,z=way[i]
            m.tube([(x,y-.31,z),(x,y,z)],.023,STEEL)
        m.part='SternRail'
        m.tube([(side*1.02,.78,1.60),(side*1.02,1.32,1.64),(side*1.02,1.398,1.73),(side*.995,1.398,2.83),(side*.940,1.398,2.98),(side*.77,1.398,3.035),(0.,1.398,3.035)],.024,'efe3cb')
        for x,z in [(.943,2.98),(.43,3.035)]+([(.999,2.24)] if m.fine else []):
            m.tube([(x*side,.78,z),(x*side,1.4,z)],.024,'e6dac1')
            if m.fine:m.lathe([x*side,.81,z],[(0,.047),(.043,.036)],BRASS,'Metal',m.res(14,6),False)
    m.part='BowRail' if m.fine else 'Launch'
    m.tube([(-half(-2.98)*.974,shear(-2.98)+.299,-2.98),(0.,1.402,-3.044),(half(-2.98)*.974,shear(-2.98)+.299,-2.98)],.026,'e1d6b9')
    m.part='Launch'
    if m.fine:
        m.box((0,.61,-1.68),(.82,.084,.65),'c99769','Timber',.045)
        m.box((0,.659,-1.68),(.75,.023,.59),'ebdbb9','Enamel')
        for z in (-1.89,-1.47):
            m.box((.34,.675,z),(.116,.023,.054),BRASS,'Metal')
        m.box((0,.625,-2.35),(.412,.114,.275),STEEL,'Metal',.025)
        m.lathe((0,.66,-2.35),[(0,.124),(.052,.12),(.205,.078),(.24,.15),(.285,.15)],'938677','Metal',m.res(20,8))
        for side in (-1,1):
            x=side*.835
            m.box((x,.839,.69),(.254,.53,.79),'ddd1b3','Paint',.026)
            m.box((x,1.095,.69),(.28,.071,.824),IVORY,'Enamel',.021)
            m.box((x+side*.132,1.025,.69),(.032,.112,.103),BRASS,'Metal')
        for z in (-2.53,-1.92,-1.17,-.38,.45,1.2,1.94,2.7):
            for side in (-1,1):
                x=half(z)*side
                m.tube([(x*.994,shear(z)-.002,z),(x*1.02,shear(z)-.002,z+.005*side)],.015,'998164','Metal',m.res(8,4),caps=True)

def cabin(m):
    # Upright stern, canted side glass and raked windshield.
    def hull_rect(y,dx,front,rear,r=.076):
        return [(x,y,z+(rear+front)/2) for x,z in rounded(dx,(rear-front)/2,r,m.res(4,2,1,1))]
    dims=[(.52,.748,-1.05,1.43),(1.26,.745,-1.01,1.43),(2.10,.68,-.822,1.40)]
    shell=[hull_rect(*d,r=0 if m.far else .076) for d in dims]
    if m.far:
        m.part='Survey'
        m.loft(shell[:2],TEAL,'Enamel',False,False)
        m.loft(shell[1:],'203f4a','Glass',False,False)
        m.box((0,2.148,.284),(1.63,.154,2.64),IVORY)
        m.box((0,2.816,.73),(.073,1.245,.073),BRASS)
        m.part='Launch'
        return
    m.loft(shell[:2],TEAL,'Paint',False,True,[.63,.93],[.98,.47],1.9)
    m.part='CabinTop'
    m.loft(shell[1:],TEAL,'Paint',False,True,[.93,.81],[.47,.015],1.9)
    if m.fine:
        m.part='Launch'
        m.loft([hull_rect(1.234,.75,-1.025,1.435),hull_rect(1.255,.751,-1.024,1.436)],'82aea2','Enamel',False)
        m.loft([hull_rect(.58,.76,-1.058,1.44),hull_rect(.642,.759,-1.055,1.445)],'2c5256','Rubber',False)
        m.part='CabinTop'
        m.loft([hull_rect(2.037,.71,-.849,1.418),hull_rect(2.113,.707,-.834,1.418)],'325255','Rubber',False)
    # A multi-layer gasket and tinted laminated panes. Top edge reflects the sky.
    def panel(side,mid,w,bottom=1.319,height=.682):
        def loc(a,b,dist):
            t=(b-1.26)/.84
            return {'rear':(a,b,1.43-.03*t+dist),'front':(-a,b,-1.01+.188*t-dist),
                'port':(-(.745-.065*t)-dist,b,a),'starboard':(.745-.065*t+dist,b,-a)}[side]
        nx={'rear':(0,.036,.999),'front':(0,.218,-.976),'port':(-.997,.077,0),'starboard':(.997,.077,0)}[side]
        def ring(s,offset):
            return [loc(a+mid,b+bottom+height/2,offset) for a,b in rounded(w/2-s,height/2-s,(.069-s*.6) if m.fine else 0,m.res(5,3,1))]
        a,b,d,e=ring(0,.01),ring(.018,.033),ring(.043,.026),ring(.049,.022)
        if m.fine:
            for outer,inner,col,mat in [(a,b,'647476','Metal'),(b,d,'142e33','Rubber'),(d,e,'628489','Metal')]:
                pts=outer+inner;ct=len(outer)
                faces=[]
                for j in range(ct):
                    jj=(j+1)%ct
                    faces.extend([(j,ct+j,jj),(ct+j,jj+ct,jj)])
                m.mesh(mat,pts,[nx]*len(pts),faces,col)
        else:
            e=ring(.024,.018)
        cp=loc(mid,bottom+.44*height,.021)
        pts=[cp]+e
        faces=[(0,(k+1)%len(e)+1,k+1) for k in range(len(e))]
        m.mesh('Glass',pts,[nx]*len(pts),faces,'406686',fac=[.14+1.33*((pp[1]-bottom)/height) for pp in pts])
        if m.fine and w>.36:
            for j,shift in enumerate([0,.073]):
                u=mid-w*.20+shift
                s=.04 if j==0 else .012
                co=[(u,bottom+height*.18),(u+.15,bottom+height*.85),(u+.15+s,bottom+height*.85),(u+s,bottom+height*.18)]
                m.mesh('Glass',[loc(p,q,.025) for p,q in co],[nx]*4,[(0,1,2),(0,2,3)],'527984',fac=[.44,.91,.91,.44])
    m.part='CabinTop'
    panel('rear',-.457,.248)
    panel('rear',.172,.88)
    m.part='Windshield' if m.fine else 'CabinTop'
    panel('front',-.303,.583)
    panel('front',.303,.583)
    m.part='CabinTop'
    for edge,sign in [('port',1),('starboard',-1)]:
        for u,w in [(-.438,.68),(.275,.663),(.975,.642)]:panel(edge,sign*u,w)
    if m.fine:
        # Door trim and rain gutters
        m.part='Launch'
        for x in (-.288,.615):
            m.tube([(x,.63,1.444),(x,1.258,1.443)],.013,'203d43','Rubber',m.res(9,5))
            m.part='CabinTop'
            m.tube([(x,1.258,1.443),(x,2.052,1.415)],.013,'203d43','Rubber',m.res(9,5))
            m.part='Launch'
        m.box((.171,.952,1.441),(.738,.463,.017),'2e676e','Paint',.007)
        m.box((.171,.958,1.453),(.69,.41,.01),'35777a','Paint')
        m.tube([(-.201,1.03,1.45),(-.201,1.03,1.52),(-.201,1.206,1.52),(-.201,1.206,1.45)],.018,'e1c8a3','Metal',m.res(10,6))
        for side in (-1,1):
            for y in (.715,1.172):
                m.box((side*.757,y,-.073),(.027,.052,.083),'d2b275','Metal')
            m.tube([(side*.75,.638,-.08),(side*.75,1.25,-.08)],.009,'264f55')
            m.tube([(side*.75,.638,.626),(side*.75,1.25,.626)],.009,'264f55')
            m.tube([(side*.758,1.18,.459),(side*.81,1.18,.459),(side*.81,1.18,.57),(side*.758,1.18,.57)],.016,LIGHT)
            m.part='Windshield'
            m.tube([(side*.085,1.35,-1.025),(side*.375,1.84,-.916)],.013,'1d282b','Rubber')
            m.tube([(side*.24,1.62,-.973),(side*.445,1.95,-.89)],.017,'26363e','Rubber')
            m.part='Launch'
    # Terraced roof with a small overhang and dark shadow beneath.
    m.part='Roof' if m.fine else 'CabinTop'
    if m.fine:
        m.loft([hull_rect(2.075,.788,-.99,1.55),hull_rect(2.11,.83,-1.072,1.596)],'896d4e','Enamel',False)
    m.loft([hull_rect(2.102,.832,-1.075,1.595),hull_rect(2.2,.83,-1.075,1.595),hull_rect(2.228,.781,-1.026,1.547)],
        LIGHT,'Paint',True,True,[.79,.98,1.])
    if m.fine:
        for side in (-1,1):
            m.tube([(side*.731,2.24,-.72),(side*.731,2.298,-.71),(side*.731,2.298,.13),(side*.731,2.24,.135)],.016,IVORY,'Metal')
            m.box((side*.734,2.265,-.274),(.099,.089,.236),'af916a','Metal',.018)
            m.box((side*.735,2.309,-.275),(.078,.059,.162),'c43f23' if side<0 else '59b581','Glass',.021)
        m.box((0,2.25,-.363),(.614,.048,.393),'bdac90','Metal',.035)
        m.box((0,2.281,-.363),(.567,.047,.349),IVORY,'Enamel',.032)
        m.lathe((.403,2.206,.201),[(.02,.135),(.08,.13),(.082,.094),(.206,.097),(.226,.18),(.274,.184),(.313,.132),(.318,.055)],
            'ddd1b7','Metal',m.res(24,12))

def rig(m):
    m.part='Survey' if m.far else 'Mast'
    n=m.res(24,10,6,4)
    if not m.far:
        m.lathe((0,2.20,.73),[(0,.112),(.13,.095),(.166,.054),(.19,.044),(1.202,.032)],'e4d9be','Metal',n)
        if m.fine:
            m.lathe((0,3.388,.73),[(0,.048),(.041,.048),(.068,.034),(.083,.008)],'f1ce90','Metal',n)
            for v in (3.,3.359):
                m.lathe((0,v,.73),[(0,.045),(.038,.045)],'715c3b','Metal',n,False)
            m.part='MastRigging'
            m.tube([(0,3.037,.71),(-.014,2.698,.35),(-.025,2.28,-.195)],.009,'9c7e4a','Rope',5)
            m.tube([(0,2.977,.739),(-.162,2.594,1.068),(-.307,2.292,1.395)],.009,'99855c','Rope',5)
            m.part='Roof'
            for x in (-.405,.405):
                m.lathe((x,2.232,1.30),[(0,.046),(.075,.043),(.081,.077),(.104,.077)],BRASS,'Metal',m.res(14,7))
    # Pivot remains at centre of the luff for the wind animation in the renderer.
    m.flag=True
    k=m.res(16,9,4,2)
    def point(u,f):
        dz=.013+u*.254
        return ORIGIN+np.array([.704*u+.027*math.sin(8.8*u+f*.77)*u+.044, f*.188*(1-u)-.023*u+.023*math.sin(6*u)*u,dz])
    for a,b,col in [(0.,1.,FIRE),(-1.,0.,'ed5115')]:
        pts=[];tri=[];ns=[];shade=[]
        for j in range(k):
            u=j/k
            p=point(u,a);q=point(u,b);r=point((j+1)/k,a);s=point((j+1)/k,b)
            nn=unit(np.cross(r-p,q-p))
            pts.extend([p,r,q,s]);ns.extend([nn]*4)
            amp=.93+.07*math.sin(j*7/k)
            shade.extend([amp,amp,amp,amp])
            base=4*j
            tri.append((base,base+1,base+2))
            if j!=k-1:tri.append((base+1,base+3,base+2))
        m.mesh('Canvas',pts,ns,tri,col,fac=shade)
    if m.fine:m.tube([point(0,-1),point(0,1)],.014,'ffb457','Canvas',m.res(9,5))
    m.flag=False
    m.part='Launch'

def outfit(m):
    if m.far:return
    # Stern life ring with four wrapped reflectors, rope and straps.
    m.part='SternRail'
    c=np.array([-.423,1.101,3.079])
    x=np.array([1.,0.,0.])
    z=np.array([0.,0.,1.])
    m.ring(c,x,UP,.27,.075,FIRE,'Enamel',m.res(60,34,14),m.res(16,10,5))
    if m.fine:
        m.ring(c-z*.031,x,UP,.368,.012,'f4dfaf','Rope',m.res(48,24),m.res(8,4))
        for i in range(4):
            t=i*math.pi*.5+.155
            m.ring(c,x,UP,.27,.083,LIGHT,'Enamel',m.res(8,5),m.res(16,10),t-.126,t+.126)
            m.tube([c+np.array([math.cos(t)*r,math.sin(t)*r,0]) for r in (.337,.373)],.014,BRASS,'Rope',m.res(8,5))
        for t in (-.58,-.265):
            m.tube([(t,1.39,3.005),(t,1.411,3.028),(t,1.36,3.087),(t,1.295,3.086)],.018,'896442','Rope',m.res(7,4))
    m.part='Launch'
    # Heaped mooring line. Deliberately uneven and run through a visible loose end.
    loops=4.3
    pts=[]
    for a in np.linspace(0,TAU*loops,m.res(295,132,36)):
        r=.334+.021*math.sin(a*.915)+.018*math.sin(a*1.5)
        pts.append([.432+math.cos(a)*r,.623+a*.0141+.007*math.sin(3*a),2.47+math.sin(a)*r*1.08])
    if m.fine:
        pts.extend([[.206,1.011,2.765],[.101,.959,2.715],[.018,.863,2.551],[.019,.64,2.277],[.032,.626,2.072],[.131,.625,1.843],[.314,.625,1.822]])
    m.tube(pts,.046,'edc589','Rope',m.res(12,7,4),caps=True,twist=.334)
    if m.fine:
        for angle in [0,TAU/3,2*TAU/3]:
            phase=np.arange(len(pts))*m.res(.715,1.16)+angle
            vec=np.gradient(pts,axis=0)
            side=np.cross(vec,UP); side/=np.linalg.norm(side,axis=1)[:,None]
            wrap=pts+.041*(np.cos(phase)[:,None]*side+np.sin(phase)[:,None]*UP)
            m.tube(wrap,.008,'b58854','Rope',m.res(5,3))
    for sign in (-1,1):
        m.part=('FenderL' if sign<0 else 'FenderR') if m.fine else 'Launch'
        for idx,(cx,cz) in enumerate([(1.102,2.206),(1.167,.486),(1.087,-1.419)]):
            if m.mid and idx==1:continue
            pos=np.array([(cx+.059)*sign,.473,cz])
            # Depth across the tread matters especially when seen from astern.
            u=z;v=UP
            m.ring(pos,u,v,.197,.073,'3d3b3b','Rubber',m.res(36,20,9),m.res(12,8,4))
            if m.fine:
                m.ring(pos+sign*x*.065,u,v,.199,.014,'514c49','Rubber',m.res(36,20),m.res(8,5))
                path=[pos+[0,.18,-.083],pos+[.014*sign,.274,-.055],pos+[-.042*sign,.376,-.012],pos+[-.151*sign,.39,.011],pos+[-.16*sign,.352,.038],pos+[-.026*sign,.279,.041],pos+[0,.183,.086]]
                m.tube(path,.022,'e4bd84','Rope',m.res(8,5))
            else:m.tube([pos+[0,.18,0],pos+[-.121*sign,.387,0]],.027,'e4bd84','Rope',4)
    m.part='Launch'
    if m.fine:
        # Compact two-horn cleats and a lidded tackle chest.
        for s in (-1,1):
            for zz in (-1.44,2.194):
                xx=s*1.066
                r=.85 if zz<0 else .822
                m.lathe((xx,r,zz),[(-.043,.05),(.037,.042)],STEEL,'Metal',m.res(12,6))
                m.tube([(xx,r+.042,zz-.109),(xx,r+.042,zz+.109)],.03,'c6b092','Metal',m.res(10,6),caps=True)
        m.box((-.619,.734,1.914),(.551,.307,.366),'a47143','Timber',.023)
        m.box((-.619,.907,1.914),(.58,.064,.395),'cb9252','Timber',.023)
        m.box((-.616,.872,2.12),(.094,.091,.029),'ddbe82','Metal')
        m.box((-.616,.857,2.14),(.038,.039,.018),'583b25','Metal')
        m.part='Roof'
        for z1 in [.354,.676,.998]:
            m.box((.18,2.234,z1),(.021,.014,.249),'f2dfbd','Metal',.005)
        m.part='Launch'
        for x0 in (-.821,-.417):
            m.box((x0,.754,1.933),(.034,.329,.382),'865736','Metal')

def hydrofoil(m):
    # A shared hull carries real articulated, non-colliding equipment. Local deployed
    # geometry is authored relative to the stow pivot; the animation extends it.
    if m.far:
        m.part='Hydrofoil'
        m.box((0,1.04,.25),(1.49,1.01,2.35),TEAL)
        m.box((0,1.54,.23),(1.30,.20,2.00),'203f4a','Glass')
        m.box((0,-.68,-.32),(2.65,.105,.45),STEEL)
        # Twin supporting struts and a longer silhouette; use one simple foil bridge.
        m.box((0,-.39,-.32),(1.23,.61,.16),DARK)
        m.loft([[(.27,.53,-3.02),(.26,.05,-3.09),(-.26,.05,-3.09),(-.27,.53,-3.02)],
                [(.025,.49,-3.65),(.025,.12,-3.60),(-.025,.12,-3.60),(-.025,.49,-3.65)]],IVORY,'Paint')
        m.part='Launch'
        return
    if m.fine:
        # Fenders slide into trays; six covers fold down along the original tire positions.
        for side in (-1,1):
            m.part='FenderCover'
            for cx,cz in [(1.102,2.206),(1.167,.486),(1.087,-1.419)]:
                m.box((side*(cx+.035),.69,cz),(.105,.39,.47),IVORY,'Enamel',.028)
            m.part='SidePanelL' if side<0 else 'SidePanelR'
            # Long chines just outside the hull, with triangular ends and a reinforced lip.
            def profile(z,x,w,y):
                return np.array([(side*x,y,z),(side*(x+w),y-.05,z),
                                 (side*(x+w*.70),y-.16,z),(side*(x-.01),y-.13,z)])
            m.loft([profile(-1.55,.97,.05,.58),profile(-.96,1.07,.15,.66),
                    profile(.88,1.09,.15,.64),profile(1.34,1.05,.04,.60)],
                    TEAL,'Enamel',light=[.80,1,1,.77])
            m.part='Transom'
            m.box((0,.54,2.96),(1.72,.56,.095),TEAL,'Enamel')
    # Two struts carry a swept, tapered main foil. Stowed origin y=.23; the deployed
    # origin is .75 m lower. The wing cross section is 3D, not a flat plane.
    m.part='Foil'
    for x in (-.63,.63):
        m.loft([[(x-.07,.42,-.46),(x+.07,.42,-.46),(x+.07,.42,-.18),(x-.07,.42,-.18)],
                [(x-.055,-.02,-.36),(x+.055,-.02,-.36),(x+.055,-.02,-.04),(x-.055,-.02,-.04)]],
               DARK,'Metal',smooth=False)
    def wing(x,z,edge,chord):
        y=-.16+.075*abs(x)/1.52
        return [(x,y,z),(x,y+edge,z+chord*.32),(x,y+.012,z+chord),
                (x,y-edge*.57,z+chord*.48)]
    m.loft([wing(-1.52,-.33,.022,.22),wing(-.95,-.44,.055,.55),
            wing(0,-.49,.080,.72),wing(.95,-.44,.055,.55),wing(1.52,-.33,.022,.22)],
           '596c72','Metal',light=[.78,.95,1,.95,.78])
    if m.fine:
        # Small mechanical mounts and hydraulics concentrated at the hull openings.
        for x in (-.63,.63):
            m.box((x,.37,-.30),(.24,.10,.35),STEEL,'Metal')
            m.tube([(x,.40,-.12),(x,.19,-.17),(x,-.02,-.09)],.036,BRASS,'Metal',n=m.res(8,6),caps=True)
    m.part='Thruster'
    n=m.res(16,10,6)
    for x in (-.53,.53):
        rings=[]
        for z,r in [(2.49,.105),(2.64,.163),(2.86,.172),(3.03,.144),(3.08,.12)]:
            rings.append([(x+r*math.cos(a),-.04+r*math.sin(a),z) for a in np.arange(n)*TAU/n])
        m.loft(rings,'5d7c82','Metal',False)
        m.loft([rings[-1],[(x+.092*math.cos(a),-.04+.092*math.sin(a),3.04) for a in np.arange(n)*TAU/n]],DARK,'Metal')
        if m.fine:
            m.tube([(x,.115,2.57),(x,.215,2.46)],.043,BRASS,'Metal',n=6,caps=True)
    # The aft foil plate unfolds on the hinged stern rail. Existing ring, straps and
    # railing move together so no gear is left suspended in the air.
    m.part='SternRailWing'
    m.loft([[(-.81,.84,2.84),(-.78,.78,2.84),(.78,.78,2.84),(.81,.84,2.84)],
            [(-1.16,.84,3.21),(-1.13,.78,3.21),(1.13,.78,3.21),(1.16,.84,3.21)]],TEAL,'Enamel')
    m.part='BowTip'
    # The nested bow extension continues the existing stem's rake and ivory/teal palette.
    def stem(z,half,top,bottom):
        return [(half,top,z),(half*.73,bottom+.13,z),(0,bottom,z),
                (-half*.73,bottom+.13,z),(-half,top,z)]
    m.loft([stem(-2.20,.40,.92,.10),stem(-2.54,.28,.99,.19),
            stem(-2.83,.12,1.02,.33),stem(-3.11,.012,1.04,.50)],
           IVORY,'Paint',light=[.83,.96,.99,1.0])
    if m.fine:
        m.box((0,.36,-2.64),(.22,.12,.49),STEEL,'Metal')
    m.part='Launch'

def make(lod):
    model=Model(lod)
    hull(model);cabin(model);rig(model);outfit(model);hydrofoil(model)
    print('LOD',lod,[(k,len(v[0]),len(v[1])) for k,v in model.parts.items()])
    print('Triangles',sum(len(x[1]) for x in model.parts.values()))
    return model

# Pivot positions refer to the untransformed boat, not to parents. Export computes
# local parent-relative pivots; vertices are offset only once. Rigid animation needs
# no skin, so the web model keeps the same texture/vertex format.
PIVOT={
    'Launch':(0,0,0),'Survey':(0,0,0),'Hydrofoil':(0,0,0),
    'BowRail':(0,1.00,-2.98),'BowRailL':(-.98,.80,-.5),'BowRailR':(.98,.80,-.5),
    'Fender':(0,0,0),'FenderL':(-1.23,.473,.486),'FenderR':(1.23,.473,.486),
    'FenderCover':(0,.69,0),'CabinTop':(0,1.26,.28),'Windshield':(0,1.319,-1.01),
    'Roof':(0,2.102,.284),'Mast':(0,2.20,.73),'MastRigging':(0,2.20,.73),'Pennant':ORIGIN,
    'SidePanelL':(-1.07,.66,0),'SidePanelR':(1.07,.66,0),
    'Foil':(0,.23,-.32),'Transom':(0,.27,2.96),'Thruster':(0,-.04,2.73),
    'SternRail':(0,.80,1.65),'SternRailWing':(0,.80,3.04),
    'BowTip':(0,.52,-2.80),
}

def quat(axis,angle):
    axis=unit(np.array(axis,dtype=float))
    rad=math.radians(angle)/2
    return np.r_[axis*math.sin(rad),math.cos(rad)]

def export(master):
    target=(ROOT / ('art/masters' if master else 'public/models')) / 'coastal_boat.glb'
    target.parent.mkdir(parents=True,exist_ok=True)
    doc=dict(asset={'version':'2.0','generator':'Island Voyage • boat.py'},scene=0,
             scenes=[dict(name='Coastal Launch',nodes=[])],nodes=[],meshes=[],materials=[],accessors=[],
             bufferViews=[],images=[],textures=[],samplers=[dict(wrapS=10497,wrapT=10497)],
             animations=[dict(name='Transform',channels=[],samplers=[])])
    buf=bytearray()
    def put(raw,target=None):
        buf.extend(bytes((-len(buf))%4))
        data=dict(buffer=0,byteOffset=len(buf),byteLength=len(raw))
        if target is not None:data['target']=target
        doc['bufferViews'].append(data)
        buf.extend(raw)
        return len(doc['bufferViews'])-1
    def acc(data,kind='VEC3',dt='<f4',bounds=False,norm=False,animation=False):
        data=np.ascontiguousarray(data,dtype=dt)
        if not np.all(np.isfinite(data)):raise ValueError('Invalid mesh')
        code={'<f4':5126,'<u2':5123,'u1':5121}[dt]
        stream=dict(componentType=code,type=kind,count=len(data),bufferView=put(data.tobytes(),None if animation else 34963 if kind=='SCALAR' else 34962))
        if bounds:stream.update(min=np.atleast_1d(data.min(axis=0)).tolist(),max=np.atleast_1d(data.max(axis=0)).tolist())
        if norm:stream['normalized']=True
        doc['accessors'].append(stream)
        return len(doc['accessors'])-1
    for j,(name,mt,data) in enumerate(maps(master)):
        doc['images'].append(dict(name=name,mimeType=mt,bufferView=put(data)))
        doc['textures'].append(dict(sampler=0,source=j))
    matID={}
    for name,metal,rough in [('Enamel',.1,.56),('Paint',.08,.82),('Metal',.51,.41),('Glass',.22,.23),
                             ('Timber',0,.87),('Rubber',0,.79),('Rope',0,.95),('Canvas',0,.86)]:
        pbr=dict(roughnessFactor=rough,metallicFactor=metal)
        v=dict(name=name,pbrMetallicRoughness=pbr,doubleSided=name in ('Glass','Canvas'))
        if name=='Paint':
            pbr['baseColorTexture']={'index':0}
            pbr['metallicRoughnessTexture']={'index':3}
            v['normalTexture']={'index':2,'scale':.41}
        if name=='Timber':pbr['baseColorTexture']={'index':1}
        if name=='Glass':v['emissiveFactor']=[.009,.018,.023]
        matID[name]=len(doc['materials'])
        doc['materials'].append(v)
    animation=doc['animations'][0]
    times={}
    counts=[]
    def channel(node,path,keys,interp='LINEAR'):
        # Explicit 0 and 2.6 keys make pauses and reverse seeking unambiguous.
        keys=list(keys)
        if keys[0][0]>0:keys.insert(0,(0.,keys[0][1]))
        if keys[-1][0]<2.6:keys.append((2.6,keys[-1][1]))
        tt=tuple(k[0] for k in keys)
        if tt not in times:times[tt]=acc(tt,'SCALAR',bounds=True,animation=True)
        sampler=dict(input=times[tt],output=acc([k[1] for k in keys],
                     'VEC4' if path=='rotation' else 'VEC3',animation=True),interpolation=interp)
        animation['channels'].append(dict(sampler=len(animation['samplers']),target=dict(node=node,path=path)))
        animation['samplers'].append(sampler)
    for lod in ([-1] if master else [0,1,2]):
        m=make(lod)
        counts.append(sum(len(x[1]) for x in m.parts.values()))
        group={'name':'Master' if master else 'LOD'+str(lod),'children':[]}
        doc['scenes'][0]['nodes'].append(len(doc['nodes']))
        doc['nodes'].append(group)
        suf=str(max(lod,0))
        parent={'Pennant':'Survey' if m.far else 'Mast'}
        if m.fine:
            parent.update(FenderL='Fender',FenderR='Fender',
                          Roof='CabinTop',Windshield='CabinTop',Mast='Roof',MastRigging='Mast')
        if m.mid:
            parent['Mast']='CabinTop'
        # The rear wing opens on a fixed stern mount with the railing.
        nodes={}
        def ensure(part):
            if part in nodes:return nodes[part]
            par=parent.get(part)
            target=doc['nodes'][ensure(par)]['children'] if par else group['children']
            pivot=np.array(PIVOT[part],float)-np.array(PIVOT[par] if par else (0,0,0),float)
            node=dict(name=part+suf,children=[])
            if np.any(pivot!=0):node['translation']=pivot.tolist()
            idx=len(doc['nodes']);doc['nodes'].append(node);target.append(idx);nodes[part]=idx
            return idx
        bypart=defaultdict(list)
        for (part,mat),(vertices,faces) in m.parts.items():
            if not len(faces):continue
            node=ensure(part)
            v=np.array(vertices)
            f=np.array(faces).reshape(-1)
            v[:,:3]-=PIVOT[part]
            rgb=np.column_stack([np.uint8(np.clip(v[:,8:]*255+.5,0,255)),np.full(len(v),255)])
            attrs=dict(POSITION=acc(v[:,:3],bounds=True),NORMAL=acc(v[:,3:6]),COLOR_0=acc(rgb,'VEC4','u1',norm=True))
            if mat in ('Paint','Timber'):attrs['TEXCOORD_0']=acc(v[:,6:8],'VEC2')
            prim=dict(attributes=attrs,indices=acc(f,'SCALAR','<u2'),material=matID[mat])
            bypart[part].append(prim)
        for part,primitives in bypart.items():
            doc['nodes'][nodes[part]]['mesh']=len(doc['meshes'])
            doc['meshes'].append(dict(name=part+suf+'Shape',primitives=primitives))
        # Helpers set the GLB's default pose to exploration (also without a mixer).
        # DEPLOY transforms refer to the local pivots, so all LODs agree at seek.
        def move(part,t0,t1,delta):
            n=nodes[part]
            base=np.array(doc['nodes'][n].get('translation',[0,0,0]),float)
            channel(n,'translation',[(t0,base),(t1,base+np.array(delta))])
        def rotate(part,t0,t1,axis,angle):
            channel(nodes[part],'rotation',[(t0,[0,0,0,1]),(t1,quat(axis,angle))])
        def scale(part,t0,t1,start,end):
            n=nodes[part]
            doc['nodes'][n]['scale']=list(start)
            channel(n,'scale',[(t0,start),(t1,end)])
        if m.far:
            cut=float(np.nextafter(np.float32(.69*2.6),np.float32(-np.inf)))
            for part,a,b in [('Survey',[1,1,1],[0,0,0]),('Hydrofoil',[0,0,0],[1,1,1])]:
                n=nodes[part];doc['nodes'][n]['scale']=a
                channel(n,'scale',[(0,a),(cut,b),(2.6,b)],'STEP')
            continue
        move('CabinTop',.45,1.1,[0,-.5,0])
        # A slight width reduction during lowering leaves a clearance at the casing.
        scale('CabinTop',.45,1.1,[1,1,1],[.966,1,1])
        rotate('Mast',.4,1.0,[1,0,0],84.)
        if m.fine:
            scale('MastRigging',.4,.86,[1,1,1],[0,0,0])
            rotate('BowRail',0,.5,[1,0,0],80.)
            # Side rails use angled hinges following the bow's taper, rather than a
            # single transverse hinge that would make the long railing sweep through the hull.
            for part,sign in [('BowRailL',-1),('BowRailR',1)]:
                # Independently hinged side rails and the transverse bow connector.
                rotate(part,0,.5,[sign*.30,-.09,1],sign*80)
            for part,sign in [('FenderL',-1),('FenderR',1)]:
                move(part,.1,.55,[-sign*.15,0,0])
                n=nodes[part]
                channel(n,'scale',[(0,[1,1,1]),(.52,[1,1,1]),(.55,[0,0,1])])
            # Covers are hidden in the deck until they slide down over the tire wells.
            scale('FenderCover',.1,.55,[0,0,1],[1,1,1])
            move('FenderCover',.1,.55,[0,-.22,0])
            rotate('Windshield',.5,1.1,[1,0,0],14.)
            move('Roof',.55,1.1,[0,0,.35])
            for part,sign in [('SidePanelL',-1),('SidePanelR',1)]:
                scale(part,1.,1.5,[0,0,1],[1,1,1])
                rotate(part,1.,1.5,[0,0,1],sign*38)
            scale('Transom',1.,1.4,[0,0,0],[1,1,1])
            rotate('Transom',1.,1.4,[1,0,0],70.)
        scale('Foil',1.1,1.75,[0,0,0],[1,1,1]);move('Foil',1.1,1.75,[0,-.75,0])
        scale('Thruster',1.25,1.8,[0,0,0],[1,1,1]);move('Thruster',1.25,1.8,[0,0,.45])
        rotate('SternRail',1.1,1.8,[1,0,0],55.)
        scale('SternRailWing',1.1,1.8,[0,0,0],[1,1,1])
        # The wing opens from a raised edge into a level rear stabilizer.
        channel(nodes['SternRailWing'],'rotation',[(1.1,quat([1,0,0],55)),(1.8,[0,0,0,1])])
        doc['nodes'][nodes['SternRailWing']]['rotation']=quat([1,0,0],55).tolist()
        scale('BowTip',1.8,2.45,[0,0,0],[1,1,1]);move('BowTip',1.8,2.45,[0,0,-.6])
        # Empty child arrays on mesh-only nodes are omitted per glTF schema.
    for node in doc['nodes']:
        if node.get('children')==[]:node.pop('children')
    buf.extend(bytes((-len(buf))%4))
    doc['buffers']=[dict(byteLength=len(buf))]
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*((-len(meta))%4)
    out=struct.pack('<4sIIII',b'glTF',2,28+len(meta)+len(buf),len(meta),0x4E4F534A)+meta
    out+=struct.pack('<II',len(buf),0x004E4942)+buf
    target.write_bytes(out)
    print('Saved',target,len(out),'bytes')
    return dict(path=target.relative_to(ROOT).as_posix(),bytes=len(out),
                sha256=hashlib.sha256(out).hexdigest(),images=len(doc['images']),
                animations=['Transform'],triangles=counts[0] if master else counts)

if __name__=='__main__':
    master=export(True)
    web=export(False)
    manifest=ROOT/'art/manifest.json'
    data=json.loads(manifest.read_text(encoding='utf-8'))
    boat=next(row for row in data if row['id']=='coastal_boat')
    boat.update(master=master,web=web)
    manifest.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
