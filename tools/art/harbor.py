"""Create the six harbor glTF assets for Incheon Island Voyage.

Run: python tools/art/harbor.py  (Python >= 3.10, numpy, scipy, Pillow)
Meshes are Y up in game metres with transforms baked and a single indexed
primitive per distance level. All texture fields are generated here.
"""
import io
import json
import struct
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
T = math.tau
v = lambda x,y,z: np.array((x,y,z), dtype=float)
X, Y, Z = np.eye(3)
unit = lambda a: a / max(1e-10, np.linalg.norm(a))


def texture_tiles(res):
    """Material atlas: weathered oak, salt over paint, wrought iron, hemp.
    Each tile includes padding for minification. Roughness/metal in G/B.
    """
    rng = np.random.default_rng(71)
    n = res // 2
    y,x = np.mgrid[:n,:n]/n
    def noise(sx,sy):
        a = gaussian_filter(rng.standard_normal((n,n)), (n*sy,n*sx), mode='wrap')
        return (a-a.mean())/max(a.std(),1e-8)
    def sat(x): return np.clip(x,0,1)
    def build(kind):
        field = noise(.080,.07)
        fine = noise(.009,.009)
        wear = sat(.72*(field*.44 + noise(.022,.024)*.54 + fine*.45 - .65))
        if kind == 0:
            # Thin raised grain follows the long axis of the timber.
            f = y + .017*np.sin(2*T*x + y*5) + .021*np.sin(T*x+y*7)
            for a,b in ((.23,.6),(.72,.23),(.56,.84)):
                d = (x-a)**2*4+(y-b)**2*10
                f += .024*np.sign(y-b)*np.exp(-d*9)
            line = sat((np.cos(T*f*18 + 1.1*field)-.55)*2.6)
            fiber = noise(.023,.0026)
            splits = sat((noise(.085,.003)-1.2)*1.5)
            value = .953 + .05*field + .05*fiber - .26*splits - .09*line
            pigment = np.stack([value,value-.015*splits,value+.025*wear],axis=-1)
            height = .004*fiber + .003*field - .014*splits - .011*line
            roughness = .8 + fiber*.07
            metal = 0*field
        elif kind == 1:
            # Enamel rubbed through to the red primer, rimmed with salt.
            salt = sat((fine + .5*field - 1.05)*.55)
            chips = sat(3.1*(noise(.005,.002)*.68 + field*.36 + fine*.22 - 1.25))
            grey = .963 - .30*wear + .038*fine + .079*salt - .32*chips
            pigment = np.stack([grey+.12*wear,grey-.11*wear,grey-.23*wear],axis=-1)
            height = .004*fine - .015*wear + .002*field - .006*chips
            roughness = .4 + .44*wear + salt*.18
            metal = .02 + wear*.2
        elif kind == 2:
            patina = sat((field-.1)*.48 + wear*.6)
            grey = .95 + .04*field - .17*wear + .06*fine
            pigment = np.stack([grey-.22*patina,grey-.03*wear,grey+.044*patina],axis=-1)
            height = .005*fine - .02*wear - .006*field
            roughness = .52+.24*patina+.12*wear
            metal = .55 - .32*patina
        else:
            strand = np.sin(T*(x*24-y*3 + .03*field))*.5+.5
            strand = strand**.45
            grey = .55+.45*strand+.048*fine
            pigment = np.stack([grey,grey,grey-.04*wear],axis=-1)
            height = .026*strand+.003*fine
            roughness = .8+fine*.045
            metal = field*0
        dx,dy = np.gradient(height)
        norm = np.stack([-dy*n*.18, dx*n*.18, np.ones_like(dx)],axis=-1)
        norm /= np.linalg.norm(norm,axis=-1, keepdims=True)
        channels = (pigment,norm*.5+.5,np.stack([np.ones_like(field),roughness,metal],axis=-1))
        return [np.round(255*sat(data)).astype(np.uint8) for data in channels]
    tiles = [build(i) for i in range(4)]
    result=[]
    for i in range(3):
        plane=np.vstack([np.hstack([tiles[0][i],tiles[1][i]]),np.hstack([tiles[2][i],tiles[3][i]])])
        out=io.BytesIO()
        Image.fromarray(plane).save(out,'JPEG',quality=92 if res>400 else 82,subsampling=0,optimize=True)
        result.append(out.getvalue())
    return result


def rgb(hexval):
    a=np.frombuffer(bytes.fromhex(hexval),dtype=np.uint8)/255
    return np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4)


class Mesh:
    def __init__(self,lod):
        self.lod=lod
        self.master=lod<0
        self.vertices=[]
        self.indices=[]
        self.rng=random.Random(1901)
    def detail(self,*choices): return choices[self.lod+1]
    def idx(self,pt,norm,col,tile,u,w):
        inset=.032
        u=((tile%2)+inset+(1-2*inset)*u)*.5
        w=((tile//2)+inset+(1-2*inset)*w)*.5
        self.vertices.append((*pt, *norm, *np.clip(col,0,1), u,w))
        return len(self.vertices)-1
    def face(self,pts,col,tile=0,uvs=None):
        norm=unit(np.cross(pts[1]-pts[0],pts[2]-pts[0]))
        if uvs is None: uvs=[(0,0),(1,0),(1,1),(0,1)]
        ids=[self.idx(p,norm,col,tile,*uv) for p,uv in zip(pts,uvs)]
        for i in range(1,len(pts)-1): self.indices += [ids[0],ids[i],ids[i+1]]
    def path(self,points,r,cols,tile=3,edges=7,cap=True,twist=0):
        """Circular sweep, with a parallel-transport frame for coils and rope."""
        points=np.array(points)
        if isinstance(r,(int,float)): r=[r]*len(points)
        if len(np.shape(cols))==1: cols=[cols]*len(points)
        a=unit(points[1]-points[0])
        right=unit(np.cross(a,Y if abs(a[1])<.91 else Z))
        prev=[]
        for k,center in enumerate(points):
            a=unit(points[min(k+1,len(points)-1)]-points[max(k-1,0)])
            right=unit(right-a*np.dot(a,right))
            up=np.cross(a,right)
            row=[]
            t=k/(len(points)-1)
            for j in range(edges+1):
                q=(j/edges+twist*t)*T
                d=right*math.cos(q)+up*math.sin(q)
                row.append(self.idx(center+r[k]*d,d,cols[k],tile,t,j/edges))
            if k:
                for j in range(edges):
                    self.indices.extend([prev[j],prev[j+1],row[j+1],prev[j],row[j+1],row[j]])
            if cap and k in [0,len(points)-1]:
                sign=1 if k else -1
                face=[self.idx(self.vertices[i][:3],a*sign,cols[k]*.9,tile,math.cos(j*T/edges)*.45+.5,math.sin(j*T/edges)*.45+.5) for j,i in enumerate(row[:-1])]
                if not k: face.reverse()
                for j in range(1,edges-1): self.indices.extend([face[0],face[j],face[j+1]])
            prev=row
    def lathe(self,p,profile,edges,tile=1,caps=True,angle=0):
        """Revolve an ordered y/r/linear pigment profile around local Y."""
        def pos(i,r,y):
            a=T*i/edges+angle
            return p+v(math.cos(a)*r,y,-math.sin(a)*r)
        distance=np.cumsum([0]+[np.linalg.norm(np.subtract(profile[j+1][:2],profile[j][:2])) for j in range(len(profile)-1)])
        for k,(h,r,col) in enumerate(profile):
            ids=[]
            yp,rp,_=profile[max(k-1,0)]
            yn,rn,_=profile[min(k+1,len(profile)-1)]
            for j in range(edges+1):
                a=T*j/edges+angle
                norm=unit(v((yn-yp)*math.cos(a),rp-rn,-(yn-yp)*math.sin(a)))
                c=col*self.rng.uniform(.94,1.035)
                ids.append(self.idx(pos(j,r,h),norm,c,tile,distance[k]/distance[-1],j/edges))
            if k:
                for j in range(edges):
                    self.indices.extend([old[j],old[j+1],ids[j],old[j+1],ids[j+1],ids[j]])
            if caps and k in (0,len(profile)-1):
                norm=Y if k else -Y
                face=[self.idx(pos(j,r,h), norm, col, tile, .5+.5*math.cos(T*j/edges),.5+.5*math.sin(T*j/edges)) for j in range(edges)]
                if not k: face.reverse()
                for j in range(1,edges-1): self.indices.extend([face[0],face[j],face[j+1]])
            old=ids
    def beam(self,a,b,width,depth,col,tile=0,chamfer=0,up=Y,shade=.80,caps=True):
        """Chamfered long-grain beam. Width follows local right, depth local up."""
        d=unit(b-a)
        if abs(up@d)>.98: up=Z
        u=unit(np.cross(up,d))
        w=np.cross(d,u)
        m,n=width/2,depth/2
        h=min(chamfer,min(m,n)*.9)
        outline=([(-m+h,-n),(m-h,-n),(m,-n+h),(m,n-h),(m-h,n),(-m+h,n),(-m,n-h),(-m,-n+h)] if h else [(-m,-n),(m,-n),(m,n),(-m,n)])
        rings=[[pt+u*i+w*j for i,j in outline] for pt in (a,b)]
        phase=self.rng.random()*.3
        for j in range(len(outline)):
            k=(j+1)%len(outline)
            q=1.04 if h and j%2 else 1
            norm=unit(np.cross(rings[0][k]-rings[0][j],d))
            span=1-phase
            ids=[]
            for i,t in ((0,j),(0,k),(1,k),(1,j)):
                c=col*q*(1 if i else shade)*self.rng.uniform(.97,1.03)
                ids.append(self.idx(rings[i][t],norm,c,tile,phase+i*span,0 if t==j else 1))
            self.indices.extend([ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]])
        if caps:
            for i in range(2):
                pts=rings[i] if i else rings[i][::-1]
                uvs=[(.5+(p@u-a@u)/width,.5+(p@w-a@w)/depth) for p in pts]
                self.face(pts,col*(1.03 if i else shade),tile,uvs)
    def box(self,p,size,col,tile=0,bevel=0):
        x,y,z=size
        if x>=max(y,z): self.beam(p-X*x/2,p+X*x/2,z,y,col,tile,bevel,shade=.96)
        elif y>=z: self.beam(p-Y*y/2,p+Y*y/2,x,z,col,tile,bevel)
        else: self.beam(p-Z*z/2,p+Z*z/2,x,y,col,tile,bevel,shade=.96)


oak,wood,dark,plank=map(rgb,['ac805a','976849','5e4938','b9916a'])
cream,white, orange, fire=map(rgb,['ecdbb9','fff4da','ff6a30','ff8234'])
iron,brass,rope,patina=map(rgb,['5e5344','ae7445','e1b97c','526359'])
zero=v(0,0,0)


def buoy(m):
    profile=[
        (-.43,.37,iron*.65),(-.34,.54,patina*.7),(-.20,.637,patina),
        (-.08,.674,rgb('884326')),(.03,.688,rgb('b74724')),(.10,.684,orange*.78),
        (.21,.658,orange),(.39,.579,orange),(.52,.471,fire),(.605,.355,fire),(.642,.27,fire),
        (.647,.217,orange),(.664,.215,orange*.63),(.765,.208,orange),(.779,.195,fire)]
    subset=m.detail(range(len(profile)),range(len(profile)),[0,1,3,5,7,9,11,14],[0,4,8,11])
    m.lathe(zero,[profile[i] for i in subset],m.detail(64,24,12,7))
    if m.lod<=0:
        for y,r,c in ((.06,.695,brass),(.092,.690,orange),(.75,.219,fire)):
            m.lathe(zero,[(y-.011,r-.003,c*.65),(y,r,c),(y+.011,r-.003,c)],m.detail(64,24,0,0),1,False)
        # Two lifting eyes follow the dome.
        for s in [-1,1]:
            points=[v(s*.385+.079*math.cos(t),.523+.149*math.sin(t),0) for t in np.linspace(0,math.pi,m.detail(20,8,0,0))]
            m.path(points,.022,orange*.77,1,m.detail(10,5,0,0),False)
        for j in range(m.detail(12,6,0,0)):
            a=T*j/m.detail(12,6,0,0)
            center=v(.163*math.cos(a),.775,.163*math.sin(a))
            m.path([center,center+Y*.026],.016,iron,2,6,False)
    collar=[(.747,.149,iron),(.81,.152,brass),(.855,.116,cream),(.963,.116,white),(.995,.086,cream),
            (1.723,.076,white),(1.765,.11,iron),(1.90,.182,brass),(1.94,.195,iron)]
    if m.lod==2:
        m.lathe(zero,[(.62,.141,cream),collar[5],(2.03,.198,iron),(2.35,.198,cream),(2.54,.09,iron)],5)
        return
    m.lathe(zero,collar if m.lod<1 else [collar[i] for i in [0,3,5,8]],m.detail(32,10,7,0))
    # Amber lens, protective brass cage, rounded bell hood and finial.
    gold=rgb('ffe195')
    lens=[(1.935,.159,iron),(1.962,.17,gold*.6),(2.03,.164,gold),(2.145,.164,rgb('fffadd')),(2.235,.156,gold),(2.259,.15,iron)]
    m.lathe(zero,lens if m.lod<1 else [lens[0],lens[2],lens[5]],m.detail(36,12,7,0))
    hood=[(2.244,.211,iron),(2.267,.212,brass),(2.297,.182,iron),(2.361,.164,brass),(2.426,.112,brass),(2.453,.045,iron),(2.48,.03,iron),(2.50,.044,brass),(2.527,.04,iron),(2.539,.021,iron)]
    m.lathe(zero,hood if m.lod<1 else [hood[i] for i in [0,2,5,9]],m.detail(36,11,7,0),2)
    if m.lod<=0:
        for j in range(6):
            t=j*T/6
            p=v(.188*math.sin(t),1.932,.188*math.cos(t))
            m.path([p,p+Y*.33],.012,iron,2,m.detail(10,4,0,0),False)
        for h in ([1.954,2.027,2.110,2.192,2.227] if m.master else [2.076,2.206]):
            m.lathe(zero,[(h-.007,.196,iron),(h+.007,.196,brass)],m.detail(36,12,0,0),2,False)
        # Salt crystals and barnacles hug the old water line.
        for _ in range(165 if m.master else 26):
            t=m.rng.uniform(0,T); h=m.rng.uniform(-.16,.048)
            rad=m.rng.uniform(.006,.025)
            rr=np.interp(h,[row[0] for row in profile],[row[1] for row in profile])
            d=v(math.cos(t),0,-math.sin(t))
            p=d*(rr-.004)+h*Y
            if m.master:
                m.path([p,p+d*rad,p+d*(rad+.004)], [rad*1.27,rad,rad*.5],[patina,cream*.79,iron],2,6)
            else:
                m.path([p,p+d*rad], [rad*1.3,rad*.62],[patina,cream*.65],2,4,False)


def post(m):
    # Small tapered wooden observation tower with an unobstructed vane.
    if m.lod==2:
        m.beam(v(0,0,0),v(0,1.67,0),.50,.50,cream,1)
        m.beam(v(0,1.67,0),v(0,2.6,0),.095,.095,white,1)
    else:
        for sx in (-1,1):
            for sz in (-1,1):
                p=v(sx*.325,.01,sz*.325)
                q=v(sx*.222,1.265,sz*.222)
                m.beam(p,q,.117,.119,cream,1,m.detail(.012,.009,0,0),shade=.54)
                m.beam(q-Y*.04,v(sx*.222,1.713,sz*.222),.073,.074,white,1,m.detail(.009,.006,0,0),caps=m.lod<1)
                if m.lod<1:
                    m.beam(p,p+(q-p)*.157,.122,.124,iron,2,.005)
                    for k in [.225,.784]:
                        foot=p+(q-p)*k+v(.065*sx,0,0)
                        m.path([foot,foot+v(.018*sx,0,0)],.021,brass,2,6)
                        foot=p+(q-p)*k+v(0,0,.065*sz)
                        m.path([foot,foot+v(0,0,.018*sz)],.021,brass,2,6)
        for side in range(4):
            f=[X,-X,Z,-Z][side]
            g=np.cross(f,Y)
            d=.065
            m.beam((.30+d)*f+.264*Y-.305*g,(.235+d)*f+1.078*Y+.235*g,.084,.064,cream,1,m.detail(.007,0,0,0),up=f)
            if m.lod<1:
                m.beam((.30-d)*f+.264*Y+.305*g,(.235-d)*f+1.078*Y-.235*g,.084,.064,cream*.87,1,m.detail(.007,0,0,0),up=f)
                m.beam(.30*f+.264*Y+.316*g,.30*f+.264*Y-.316*g,.083,.079,cream,1,.005)
                m.beam(.222*f+1.305*Y+.268*g,.222*f+1.305*Y-.268*g,.084,.078,cream,1,.007)
                m.beam(.222*f+1.305*Y,.222*f+1.676*Y,.053,.054,cream,1,.004)
            m.beam(.222*f+1.677*Y+.28*g,.222*f+1.677*Y-.28*g,.082,.074,white,1,m.detail(.009,.007,0,0))
        m.box(Y*1.214,(.652,.115,.652),cream,1,m.detail(.013,.009,0,0))
        m.lathe(zero,[(1.255,.073,iron),(1.375,.061,cream),(2.551,.047,white),(2.600,.03,iron)],m.detail(20,10,6,0))
    m.box(v(.4425,2.273,0),(.80,.377,.067),orange,1,m.detail(.014,.009,0,0))
    if m.lod<1:
        # Heat-pressed reflective stripe either side, end grain, paired clamps.
        for h in (2.15,2.395):
            m.lathe(zero,[(h-.029,.065,brass),(h+.029,.065,iron)],m.detail(16,8,5,0),2,False)
            for side in (-1,1):
                p=v(.105,h,side*.03)
                m.path([p,p+side*.019*Z],.021,brass,2,6)
        for side in (-1,1):
            m.box(v(.724,2.273,side*.034),(.056,.353,.005),cream,1)
        m.box(v(.433,2.088,0),(.754,.015,.072),orange*.61,1)


def deck(m):
    if m.lod==2:
        m.box(v(0,-.163,0),(3,.326,3),plank)
        return
    boards=m.detail(14,14,7,1)
    for k in range(boards):
        z=(k+.5)*3/boards-1.5
        # A narrow seam remains above the structural beams.
        c=m.rng.choice([oak,plank,rgb('bf9270'),rgb('a97c57'),rgb('c49872')])
        m.beam(v(-1.5,-.055,z),v(1.5,-.055,z),3/boards-.006,.11,c,0,m.detail(.012,.009,0,0),shade=.93)
        if m.lod<=0:
            for sx in (-1,1):
                x=1.27*sx
                pos=v(x,.002,z)
                if m.master:
                    m.lathe(pos,[(-.004,.029,dark),(.001,.026,iron),(.004,.018,brass)],10,2)
                    m.box(pos+Y*.004,(.021,.0015,.004),iron*.5,2)
                    if k%3==0:
                        m.beam(v(1.495*sx,.001,z+.03),v(1.366*sx,.001,z+.021),.005,.003,dark*.8,0)
                else:
                    # Flush square nail head, one face.
                    m.face([pos-X*.019-Z*.019,pos-X*.019+Z*.019,pos+X*.019+Z*.019,pos+X*.019-Z*.019],iron*.65,2)
                    if (k+sx)%3==0:
                        crack=v(1.493*sx,.001,z+.029)
                        line=[crack-.007*Z,crack+.007*Z,crack-sx*X*m.rng.uniform(.12,.32)+Z*.012]
                        m.face(line[::-1] if sx>0 else line,dark*.66,0)
    for sx in [-1,1]:
        m.beam(v(sx*1.266,-.216,-1.5),v(sx*1.266,-.216,1.5),.23,.22,wood,0,m.detail(.015,0,0,0),shade=.91)
    if m.lod<1:
        m.beam(v(0,-.198,-1.5),v(0,-.198,1.5),.193,.18,dark,0,m.detail(.009,0,0,0),shade=.92)
        for k in (-1,1):
            m.beam(v(-1.46,-.365,k*1.15),v(1.46,-.365,k*1.15),.19,.085,oak*.72,0,m.detail(.015,0,0,0),shade=.9)


def pile(m):
    # Height is normalized. Its head is flush with the beams under the deck.
    profile=[(0,.174,patina*.75),(.115,.178,dark*.84),(.795,.179,wood*.92),
             (.932,.18,oak),(.972,.18,wood),(.995,.176,wood),(1,.17,plank)]
    subset=m.detail(range(7),[0,1,2,3,6],[0,2,6],[0,6])
    m.lathe(zero,[profile[i] for i in subset],m.detail(32,10,7,4),0,angle=0 if m.lod==2 else T/8)
    if m.master:
        # Irregular deep checks in the outside of the timber.
        for i in range(12):
            u=m.rng.uniform(0,T)
            d=math.cos(u)*X+math.sin(u)*Z
            n=np.cross(d,Y)
            p=.179*d+.935*Y
            m.path([p,p+.002*n-.04*Y,p-.003*n-Y*m.rng.uniform(.052,.24)], [.002,.0035,.0005],dark*.52,0,4,False)


def bollard(m):
    if m.lod==2:
        m.lathe(zero,[(0,.142,iron),(.276,.108,iron),(.407,.193,brass)],5,2)
        return
    # Low cast iron mooring bitt with a weathered square flange.
    m.box(v(0,.025,0),(.469,.05,.467),iron,2,m.detail(.012,.008,0,0))
    shape=[(.042,.178,iron*.51),(.058,.181,brass),(.073,.174,iron),(.09,.127,brass*.68),
           (.12,.112,iron),(.161,.106,iron),(.279,.106,iron),(.305,.114,rgb('8a6a52')),
           (.33,.137,iron),(.337,.178,iron*.7),(.347,.189,brass),(.395,.192,iron),
           (.410,.174,rgb('a87853')),(.42,.145,rgb('886549'))]
    m.lathe(zero,shape if m.lod<1 else [shape[i] for i in [0,4,6,9,13]],m.detail(40,14,7,0),2)
    if m.lod<=0:
        for sx in [-1,1]:
            for sz in [-1,1]:
                p=v(.181*sx,.048,.181*sz)
                m.lathe(p,[(0,.029,iron*.38),(.009,.029,brass),(.011,.022,iron),(.029,.022,brass)],6,2)
        if m.master:
            for j in range(6):
                d=math.cos(j*T/6)*X+math.sin(j*T/6)*Z
                p=d*.102+Y*.113
                m.beam(p,p+.041*d-.049*Y,.02,.018,iron,2,.004)


def rail(m):
    if m.lod==2:
        for s in (-1,1):
            m.beam(v(0,0,s*1.344),v(0,.954,s*1.344),.191,.205,oak)
        # Long silhouette seen over the side of a distant jetty.
        m.beam(v(0,.749,-1.344),v(0,.749,1.344),.066,.068,rope,3,caps=False)
        return
    for side in [-1,1]:
        p=v(0,0,side*1.344)
        m.beam(p,p+Y*.962,.201,.205,oak,0,m.detail(.014,.011,0,0),shade=.40)
        if m.lod<=0:
            m.beam(p,p+Y*.076,.219,.205,iron,2,m.detail(.007,0,0,0))
            if m.master:
                m.beam(p+Y*.95,p+Y*.972,.198,.204,plank,0,.019)
                for s in (-1,1):
                    a=p+Y*.038+X*s*.105
                    m.path([a,a+X*s*.018],.018,brass,2,6)
            # Two soft rectangular rope turns around each post.
            for k in range(m.detail(3,2,0,0)):
                pts=[]
                for angle in np.linspace(0,T,m.detail(33,9,0,0)):
                    a,b=math.cos(angle),math.sin(angle)
                    pts.append(p+v(.124*np.sign(a)*abs(a)**.59,.765+k*.052,.126*np.sign(b)*abs(b)**.59))
                m.path(pts,.029,rope*(.88+.06*k),3,m.detail(9,4,0,0),False)
            # Underhand tuck gives the lashing a distinct clean end.
            curve=[p+v(.122,.82+dy,side*dz) for dy,dz in [(.018,.056),(-.06,.072),(-.102,.045),(-.1,.004),(-.182,-.048)]]
            m.path(curve,.021,rope*.85,3,m.detail(10,5,0,0))
    t=np.linspace(-1,1,m.detail(145,11,6,2))
    pts=np.array([v(.027*math.sin(u*math.pi),.556+.245*u*u,1.342*u) for u in t])
    if m.master:
        for j in range(3):
            angles=T*(t*8+j/3)
            m.path(pts+np.column_stack([np.cos(angles),np.sin(angles),np.zeros_like(t)])*.018,.021,rope*(.94+j*.05),3,7,False)
    else:
        m.path(pts,.038,rope,3,m.detail(0,6,4,0),False)


ASSETS={'observation_buoy':buoy,'observation_post':post,'pier_deck':deck,
        'pier_pile':pile,'mooring_bollard':bollard,'rope_rail':rail}


def write_glb(name,models,tex,path):
    data=bytearray()
    doc={'asset':{'version':'2.0','generator':'Incheon Island Voyage / Harbor'},
         'scene':0,'scenes':[{'nodes':list(range(len(models)))}],'nodes':[],
         'materials':[{'name':'Tidal finishes','pbrMetallicRoughness':{
            'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':2}},
            'normalTexture':{'index':1,'scale':.67}}],
         'textures':[], 'images':[], 'bufferViews':[], 'accessors':[], 'meshes':[]}
    def view(payload,target=None):
        data.extend(b'\0'*(-len(data)%4))
        spec={'buffer':0,'byteOffset':len(data),'byteLength':len(payload)}
        if target: spec['target']=target
        doc['bufferViews'].append(spec)
        data.extend(payload)
        return len(doc['bufferViews'])-1
    def acc(array,ctype,kind,normalized=False,index=False,minmax=False):
        spec={'bufferView':view(array.tobytes(),34963 if index else 34962),
              'componentType':ctype,'count':len(array),'type':kind}
        if normalized: spec['normalized']=True
        if minmax:
            spec.update({'min':array.min(axis=0).tolist(),'max':array.max(axis=0).tolist()})
        doc['accessors'].append(spec)
        return len(doc['accessors'])-1
    for k,image in enumerate(tex):
        doc['images'].append({'mimeType':'image/jpeg','bufferView':view(image),'name':['Salt and grain','Raised fibers','Patina'][k]})
        doc['textures'].append({'source':k})
    for i,m in enumerate(models):
        obj='LOD'+str(m.lod) if not m.master else name
        vv=np.asarray(m.vertices,dtype='<f4')
        indices=np.asarray(m.indices,dtype='<u2' if len(vv)<65535 else '<u4')
        col=np.round(np.column_stack([vv[:,6:9],np.ones(len(vv))])*255).astype(np.uint8)
        attrs={'POSITION':acc(vv[:,:3],5126,'VEC3',minmax=True),
               'NORMAL':acc(vv[:,3:6],5126,'VEC3'),
               'COLOR_0':acc(col,5121,'VEC4',True),
               'TEXCOORD_0':acc(vv[:,9:11],5126,'VEC2')}
        ix=acc(indices,5123 if indices.itemsize==2 else 5125,'SCALAR',index=True)
        doc['meshes'].append({'name':obj,'primitives':[{'attributes':attrs,'indices':ix,'material':0}]})
        doc['nodes'].append({'name':obj,'mesh':i})
    data.extend(b'\0'*(-len(data)%4))
    doc['buffers']=[{'byteLength':len(data)}]
    header=json.dumps(doc,separators=(',',':')).encode()
    header += b' '*(-len(header)%4)
    out=struct.pack('<4sIII4s',b'glTF',2,len(data)+len(header)+28,len(header),b'JSON')
    out+=header+struct.pack('<I4s',len(data),b'BIN\0')+data
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(out)
    return len(out)


def main():
    for master in [False,True]:
        dest=ROOT/('art/masters' if master else 'public/models')
        textures=texture_tiles(1024 if master else 336)
        count=0
        for name,make in ASSETS.items():
            # A001 has a dedicated PBR generator; A007 is also independent.
            # Preserve the separately authored A007 HQ master.
            if name in ('pier_deck', 'mooring_bollard'):
                continue
            models=[]
            for level in ([-1] if master else [0,1,2]):
                m=Mesh(level)
                make(m)
                models.append(m)
            size=write_glb(name,models,textures,dest/(name+'.glb'))
            print(name,[len(m.indices)//3 for m in models],size)
            count+=size
        print(dest,count)
    from pier_deck import build as build_deck
    build_deck()
    from mooring_bollard import build as build_bollard
    build_bollard()


if __name__=='__main__':
    main()
