"""Writes ../weights.bin for the solver and ../tests/numbers.bin, which its tests compare against; with --ropes
../ropes.bin and ../tests/ropes.bin.

    uv run --with torch python export.py weights.pt [--ropes]
"""
import sys
from pathlib import Path

import torch

import ropes
from net import Optimizer, flatten
from strands import Herd, Step, Topology, lattice, rest_shape, rotation, surface

HERE = Path(__file__).parent


def swing(net):
    """24 time steps of a rope that is swung over a floor and against a wall."""
    gen, out = torch.Generator().manual_seed(12), []

    def put(*tensors):
        out.extend(torch.as_tensor(t, dtype=torch.float32).flatten() for t in tensors)

    with torch.no_grad():
        topo, dt, one = ropes.Chain(), 1 / 60, lambda v: torch.tensor([v])
        ends = lambda f: (torch.tensor([[0.05 * f, 0.02 * f, 0.0]]), torch.tensor([[3.0, 0.3 - 0.01 * f, 0.09 * f]]))
        n = torch.tensor([[0.0, 1.0, 0.0], [0.0, 0.0, -1.0]]).expand(1, topo.nodes, 2, 3)
        d = torch.tensor([-1.1, -0.45]).expand(1, topo.nodes, 2)
        x = ropes.hang(*ends(0), one(4.2))
        put(*ends(0), torch.cat((n[0, 0], d[0, 0, :, None]), 1), x)
        v, hist = torch.zeros_like(x), Optimizer.start(1, topo.nodes)
        for f in range(1, 25):
            wind = torch.randn(1, topo.nodes, 3, generator=gen) * 2
            touch = ((n * x[:, :, None]).sum(-1) - d < 0.01).any(-1).float()[..., None]
            air, rub = 1.2 * dt, 9.0 * dt * touch
            A = 1 + air + rub
            y = (x + dt * v + dt * dt * torch.tensor([0.0, -9.81, 0.0]) + air * (x + dt * wind) + rub * x) / A
            step = ropes.Step(y, A, *ends(f), one(4.2 / ropes.LINKS), one(16.0), one(0.4), one(16.0), n, d)
            z = y.clone()
            for _ in range(12):
                u, hist = net(step.gradient(z), hist, topo.mean)
                z = z + u
            x, v = z, (z - x) / dt
            put(*ends(f), wind, step.energy(z), z, step.exact(y.clone(), 1500))
    torch.cat(out).numpy().tofile(HERE.parent / 'tests' / 'ropes.bin')
    print(sum(t.numel() for t in out), 'numbers,', flatten(net).numel(), 'weights')


def main():
    state = torch.load(sys.argv[1], weights_only=True)
    net = Optimizer(state['norm1.weight'].shape[0])
    net.load_state_dict(state)
    (HERE.parent / 'tests').mkdir(exist_ok=True)
    if '--ropes' in sys.argv:
        flatten(net).numpy().tofile(HERE.parent / 'ropes.bin')
        return swing(net)
    flatten(net).numpy().tofile(HERE.parent / 'weights.bin')
    gen = torch.Generator().manual_seed(11)
    out = []

    def put(*tensors):
        out.extend(torch.as_tensor(t, dtype=torch.float32).flatten() for t in tensors)

    with torch.no_grad():
        # one proposal of the network for a coat of 80 strands
        topo = Topology(lattice((0.42, 0.42, 0.84)), 2)
        g, lg = torch.randn(2, 1, topo.nodes, 3, generator=gen) * 0.01
        lu, ls = torch.randn(1, topo.nodes, 3, generator=gen) * 0.002, torch.tensor([[[-6.0, -7.0, -5.5]]])
        u, h = net(g, (lg, lu, ls), topo.mean)
        put(g, lg, lu, ls, u, h[2])
        # twelve time steps of a coat that is thrown about
        half, r, L, comb = torch.tensor([[0.42, 0.42, 0.84]]), torch.tensor([0.16]), torch.tensor([0.27]), torch.tensor([[0.0, -1.0, -0.12]])
        stiff, mid, rub, air, cling, S, N = 1.7, 1.6, 1.2, 1.5, 2.0, 40.0, 30.0
        p, n = surface(topo.m, half, r)
        turn = lambda f: rotation(torch.tensor([[0.02 * f, 0.4 + 0.05 * f, -0.01 * f]]))
        rest = rest_shape(p, n, turn(0), L, comb, 2)[1]
        x, v, hist, dt = rest.clone(), torch.zeros_like(rest), Optimizer.start(1, topo.nodes), 1 / 60
        for f in range(1, 13):
            M, shift = turn(f), torch.tensor([0.03, 0.02 if f < 6 else -0.02, 0.05])
            wind = torch.randn(topo.guides, 3, generator=gen) * 3
            root, new = rest_shape(p, n, M, L, comb, 2)
            x0, before = x - shift, rest - shift
            w2 = (6.283185307 * stiff * dt * torch.tensor([mid, 1.0])[None, None, :, None]) ** 2
            a = air * dt * torch.tensor([0.5, 1.0])[None, None, :, None]
            A = 1 + w2 + rub * dt + a
            y = (x0 + dt * v + w2 * new + rub * dt * (x0 + new - before) + a * (x0 + dt * wind[None, :, None])) / A
            step = Step(topo, y, A, root, new, M, half, r, torch.tensor([S]), torch.tensor([(6.283185307 * cling * dt) ** 2]), torch.tensor([N]))
            x = y.clone()
            for _ in range(6):   # as many as the game takes
                u, hist = net(step.gradient(x).flatten(1, 2), hist, topo.mean)
                x = x + u.view(x.shape)
            v, rest = (x - x0) / dt, new
            put(M, shift, wind, step.energy(x), x, step.exact(y.clone(), 400))
    torch.cat(out).numpy().tofile(HERE.parent / 'tests' / 'numbers.bin')
    print(sum(t.numel() for t in out), 'numbers,', flatten(net).numel(), 'weights')


if __name__ == '__main__':
    main()
