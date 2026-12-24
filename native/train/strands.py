"""Physics of a coat of fur: guide strands on a box, written as an incremental potential.

One time step of implicit Euler is the minimum of E(x). In units where a strand node weighs 1 and dt^2 is multiplied in:

    E(x) = 1/2 A |x - y|^2                      inertia, stiffness, friction and wind, completed to one square
         + 1/2 S (|x_k - x_k-1| - l_k)^2        strands keep their length
         + 1/2 C |o_a - o_b|^2                  neighbouring strands move together (o = x - rest)
         + 1/2 N max(0, d - sdf(x))^2           the skin is solid

The same equations are implemented in ../src/coat.rs; export.py writes numbers that the Rust tests compare against.
"""
import math

import torch

CELL = 0.30      # distance between guide strands in metres
MOST = 6         # and the most of them along one edge of a box
SAG = (0.0, -0.22, 0.0)


def lattice(half):
    """How many guide strands a box of these half extents has along each axis."""
    return tuple(min(MOST, max(2, int(math.floor(2 * h / CELL + 1.5)))) for h in half)


class Topology:
    """Guide strands at the surface points of an nx * ny * nz lattice, each with `levels` moving nodes."""

    def __init__(self, n, levels):
        self.n, self.levels = n, levels
        cells = [(i, j, k) for i in range(n[0]) for j in range(n[1]) for k in range(n[2])
                 if any(c in (0, m - 1) for c, m in zip((i, j, k), n))]
        index = {c: i for i, c in enumerate(cells)}
        self.guides = len(cells)
        self.nodes = self.guides * levels
        self.m = torch.tensor([[-1 + 2 * c / (m - 1) for c, m in zip(cell, n)] for cell in cells])
        self.edges = []
        for c in cells:
            for a in range(3):
                d = tuple(v + (1 if i == a else 0) for i, v in enumerate(c))
                # both ends have to lie on one face, so that opposite sides of a thin box stay independent
                if d in index and any(c[i] == d[i] and c[i] in (0, n[i] - 1) for i in range(3)):
                    self.edges.append((index[c], index[d]))
        g = self.guides
        lap = torch.zeros(g, g)
        for a, b in self.edges:
            lap[a, a] += 1; lap[b, b] += 1; lap[a, b] -= 1; lap[b, a] -= 1
        self.laplacian = lap
        near = torch.eye(self.nodes)
        for a, b in self.edges:
            for k in range(levels):
                near[a * levels + k, b * levels + k] = near[b * levels + k, a * levels + k] = 1
        for i in range(g):
            for k in range(levels - 1):
                near[i * levels + k, i * levels + k + 1] = near[i * levels + k + 1, i * levels + k] = 1
        self.mean = near / near.sum(1, keepdim=True)   # neighbour average of the network


def surface(m, half, r):
    """Point and normal of a rounded box. m [G,3] in -1..1, half [B,3], r [B] -> [B,G,3] twice."""
    full, core = half[:, None], (half - r[:, None]).clamp_min(0)[:, None]
    u, s = m.abs()[None] * full, torch.sign(m)[None]
    over = (u - core).clamp_min(0) / r[:, None, None]
    n = torch.nn.functional.normalize(s * over, dim=-1)
    return s * torch.minimum(u, core.expand_as(u)) + n * r[:, None, None], n


def rest_shape(p, n, M, L, comb, levels):
    """Resting strands relative to the centre of the box: roots [B,G,3] and nodes [B,G,K,3] in world axes."""
    root, tn = p @ M.mT, n @ M.mT
    d = (comb[:, None] @ M.mT).expand_as(tn)
    lean = d - tn * (d * tn).sum(-1, keepdim=True) * 0.7 + tn.new_tensor(SAG)
    lie = comb.norm(dim=-1).clamp_max(1)[:, None, None]
    out = []
    for k in range(1, levels + 1):
        h = k / levels
        out.append(root + (tn * (h - 0.42 * h * h * lie) + lean * (h * h * 0.8)) * L[:, None, None])
    return root, torch.stack(out, 2)


def sdf(x, M, half, r):
    """Distance of x [B,G,K,3] (relative to the centre of the box) from the skin, and its gradient."""
    q0 = torch.einsum('bgki,bij->bgkj', x, M)
    core = (half - r[:, None]).clamp_min(0)[:, None, None]
    q = q0.abs() - core
    out = q.clamp_min(0)
    far = out.norm(dim=-1)
    top, axis = q.max(-1)
    inside = far <= 0
    d = torch.where(inside, top, far) - r[:, None, None]
    n = torch.where(inside[..., None], torch.nn.functional.one_hot(axis, 3).to(x), out / far.clamp_min(1e-12)[..., None])
    n = n * torch.where(q0 < 0, -1.0, 1.0)
    return d, torch.einsum('bgkj,bij->bgki', n, M)


class Step:
    """Everything that stays fixed while one time step is solved. Shapes: nodes are [B,G,K,3]."""

    def __init__(self, topo, y, A, root, rest, M, half, r, S, C, N):
        self.topo, self.y, self.A, self.root, self.rest = topo, y, A, root, rest
        self.M, self.half, self.r = M, half, r
        self.S, self.C, self.N = (v[:, None, None] for v in (S, C, N))
        self.length = (rest - self.before(rest)).norm(dim=-1)
        self.lift = 0.5 * sdf(rest, M, half, r)[0].clamp_min(0)

    def before(self, x):
        return torch.cat((self.root[:, :, None], x[:, :, :-1]), 2)

    def gradient(self, x):
        g = self.A * (x - self.y)
        e = x - self.before(x)
        d = e.norm(dim=-1).clamp_min(1e-9)
        f = (self.S * (d - self.length) / d)[..., None] * e
        g = g + f
        g[:, :, :-1] -= f[:, :, 1:]
        g = g + self.C[..., None] * torch.einsum('ga,baki->bgki', self.topo.laplacian.to(x), x - self.rest)
        dist, n = sdf(x, self.M, self.half, self.r)
        return g - (self.N * (self.lift - dist).clamp_min(0))[..., None] * n

    def energy(self, x):
        e = 0.5 * (self.A * (x - self.y) ** 2).sum((1, 2, 3))
        d = (x - self.before(x)).norm(dim=-1)
        e = e + 0.5 * (self.S * (d - self.length) ** 2).sum((1, 2))
        o = x - self.rest
        a, b = (torch.tensor([p[i] for p in self.topo.edges]) for i in (0, 1))
        e = e + 0.5 * (self.C * ((o[:, a] - o[:, b]) ** 2).sum(-1)).sum((1, 2))
        return e + 0.5 * (self.N * (self.lift - sdf(x, self.M, self.half, self.r)[0]).clamp_min(0) ** 2).sum((1, 2))

    def exact(self, x, rounds=600):
        """Reference answer: accelerated gradient descent with restarts, run for very long."""
        # the largest curvature of any term, for a step that cannot overshoot
        top = self.A.amax((1, 2, 3))[:, None, None, None] + 4 * self.S[..., None] + self.C[..., None] * 12 + self.N[..., None]
        z, t = x, 1.0
        for _ in range(rounds):
            g = self.gradient(z)
            new = z - g / top
            back = (g * (new - x)).sum((1, 2, 3), keepdim=True) > 0
            t1 = 0.5 * (1 + math.sqrt(1 + 4 * t * t))
            z = torch.where(back, new, new + (t - 1) / t1 * (new - x))
            x, t = new, t1
        return x


def rotation(a):
    """Euler angles [B,3] (order YXZ, like the game) to matrices [B,3,3]."""
    (cx, cy, cz), (sx, sy, sz) = a.cos().unbind(-1), a.sin().unbind(-1)
    return torch.stack((cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx,
                        cx * sz, cx * cz, -sx,
                        -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx), -1).reshape(-1, 3, 3)


class Herd:
    """A batch of boxes with one topology that walk, turn, jump and stop at random, in wind."""

    def __init__(self, topo, batch, gen, dtype=torch.float32):
        self.topo, self.B, self.gen, self.dtype = topo, batch, gen, dtype
        self.fresh(torch.ones(batch, dtype=torch.bool))

    def rand(self, *shape, lo=0.0, hi=1.0, log=False):
        u = torch.rand(self.B, *shape, generator=self.gen, dtype=self.dtype)
        return torch.exp(math.log(lo) + u * math.log(hi / lo)) if log else lo + u * (hi - lo)

    def fresh(self, which):
        """New boxes, materials and movements for some of the batch; everything starts at rest."""
        n = torch.tensor(self.topo.n, dtype=self.dtype)
        lo = torch.where(n == 2, 0.03, (n - 1.5) * CELL / 2)
        hi = torch.where(n == MOST, 0.95, (n - 0.5) * CELL / 2)
        half = lo + self.rand(3) * (hi - lo)
        r = half.amin(-1) * self.rand(lo=0.35, hi=0.6)
        L = self.rand(lo=0.04, hi=0.32, log=True)
        comb = torch.nn.functional.normalize(self.rand(3, lo=-1, hi=1), dim=-1) * self.rand(1, lo=0, hi=1.7)
        new = dict(
            half=half, r=r, L=L, comb=comb,
            dt=self.rand(lo=1 / 140, hi=1 / 28, log=True),
            stiff=self.rand(lo=1.0, hi=6.0, log=True) * 2 * math.pi, mid=self.rand(lo=1.0, hi=2.2),
            rub=self.rand(lo=0.3, hi=9.0, log=True), air=self.rand(lo=0.2, hi=5.0, log=True), cling=self.rand(lo=0.6, hi=6.0, log=True) * 2 * math.pi,
            S=self.rand(lo=25, hi=60, log=True), N=self.rand(lo=20, hi=45, log=True),   # the game uses 40 and 30
            vel=torch.zeros(self.B, 3, dtype=self.dtype), aim=torch.zeros(self.B, 3, dtype=self.dtype), ease=self.rand(1, lo=0.02, hi=0.5, log=True),
            spin=self.rand(3, lo=-1, hi=1) * torch.tensor([0.4, 4.0, 0.4], dtype=self.dtype) * self.rand(1).square(), turn=self.rand(3, lo=-1, hi=1) * torch.tensor([0.5, 3.1, 0.5], dtype=self.dtype),
            bob=self.rand(3, lo=0, hi=0.10) * self.rand(1).square(), beat=self.rand(3, lo=0.5, hi=5.0) * 2 * math.pi, phase=self.rand(3, hi=6.283),
            sway=self.rand(3, lo=0, hi=0.7) * self.rand(1).square(), rate=self.rand(3, lo=0.3, hi=3.5) * 2 * math.pi, start=self.rand(3, hi=6.283),
            wind=self.rand(3, lo=-1, hi=1) * torch.tensor([8.0, 1.5, 8.0], dtype=self.dtype) * self.rand(1).square(), gust=torch.zeros(self.B, self.topo.guides, 1, dtype=self.dtype), time=torch.zeros(self.B, dtype=self.dtype))
        if not hasattr(self, 'half'):
            for k, v in new.items():
                setattr(self, k, v)
        else:
            for k, v in new.items():
                old = getattr(self, k)
                setattr(self, k, torch.where(which.reshape(-1, *[1] * (old.ndim - 1)), v, old))
        self.p, self.normal = surface(self.topo.m.to(self.dtype), self.half, self.r)
        self.M = self.frame()[0]
        root, rest = rest_shape(self.p, self.normal, self.M, self.L, self.comb, self.topo.levels)
        w = which[:, None, None, None]
        if not hasattr(self, 'x'):
            self.x, self.v, self.rest = rest.clone(), torch.zeros_like(rest), rest
        else:
            self.x, self.v = torch.where(w, rest, self.x), torch.where(w, torch.zeros_like(rest), self.v)
            self.rest = torch.where(w, rest, self.rest)

    def frame(self):
        t = self.time[:, None]
        return rotation(self.turn + self.spin * t + self.sway * torch.sin(self.rate * t + self.start)), self.bob * torch.sin(self.beat * t + self.phase)

    def advance(self):
        """Moves the boxes by one time step and returns the problem to solve for the strands."""
        dt, K = self.dt[:, None], self.topo.levels
        jolt = torch.rand(self.B, 1, generator=self.gen, dtype=self.dtype) < 1.2 * dt
        self.aim = torch.where(jolt, self.rand(3, lo=-1, hi=1) * self.rand(1, hi=6.0), self.aim)
        self.vel = self.vel + (self.aim - self.vel) * (1 - torch.exp(-dt / self.ease))
        at = self.frame()[1]
        self.time = self.time + self.dt
        self.M, to = self.frame()
        shift = (self.vel * dt + to - at)[:, None, None]                       # how far the centre of the box went
        self.gust = self.gust + (-self.gust * 2.0 * dt[:, None] + torch.randn(self.gust.shape, generator=self.gen, dtype=self.dtype) * dt[:, None].sqrt() * 1.0)
        root, rest = rest_shape(self.p, self.normal, self.M, self.L, self.comb, K)
        x0, before = self.x - shift, self.rest - shift                          # positions relative to the new centre
        dt = dt[:, None, None]
        h = torch.arange(1, K + 1, dtype=self.dtype) / K
        w2 = (self.stiff[:, None, None, None] * dt) ** 2 * torch.where(h < 1, self.mid[:, None, None] ** 2, 1.0)[..., None]
        rub, air = self.rub[:, None, None, None] * dt, self.air[:, None, None, None] * dt * h[None, None, :, None]
        wind = (self.wind[:, None] * (1 + self.gust))[:, :, None]
        A = 1 + w2 + rub + air
        y = (x0 + dt * self.v + w2 * rest + rub * (x0 + rest - before) + air * (x0 + dt * wind)) / A
        self.x0, self.rest = x0, rest
        return Step(self.topo, y, A, root, rest, self.M, self.half, self.r, self.S, (self.cling * self.dt) ** 2, self.N)

    def settle(self, x):
        self.v = (x - self.x0) / self.dt[:, None, None, None]
        self.x = x
