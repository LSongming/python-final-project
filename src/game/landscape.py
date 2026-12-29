"""Procedural karst valley, timber temples and floating islands."""
from math import sin, cos, tau
from random import Random
import numpy as np
from . import grove


class Mesh:
    def __init__(self, seed=0):
        self.tris = []
        self.r = Random(seed)

    def face(self, a, b, c, color, d=None):
        self.tris.append((a,b,c,color))
        if d is not None:
            self.tris.append((c,d,a,color))

    def bake(self):
        t = np.asarray(self.tris, dtype='f4')
        p = t[:, :3]                                   # (T, 3, 3)
        face_n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        face_n /= np.maximum(np.linalg.norm(face_n, axis=1, keepdims=True), 1e-7)

        # Smooth vertex-averaged normals per quantized spatial point for silky anime shading
        flat_p = p.reshape(-1, 3)
        flat_n = np.repeat(face_n, 3, axis=0)
        keys = np.round(flat_p * 40.0).astype(np.int64)
        _, inv = np.unique(keys, axis=0, return_inverse=True)
        smooth_n = np.zeros((inv.max() + 1, 3), dtype='f4')
        np.add.at(smooth_n, inv, flat_n)
        smooth_n /= np.maximum(np.linalg.norm(smooth_n, axis=1, keepdims=True), 1e-7)
        vn = smooth_n[inv].reshape(-1, 3, 3)
        # Blend 75% smooth normals + 25% crisp face normal for stylized hand-painted Liyue cliffs & canopies
        n = vn * .75 + face_n[:, None, :] * .25
        n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-7)

        # Genshin Liyue anime cel-ramped lighting (warm sunlit gold + cool cerulean shadow)
        sun = np.array([-.42, .80, -.42], dtype='f4')
        ndl = np.clip((n @ sun) * .5 + .5, 0., 1.)
        cel = np.clip((ndl - .34) / .30, 0., 1.)
        cel = cel * cel * (3. - 2. * cel)
        warm = np.array([1.07, 1.03, .95], dtype='f4')
        cool = np.array([.68, .76, .92], dtype='f4')
        tint_light = cool * (1. - cel[:, :, None]) + warm * cel[:, :, None]

        base_col = np.repeat((t[:, 3] / 255.)[:, None, :], 3, axis=1)
        rgb = np.clip(base_col * tint_light, 0., 1.)
        chunk = np.repeat(np.floor(p.mean(axis=1) * 1.4)[:, None, :], 3, axis=1)
        return np.concatenate((p, rgb, chunk), axis=2).astype('f4')

    def tube(self, rings, color, sides=9, phase=0):
        # Cross sections (x,y,z,radius_x,radius_z) ordered along the limb.
        for j,(x,y,z,w,d) in enumerate(rings):
            row = [(x+w*cos(phase+i*tau/sides), y, z+d*sin(phase+i*tau/sides)) for i in range(sides)]
            for i in range(sides):
                if j:
                    self.face(last[i-1],row[i-1],row[i],color,last[i])
                if j in (0,len(rings)-1):
                    self.face(row[i],row[i-1],(x,y,z),color)
            last = row

    def column(self,x,y,z,w,h,color,depth=None,sides=4):
        d = depth or w
        self.tube([(x,y,z,w,d),(x,y+h,z,w,d)],color,sides,tau/8)

    def stone(self,x,y,z,w,h,color,sides=10):
        self.tube([
            (x, y - h * .52, z, w * .38, w * .42),
            (x, y - h * .18, z, w * .92, w * .82),
            (x, y + h * .16, z, w * .96, w * .86),
            (x + w * .06, y + h * .44, z, w * .62, w * .56),
            (x, y + h * .56, z, 0.001, 0.001),
        ], color, sides, self.r.random())

    tree = grove.tree
    meadow = grove.meadow

    def temple(self,x,y,z,s,floors):
        # Local dimensions are half widths. Each storey nests inside the previous roof.
        def beam(dx,dy,dz,w,h,d,color):
            self.column(x+dx*s,y+dy*s,z+dz*s,1.414*w*s,h*s,color,1.414*d*s)

        ink,wood,gold = (42,45,68),(131,52,42),(250,182,77)
        beam(0,-.32,0,1.64,.34,1.62,(145,156,159))
        beam(0,-.09,0,1.74,.12,1.7,(242,218,174))
        for level in range(floors):
            beam(0,0,0,1.16,1.3,1.16,ink)
            beam(0,.13,-1.17,1.14,.88,.02,(243,173,89))
            for j in range(-5,6):
                beam(j*.21,.12,-1.21,.022,1,.029,wood)
            for h in (.22,.78,.96):
                beam(0,h,-1.24,1.18,.036,.032,wood)
            beam(0,0,0,1.53,.09,1.53,ink)
            for sign in (-1,1):
                for u in (.43,1.29):
                    beam(sign*u,0,-1.28,.069,1.25,.078,wood)
                    beam(sign*u,.9,-1.28,.135,.083,.13,gold)
                    beam(sign*u,1,-1.28,.19,.17,.16,ink)
                for j in range(5):
                    beam(sign*(.48+j*.24),.07,-1.48,.031,.32,.03,wood)
                beam(sign*.95,.35,-1.48,.57,.052,.05,gold)
                # Suspended silk lantern with a cap and tassel.
                lx,lz=x+sign*1.8*s,z-1.81*s
                self.column(lx,y+.58*s,lz,.021*s,1.02*s,gold)
                self.tube([(lx,y+h*s,lz,w*s,w*s) for h,w in
                           ((.81,.074),(.93,.135),(1.09,.135),(1.2,.074))],(255,92,36),8)
                self.column(lx,y+1.19*s,lz,.12*s,.063*s,ink)
            beam(0,1.1,0,1.6,.17,1.6,wood)
            beam(0,1.23,0,1.72,.09,1.72,ink)
            last = level == floors-1
            for side in range(4):
                a=side*tau/4
                for j in range(17):
                    u=j/8-1
                    profile=[(2,1.20,.49),(2.04,1.27,.50),(2.04,1.30,.50),
                             (1.58,1.39,.25),(1.1,1.61,.08),
                             (.04,2.32,0) if last else (.81,1.86,0)]
                    line=[(x+s*w*(u*cos(a)-sin(a)),y+s*(v+rise*u**4),
                           z+s*w*(u*sin(a)+cos(a))) for w,v,rise in profile]
                    if j:
                        tile=(38,96,114) if j%2 else (45,111,124)
                        for k,col in enumerate((ink,gold,tile,tile,tile)):
                            self.face(old[k],line[k],line[k+1],col,old[k+1])
                    old=line
                # Raised ridge caps sweep out beyond the eaves.
                for k in range(2,len(line)-1):
                    p,q=line[k:k+2]
                    self.face(p,q,(q[0],q[1]+.075*s,q[2]),gold,(p[0],p[1]+.115*s,p[2]))
            if not last:
                y+=1.76*s
                s*=.85
        self.tube([(x,y+h*s,z,w*s,w*s) for h,w in
                   ((2.15,.25),(2.31,.12),(2.47,.18),(2.56,.073),(2.99,.008))],gold,8)

    def crag(self, x, y, z, r, h, *, inverted=False, bank=False):
        """Weathered, tapering stone with a continuous fluted outline."""
        n = 12
        phase = self.r.uniform(0, tau)
        lean = self.r.uniform(-.32,.32)*r*(.12 if bank else 1.)
        ridges = [self.r.uniform(.72,1.15) for _ in range(n)]
        ledges = ((0,1),(.06,1.04),(.14,.94),(.39,.85),(.72,.57),(1,.04)) if inverted else (
            (0,1.38),(.24,1.14),(.47,.88),(.66,.8),(.72,.84),(.86,.67),(.94,.57),(1,.35))
        for j,(t,width) in enumerate(ledges):
            row = []
            for i in range(n):
                a = i*tau/n + phase
                profile = .6*sin(a+.3*phase)+.38*cos(3*a-phase)
                w = r*width*ridges[i]*(1+.082*sin(5*a+t*7))
                top = y + (-1 if inverted else 1)*h*t
                lift = (.017 if bank else .17)*r*profile*t
                row.append((x+lean*t+cos(a)*w,top+lift,z+sin(a)*w*.84))
            if j:
                for i in range(n):
                    # Warm rock faces alternate with cool fissures and mossy shelves.
                    a = i*tau/n+phase
                    green = j <= 1 if inverted else j==len(ledges)-1 or (j==4 and i%3)
                    color = (96,163,111) if green else (132,140,157)
                    shade = .69 + .17*ridges[i] + .115*sin(4*a+phase) + .085*sin(j+2*a)
                    self.face(prev[i-1],row[i-1],row[i],tuple(v*shade for v in color),prev[i])
            else:
                first = row
            prev = row
        cap = first if inverted else row
        center = (x,y,z) if inverted else (x+lean,y+h,z)
        for i in range(n):
            self.face(cap[i],cap[i-1],center,(132,186,102))

    def pine(self,x,y,z,s):
        """Windswept pines silhouetted against the cloud layers."""
        bend=self.r.uniform(-.4,.4)
        self.tube([(x,y-.18*s,z,.07*s,.06*s),(x+bend*s,y+.54*s,z,.052*s,.04*s),
                   (x+.76*bend*s,y+1.15*s,z,.018*s,.022*s)],(65,64,68),5)
        for i in range(3):
            v=1 if i%2 else -1
            dx=x+s*(bend+(.36 if i<2 else .04)*v)
            top=y+s*(.62+i*.28)
            self.tube([(dx,top-.12*s,z,.35*s,.33*s),(dx,top,z,.58*s,.49*s),
                       (dx+.09*v*s,top+.2*s,z,.22*s,.18*s)],
                      [(40,109,105),(56,138,106),(121,170,99)][i],7,i)

    def mountain(self,x,z,r,top):
        # A karst ridge is made of interlocking rock spires at different heights.
        for i in range(6):
            u = (i-2.5)/2.5
            w = r*self.r.uniform(.32,.56)
            y = top*(1-.47*abs(u)) + self.r.uniform(-1.6,1.6)
            sx,sz = x+u*r,z+self.r.uniform(-.4,.4)*r
            if abs(sx/sz+.26)<.094:
                y=min(y,.139*sz)
            self.crag(sx,-7,sz,w,y+7)
            if i%2 and z<80:
                self.pine(sx,y-.35,sz,self.r.uniform(.55,1.42))
        for i in range(3):
            sx = x+self.r.uniform(-.9,.9)*r
            y = top*self.r.uniform(.28,.71)
            self.crag(sx,-6,z-.44*r,.28*r,y+6)

    def island(self,x,y,z,s,tower):
        # The shelf carries the buildings. Hanging stone teeth interrupt the
        # silhouette below it without covering the waterfall on the near edge.
        self.crag(x,y,z,3.2*s,3.9*s,inverted=True)
        for j in range(11):
            a=j*tau/11
            u,v=2.37*s*cos(a),1.72*s*sin(a)
            length = s*self.r.uniform(1,3.9)*(1-.32*abs(cos(a)))
            self.crag(x+u,y-.08*s,z+v,.78*s,length,inverted=True)
            if j%2:
                self.pine(x+u,y,z+v,.78*s)
            if j%3==0:
                self.tree(x+u,y,z+v,s*self.r.uniform(.55,.96),j%2)
            if j in (0,5,7):
                self.crag(x+u*1.45,y-1.8*length,z+v,.235*s,.7*s,inverted=True)
        if tower:
            self.temple(x,y,z,.66*s,tower)
        else:
            self.tree(x,y,z,s*1.77,True)
        # Narrow hanging roots and moss draped across the windward lip.
        for j in range(24):
            a=tau*(.535+.43*j/24)
            u,v=3.26*s*cos(a),2.55*s*sin(a)
            length=s*self.r.uniform(.25,1.48)
            self.tube([(x+u*.62,y+.01*s,z+v*.62,.095*s,.1*s),
                       (x+u,y-.11*s,z+v,.087*s,.081*s),
                       (x+u-.11*s,y-length,z+v+.13*s,.005,.005)],
                      (56,120+14*(j%4),76),4)


    def bridge(self):
        # Three stone arches. Sample both edges of each span along the same deck.
        def deck(x):
            return -2.55-.021*x*x

        for mid,span in [(-5,2),(0,3),(5,2)]:
            # A small gilded keystone stands proud of the arch.
            cy=deck(mid)-.245
            for z,r,col in [(19.48,.236,(55,82,107)),(19.46,.182,(252,196,94)),
                            (19.44,.109,(41,129,134)),(19.42,.056,(255,241,165))]:
                self.face((mid-r,cy,z),(mid,cy-r,z),(mid+r,cy,z),col,(mid,cy+r,z))
            edges=[None,None]
            for i in range(25):
                a=tau*.5*i/24
                x=mid-span*cos(a)
                y=deck(x)
                foot=-5.3+(.6*span+.33)*sin(a)
                for j,z in enumerate((19.5,20.5)):
                    top=(x,y,z)
                    bottom=(x,foot,z)
                    lip=(x,foot+.16,z)
                    if i:
                        old_top,old_bottom,old_lip=edges[j]
                        self.face(old_top,top,lip,(125,135,153),old_lip)
                        stone = (242,224,181) if i%2 else (210,185,142)
                        self.face(old_lip,lip,bottom,stone,old_bottom)
                        if not j:
                            self.face(old_bottom,bottom,(x,foot,20.5),(60,77,98),edges[1][1])
                            self.face(old_top,top,(x,y,20.5),(234,202,154),edges[1][0])
                            self.face(old_top,top,(x,y+.08,z),(255,192,96),
                                      (old_top[0],old_top[1]+.08,z))
                            self.face((old_top[0],old_top[1]+.29,z),(x,y+.29,z),
                                      (x,y+.36,z),(134,47,32),(old_top[0],old_top[1]+.36,z))
                    edges[j]=(top,bottom,lip)
        for i in range(-10,11):
            x=.68*i
            y=deck(x)
            self.column(x,y,19.5,.059,.47,(140,55,38))
            self.column(x,y+.47,19.5,.09,.065,(254,204,116))
        for x in (-3,3):
            self.column(x,-5.3,20,.5,2.6,(97,107,128),1)
            for h in (-5,-4.8,-3.15,-2.84):
                self.column(x,h,20,.59,.11,(212,189,145),1.12)
            self.column(x,deck(x),19.5,.11,1.08,(67,51,60))
            self.column(x,deck(x)+1,19.5,.23,.38,(255,164,45))
            self.tube([(x,deck(x)+1.36,19.5,.37,.37),(x,deck(x)+1.54,19.5,.08,.08)],
                      (44,77,96),4,tau/8)
            self.column(x,deck(x)+1.5,19.5,.044,.19,(255,206,99))
            for sign in (-1,1):
                self.column(x+.11*sign,deck(x)+.96,19.36,.028,.44,(80,50,42))


    def valley(self):
        # A low saddle leaves the sun and play area visible between the ridges.
        for i in range(13):
            x = (i-6)*.137
            z = self.r.uniform(84,105)
            top = self.r.uniform(.12,.21)+.21*abs(x+.21)
            self.mountain(x*z,z,8.4,top*z)
        for u,z,r,h in [(-.78,58,8,22),(-.61,43,6,13),(-.42,60,5,18),
                        (-.22,53,5,5),(-.06,69,6,9),(.075,55,5,7),
                        (.185,76,6,13),(.32,63,6,19),(.51,47,5,13),(.69,64,8,27)]:
            self.mountain(u*z,z,r,h)
        for side in (-1,1):
            for j in range(14):
                z = self.r.uniform(10,44)
                x = side*self.r.uniform(.32,.87)*z
                self.crag(x,-8,z,1.95,3.4,bank=True)
                self.tree(x,-4.6,z,self.r.uniform(.58,1.15),j%2)
        self.meadow()
        self.bridge()
        for side in (-1,1):
            self.stone(side*7.8,-4.74,20,1.98,2.,(88,131,99))
            self.pine(side*7.74,-3.79,20,1.02)
            for i in range(7):
                x,z=side*self.r.uniform(7.2,9),self.r.uniform(10,12)
                self.tree(x,-4.6,z,self.r.uniform(1.1,1.67),i%4==0)
                self.stone(x,-4.94,z,1.19,.93,(69,115,94))


def scene_bytes():
    """Pack world-space triangles for Three.js with per-fragment cluster IDs."""
    import struct
    chunks = []

    def emit(m, x=0, y=0, z=0):
        vertices = m.bake().reshape(-1, 9)
        vertices[:, 2] *= -1
        chunks.append(struct.pack("<Ifff", len(vertices), x, y, -z))
        chunks.append(vertices.tobytes())

    m = Mesh(43)
    m.valley()
    emit(m)
    for i,(x,y,z,s,n) in enumerate([
        (-16,7.5,34,1.22,2),(9,10.2,39,1.18,1),(20,5.9,39,.84,0)]):
        m = Mesh(i)
        m.island(x,y,z,s,n)
        emit(m,x,y,z)
    for i,(x,z,s,n) in enumerate([
        (-12.6,18,1.42,5),(15.6,21,1.42,4),(-5,31,.93,2),(7,29,1,2),
        (-7.9,14,.86,1),(7.05,14,.95,1)]):
        m = Mesh(i+23)
        s *= .72
        m.crag(x,-9,z,5.25*s,5.9,bank=True)
        m.temple(x,-3.1,z,s,n)
        m.tree(x+1.9*s,-3.1,z-1.4*s,s,True)
        m.tree(x-1.85*s,-3.1,z-.9*s,s*.86,True)
        emit(m,x,-3.1+n*s*.82,z)
    return b"".join(chunks)


