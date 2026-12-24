"""Physics of a rope between two moving ends, as an incremental potential like that of the fur in strands.py:

    E(x) = 1/2 A |x - y|^2                          inertia, weight, wind and friction on the ground, completed to one square
         + 1/2 S (|x_k - x_k-1| - l)^2              links keep their length
         + 1/2 B |x_k-1 - 2 x_k + x_k+1|^2          a rope does not like to be bent
         + 1/2 N max(0, d - n x)^2                  blocks are solid; every node knows up to two faces near it

The same equations are implemented in ../src/rope.rs; export.py writes numbers that the Rust tests compare against.
"""
import math

import torch

LINKS = 24
REACH = (1,)   # nodes this far along the rope are neighbours for the network; adding further ones made it worse


class Chain:
    """What the solver needs to know about the graph: all free nodes of a rope."""

    def __init__(self, reach=REACH):
        n = self.nodes = LINKS - 1
        near = torch.eye(n)
        for d in reach:
            for i in range(n - d):
                near[i, i + d] = near[i + d, i] = 1
        self.mean = near / near.sum(1, keepdim=True)


def hang(a, b, length, dtype=None):
    """A rope of this length that sags between two points. a, b [B,3], length [B] -> [B,K,3]"""
    t = torch.arange(1, LINKS, dtype=a.dtype)[None, :, None] / LINKS
    sag = 0.43 * (length ** 2 - (b - a).square().sum(-1)).clamp_min(0).sqrt()
    x = a[:, None] + (b - a)[:, None] * t
    x[..., 1] -= sag[:, None] * 4 * (t * (1 - t))[..., 0]
    return x


class Ropes:
    """A batch of ropes whose ends walk, jump and stop at random, over floors and against walls."""

    def __init__(self, topo, batch, gen, dtype=torch.float32):
        self.topo, self.B, self.gen, self.dtype = topo, batch, gen, dtype
        self.fresh(torch.ones(batch, dtype=torch.bool))

    def rand(self, *shape, lo=0.0, hi=1.0, log=False):
        u = torch.rand(self.B, *shape, generator=self.gen, dtype=self.dtype)
        return torch.exp(math.log(lo) + u * math.log(hi / lo)) if log else lo + u * (hi - lo)

    def fresh(self, which):
        B = self.B
        a = torch.zeros(B, 3, dtype=self.dtype)
        span = self.rand(lo=0.5, hi=11.0, log=True)
        b = torch.nn.functional.normalize(self.rand(3, lo=-1, hi=1) * torch.tensor([1.0, 0.5, 1.0], dtype=self.dtype), dim=-1) * span[:, None]
        length = torch.maximum(span * self.rand(lo=0.93, hi=1.7), torch.tensor(0.6, dtype=self.dtype))
        still = (self.rand() < 0.45).to(self.dtype)
        new = dict(
            a=a, b=b, L=length, pay=torch.zeros(B, dtype=self.dtype),
            dt=self.rand(lo=1 / 140, hi=1 / 28, log=True), weight=self.rand(lo=2.0, hi=14.0, log=True), air=self.rand(lo=0.15, hi=6.0, log=True),
            S=self.rand(lo=12, hi=32, log=True), bend=self.rand(lo=0.05, hi=1.5, log=True), N=self.rand(lo=12, hi=30, log=True), rub=self.rand(lo=2, hi=20, log=True),
            va=torch.zeros(B, 3, dtype=self.dtype), vb=torch.zeros(B, 3, dtype=self.dtype), aim_a=torch.zeros(B, 3, dtype=self.dtype), aim_b=torch.zeros(B, 3, dtype=self.dtype),
            pinned=still, ease=self.rand(1, lo=0.02, hi=0.4, log=True),
            floor=-self.rand(lo=0.1, hi=2.4), step=self.rand(lo=0, hi=1) * (self.rand() < 0.5), edge=self.rand(lo=0, hi=1) * b[:, 0], lift=self.rand(lo=0.02, hi=0.06),
            wall=self.rand(lo=0.3, hi=6.0), side=self.rand(hi=6.283), walled=(self.rand() < 0.4).to(self.dtype),
            wind=self.rand(3, lo=-1, hi=1) * torch.tensor([8.0, 1.0, 8.0], dtype=self.dtype) * self.rand(1).square(), gust=torch.zeros(B, self.topo.nodes, 1, dtype=self.dtype))
        x = hang(a, b, length)
        if not hasattr(self, 'x'):
            for k, v in new.items():
                setattr(self, k, v)
            self.x, self.v = x, torch.zeros_like(x)
            return
        for k, v in new.items():
            old = getattr(self, k)
            setattr(self, k, torch.where(which.reshape(-1, *[1] * (old.ndim - 1)), v, old))
        w = which[:, None, None]
        self.x, self.v = torch.where(w, x, self.x), torch.where(w, torch.zeros_like(x), self.v)

    def faces(self, x):
        """Two faces near every node: the ground, with a step in it, and a wall."""
        up = torch.zeros_like(x); up[..., 1] = 1
        ground = self.floor[:, None] + self.step[:, None] * (x[..., 0] > self.edge[:, None])
        side = torch.stack((self.side.cos(), torch.zeros_like(self.side), self.side.sin()), -1)[:, None].expand_as(x)
        wall = torch.where(self.walled > 0, -self.wall, torch.tensor(-1e3, dtype=self.dtype))[:, None].expand_as(ground)
        return torch.stack((up, side), 2), torch.stack((ground, wall), 2) + self.lift[:, None, None]

    def advance(self):
        dt = self.dt[:, None]
        for v, aim, p, free in (('va', 'aim_a', 'a', 1 - self.pinned), ('vb', 'aim_b', 'b', torch.ones_like(self.pinned))):
            jolt = torch.rand(self.B, 1, generator=self.gen, dtype=self.dtype) < 1.2 * dt
            new = self.rand(3, lo=-1, hi=1) * torch.tensor([1.0, 0.6, 1.0], dtype=self.dtype) * self.rand(1, hi=7.0)
            aim_now = torch.where(jolt, new, getattr(self, aim))
            # nobody walks away further than the rope reaches
            apart = getattr(self, p) - (self.b if p == 'a' else self.a)
            far = (apart.norm(dim=-1, keepdim=True) > self.L[:, None] * 1.08)
            aim_now = torch.where(far, -torch.nn.functional.normalize(apart, dim=-1) * 3.0, aim_now)
            low = getattr(self, p)[:, 1:2] < self.floor[:, None] + self.step[:, None] + 0.1
            aim_now = torch.cat((aim_now[:, :1], torch.where(low, aim_now[:, 1:2].abs(), aim_now[:, 1:2]), aim_now[:, 2:]), 1)
            setattr(self, aim, aim_now)
            vel = getattr(self, v) + (aim_now - getattr(self, v)) * (1 - torch.exp(-dt / self.ease))
            setattr(self, v, vel)
            setattr(self, p, getattr(self, p) + vel * dt * free[:, None])
        self.pay = torch.where(self.rand() < 0.5 * self.dt, self.rand(lo=-1.5, hi=1.5), self.pay)
        self.L = torch.maximum(self.L + self.pay * self.dt, (self.b - self.a).norm(dim=-1).clamp(0.6, 14.0) * 0.93).clamp_max(16)
        self.gust = self.gust + (-self.gust * 2.0 * dt[:, None] + torch.randn(self.gust.shape, generator=self.gen, dtype=self.dtype) * dt[:, None].sqrt())
        x0 = self.x
        n, d = self.faces(x0)
        touch = ((n * x0[:, :, None]).sum(-1) - d < 0.01).any(-1).to(self.dtype)[..., None]
        dt = dt[:, None]
        air, rub = self.air[:, None, None] * dt, self.rub[:, None, None] * dt * touch
        pull = torch.zeros(self.B, 1, 3, dtype=self.dtype); pull[:, 0, 1] = -self.weight
        A = 1 + air + rub
        y = (x0 + dt * self.v + dt * dt * pull + air * (x0 + dt * self.wind[:, None] * (1 + self.gust)) + rub * x0) / A
        self.x0 = x0
        return Step(y, A, self.a, self.b, self.L / LINKS, self.S, self.bend, self.N, n, d)

    def settle(self, x):
        x = x.view(self.x0.shape)
        self.v = (x - self.x0) / self.dt[:, None, None]
        self.x = x


class Step:
    """Everything that stays fixed while one time step is solved. Nodes are [B,K,3]."""

    def __init__(self, y, A, a, b, l, S, C, N, n, d):
        self.y, self.A, self.a, self.b, self.n, self.d = y, A, a, b, n, d
        self.l, self.S, self.C, self.N = (v[:, None] for v in (l, S, C, N))
        self.rest = y

    def whole(self, x):
        return torch.cat((self.a[:, None], x, self.b[:, None]), 1)

    def gradient(self, x):
        g = self.A * (x - self.y)
        w = self.whole(x)
        e = w[:, 1:] - w[:, :-1]
        d = e.norm(dim=-1).clamp_min(1e-9)
        f = (self.S * (d - self.l) / d)[..., None] * e
        g = g + f[:, :-1] - f[:, 1:]
        c = self.C[..., None] * (w[:, :-2] - 2 * w[:, 1:-1] + w[:, 2:])
        g = g - 2 * c
        g[:, :-1] += c[:, 1:]
        g[:, 1:] += c[:, :-1]
        deep = (self.d - (self.n * x[:, :, None]).sum(-1)).clamp_min(0)
        return g - ((self.N[..., None] * deep)[..., None] * self.n).sum(2)

    def energy(self, x):
        w = self.whole(x)
        e = 0.5 * (self.A * (x - self.y) ** 2).sum((1, 2))
        e = e + 0.5 * (self.S * ((w[:, 1:] - w[:, :-1]).norm(dim=-1) - self.l) ** 2).sum(1)
        e = e + 0.5 * (self.C * (w[:, :-2] - 2 * w[:, 1:-1] + w[:, 2:]).square().sum(-1)).sum(1)
        return e + 0.5 * (self.N[..., None] * (self.d - (self.n * x[:, :, None]).sum(-1)).clamp_min(0) ** 2).sum((1, 2))

    def exact(self, x, rounds=1500):
        """Reference answer: accelerated gradient descent with restarts, run for very long."""
        top = self.A.amax((1, 2))[:, None, None] + 4 * self.S[..., None] + 16 * self.C[..., None] + 2 * self.N[..., None]
        z, t = x, 1.0
        for _ in range(rounds):
            g = self.gradient(z)
            new = z - g / top
            back = (g * (new - x)).sum((1, 2), keepdim=True) > 0
            t1 = 0.5 * (1 + math.sqrt(1 + 4 * t * t))
            z = torch.where(back, new, new + (t - 1) / t1 * (new - x))
            x, t = new, t1
        return x


@torch.no_grad()
def judge(net, topo, seed=1, batch=96, frames=40, budgets=(4, 6, 8, 12), Start=None):
    """How much of the energy above the minimum is left, and how far the rope is from the exact answer in millimetres
    (median and 95 %), when every time step starts from the exact state; and the same after living with its own answers."""
    out = {}
    for n in budgets:
        herd, own = (Ropes(topo, batch, torch.Generator().manual_seed(seed)) for _ in range(2))
        hist, mine = Start(batch, topo.nodes), Start(batch, topo.nodes)
        gap, miss, drift = [], [], []
        for f in range(frames):
            step, other = herd.advance(), own.advance()
            best = step.exact(step.y.clone(), 400)
            x, z = step.y.clone(), other.y.clone()
            for _ in range(n):
                u, hist = net(step.gradient(x), hist, topo.mean); x = x + u
                u, mine = net(other.gradient(z), mine, topo.mean); z = z + u
            if f > 4:
                e0, e1 = step.energy(step.y), step.energy(best)
                gap.append((step.energy(x) - e1) / (e0 - e1).clamp_min(1e-7))
                miss.append((x - best).norm(dim=-1).square().mean(1).sqrt() * 1000)
                drift.append((z - best).norm(dim=-1).square().mean(1).sqrt() * 1000)
            herd.settle(best); own.settle(z)
        g, m, d = torch.cat(gap), torch.cat(miss), torch.cat(drift)
        out[n] = (g.nanmedian().item(), m.nanmedian().item(), m.nan_to_num(1e4).quantile(0.95).item(), d.nanmedian().item(), d.nan_to_num(1e4).quantile(0.95).item())
    return out
