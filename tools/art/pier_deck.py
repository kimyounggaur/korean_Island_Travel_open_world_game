"""A001 remastered three-metre wooden pier panel and self-contained PBR atlas.

Coordinate contract: +Y up, top centre at origin, +Z along the pier. The
game stretches only Z. Fasteners are worn, low-contrast material details,
so elongated end panels never gain raised or distorted bolt geometry.
Run python tools/art/pier_deck.py to rebuild just A001.
"""
from __future__ import annotations

import io
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
N_BOARDS = 14
# Each rectangle includes a padded border (texture coordinates use its interior).
TOP = (.009, .009, .991, .687)
SIDE = (.009, .714, .631, .991)
END = (.655, .714, .991, .991)


def noise(rng, shape, sx, sy):
    field = gaussian_filter(rng.standard_normal(shape), (max(.13, sy), max(.13, sx)), mode='reflect')
    return np.clip((field-field.mean()) / max(1e-7, field.std()), -3.5, 3.5)


def wood(rng, h, w, long, wide, base, topside=False):
    """Weathered timber: flowing growth lines, knots, salt bleaching and splits.

    Return base colour, physical relief and packed AO/roughness/metal.
    Grain runs across the board (local X), not along the pier's stretch axis.
    """
    x, z = np.meshgrid((np.arange(w)+.5)/w*long, (np.arange(h)+.5)/h*wide)
    shape = x.shape
    broad = noise(rng, shape, w*.09, h*.18)
    grain = noise(rng, shape, w*.11, h*.014)
    scratch = noise(rng, shape, w*.027, h*.005)
    pores = noise(rng, shape, w*.002, h*.002)
    # Long, staggered fibres and ring flow around a few tight knots.
    phase = z*46 + .46*np.sin(x*3.7 + rng.uniform(0, 2*math.pi) + z*11) \
        + .26*np.sin(x*9.6-z*7.3+rng.uniform(0,math.tau)) + .18*broad + .13*grain
    knot_mask = np.zeros(shape)
    for _ in range(rng.integers(1, 3)):
        kx, kz = rng.uniform(.20, long-.20), rng.uniform(.14*wide, .86*wide)
        scale = rng.uniform(.014, .026)
        radius = np.sqrt(((x-kx)*.32)**2+(z-kz)**2)
        influence = np.exp(-((x-kx)/.19)**2-((z-kz)/.075)**2)
        ring = np.cos(radius/scale*math.tau)
        phase += .73*np.sign(z-kz)*influence
        knot_mask += np.exp(-(radius/(scale*.95))**2)*.97 + np.maximum(ring-.16,0)*influence*.45
    growth = np.maximum((np.cos(phase*math.tau)-.59)/.41, 0)
    splits = np.clip((scratch-.89)*.36, 0, .7) * np.clip(grain+.6,0,1)
    if topside:
        for side in (0,1):
            extent=rng.uniform(.08,.24)
            depth=x if side==0 else long-x
            center=rng.uniform(.20,.80)*wide
            split=np.exp(-((z-center+.003*broad+.002*np.sin(depth*19))/.0018)**2)
            splits+=np.maximum(0,1-depth/extent)*split*.85
    bleach = (1-.28*np.abs(x/long-.5)) * np.maximum(broad+.35,0)
    edge = np.exp(-np.minimum(z, wide-z)/.006)
    # board edges lose pigment and trap dust; the wear remains subtle and dry.
    shade = 5*broad + 4.6*grain + 2.8*pores + 1.8*bleach-13*growth-17*splits-30*knot_mask-14*edge
    if topside:
        shade += 5*np.exp(-((x-long*.5)/(.28*long))**2)
    color = np.asarray(base,dtype=float) + shade[...,None]*np.array([1,.91,.77])
    relief = .00021*grain + .000075*pores - .00022*growth - .00035*splits - .00065*knot_mask - .00055*edge
    rough = np.clip(.82 + .033*broad + .022*pores + .065*growth, .68, .96)
    metal = np.zeros(shape)
    ao = np.clip(1-.09*growth-.15*edge-.12*knot_mask, .72, 1.)
    if topside:
        for bx in (.23, 2.77):
            a=x-bx; b=z-wide*.5
            r=np.hypot(a,b)
            # Low-contrast dark nickel fastener heads. No added geometry or
            # hard bright rims: the two shortened/stretched end panels remain credible.
            halo=np.exp(-((r-.021)/.010)**2)*.34
            color=color*(1-halo[...,None])+np.array([121,94,73])*halo[...,None]
            head=np.clip((.0175-r)/.0028,0,1)
            worn=np.stack([113+5*pores,106+5*pores,95+4*pores],axis=-1)
            color=color*(1-head[...,None])+worn*head[...,None]
            slot=np.clip((.0028-np.abs(b*.87+a*.5))/.0013,0,1)*head
            color-=slot[...,None]*20
            relief+=.00037*head-.00019*slot
            rough=rough*(1-head)+.56*head
            metal=.46*head+metal*(1-head)
            ao=np.maximum(.65,ao-.13*halo-.05*slot)
    return color,relief,np.stack([ao,rough,metal],axis=-1)


def finish(data, width, height):
    color, relief, orm = data
    d_v,d_u=np.gradient(relief,height/relief.shape[0],width/relief.shape[1])
    normal=np.stack([-d_u,d_v,np.ones_like(d_u)],axis=-1)
    normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    return [np.clip(color,0,255).astype(np.uint8),
            np.clip((normal*.5+.5)*255,0,255).astype(np.uint8),
            np.clip(orm*255,0,255).astype(np.uint8)]


def make_atlas(res):
    rng=np.random.default_rng(1012026)
    images=[np.zeros((res,res,3),np.uint8) for _ in range(3)]
    for image, value in zip(images,([158,125,94],[128,128,255],[255,214,0])):
        image[:]=value
    def region(rect):
        return tuple(round(value*res) for value in rect)
    def paste(rect, values):
        x0,y0,x1,y1=region(rect)
        # Copy outwards 4 texels so mipmapped sampling of a face never
        # immediately reaches the unrelated atlas regions.
        pad=min(4,x0,y0,res-x1,res-y1)
        for dst, value in zip(images,values):
            dst[y0-pad:y1+pad,x0-pad:x1+pad]=np.pad(value,((pad,pad),(pad,pad),(0,0)),mode='edge')
    x0,y0,x1,y1=region(TOP)
    rows=np.linspace(0,y1-y0,N_BOARDS+1,dtype=int)
    top=[np.empty((y1-y0,x1-x0,3),np.uint8) for _ in range(3)]
    # Muted, individually cut boards. The texture also provides the small
    # seams retained by the single-slab distant geometry.
    colors=np.array([[181,137,96], [187,148,107], [172,131,94], [192,152,109],
        [177,137,99], [184,143,100], [169,130,95], [190,148,105],
        [185,142,100], [174,135,96], [180,141,101], [193,151,110],
        [173,132,91], [191,148,105]])
    for i,base in enumerate(colors):
        hh=rows[i+1]-rows[i]
        for dst,src in zip(top,finish(wood(rng,hh,x1-x0,3.,3./N_BOARDS,base,True),3.,3./N_BOARDS)):
            dst[rows[i]:rows[i+1]]=src
    paste(TOP,top)
    x0,y0,x1,y1=region(SIDE)
    paste(SIDE,finish(wood(rng,y1-y0,x1-x0,3.,1.,[151,112,79]),3.,1.))
    x0,y0,x1,y1=region(END)
    h,w=y1-y0,x1-x0
    z,x=np.mgrid[0:h,0:w]
    a=(x+.5)/w-.52; b=(z+.5)/h+.19
    broad=noise(rng,(h,w),w*.06,h*.08)
    fine=noise(rng,(h,w),w*.012,h*.014)
    radius=np.sqrt((a+.014*broad)**2+(b*.67)**2)
    rings=np.maximum((np.cos(math.tau*(radius*17+.13*broad))-.27)/.73,0)
    checks=np.exp(-((a-.26*b-.015*broad)/.011)**2)*np.clip((b-.57)*2.2,0,.9)
    shade=5*broad+4*fine-17*rings-36*checks
    color=np.array([145,105,73])+shade[...,None]*np.array([1,.86,.72])
    relief=.00014*fine-.00025*rings-.0004*checks
    orm=np.stack([1-.07*rings-.15*checks,np.clip(.86+.02*broad,0,1),np.zeros_like(rings)],axis=-1)
    paste(END,finish((color,relief,orm),.3,.3))
    return [Image.fromarray(i) for i in images]


def compress(images, quality, reduced=False):
    result=[]
    for i,image in enumerate(images):
        out=io.BytesIO()
        # Normal and ORM contain much less low-frequency information than
        # base colour and need no extra resolution in the game.
        if reduced and i:
            factor=.72 if i==1 else .55
            res=round(image.width*factor/8)*8
            image=image.resize((res,res),Image.Resampling.LANCZOS)
        image.save(out,'JPEG',quality=max(38, quality-5*i),subsampling=2 if i==0 else 0,optimize=True)
        result.append(out.getvalue())
    return result


def uv(rect, u, v):
    x,y,X,Y=rect
    return x+(X-x)*np.clip(u,0,1), y+(Y-y)*np.clip(v,0,1)


class DeckMesh:
    """Hard-faced beam meshes, one combined primitive for each LOD."""
    def __init__(self,lod):
        self.lod=lod
        self.master=lod<0
        self.vertices=[]
        self.indices=[]

    def polygon(self, points, mapping, shade=1.):
        p=np.asarray(points,dtype=float)
        n=np.cross(p[1]-p[0],p[2]-p[0]); n/=np.linalg.norm(n)
        start=len(self.vertices)
        self.vertices.extend((*v,*n,shade,shade,shade,*mapping(v)) for v in p)
        for i in range(1,len(p)-1):
            self.indices.extend([start,start+i,start+i+1])

    def timber(self,x0,x1,y0,y1,z0,z1, bevel=0., plank=False, along='x', shade=1.):
        # A closed prism with shallow bevels. Full-width middle rings close
        # the seams; the real top never crosses y=0.
        if self.master and bevel:
            profile=[(y0,bevel),(y0+.17*bevel,.50*bevel),(y0+.50*bevel,.17*bevel),
                     (y0+bevel,0.),(y1-bevel,0.),(y1-.50*bevel,.17*bevel),
                     (y1-.17*bevel,.50*bevel),(y1,bevel)]
        elif bevel:
            profile=[(y0,bevel),(y0+bevel,0.),(y1-bevel,0.),(y1,bevel)]
        else:
            profile=[(y0,0.),(y1,0.)]
        rings=[[(x0+d,y,z0+d),(x0+d,y,z1-d),(x1-d,y,z1-d),(x1-d,y,z0+d)] for y,d in profile]

        def top(p):
            x,y,z=p
            return uv(TOP, (x+1.5)/3, (z+1.5)/3)
        def long_uv(p):
            x,y,z=p
            u=(x-x0)/(x1-x0) if along=='x' else (z-z0)/(z1-z0)
            return uv(SIDE,u,(y1-y)/(y1-y0)*.62+.2)
        def end_uv(p):
            x,y,z=p
            u=(z-z0)/(z1-z0) if along=='x' else (x-x0)/(x1-x0)
            return uv(END,u,(y1-y)/(y1-y0))
        def base_uv(p):
            x,y,z=p
            u=(x-x0)/(x1-x0) if along=='x' else (z-z0)/(z1-z0)
            v=(z-z0)/(z1-z0) if along=='x' else (x-x0)/(x1-x0)
            return uv(SIDE,u,.18+.63*v)

        self.polygon(rings[0][::-1],base_uv,shade*.83)
        self.polygon(rings[-1],top if plank else base_uv,shade)
        for i,(a,b) in enumerate(zip(rings,rings[1:])):
            for j in range(4):
                k=(j+1)%4
                is_end=(j%2==0)==(along=='x')
                mapping=end_uv if is_end else long_uv
                val=shade*(.83 if is_end else .95)
                # Top bevel: the same grain flows over the softened lip.
                if plank and i==len(rings)-2:
                    mapping=top; val=shade*.98
                self.polygon([a[j],a[k],b[k],b[j]],mapping,val)

    def validate(self):
        a=np.asarray(self.vertices,float)
        pos=a[:,:3]; norms=a[:,3:6]; tri=np.asarray(self.indices,dtype=int).reshape(-1,3)
        assert np.isfinite(a).all()
        assert np.allclose(np.linalg.norm(norms,axis=-1),1)
        assert np.all(a[:,9:11]>=0) and np.all(a[:,9:11]<=1)
        cross=np.cross(pos[tri[:,1]]-pos[tri[:,0]],pos[tri[:,2]]-pos[tri[:,0]])
        assert (np.linalg.norm(cross,axis=-1)>1e-12).all()
        assert (np.einsum('ij,ij->i',cross,norms[tri[:,0]])>0).all()
        assert np.allclose(pos.max(axis=0),[1.5,0,1.5])
        assert np.allclose(pos.min(axis=0)[[0,2]],[-1.5,-1.5])
        assert pos.min(axis=0)[1]>=-.408
        if not self.master:
            assert len(tri)<=[620,130,20][self.lod]


def mesh(lod):
    m=DeckMesh(lod)
    if lod==2:
        m.timber(-1.5,1.5,-.326,0,-1.5,1.5,plank=True)
    else:
        boards=14 if lod<1 else 7
        for k in range(boards):
            z0=-1.5+3*k/boards; z1=-1.5+3*(k+1)/boards
            m.timber(-1.5,1.5,-.11,0,z0,z1,bevel=.0055 if lod<1 else 0.,plank=True)
        for x in (-1.266,1.266):
            m.timber(x-.115,x+.115,-.326,-.105,-1.5,1.5,
                     bevel=.009 if m.master else 0.,along='z',shade=.90)
        if lod<1:
            m.timber(-.0965,.0965,-.288,-.108,-1.5,1.5,
                     bevel=.008 if m.master else 0.,along='z',shade=.89)
            for z in (-1.15,1.15):
                m.timber(-1.46,1.46,-.407,-.322,z-.095,z+.095,
                         bevel=.008 if m.master else 0.,shade=.91)
    m.validate()
    return m


def build():
    from harbor import write_glb
    models=[mesh(i) for i in range(3)]
    master=mesh(-1)
    # A high-resolution bake for editing. The web atlas preserves the same
    # grain, pigment and hardware with fewer pixels and one PBR material.
    size=write_glb('pier_deck',[master],compress(make_atlas(1536),95),ROOT/'art/masters/pier_deck.glb')
    print('A001 master',len(master.indices)//3,size)
    # Maximise texture quality within the existing web byte budget.
    atlas=make_atlas(704)
    out=ROOT/'public/models/pier_deck.glb'
    for quality in range(91,47,-2):
        size=write_glb('pier_deck',models,compress(atlas,quality,reduced=True),out)
        if size<=140*1024:
            break
    else:
        raise RuntimeError('A001 game GLB exceeds 140 KiB')
    print('A001 web',[len(m.indices)//3 for m in models],size,'JPEG quality',quality)


if __name__=='__main__':
    build()
