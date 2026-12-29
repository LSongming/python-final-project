"""Seeded trees and lakeside flowers for the valley mesh."""
from math import cos, sin, tau
from random import Random


# Deep undergrowth, foliage, sunlit crowns and individual leaf tips.
_CHERRY = ((159, 66, 111), (230, 116, 153), (255, 176, 184), (255, 224, 211))
_GINKGO = ((157, 77, 39), (224, 145, 34), (249, 194, 41), (255, 237, 120))
_MAPLE = ((123, 42, 48), (198, 57, 43), (242, 104, 49), (255, 173, 78))
_JADE = ((26, 77, 73), (40, 126, 92), (97, 174, 89), (187, 215, 101))


def tree(mesh, x, y, z, s, pink=False):
    """Build a crooked trunk with separate tiers of spreading leaf clusters."""
    rng = Random(mesh.r.getrandbits(32))
    colors = _CHERRY if pink else rng.choice((_GINKGO, _GINKGO, _MAPLE, _JADE, _JADE))
    near = s / z > .055
    lean = rng.choice((-1, 1))

    def ring(u, v, w, radius):
        return x + s*u, y + s*v, z + s*w, s*radius, s*radius

    fork = ring(.125*lean, .55, .035, .075)
    mesh.tube([ring(0, -.12, 0, .14), ring(.035*lean, .29, 0, .092), fork,
               ring(-.065*lean, .96, -.03, .065), ring(.16*lean, 1.46, .02, .025)],
              (91, 52, 47), 5)

    def foliage(u, v, w, radius, top=False):
        cx, cy, cz, a, _ = ring(u, v, w, radius)
        phase = rng.random()*tau
        apex = (cx+.09*a, cy+.42*a, cz+.07*a)
        base = (cx, cy-.36*a, cz)
        count = 8 if near else 7
        upper, lower = [], []
        for j in range(count):
            angle = phase + tau*j/count
            r = a*rng.uniform(.74, 1.12)
            dx, dz = r*cos(angle), .84*r*sin(angle)
            lift = a*rng.uniform(-.09, .11) + .13*dx*lean
            upper.append((cx+.77*dx, cy+lift+.225*a, cz+.77*dz))
            lower.append((cx+dx, cy+lift-.145*a, cz+dz))
        for j in range(count):
            mesh.face(lower[j-1], lower[j], base, colors[0])
            mesh.face(lower[j-1], upper[j-1], upper[j],
                      colors[2 if top or j % 4 == 0 else 1], lower[j])
            mesh.face(upper[j-1], apex, upper[j], colors[3 if top else 2])

        # Leaf sprays break the silhouette along the outermost branches.
        for j in range(11 if near else 5):
            angle = phase + j*2.4
            dx, dz = cos(angle), sin(angle)
            h = rng.uniform(-.14, .32)
            reach = a*(.84-.65*h)
            px, py, pz = cx+dx*reach, cy+a*(h+.13*dx*lean), cz+dz*reach*.84
            d = a*rng.uniform(.153, .287)
            tip = (px+d*dx, py+d*.54, pz+d*dz)
            mesh.face((px-d*dx, py-d*.18, pz-d*dz),
                      (px-d*.42*dz, py+d*.64, pz+d*.42*dx),
                      tip, colors[3 if top or h > .15 else 2],
                      (px+d*.42*dz, py-d*.22, pz-d*.42*dx))

    for k, direction in enumerate((-1, 1, -1, 1)):
        side = lean*direction
        spread = rng.uniform(.59, .84) - .06*k
        height = .94 + .152*k + rng.uniform(-.06, .06)
        depth = rng.uniform(.19, .38) * (-1 if k in (0, 3) else 1)
        root = fork if k < 2 else ring(-.065*lean, .96, -.03, .052)
        mesh.tube([root, ring(.58*side*spread, height-.24, depth*.54, .043),
                   ring(side*spread, height, depth, .019)], (105, 61, 44), 3)
        foliage(side*spread, height, depth, rng.uniform(.41, .54))
    foliage(-.12*lean, 1.23, -.24, .49)
    foliage(.16*lean, 1.55, .02, .65, True)
    if near:
        foliage(-.23*lean, 1.43, -.24, .39, True)
        foliage(.38*lean, 1.08, -.38, .41)


def meadow(mesh):
    """A continuous sloping bank, with bent grass and clustered wildflowers."""
    rng = Random(mesh.r.getrandbits(32))

    def ground(x, z):
        return -2.99 + .036*x*x + .073*sin(2.6*x+.8*z) + .058*cos(3*z-x)

    # Join the grass roots with a single surface, including the lip over the water.
    for j in range(8):
        z = 4.6 + j*.32
        row = [(x, ground(x, z) if j < 7 else -5.1, z)
               for x in (i*.3 for i in range(-22, 23))]
        if j:
            for i in range(1, len(row)):
                mesh.face(prev[i-1], row[i-1], row[i], (49, 118, 76), prev[i])
        prev = row

    grass = ((40, 121, 92), (76, 158, 80), (109, 174, 68), (179, 202, 82))
    for _ in range(430):
        x, z = rng.uniform(-5.9, 5.9), rng.uniform(5, 6.77)
        y = ground(x, z)-.084
        tall = rng.uniform(.235, .47)
        sway = .048*sin(x*2+z)
        for j in range(5):
            h = tall*rng.uniform(.63, 1.13)
            dx = (j-2)*.066 + sway
            base = (x+dx*.26, y, z)
            mid = (x+dx*.56, y+.65*h, z-.039)
            mesh.face(base, mid, (mid[0]+.035, mid[1], mid[2]),
                      grass[rng.randrange(2)], (base[0]+.046, y, z))
            mesh.face(mid, (x+dx, y+h, z-.1), (mid[0]+.035, mid[1], mid[2]),
                      grass[rng.randrange(1, 4)])

    for _ in range(36):
        x, z = rng.uniform(-5.65, 5.65), rng.uniform(5.45, 6.69)
        color = rng.choice(((255, 242, 201), (255, 184, 51), (174, 151, 249)))
        for _ in range(rng.randint(2, 4)):
            u, w = x+rng.uniform(-.19, .19), z+rng.uniform(-.08, .08)
            base = ground(u, w)-.05
            y = base+rng.uniform(.31, .51)
            r = rng.uniform(.046, .094)
            mesh.face((u-.069, base, w), (u, y, w), (u-.046, base, w), grass[1])
            phase = rng.random()*tau
            for i in range(5):
                a = phase + tau*i/5
                mesh.face((u, y, w),
                          (u+r*.67*cos(a+.57), y+r*.67*sin(a+.57), w-.019),
                          (u+r*cos(a), y+r*sin(a), w-.008), color,
                          (u+r*.67*cos(a-.57), y+r*.67*sin(a-.57), w-.019))
            mesh.face((u-.3*r, y, w-.026), (u, y+.3*r, w-.026),
                      (u+.3*r, y, w-.026), (255, 145, 29), (u, y-.3*r, w-.026))
