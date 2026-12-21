"""A59–A62: original educational diagrams for the fictional Soijak studio.
No real-world geodata, fonts, stock art or external assets. Regenerate with Pillow.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import math
import random

ROOT = Path(__file__).resolve().parents[2] / 'public' / 'rollbook'
W, H = 720, 900
S = 2
INK = '#35464b'
PAPER = '#fbefd8'
CREAM = '#fff9e9'
SEA = '#83bcbf'
DEEP = '#538f9f'
SKY = '#dfece5'
MINT = '#69aa99'
PINE = '#467d70'
SAND = '#e4cfab'
WOOD = '#a28664'
ORANGE = '#c57840'
RED = '#b75649'
GOLD = '#d7aa55'
WHITE = '#fff9ed'

class Canvas:
    def __init__(self):
        self.im = Image.new('RGB', (W*S,H*S), PAPER)
        self.d = ImageDraw.Draw(self.im)
    def coords(self, a): return tuple(int(n*S) for n in a)
    def poly(self, ps, fill, outline=None, width=2):
        p=[self.coords(q) for q in ps]; self.d.polygon(p, fill=fill)
        if outline: self.d.line(p+[p[0]], fill=outline, width=width*S, joint='curve')
    def line(self, ps, fill=INK, width=2): self.d.line([self.coords(q) for q in ps],fill=fill,width=width*S,joint='curve')
    def rect(self, b, fill, outline=None, width=2, r=0):
        if r: self.d.rounded_rectangle(self.coords(b),radius=r*S,fill=fill,outline=outline,width=width*S)
        else: self.d.rectangle(self.coords(b),fill=fill,outline=outline,width=width*S)
    def oval(self, b, fill, outline=None,width=2): self.d.ellipse(self.coords(b),fill=fill,outline=outline,width=width*S)
    def arc(self,b,start,end,fill=INK,width=2): self.d.arc(self.coords(b),start,end,fill,width=width*S)
    def arrow(self, ps, fill=ORANGE, width=5):
        self.line(ps,fill,width); x,y=ps[-1]; a,b=ps[-2]; rad=math.atan2(y-b,x-a); l=20
        self.poly([(x,y), (x-l*math.cos(rad-.55),y-l*math.sin(rad-.55)), (x-l*math.cos(rad+.55),y-l*math.sin(rad+.55))],fill)
    def save(self, name):
        im=self.im.resize((W,H),Image.Resampling.LANCZOS)
        # Low-amplitude print texture, deterministic and subtle enough not to obscure the diagram.
        random.seed(71)
        px=im.load()
        for _ in range(19000):
            x,y=random.randrange(W),random.randrange(H); p=px[x,y]; v=random.choice([-4,-2,2,4]); px[x,y]=tuple(max(0,min(255,i+v)) for i in p)
        im.save(ROOT / f'{name}.webp','WEBP', quality=82, method=6)

def background(c, y=35):
    c.rect((34,y,686,866),CREAM,'#d8c9a9',2,r=20)
    c.oval((58,y+20,68,y+30),MINT); c.oval((652,y+20,662,y+30),MINT)

def waves(c,x0,y0,x1,y1,gap=34):
    for i,y in enumerate(range(y0,y1,gap)):
        for x in range(x0+13+(i%2)*16,x1-30,61):
            c.line([(x,y),(x+11,y-2),(x+24,y)],'#d2e7df',2)

def gull(c,x,y,s=1):
    c.line([(x-17*s,y-3*s),(x-6*s,y-5*s),(x,y),(x+6*s,y-5*s),(x+17*s,y-3*s)],INK,2)

def boat(c,x,y,s=1):
    # Original simplified exploration boat, seen from its starboard side.
    p=lambda a,b:(x+a*s,y+b*s)
    c.poly([p(-62,1),p(63,1),p(43,30),p(-46,30)],CREAM,INK,2)
    c.line([p(-51,19),p(51,19)],ORANGE,4)
    c.poly([p(-15,0),p(-15,-34),p(27,-34),p(43,-3)],WHITE,INK)
    c.poly([p(-6,-26),p(23,-26),p(35,-7),p(-6,-7)],DEEP,INK)
    c.line([p(-3,-34),p(-3,-46)],INK,2)
    c.poly([p(-3,-46),p(17,-40),p(-3,-37)],MINT,INK)

def studio(c,x,y,s=1):
    p=lambda a,b:(x+a*s,y+b*s)
    c.poly([p(-73,32),p(-73,-27),p(58,-27),p(58,32)],CREAM,INK)
    c.poly([p(58,32),p(83,14),p(83,-39),p(58,-27)],SAND,INK)
    c.poly([p(-89,-25),p(-12,-84),p(83,-39),p(68,-24),p(-12,-67),p(-66,-24)],MINT,INK)
    c.rect((*p(-53,-18),*p(-22,17)),SEA,INK)
    c.rect((*p(2,-18),*p(32,32)),WOOD,INK)
    c.oval((*p(22,5),*p(26,9)),CREAM)
    c.line([p(-37,-17),p(-37,17)],INK,1)
    c.line([p(-51,0),p(-24,0)],INK,1)

def paper(c,x,y,s=1):
    p=lambda a,b:(x+a*s,y+b*s)
    c.poly([p(-17,-13),p(9,-13),p(17,-5),p(17,14),p(-17,14)],WHITE,INK)
    c.line([p(9,-13),p(9,-5),p(17,-5)],INK,1)
    c.line([p(-8,2),p(6,2)],SEA,2)

def sign(c,x,y,s=1):
    p=lambda a,b:(x+a*s,y+b*s)
    c.line([p(0,0),p(0,40)],WOOD,5)
    c.poly([p(-30,-19),p(15,-19),p(30,0),p(15,19),p(-30,19)],ORANGE,INK)
    c.poly([p(11,-14),p(-7,-14),p(-7,-5),p(-20,-5),p(-20,4),p(-7,4),p(-7,13)],WHITE)

def landscape(c,x,y,w,h,high=False,aerial=False):
    # One camera position per panel; high/low changes only water and exposed sandbank.
    c.rect((x,y,x+w,y+h),SKY,INK,2)
    horizon=y+int(h*(.23 if aerial else .42))
    c.rect((x+2,horizon,x+w-2,y+h-2),SEA)
    c.poly([(x+1,horizon+4),(x+w*.13,horizon-h*.10),(x+w*.23,horizon-h*.08),(x+w*.32,horizon+5)],PINE)
    c.poly([(x+w*.64,horizon),(x+w*.74,horizon-h*.07),(x+w*.87,horizon-h*.09),(x+w-1,horizon-4),(x+w-1,horizon+9)],MINT)
    cy=horizon+h*.29
    c.poly([(x+w*.2,cy),(x+w*.42,cy-h*.07),(x+w*.67,cy-h*.04),(x+w*.78,cy+h*.015),(x+w*.58,cy+h*.075),(x+w*.29,cy+h*.09)],DEEP if high else SAND,None)
    if not high: c.line([(x+w*.24,cy),(x+w*.42,cy-h*.07),(x+w*.67,cy-h*.04),(x+w*.75,cy)],INK,1)
    for k in range(3):
        yy=y+h*(.67+k*.10)
        for xx in [x+w*.08,x+w*.46]: c.line([(xx,yy),(xx+w*.15,yy-2),(xx+w*.28,yy)],'#d2e7df',2)
    gull(c,x+w*.66,y+h*.12,max(.45,w/600))

def yard():
    c=Canvas(); background(c)
    c.rect((58,88,662,534),SKY,INK,2,r=8)
    c.rect((60,268,660,532),SEA)
    c.poly([(60,236),(165,194),(278,214),(401,179),(510,202),(660,172),(660,400),(590,381),(512,410),(445,373),(352,392),(280,349),(180,377),(60,341)],SAND,INK)
    c.poly([(60,236),(165,194),(278,214),(401,179),(510,202),(660,172),(660,219),(518,259),(390,232),(267,265),(154,240),(60,283)],MINT)
    studio(c,409,257,1)
    # Gangway to shore and the original ladder, never a new berth.
    c.poly([(255,351),(307,359),(282,516),(218,516)],WOOD,INK)
    for y in range(375,516,16): c.line([(250-(y-375)*.24,y),(300-(y-375)*.19,y)],SAND,2)
    c.line([(232,476),(229,524)],INK,4); c.line([(250,476),(247,524)],INK,4)
    for y in (482,493,504,515): c.line([(231,y),(248,y)],INK,3)
    waves(c,65,414,217,520,30); waves(c,321,424,658,518,30)
    boat(c,130,483,1)
    # Mark the winding but reversible paper trail.
    for x,y in [(285,329),(327,306),(362,309)]: paper(c,x,y,.7)
    sign(c,309,350,.8)
    c.arrow([(352,329),(320,344),(289,362),(269,405),(239,474)],ORANGE,4)
    gull(c,110,147); gull(c,175,125,.65)
    # Two vignettes communicate the outward and return choices at thumbnail size.
    c.rect((58,558,350,840), '#e3eee4',INK,2,r=8)
    c.rect((370,558,662,840), '#e3eee4',INK,2,r=8)
    studio(c,199,655,.95); paper(c,197,750,1.2)
    c.arrow([(197,802),(197,775)],MINT,5)
    sign(c,516,634,1.05); boat(c,512,773,1)
    c.arrow([(516,692),(516,735)],ORANGE,5)
    c.save('soijak-yard')

def tides():
    c=Canvas(); background(c)
    # Two photos aligned to the same edges; a lifted tracing paper corner.
    c.rect((90,95,630,460),SAND,INK,2,r=8)
    landscape(c,113,118,494,298,high=True)
    c.rect((104,444,616,824),SAND,INK,2,r=8)
    landscape(c,127,467,466,297,high=False)
    # translucent-looking tracing sheet, same shoreline drawn in pencil.
    c.poly([(127,467),(593,467),(593,675),(505,764),(127,764)], '#f3e7c9',INK,2)
    c.line([(129,536),(188,508),(234,514),(277,536)],'#779084',3)
    c.line([(430,535),(467,515),(531,509),(591,533)],'#779084',3)
    c.line([(222,655),(304,630),(439,640),(480,658),(397,676),(264,680),(222,655)],'#9a8060',3)
    c.poly([(505,764),(505,691),(593,675)],WHITE,INK)
    # Lifted corner and visible hand; near-black stroke is pencil, not an actual contour prediction.
    c.poly([(690,700),(655,662),(615,671),(581,686),(570,703),(588,716),(610,709),(625,741),(649,773),(690,790)], '#e6b98e',INK,2)
    c.line([(616,708),(625,691),(650,688)],INK,2)
    c.arrow([(537,733),(550,627),(580,566)],ORANGE,4)
    c.oval((61,420,92,451),DEEP); c.oval((61,794,92,825),SAND,INK)
    c.line([(65,435),(88,435)],CREAM,3); c.line([(65,808),(88,808)],INK,2)
    c.save('soijak-tides')

def views():
    c=Canvas(); background(c)
    # Side-by-side panorama panels, deliberately different horizon heights.
    for x in (56,367): c.rect((x,88,x+297,465),SAND,INK,2,r=8)
    landscape(c,70,103,269,250,high=False,aerial=False)
    landscape(c,381,103,269,250,high=False,aerial=True)
    # Foreground water buoy at sea/railing at the elevated viewpoint.
    c.oval((116,291,148,311),ORANGE,INK); c.poly([(122,296),(126,267),(138,267),(143,296)],RED,INK)
    c.line([(132,267),(132,256)],INK,2)
    for x in (393,496,631): c.line([(x,324),(x,350)],WOOD,4)
    c.line([(383,324),(649,324)],WOOD,7)
    boat(c,200,408,.65)
    c.poly([(435,430),(512,370),(598,430)],PINE,INK)
    c.line([(510,370),(510,426)],WOOD,5); c.line([(485,396),(535,396)],WOOD,5)
    # Sketches of the two separate positions below; never imply one camera or a bridge.
    c.rect((56,498,353,840),SKY,INK,2,r=8); c.rect((367,498,664,840),SKY,INK,2,r=8)
    c.rect((58,640,351,838),SEA); waves(c,70,680,347,825,34)
    boat(c,198,705,.9); c.oval((269,656,294,672),ORANGE,INK)
    c.line([(282,657),(282,644)],INK,3); c.arrow([(185,658),(251,608),(307,598)],PINE,4)
    c.poly([(369,659),(433,579),(500,559),(575,608),(662,593),(662,838),(369,838)],SAND,INK)
    c.poly([(369,659),(433,579),(500,559),(529,582),(455,603),(394,691),(369,731)],MINT)
    c.rect((469,594,548,609),WOOD,INK)
    c.line([(480,594),(480,564)],WOOD,5); c.line([(535,594),(535,564)],WOOD,5); c.line([(475,564),(540,564)],WOOD,6)
    c.arrow([(508,551),(557,532),(615,532)],PINE,4)
    c.save('soijak-views')

def mail():
    c=Canvas(); background(c)
    c.rect((58,86,662,343), '#e0ece4',INK,2,r=8)
    # The raised flag is separate and the letter is visible through the open flap.
    c.line([(318,242),(318,316)],WOOD,15)
    c.rect((219,153,449,252),RED,INK,3,r=45)
    c.oval((213,155,285,252),'#963e36',INK,2)
    c.poly([(219,245),(284,245),(252,280),(191,280)],RED,INK)
    c.rect((230,205,287,236),WHITE,INK); c.line([(232,208),(259,225),(285,208)],INK,2)
    c.line([(412,163),(412,113)],ORANGE,8); c.poly([(414,111),(457,111),(457,143),(414,143)],GOLD,INK)
    c.oval((404,154,420,170),INK)
    c.arrow([(510,220),(499,146),(458,122)],ORANGE,4)
    c.rect((58,361,662,603), '#e8ddc4',INK,2,r=8)
    # Outdoor rack, two real clips and postcard with a folded triangular bookmark.
    c.line([(143,395),(143,583)],WOOD,12); c.line([(576,395),(576,583)],WOOD,12); c.line([(143,410),(576,410)],INK,4)
    c.rect((221,420,500,565),WHITE,INK,2)
    landscape(c,233,432,255,120,high=False)
    for x in (235,465):
        c.rect((x,399,x+20,442),GOLD,INK,2,r=3); c.line([(x+9,407),(x+9,433)],WOOD,2)
    c.poly([(450,422),(480,453),(438,453)],MINT,INK); c.line([(450,422),(459,443),(438,453)],INK,1)
    # Cabin interior: framed card (no rack clips), ocean through a round porthole.
    c.rect((58,621,662,840), '#dce9dd',INK,2,r=8)
    c.rect((82,651,367,817),WOOD,INK,2,r=6); c.rect((100,669,349,799),CREAM,INK)
    landscape(c,110,679,229,110,high=False)
    c.oval((420,649,625,822),WOOD,INK,3); c.oval((437,667,608,804),SKY,INK,2)
    c.poly([(441,746),(483,739),(518,750),(563,739),(603,748),(589,777),(568,792),(521,801),(476,787),(450,770)],SEA)
    c.line([(455,752),(491,748),(530,753),(586,749)],CREAM,3)
    c.save('soijak-mail')

if __name__ == '__main__':
    ROOT.mkdir(parents=True,exist_ok=True)
    for f in [yard,tides,views,mail]: f()
