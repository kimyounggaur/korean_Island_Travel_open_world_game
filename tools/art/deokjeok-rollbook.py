"""Original analytic diagrams for the fictional training harbor, not navigation charts."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
W,H=512,1024
OUT=Path(__file__).resolve().parents[2]/'public'/'rollbook'
FONT='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
INK='#173b46'; WATER='#5e9ca2'; LAND='#c3c8a4'; PAPER='#f7ead1'; TEAL='#398985'; ORANGE='#d16b42'; WOOD='#ae7751'
def font(size): return ImageFont.truetype(FONT,size,index=1)
def txt(d,xy,s,size=24,c=INK): d.text(xy,s,fill=c,font=font(size),anchor='mm')
def line(d,points,color=INK,width=8): d.line(points, fill=color,width=width,joint='curve')
def arrow(d,a,b,c=INK,w=8):
    import math
    line(d,[a,b],c,w); x,y=b; h=math.atan2(y-a[1],x-a[0]); k=20
    d.polygon([b,(x-k*math.cos(h-.65),y-k*math.sin(h-.65)),(x-k*math.cos(h+.65),y-k*math.sin(h+.65))],fill=c)
def flag(d,x,y,s=1):
    # Common fork silhouette and pine motif, with two white diagonal sprigs.
    pts=[(x,y),(x+int(130*s),y),(x+int(110*s),y+int(30*s)),(x+int(130*s),y+int(60*s)),(x,y+int(60*s))]
    d.polygon(pts,fill=TEAL,outline=INK)
    a=(x+int(34*s),y+int(45*s)); b=(x+int(86*s),y+int(13*s))
    line(d,[a,b],PAPER,max(2,int(6*s)))
    for dx,dy in [(48,36),(60,29),(72,22)]:
        p=(x+int(dx*s),y+int(dy*s))
        line(d,[(p[0],p[1]-int(17*s)),p,(p[0]+int(18*s),p[1]+int(7*s))],PAPER,max(2,int(4*s)))
def boat(d,x,y,s=1,direction='up'):
    # schematic from above
    py=lambda a: int(y+a*s*(1 if direction=='up' else -1))
    px=lambda a: int(x+a*s)
    d.polygon([(px(0),py(-48)),(px(24),py(-10)),(px(23),py(47)),(px(-23),py(47)),(px(-24),py(-10))],fill=PAPER,outline=INK,width=3)
    d.rounded_rectangle((px(-15),min(py(14),py(35)),px(15),max(py(14),py(35))),6,fill=TEAL,outline=INK)
    d.ellipse((px(-5),min(py(-4),py(7)),px(5),max(py(-4),py(7))),fill=ORANGE)
def building(d,x,y,s=1):
    d.rectangle((x-int(55*s),y-int(5*s),x+int(55*s),y+int(65*s)),fill='#e2b984',outline=INK,width=3)
    d.polygon([(x-int(66*s),y),(x,y-int(45*s)),(x+int(66*s),y)],fill=WOOD,outline=INK,width=3)
    d.rectangle((x-int(14*s),y+int(22*s),x+int(14*s),y+int(65*s)),fill=INK)
def panel(name,title,subtitle,draw):
    im=Image.new('RGB',(W,H),PAPER); d=ImageDraw.Draw(im)
    d.rounded_rectangle((22,22,490,1002),32,fill='#fff8e6',outline='#d4be9f',width=3)
    txt(d,(256,80),'덕적도 · 게임 연습 구역',23,TEAL);txt(d,(256,142),title,39)
    d.rounded_rectangle((42,204,470,866),22,fill=WATER)
    draw(d)
    txt(d,(256,922),subtitle,22);txt(d,(256,965),'창작 도식 · 실제 운항 안내 아님',18,'#6d746c')
    im.save(OUT/(name+'.webp'),quality=88,method=6)
def travel(d):
    d.ellipse((68,257,235,430),fill=LAND,outline=INK,width=3); d.ellipse((289,626,436,808),fill=LAND,outline=INK,width=3)
    txt(d,(150,345),'대이작도',28);txt(d,(360,722),'덕적도',28)
    arrow(d,(201,419),(315,620),PAPER,12);boat(d,267,522,.85,'down')
    txt(d,(255,578),'바다 시각 +30분',24,PAPER)
def berth(d):
    d.rectangle((327,218,455,850),fill=LAND);d.rectangle((188,481,353,528),fill='#d4b28b',outline=INK,width=4)
    boat(d,166,378,1.2,'up');boat(d,166,640,1.2,'down')
    arrow(d,(116,700),(114,425),PAPER,10);arrow(d,(115,420),(164,350),PAPER,10)
    arrow(d,(166,590),(166,536),PAPER,10)
    txt(d,(257,795),'원래 사다리로 복귀',24,PAPER)
def make(d):
    d.rectangle((61,229,450,848),fill='#dcb68e')
    flag(d,85,319,2.6); flag(d,85,548,2.6)
    d.rounded_rectangle((201,455,311,527),15,fill=WOOD,outline=INK,width=3)
    txt(d,(256,274),'한 장은 배에',28);txt(d,(256,754),'한 장은 공방에',28)
def cabin(d):
    d.polygon([(76,328),(256,250),(438,328),(438,680),(256,810),(76,680)],fill='#d4ab78',outline=INK,width=3)
    d.polygon([(76,328),(256,250),(256,650),(76,680)],fill='#e9d6b2',outline=INK,width=3)
    d.polygon([(256,250),(438,328),(438,680),(256,650)],fill='#f4e2bc',outline=INK,width=3)
    d.rounded_rectangle((99,364,225,456),6,fill=WOOD);d.rectangle((107,372,217,448),fill=WATER)
    flag(d,282,365,.95)
    d.rectangle((286,540,409,557),fill=WOOD);d.rectangle((287,543,306,588),fill=WOOD)
    d.polygon([(305,539),(321,485),(337,539)],fill=PAPER,outline=INK);d.ellipse((371,511,394,534),fill=TEAL)
    d.rectangle((182,624,367,719),fill=WOOD,outline=INK,width=4)
    txt(d,(256,785),'벽 · 선반 · 책상',24)
def return_flag(d):
    d.rectangle((286,218,452,850),fill=LAND);building(d,362,433,1.15)
    line(d,[(310,427),(310,605)],WOOD,10);flag(d,309,437,.95)
    boat(d,134,634,1.25)
    flag(d,88,696,.68);arrow(d,(148,550),(278,444),PAPER,9)
    txt(d,(170,318),'접근하면',26,PAPER); txt(d,(166,363),'같은 무늬',27,PAPER)
    txt(d,(257,795),'조종은 계속 내 손으로',23,PAPER)
def walk(d):
    d.rectangle((54,215,458,851),fill=LAND)
    line(d,[(104,736),(163,628),(246,574),(363,465),(322,286)],PAPER,34)
    for x,y in [(100,305),(170,393),(343,341),(353,635)]:
        d.rectangle((x-5,y,x+5,y+42),fill=WOOD); d.polygon([(x,y-50),(x-38,y+14),(x+38,y+14)],fill='#426c57',outline=INK)
    for x,y in [(325,265),(350,292),(293,282)]:d.ellipse((x-19,y-12,x+19,y+12),fill='#748985',outline=INK)
    arrow(d,(330,405),(241,537),ORANGE,9);arrow(d,(241,565),(119,713),ORANGE,9)
    d.ellipse((82,729,128,775),outline=ORANGE,width=8);txt(d,(185,798),'마른 길로 귀환',22)
panel('dj-travel','다른 바다로','해도에서 이동을 선택하세요',travel)
panel('dj-berth','사다리에 대기','물때와 방향을 다시 확인',berth)
panel('dj-flags','천 두 장 만들기','같은 도안으로 두 곳을 연결',make)
panel('dj-cabin','배와 선실 꾸미기','정박 중에 여섯 자리 편집',cabin)
panel('dj-return','다시 입항하기','공방의 짝 깃발을 찾아요',return_flag)
panel('dj-observe','관찰하고 돌아오기','열린 마른 길만 걸어요',walk)
