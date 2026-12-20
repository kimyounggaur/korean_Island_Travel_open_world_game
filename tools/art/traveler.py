"""Build the Incheon traveler and its five in-place actions. Python 3 + NumPy.
Run from any directory. Coordinates are Y-up, facing +Z. No third-party art.
"""
from pathlib import Path
import json, struct, math, zlib
from math import sin, cos, pi, atan2, acos, sqrt
import numpy as np

OUT = Path(__file__).resolve().parents[2]
T = 2*pi
V = lambda *xyz: np.array(xyz, dtype=float)
def unit(v): return v / max(np.linalg.norm(v), 1e-9)
def color(h):
    x = np.array(list(bytes.fromhex(h)),float)/255
    return np.where(x<=0.04045,x/12.92,((x+.055)/1.055)**2.4)
def spow(x,p): return math.copysign(abs(x)**p,x)

# All joint transforms are translations in bind pose. One skeleton is shared across detail levels.
bones={}
def joint(n,parent,p):
    bones[n]=(parent,np.array(p,float))
joint('Pelvis',None,[0,.882,0])
joint('Ribcage','Pelvis',[0,.962,0])
joint('Gaze','Ribcage',[0,1.393,.017])
joint('Ponytail','Gaze',[0,1.465,-.123])
joint('Viewfinder','Ribcage',[0,1.054,.201])
for s in [-1,1]:
    side = 'R' if s<0 else 'L'
    joint('UpperArm'+side,'Ribcage',[s*.191,1.255,0])
    joint('Forearm'+side,'UpperArm'+side,[s*.236,1.019,.018])
    joint('Hand'+side,'Forearm'+side,[s*.23,.813,.105])
    joint('Thigh'+side,'Pelvis',[s*.095,.882,0])
    joint('Calf'+side,'Thigh'+side,[s*.095,.491,0])
    joint('Foot'+side,'Calf'+side,[s*.095,.103,0])
joints=list(bones)
index={n:i for i,n in enumerate(joints)}
def loc(n): return bones[n][1]
# Warm pigments over slightly cool shadow tones. Color variation is in local space.
skin='efb18a'; cheek='df876d'; shade='bc6350'; face='f8bf93'
hair='39252c'; hair2='4c3030'; hair3='684133'; iris='33212a'
hat='f2b845'; caramel='b57229'; oat='fff2cb'; ivory='fae6ba'; fold='ddc79e'
vest='f57230'; sun='ff9a48'; rust='c34b1f'; red='af392a'
navy='344665'; navy2='202e46'; seam='586783'
teal='226166'; storm='173c49'; mint='418886'
leather='88452e'; bronze='bc7642'; brass='ffc456'; khaki='ddad6a'; canvas='f2c984'
black='1c2836'; silver='c2d0c8'; lens='35798c'

class Geometry:
    def __init__(self,lod):
        self.lod=lod
        self.p=[]; self.f=[]; self.c=[]; self.j=[]; self.w=[]; self.uv=[]
        self.bone='Pelvis'
    def n(self,num): return max(4,round(num*[1.52,1,.66,.43][self.lod+1]))
    def point(self,p,c):
        self.p.append(p); self.c.append(c)
        x,y,z=p
        self.uv.append((.5+.95*x+.52*z, self.band*.25+.0125+.123*(y-.34*z)))
        bind=self.bone(p) if callable(self.bone) else self.bone
        if isinstance(bind,str): bind=(bind,bind,0)
        a,b,w=bind
        second=round(255*w)
        if second==255:
            a,second=b,0
        self.j.append((index[a],index[b] if second else 0,0,0))
        self.w.append((255-second,second,0,0))
    def surface(self,rings,h,fade=.13,paint=None):
        m,n,_=rings.shape; start=len(self.p)
        rgb=color(h)
        self.band=(3 if h in (brass,silver,lens,black) else 2 if h in (teal,storm,mint,leather,bronze,hair,hair2,hair3) else
                   1 if h in (face,skin,cheek,iris,shade) else 0)
        for i,row in enumerate(rings):
            for j,p in enumerate(row):
                # Ambient occlusion under rolled edges, soft hand-painted vertical variation.
                u=i/(m-1); a=T*j/n
                g=(1-fade*(1-u)**2)*(.993+.027*sin(a*3.0+.8*u)+.018*cos(a*7.+i))
                c=rgb*g
                if paint is not None: c=paint(c,p,u,a)
                self.point(p,c)
                if i:
                    b=start+(i-1)*n+j; d=start+(i-1)*n+(j+1)%n
                    self.f.extend([(b,d,b+n),(b+n,d,d+n)])
        for cap in [0,1]:
            base=start+(m-1)*n*cap
            center=len(self.p)
            self.point(rings[cap*(m-1)].mean(0),rgb*(1-.15*(1-cap)))
            for j in range(n):
                a=base+j; b=base+(j+1)%n
                self.f.append((center,a,b) if cap else (center,b,a))
    def lathe(self,profile,h,n=12,x=0,z=0,power=1,trim=None,paint=None):
        rings=[]
        for row in profile:
            y,rx,rz=row[:3]
            cx=x+(row[3] if len(row)>3 else 0)
            cz=z+(row[4] if len(row)>4 else 0)
            group=[]
            for k in range(self.n(n)):
                a=T*k/self.n(n)
                p=V(cx+rx*spow(sin(a),power),y,cz+rz*spow(cos(a),power))
                if trim is not None: p=trim(p,a)
                group.append(p)
            rings.append(group)
        self.surface(np.array(rings),h,paint=paint)
    def ell(self,o,r,h,n=10,m=6,tilt=0,paint=None):
        x,y,z=o; rx,ry,rz=r
        profile=[]
        for t in np.linspace(-1.415,1.415,max(3,self.n(m)-1)):
            profile.append((y+sin(t)*ry,rx*cos(t),rz*cos(t)))
        def turn(p,a):
            xx=p[0]-x; yy=p[1]-y
            return V(x+xx*cos(tilt)-yy*sin(tilt),y+xx*sin(tilt)+yy*cos(tilt),p[2])
        self.lathe(profile,h,n,x,z,trim=turn,paint=paint)
    def box(self,center,half,h,b=.006,n=10):
        x,y,z=center; w,a,d=half
        b=min(b,a*.85,d*.78,w*.78)
        rows=[(y-a,w-b,d-b),(y-a+b,w,d),(y+a-b,w,d),(y+a,w-b,d-b)]
        self.lathe(rows,h,n,x,z,power=.31)
    def cord(self,seq,r,h,n=7):
        path=np.array(seq)
        if isinstance(r,(float,int)):r=[r]*len(seq)
        axis=None; rings=[]
        for i,(p,radius) in enumerate(zip(path,r)):
            tangent=unit(path[min(len(path)-1,i+1)]-path[max(0,i-1)])
            if axis is None: axis=V(1,0,0) if abs(tangent[0])<.86 else V(0,0,1)
            z=unit(np.cross(axis,tangent)); axis=unit(np.cross(tangent,z))
            rings.append([p+radius*(axis*sin(T*j/self.n(n))+z*cos(T*j/self.n(n))) for j in range(self.n(n))])
        self.surface(np.array(rings),h)

def build(lod):
    g=Geometry(lod); lat=g.lathe; ell=g.ell; box=g.box; cord=g.cord
    fine=lod<=0; mid=lod<=1; master=lod<0
    # Body, weathered cotton shirt, safety vest with split front and bound hems.
    lat([(.798,.062,.069),(.87,.128,.109),(.908,.166,.117),(.955,.154,.114)],navy,16,power=.84)
    lat([(.884,.169,.118),(.894,.18,.125),(.91,.185,.127),(.953,.168,.117)],navy2,14,power=.8)
    g.bone='Ribcage'
    lat([(.946,.155,.111),(1.09,.159,.116),(1.233,.201,.116),(1.285,.175,.088),(1.314,.064,.065)],ivory,14)
    lat([(1.28,.07,.062),(1.366,.056,.056),(1.449,.076,.065)],skin,12,z=.015)
    lat([(.938,.17,.121),(.95,.183,.128),(1.052,.169,.122),(1.186,.19,.146),(1.26,.193,.128),(1.307,.15,.10),(1.321,.089,.077)],vest,16,power=.84)
    lat([(.946,.18,.126),(.954,.184,.129),(.967,.183,.128)],rust,16,power=.84)
    lat([(1.005,.177,.13),(1.034,.175,.128)],black,16,power=.84)
    if mid:
        lat([(1.291,.109,.093),(1.307,.116,.099),(1.327,.099,.084),(1.335,.078,.071)],oat,14,z=.009)
        box((0,1.019,.131),(.031,.02,.01),silver)
        cord([(0,.951,.13),(0,1.10,.137),(0,1.192,.148),(0,1.26,.13),(0,1.314,.098)],.0065,navy2,6)
    for s in [-1,1]:
        # Padded day pack straps.
        cord([(s*.124,1.10,-.126),(s*.137,1.252,-.107),(s*.137,1.310,-.048),(s*.132,1.314,.052),
              (s*.141,1.229,.105),(s*.147,1.117,.094),(s*.156,1.018,.064)],.022,khaki,8)
        if mid:
            box((s*.142,1.16,.102),(.024,.022,.01),leather)
            g.bone=lambda p:('Ribcage','Viewfinder',smooth((1.31-p[1])/.252))
            cord([(s*.064,1.31,.082),(s*.081,1.211,.143),(s*.092,1.131,.158),(s*.09,1.057,.192)],.006,leather,6)
            g.bone='Ribcage'
            box((s*.083,1.235,.132),(.035,.013,.006),oat,.003)
        if fine:
            box((s*.143,1.161,.112),(.017,.014,.004),brass,.002)
            box((s*.145,1.16,.116),(.011,.007,.003),leather,.002)
            cord([(s*.181,.991,0),(s*.174,1.098,0),(s*.199,1.20,0)],.005,rust,6)
    # Rear leather-reinforced pack, flap, haul loop, double buckles, thermos.
    lat([(.863,.095,.052),(.879,.134,.074),(.959,.141,.08),(1.097,.139,.076),(1.155,.126,.071),(1.186,.093,.048)],khaki,16,z=-.171,power=.48)
    lat([(.863,.098,.053),(.875,.133,.075),(.905,.14,.081)],bronze,14,z=-.171,power=.48)
    lat([(1.041,.117,.072),(1.054,.134,.082),(1.133,.141,.082),(1.182,.12,.071),(1.195,.083,.048)],canvas,16,z=-.181,power=.49)
    if mid:
        cord([(-.05,1.17,-.174),(-.042,1.212,-.179),(0,1.224,-.18),(.042,1.212,-.179),(.05,1.17,-.174)],.009,leather)
        box((0,.959,-.249),(.108,.054,.022),canvas,.01,14)
        box((0,1.119,-.265),(.034,.017,.004),bronze,.003)
        lat([(.929,.032,.032),(.952,.036,.036),(1.101,.036,.036),(1.119,.024,.024)],teal,10,x=-.153,z=-.158)
        lat([(1.112,.027,.027),(1.146,.026,.026)],silver,9,x=-.153,z=-.158)
        lat([(.922,.036,.036),(.943,.043,.043),(1.012,.043,.043)],bronze,10,x=-.152,z=-.158)
    for s in [-1,1]:
        x=s*.078
        cord([(x,.89,-.234),(x,.926,-.267),(x,1.016,-.27),(x,1.072,-.264)],.014,leather,6)
        box((x,1.046,-.278),(.018,.018,.006),brass,.003)
        if fine:
            box((x,1.046,-.284),(.011,.011,.003),leather,.002)
            box((x,1.046,-.288),(.003,.012,.002),brass,.001)
            for y in (.936,.966,.996): ell((x,y,-.284),(.003,.003,.002),black,5,4)
            cord([(s*.127,.909,-.217),(s*.133,.978,-.218),(s*.13,1.041,-.221)],.0035,bronze,5)
    if fine:
        cord([(-.119,1.052,-.247),(-.085,1.043,-.26),(0,1.04,-.262),(.085,1.043,-.26),(.119,1.052,-.247)],.003,bronze,6)
        for i in range(4): box((-.019+i*.012,1.119,-.270),(.003,.007,.002),oat,.001,6)
    # Rounded 35mm compact. The body moves independently of the torso.
    g.bone='Viewfinder'
    box((0,1.054,.201),(.102,.061,.038),black,.012,16)
    box((0,1.096,.201),(.103,.017,.039),silver,.006,14)
    box((0,1.113,.191),(.032,.012,.026),navy2,.005)
    cord([(0,1.05,.228),(0,1.05,.261)],.051,silver,14)
    cord([(0,1.05,.241),(0,1.05,.278)],.044,black,14)
    cord([(0,1.05,.276),(0,1.05,.28)],.034,lens,14)
    if fine:
        cord([(0,1.05,.281),(0,1.05,.283)],.023,storm,14)
        ell((.012,1.06,.284),(.007,.007,.003),oat,6,4)
        box((-.061,1.114,.197),(.018,.006,.014),leather)
        box((.064,1.095,.24),(.017,.009,.003),oat,.002)
        box((-.079,1.049,.239),(.013,.031,.008),storm)
    # Chin, cheek, ear lobes and soft bangs, tucked behind the hat.
    g.bone='Gaze'
    def blush(c,p,u,a):
        x,y,z=p
        return c*(.88+.12*max(0,1-abs(y-1.52)*10))+color('d75432')*.42*math.exp(-((abs(x)-.079)**2+(y-1.492)**2+(z-.124)**2)/.00075)
    lat([(1.383,.034,.049,0,.043),(1.404,.081,.085,0,.036),(1.441,.113,.112,0,.026),
         (1.486,.134,.129,0,.018),(1.54,.139,.134,0,.015),(1.613,.135,.135,0,.007),(1.67,.103,.113),(1.693,.064,.075)],
        face,22,power=.94,paint=blush)
    ell((0,1.552,-.049),(.158,.158,.132),hair,17,10)
    for s in [-1,1]:
        ell((s*.135,1.488,.004),(.028,.043,.028),skin,8,6)
        ell((s*.128,1.542,.056),(.031,.087,.044),hair2,9,7,s*.14)
        ell((s*.057,1.521,.14),(.019,.025,.009),iris,10,7,0)
        if mid:
            ell((s*.056+.004,1.531,.15),(.006,.006,.003),oat,7,5)
            cord([(s*.027,1.565,.145),(s*.056,1.574,.137),(s*.088,1.562,.121)],[.004,.007,.003],hair2,7)
            ell((s*.147,1.485,.022),(.011,.025,.011),cheek,7,5)
            ell((s*.147,1.461,.019),(.008,.008,.008),brass,6,5)
            ell((s*.078,1.607,.104),(.058,.044,.04),hair2,10,6,s*.42)
        if fine:
            cord([(s*.06,1.538,.148),(s*.073,1.535,.142),(s*.084,1.539,.128)],[.004,.004,.001],iris,6)
            for i in range(3): ell((s*(.067+i*.008),1.479+.006*(i%2),.136-i*.0055),(.0025,.002,.002),shade,5,4)
            cord([(s*.124,1.552,.088),(s*.127,1.494,.076),(s*.129,1.443,.064),(s*.12,1.417,.069)],[.019,.018,.009,.001],hair,8)
        ell((s*.105,1.471,-.102),(.048,.07,.061),hair2,9,7,-.17*s)
    ell((0,1.487,.148),(.015,.013,.013),skin,8,5)
    if mid:
        cord([(-.036,1.455,.135),(-.019,1.447,.139),(0,1.444,.14),(.019,1.447,.139),(.036,1.455,.135)],[.002,.003,.0037,.003,.002],shade,6)
        ell((-.025,1.613,.127),(.062,.031,.028),hair,10,6,.32)
    # Nape and tied wisps bridge the edge of the cap to the ponytail.
    if fine:
        for sign in (-1,1):
            for k in range(4):
                offset=(k-1.5)*.012
                cord([(sign*(.10+offset),1.549,-.107),(sign*(.096+offset),1.503,-.129),
                    (sign*(.073+offset),1.478,-.154),(sign*.038,1.455,-.167)],
                    [.009,.014,.011,.003],hair2 if k%2 else hair,8)
    g.bone='Ponytail'
    ell((0,1.459,-.17),(.057,.05,.043),red,10,5)
    ell((0,1.431,-.215),(.091,.067,.071),hair2,13,8)
    if mid:
        for s in [-1,1]:
            ell((s*.052,1.409,-.227),(.044,.043,.042),hair,9,6,s*.25)
            cord([(s*.044,1.453,-.24),(s*.086,1.424,-.256),(s*.093,1.384,-.253),(s*.108,1.376,-.241)],[.024,.02,.008,.001],hair2,7)
    g.bone='Gaze'
    # Asymmetric straw sun hat. Crown and floppy brim are both double-contoured.
    def brim(p,a):
        p[1]+=.10*p[2]+.011*sin(a*2+.5)+.009*sin(a*3)
        return p
    lat([(1.614,.157,.162),(1.608,.222,.223),(1.604,.246,.249),(1.616,.249,.251),(1.627,.21,.212),(1.633,.142,.147)],hat,24,trim=brim)
    lat([(1.592,.141,.149),(1.623,.165,.171),(1.674,.159,.166),(1.744,.134,.139),(1.762,.111,.114),(1.765,.072,.075),(1.75,.045,.05)],hat,21)
    lat([(1.625,.167,.173),(1.634,.169,.175),(1.66,.165,.171),(1.666,.161,.169)],caramel,21)
    if fine:
        lat([(1.605,.246,.25),(1.611,.25,.252)],caramel,24,trim=brim)
        lat([(1.646,.167,.174),(1.65,.167,.173)],sun,21)
        for i in range(2 if not master else 5):
            y=1.685+.011*i; w=.157-i*.004
            lat([(y,w,w+.006),(y+.003,w,w+.006)],'e5a138',20)
        ell((.156,1.647,.046),(.013,.022,.015),brass,7,4)
        # Small hand-stitched hem on the ochre hatband, spaced so it remains
        # a legible accent against the sky without adding another draw.
        if master:
            for k in range(38):
                a=T*k/38
                cord([(.169*sin(a),1.632,.176*cos(a)),(.169*sin(a+.087),1.632,.176*cos(a+.087))],.0012,ivory,4)
    # Arms and hands. Blend a short band of skin at each bending joint.
    for s,side in [(-1,'R'),(1,'L')]:
        upper='UpperArm'+side; low='Forearm'+side; wrist='Hand'+side
        g.bone=upper
        cord([loc(upper)+V(0,.052,0),loc(upper)+V(0,.023,0),loc(upper)+V(.02*s,-.047,0),
              loc(upper)+V(.034*s,-.137,.011),loc(low)+V(0,.026,0),loc(low)-V(0,.012,0)],
             [.027,.06,.071,.065,.055,.043],ivory,12)
        cord([loc(low)+V(0,.066,-.006),loc(low)+V(0,.049,-.003),loc(low)+V(0,.019,0),loc(low)+V(0,.012,0)],
             [.062,.069,.065,.057],oat,11)
        if mid: ell(loc(low),(.047,.053,.047),skin,9,6)
        if fine:
            cord([loc(low)+V(0,.032,0),loc(low)+V(0,.039,-.003)],.067,fold,11)
        g.bone=lambda p:(low,upper,min(1.,max(0.,(p[1]-1.00)/.05)))
        cord([loc(low)+V(0,.032,-.005),loc(low),loc(low)+V(0,-.059,.02),loc(wrist),loc(wrist)+V(0,-.014,.005)],
             [.042,.047,.046,.031,.024],skin,11)
        g.bone=wrist
        ell(loc(wrist)+V(0,-.028,.011),(.038,.058,.045),face,10,6)
        ell(loc(wrist)+V(-.026*s,-.018,.043),(.016,.029,.017),skin,8,5,s*.41)
        if fine:
            for i in range(3): ell(loc(wrist)+V(0,-.061,-.015+.023*i),(.027,.026,.014),face,6,5)
            if s==1:
                cord([loc(wrist)+V(0,.023,-.01),loc(wrist)+V(0,.052,-.021)],.037,leather,9)
                ell(loc(wrist)+V(.036,.039,-.014),(.006,.021,.021),silver,8,6)
        # Cargo shorts, cuff and side pocket.
        g.bone=lambda p:('Thigh'+side,'Pelvis',smooth((p[1]-.76)/.13))
        x=.095*s
        lat([(.642,.083,.10),(.665,.086,.102),(.788,.097,.108),(.849,.095,.112,-.005*s,.006),(.882,.087,.105,-.014*s,.005),(.915,.07,.093,-.018*s,0)],navy,14,x=x,power=.65)
        lat([(.631,.089,.107),(.638,.094,.112),(.669,.094,.112),(.674,.091,.11)],'435672',14,x=x,power=.65)
        if mid:
            box((s*.183,.741,-.004),(.02,.062,.071),navy,.01)
            box((s*.192,.789,-.004),(.019,.021,.075),seam,.008)
            ell((s*.211,.784,-.004),(.005,.007,.007),silver,6,4)
        g.bone=lambda p:('Calf'+side,'Thigh'+side,min(1.,max(0.,(p[1]-.442)/.092)))
        lat([(.205,.038,.04),(.285,.045,.05,0,-.005),(.375,.062,.066,0,-.012),
             (.443,.054,.057),(.485,.053,.063,0,.007),(.528,.056,.061),(.632,.072,.076),(.68,.072,.078)],skin,12,x=x)
        g.bone='Calf'+side
        lat([(.251,.045,.055),(.312,.054,.063),(.333,.056,.062)],oat,12,x=x,z=-.01)
        if mid: lat([(.298,.054,.064),(.308,.056,.065)],sun,12,x=x,z=-.01)
        lat([(.079,.048,.051),(.13,.048,.055),(.16,.055,.063),(.267,.069,.074)],teal,13,x=x,z=-.005)
        lat([(.241,.068,.075),(.255,.074,.08),(.276,.072,.079)],mint,12,x=x,z=-.005)
        if fine:
            box((s*.162,.226,-.003),(.008,.021,.018),bronze)
            ell((s*.171,.23,0),(.004,.007,.007),brass,6,5)
        g.bone='Foot'+side
        lat([(.0,.064,.124),(.012,.07,.13),(.038,.071,.133),(.045,.069,.129)],storm,15,x=x,z=.054,power=.71)
        lat([(.039,.07,.131,0,.055),(.065,.07,.13,0,.054),(.089,.066,.12,0,.047),(.118,.064,.078),(.14,.061,.073)],teal,15,x=x,power=.77)
        if mid: lat([(.102,.064,.082),(.121,.066,.077),(.141,.062,.074),(.152,.055,.067)],mint,14,x=x)
        if mid: lat([(.029,.071,.134),(.035,.071,.134)],'ad804f',15,x=x,z=.054,power=.71)
        if fine:
            cord([(x-.047,.094,.117),(x,.101,.123),(x+.047,.094,.117)],.005,mint,6)
            for i in range(4): box((x,.008,.005+.045*i),(.064,.008,.011),black,.003,7)
    return g

# Quaternion helpers use glTF's XYZW order.
def quat(ax,t):
    q=V(0,0,0,cos(t/2));q[ax]=sin(t/2);return q
def mul(a,b):
    return np.r_[a[3]*b[:3]+b[3]*a[:3]+np.cross(a[:3],b[:3]),a[3]*b[3]-np.dot(a[:3],b[:3])]
def inv(q): return q*V(-1,-1,-1,1)
def rotation(x=0,y=0,z=0): return mul(mul(quat(1,y),quat(0,x)),quat(2,z))
def point_at(a,b):
    x,y=unit(a),unit(b)
    return unit(np.r_[np.cross(x,y),1+np.clip(np.dot(x,y),-1,1)])
def smooth(t):
    t=max(0,min(1,t)); return t*t*(3-2*t)
def pose(action,t):
    angle=t*T
    slow=action=='Wade'
    run=action=='Run'
    walk=action in ('Walk','Wade','Run')
    snap=action=='Camera'
    hold=smooth((t-.05)/.8) if snap else 0
    pulse=sin(angle)
    sway=(.01 if run else .017)*pulse if walk else .0015*pulse
    # A walk vaults over the planted leg; a run sinks at mid-stance and rises in flight.
    shift=(-.02-.06*sin(angle)**2 if run else -.005-(.048 if slow else .068)*cos(angle)**2) if walk else 0
    yaw=(.07 if run else .095)*pulse if walk else .02*pulse
    lean=(.17 if run else .065) if walk else .012
    pos={'Pelvis':loc('Pelvis')+V(sway,shift,0),
         'Viewfinder':loc('Viewfinder')-loc('Ribcage')+V(0,.46*hold,.001*hold+.111*sin(hold*pi))}
    rot={'Pelvis':rotation(), 'Ribcage':rotation(lean+.019*sin(2*angle),yaw,.018*pulse),
         'Gaze':rotation(-lean*.83+.022*pulse+.07*hold,-yaw*.82 if walk else .154*pulse,.018*cos(angle)),
         'Ponytail':rotation((.2 if run else .12)*sin(2*angle+.3) if walk else .033*sin(angle),0,(.2 if run else .16)*pulse if walk else .061*pulse),
         'Viewfinder':rotation(.02*pulse if not walk else (.1 if run else .064)*pulse)}
    if snap:
        pos['Pelvis']=loc('Pelvis')
        rot.update({'Ribcage':rotation(lean), 'Gaze':rotation(.023*hold), 'Viewfinder':rotation()})
    for i,(s,side) in enumerate([(-1,'R'),(1,'L')]):
        a='UpperArm'+side; b='Forearm'+side; w='Hand'+side
        # Alternate support and recovery. IK keeps feet on the floor during stance.
        phase=(t+.5*i)%1
        if walk:
            # Running has shorter contact than walking or wading, with flight
            # between steps. Contact travel equals speed × seconds.
            support=.42 if slow else .21 if run else .295
            span=1.3*1.2*support if slow else 5.6*.68*support if run else 2.8*.8*support
            stride=(phase-.25+.5)%1-.5
            swing=(abs(stride)-support*.5)/(.5-support*.5)
            if swing<=0:
                z=-span*stride/support
                lift=0.
                pitch=0.
            else:
                z=-math.copysign(.5*span*cos(swing*pi/2),stride)
                lift=(.221 if slow else .34 if run else .152)*sin(swing*pi/2)**1.8
                pitch=((.55 if stride>0 else -.3) if run else (.36 if stride>0 else -.15))*sin(swing*pi)*.8
            lift=max(lift,.779+shift-sqrt(.777**2-z*z))
            h=.779+shift-lift
            k=acos(np.clip((z*z+h*h-.391**2-.388**2)/(2*.391*.388),-1,1))
            q=-atan2(z,h)-atan2(.388*sin(k),.391+.388*cos(k))
            rot['Thigh'+side]=rotation(q);rot['Calf'+side]=rotation(k);rot['Foot'+side]=rotation(pitch-q-k)
            if run:
                rot[a]=rotation(.14+.7*cos(T*phase),0,s*.1)
                rot[b]=rotation(-1.25+.18*sin(T*phase))
                rot[w]=rotation(-.18)
            else:
                rot[a]=rotation(.09+(.27 if slow else .4)*cos(T*phase),0,s*(.22 if slow else .047))
                rot[b]=rotation(-.22+.12*sin(T*phase))
                rot[w]=rotation(-.061)
        else:
            rot[a]=rotation(.031*pulse if not snap else 0,0,s*.035);rot[b]=rotation(-.061);rot[w]=rotation()
            if snap:
                # Two-bone solve to bring the camera up with both hands.
                arm=loc(a); elbow=loc(b); hand=loc(w)
                target=hand*(1-hold)+V(s*.104,1.465,.204)*hold+V(s*.09,.006,.12)*sin(hold*pi)
                axis=unit(target-arm)
                d=np.linalg.norm(target-arm)
                l=np.linalg.norm(elbow-arm); r=np.linalg.norm(hand-elbow)
                u=(l*l-r*r+d*d)/(2*d)
                pole=V(s*.46,-.86,-.35); pole=unit(pole-axis*np.dot(pole,axis))
                bend=arm+axis*u+pole*sqrt(max(0,l*l-u*u))
                su=point_at(elbow-arm,bend-arm); sl=point_at(hand-elbow,target-bend)
                rot[a]=su;rot[b]=mul(inv(su),sl);rot[w]=mul(inv(sl),rotation(-2.79*hold,0,.19*s*hold))
    return pos,rot

def pigment_map(n,normal):
    """Four cloth, skin, rubber and metal bands, encoded as a self-contained PNG."""
    rng=np.random.default_rng(457)
    p=np.zeros((n,n,3),dtype=np.uint8)
    y,x=np.mgrid[:n//4,:n]
    def chunk(t,body):
        return struct.pack('>I',len(body))+t+body+struct.pack('>I',zlib.crc32(t+body))
    for i,(r,m,d) in enumerate([(.8,0,12),(.62,0,2),(.53,.01,5),(.34,.31,1)]):
        zone=p[i*n//4:(i+1)*n//4]
        weave=sin(pi/3)*np.sin(x*2.2)*np.cos(y*1.57)
        if normal:
            zone[:,:,0]=np.clip(128+d*(.47*rng.normal(size=x.shape)+weave),0,255)
            zone[:,:,1]=np.clip(128+d*(.47*rng.normal(size=x.shape)-weave),0,255)
            zone[:,:,2]=254
        else:
            zone[:,:,0]=255
            zone[:,:,1]=np.clip(255*r+d*(rng.normal(size=x.shape)+weave),0,255)
            zone[:,:,2]=int(m*255)
    raw=b''.join(b'\0'+row.tobytes() for row in p)
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+
            chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b''))

def export(master=False):
    doc={'asset':{'version':'2.0','generator':'Incheon Island Voyage | custom traveler atelier'},
         'scene':0,'scenes':[{'nodes':[]}],'materials':[{'name':'Travel pigments','pbrMetallicRoughness':{'metallicFactor':1,'roughnessFactor':1,'metallicRoughnessTexture':{'index':1}}}],
         'meshes':[],'nodes':[],'skins':[],'animations':[],'bufferViews':[],'accessors':[]}
    data=bytearray()
    def append(k,obj):
        doc[k].append(obj)
        return len(doc[k])-1
    def acc(array,dtype,normalized=False,bounds=False):
        a=np.asarray(array,dtype=dtype)
        count=len(a); size=1 if a.ndim==1 else a.shape[1]
        data.extend(b'\0'*(-len(data)%4))
        vi=append('bufferViews',{'buffer':0,'byteOffset':len(data),'byteLength':a.nbytes})
        data.extend(a.tobytes())
        obj={'count':count,'type':{1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}[size],
             'componentType':{'<f4':5126,'<u2':5123,'u1':5121}[dtype],'bufferView':vi}
        if bounds:
            obj['min']=a.reshape(count,size).min(0).tolist();obj['max']=a.reshape(count,size).max(0).tolist()
        if normalized:obj['normalized']=True
        return append('accessors',obj)
    doc['images']=[];doc['textures']=[]
    doc['materials'][0]['normalTexture']={'index':0,'scale':.55}
    for normal in [True,False]:
        pixels=pigment_map(512 if master else 128,normal)
        data.extend(b'\0'*(-len(data)%4))
        vi=append('bufferViews',{'buffer':0,'byteOffset':len(data),'byteLength':len(pixels)})
        data.extend(pixels)
        image=append('images',{'bufferView':vi,'mimeType':'image/png'})
        append('textures',{'source':image})
    roots=doc['scenes'][0]['nodes']
    invbind=[]
    for n,(parent,p) in bones.items():
        j=append('nodes',{'name':n,'translation':(p-loc(parent) if parent else p).tolist()})
        if parent: doc['nodes'][index[parent]].setdefault('children',[]).append(j)
        else:roots.append(j)
        M=np.eye(4);M[3,:3]=-p;invbind.append(M.ravel())
    append('skins',{'joints':list(range(len(bones))),'skeleton':0,'inverseBindMatrices':acc(invbind,'<f4')})
    for level in ([-1] if master else [0,1,2]):
        g=build(level)
        p=np.asarray(g.p)
        f=np.asarray(g.f)
        tri=p[f]
        fn=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        fn/=np.maximum(np.linalg.norm(fn,axis=1,keepdims=True),1.e-15)
        normals=np.zeros_like(p)
        for k in range(3): np.add.at(normals,f[:,k],fn)
        normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1.e-15)
        # Four-channel normalized colors keep interleaved attribute alignment.
        rgb=np.clip(np.asarray(g.c),0,1)
        rgba=np.round(65535*np.column_stack([rgb,np.ones(len(rgb))]))
        attrs={'TEXCOORD_0':acc(g.uv,'<f4'),'POSITION':acc(p,'<f4',bounds=True),'NORMAL':acc(normals,'<f4'),
               'COLOR_0':acc(rgba,'<u2',True),'JOINTS_0':acc(g.j,'u1'),'WEIGHTS_0':acc(g.w,'u1',True)}
        mesh=append('meshes',{'name':'Traveler','primitives':[{'attributes':attrs,'material':0,'indices':acc(f.ravel(),'<u2')}]})
        roots.append(append('nodes',{'name':f'LOD{max(level,0)}','mesh':mesh,'skin':0}))
        print('LOD',level,len(f),'triangles',len(g.p),'verts')
    for action,dur,keys in [('Idle',4,33),('Walk',.8,33),('Wade',1.2,41),('Camera',1.1,29),('Run',.68,29)]:
        samples=np.linspace(0,1,keys)
        times=acc(samples*dur,'<f4',bounds=True)
        anim={'name':action,'channels':[],'samplers':[]}
        poses=[pose(action,t) for t in samples]
        if action!='Camera':poses[-1]=poses[0]
        for part,prop in enumerate(['translation','rotation']):
            for n in poses[0][part]:
                values=np.array([f[part][n] for f in poses])
                if part:
                    for k in range(1,len(values)):
                        if np.dot(values[k],values[k-1])<0:values[k]*=-1
                if np.allclose(values,values[0]) and (not part or np.allclose(values[0],rotation())): continue
                anim['channels'].append({'sampler':len(anim['samplers']),'target':{'node':index[n],'path':prop}})
                anim['samplers'].append({'input':times,'output':acc(values,'<f4'),'interpolation':'LINEAR'})
        append('animations',anim)
    data.extend(b'\0'*(-len(data)%4))
    doc['buffers']=[{'byteLength':len(data)}]
    info=json.dumps(doc,separators=(',',':'),allow_nan=False).encode()
    info+=b' '*(-len(info)%4)
    file=OUT/('art/masters' if master else 'public/models')/'traveler.glb'
    file.parent.mkdir(parents=True,exist_ok=True)
    file.write_bytes(struct.pack('<4s4I',b'glTF',2,len(info)+len(data)+28,len(info),0x4e4f534a)+info+struct.pack('<II',len(data),0x004e4942)+data)
    print(file.name, file.stat().st_size)

if __name__=='__main__':
    export(True)
    export(False)
