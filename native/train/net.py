"""NeDO's learned optimizer (github.com/zhojyu/nedo, nedo/nn/network.py, Apache-2.0), kept small for a game.

Changed from the original: batches of equal graphs as dense tensors, a narrower network, and a lower limit for the
step size of a hundredth of a millimetre, so that a coat that lay still can start to move at once.
"""
import math

import torch
from torch import nn

LEAST = math.log(1e-5)


class NormalizeBackward(torch.autograd.Function):
    """Every coat of a batch counts the same, however large its energies are."""

    @staticmethod
    def forward(ctx, value):
        return value

    @staticmethod
    def backward(ctx, g):
        dims = tuple(range(1, g.ndim))
        peak = g.abs().amax(dims, keepdim=True)
        g = g / torch.where(peak > 0, peak, 1.0)
        n = g.square().sum(dims, keepdim=True).sqrt()
        return g / torch.where(n > 0, n, 1.0)


def soft_clip(v):
    return 10.0 * torch.tanh(v / 10.0)


class Optimizer(nn.Module):
    def __init__(self, width=32):
        super().__init__()
        w = self.width = width
        self.input_encoder = nn.Sequential(nn.Linear(9, w), nn.SiLU(), nn.Linear(w, w))
        self.norm1, self.projection, self.norm2 = nn.LayerNorm(w), nn.Linear(w, w), nn.LayerNorm(w)
        self.mlp = nn.Sequential(nn.Linear(w, 4 * w), nn.GELU(), nn.Linear(4 * w, w))
        self.output_norm = nn.LayerNorm(w)
        self.direction_head = nn.Sequential(nn.Linear(w, w), nn.SiLU(), nn.Linear(w, 3))
        self.scale_head = nn.Sequential(nn.Linear(w, w), nn.SiLU(), nn.Linear(w, 3))
        nn.init.zeros_(self.direction_head[-1].weight); nn.init.zeros_(self.direction_head[-1].bias)
        nn.init.zeros_(self.scale_head[-1].weight); nn.init.constant_(self.scale_head[-1].bias, math.log(3.0))

    def forward(self, gradient, history, mean):
        """gradient [B,N,3]; history = (last gradient, last update, log scale [B,1,3]); mean = neighbour average [N,N]."""
        last_gradient, last_update, log_scale = history
        rms = gradient.square().mean((1, 2), keepdim=True).sqrt().clamp_min(1e-20)
        x = self.input_encoder(torch.cat((soft_clip(gradient / rms), soft_clip(last_gradient / rms), soft_clip(last_update / log_scale.exp())), -1))
        x = x + self.projection(mean @ self.norm1(x))
        x = x + self.mlp(self.norm2(x))
        h = self.output_norm(x)
        direction = NormalizeBackward.apply(torch.tanh(self.direction_head(h)))
        control = 2.0 * torch.tanh(self.scale_head(h.mean(1, keepdim=True)) / 2.0) - 1.0
        log_scale = (log_scale + NormalizeBackward.apply(control)).clamp_min(LEAST)
        update = log_scale.exp() * direction
        return update, (gradient, update, log_scale)

    @staticmethod
    def start(batch, nodes, dtype=torch.float32):
        z = torch.zeros(batch, nodes, 3, dtype=dtype)
        return z, z, torch.full((batch, 1, 3), math.log(1e-4), dtype=dtype)


# the order in which weights are written for the game
LAYERS = ('input_encoder.0', 'input_encoder.2', 'norm1', 'projection', 'norm2', 'mlp.0', 'mlp.2', 'output_norm',
          'direction_head.0', 'direction_head.2', 'scale_head.0', 'scale_head.2')


def flatten(net):
    """All weights as one float32 vector; matrices are stored by input, as the solver reads them."""
    s = net.state_dict()
    return torch.cat([t for name in LAYERS for t in (s[name + '.weight'].t().contiguous().flatten() if s[name + '.weight'].ndim == 2 else s[name + '.weight'], s[name + '.bias'])]).float()
