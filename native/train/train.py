"""Trains the small NeDO network on simulated fur, or on ropes. Needs PyTorch, no data:

    uv run --with torch --with numpy python train.py
    uv run --with torch --with numpy python train.py --ropes --out ropes.pt

As in NeDO, a pool of coats is simulated with the network itself. Every training step does one iteration of the
solver on one group of coats, and the gradient of the physical energy at the proposed positions is the error signal.
"""
import argparse
import math
import random
import time
from pathlib import Path

import torch

from net import Optimizer, flatten
from ropes import Chain, Ropes
from ropes import judge as judge_ropes
from strands import CELL, MOST, Herd, Topology, lattice

HERE = Path(__file__).parent
BUDGETS = (3, 4, 5, 6, 8, 10)      # solver iterations per time step
ROPE_BUDGETS = (6, 8, 10, 12, 16)


def some_box(rng):
    """Boxes like those of the creatures: mostly small ones, some long bodies."""
    top = rng.choice((0.22, 0.45, 0.9))
    return [rng.uniform(0.03, top) for _ in range(3)]


class Group:
    """Coats that share a topology, somewhere in the middle of solving a time step."""

    def __init__(self, topo, batch, seed):
        self.gen = torch.Generator().manual_seed(seed)
        self.rng = random.Random(seed)
        self.ropes = isinstance(topo, Chain)
        self.herd = (Ropes if self.ropes else Herd)(topo, batch, self.gen)
        self.history = Optimizer.start(batch, topo.nodes)
        self.age = torch.zeros(batch)
        self.life = torch.rand(batch, generator=self.gen) * 90 + 4
        self.resets = 0
        self.begin()

    def begin(self):
        self.step = self.herd.advance()
        self.x = self.step.y.clone()
        self.g = self.step.gradient(self.x)
        self.left = self.rng.choice(ROPE_BUDGETS if self.ropes else BUDGETS)

    def iterate(self, net):
        """One iteration of the solver, with the backward pass. Returns the change in energy."""
        B, shape = self.herd.B, self.x.shape
        update, history = net(self.g.reshape(B, -1, 3), self.history, self.herd.topo.mean)
        new = self.x + update.detach().view(shape)
        g = self.step.gradient(new)
        update.backward(g.reshape(B, -1, 3) / B)
        self.history = tuple(h.detach() for h in history)
        self.x, self.g = new, g
        self.left -= 1
        if self.left == 0:
            self.finish()

    def finish(self):
        h = self.herd
        off = (self.x - self.step.rest).norm(dim=-1).flatten(1).amax(1) / h.L
        h.settle(self.x)
        self.age += 1
        bad = ~torch.isfinite(off) | (off > (1 if self.ropes else 4))
        self.resets += int(bad.sum())
        old = bad | (self.age > self.life)
        if old.any():
            h.fresh(old)
            z = Optimizer.start(h.B, h.topo.nodes)
            self.history = tuple(torch.where(old[:, None, None], a, b) for a, b in zip(z, self.history))
            self.age[old] = 0
        self.begin()


@torch.no_grad()
def judge(net, seed=1, boxes=((0.42, 0.42, 0.84), (0.30, 0.13, 0.30), (0.20, 0.05, 0.17), (0.12, 0.28, 0.12), (0.38, 0.33, 0.54), (0.07, 0.07, 0.18)), batch=24, frames=24, budgets=(3, 4, 5, 6, 8)):
    """How much of the energy above the minimum is left, and how far strands are from the exact answer, in % of their length."""
    gap, miss = {n: [] for n in budgets}, {n: [] for n in budgets}
    for i, half in enumerate(boxes):
        topo = Topology(lattice(half), 2 if i != 5 else 1)
        herd = Herd(topo, batch, torch.Generator().manual_seed(seed + i))
        hist = {n: Optimizer.start(batch, topo.nodes) for n in budgets}
        for f in range(frames):
            step = herd.advance()
            best = step.exact(step.y.clone(), 260)
            e0, e1 = step.energy(step.y), step.energy(best)
            for n in budgets:
                x = step.y.clone()
                for _ in range(n):
                    u, hist[n] = net(step.gradient(x).flatten(1, 2), hist[n], topo.mean)
                    x = x + u.view(x.shape)
                if f > 4:
                    gap[n].append(((step.energy(x) - e1) / (e0 - e1).clamp_min(1e-9)))
                    miss[n].append((x - best).norm(dim=-1).square().mean((1, 2)).sqrt() / herd.L * 100)
            herd.settle(best)
    out = {}
    for n in budgets:
        g, m = torch.cat(gap[n]), torch.cat(miss[n])
        out[n] = (g.nanmedian().item(), m.nanmedian().item(), m.nan_to_num(1e3).quantile(0.95).item())
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--minutes', type=float, default=12)
    a.add_argument('--width', type=int, default=16)
    a.add_argument('--groups', type=int, default=40)
    a.add_argument('--batch', type=int, default=32)
    a.add_argument('--each', type=int, default=3, help='groups per training step')
    a.add_argument('--rate', type=float, default=4e-3)
    a.add_argument('--threads', type=int, default=8)
    a.add_argument('--steps', type=int, default=200000)
    a.add_argument('--out', default=str(HERE / 'weights.pt'))
    a.add_argument('--seed', type=int, default=5)
    a.add_argument('--ropes', action='store_true')
    a.add_argument('--reach', type=int, nargs='*', default=(1,), help='neighbours along a rope')
    a = a.parse_args()
    torch.set_num_threads(a.threads)
    torch.manual_seed(a.seed)
    rng = random.Random(a.seed)
    net = Optimizer(a.width)
    heads = {id(p) for h in (net.direction_head, net.scale_head) for p in h[-1].parameters()}
    matrix = [p for p in net.parameters() if p.ndim == 2 and id(p) not in heads]
    other = [p for p in net.parameters() if p.ndim != 2 or id(p) in heads]
    opts = [torch.optim.Muon(matrix, lr=a.rate, weight_decay=1e-6, adjust_lr_fn='match_rms_adamw'), torch.optim.AdamW(other, lr=a.rate, weight_decay=1e-6, foreach=True)]
    chain = Chain(a.reach)
    score = (lambda **k: judge_ropes(net, chain, Start=Optimizer.start, **k)) if a.ropes else (lambda **k: judge(net, **k))
    groups = [Group(chain, a.batch, 1000 + i) for i in range(a.groups)] if a.ropes else [Group(Topology(lattice(some_box(rng)), rng.choice((1, 2, 2))), a.batch, 1000 + i) for i in range(a.groups)]
    print(f'{sum(p.numel() for p in net.parameters())} weights, {sum(g.herd.topo.nodes for g in groups) * a.batch} nodes in the pool', flush=True)
    start, order, said = time.time(), [], 0
    for step in range(1, a.steps + 1):
        done = max(step / a.steps, (time.time() - start) / (a.minutes * 60))
        if done >= 1:
            break
        rate = a.rate * min(1, step / 300) * (0.5 * (1 + math.cos(math.pi * done)) * 0.995 + 0.005)
        for o in opts:
            o.param_groups[0]['lr'] = rate
            o.zero_grad(set_to_none=True)
        for _ in range(a.each):
            if not order:
                order = rng.sample(range(len(groups)), len(groups))
            groups[order.pop()].iterate(net)
        for p in net.parameters():
            p.grad /= a.each
        for o in opts:
            o.step()
        if time.time() - start > said * 60 + 20 or step == 1:
            said += 1
            j = score(batch=8, frames=12)
            print(f'{time.time() - start:6.0f} s  step {step:6d}  rate {rate:.1e}  resets {sum(g.resets for g in groups)}  ' + '  '.join(f'{n}: {v[0] * 100:.1f}% ' + '/'.join(f'{q:.2f}' for q in v[1:]) for n, v in j.items()), flush=True)
            torch.save(net.state_dict(), a.out)
    torch.save(net.state_dict(), a.out)
    flatten(net).numpy().tofile(Path(a.out).with_suffix('.bin'))
    print('final', score(), flush=True)


if __name__ == '__main__':
    main()
