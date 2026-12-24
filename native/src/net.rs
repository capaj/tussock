//! NeDO's learned optimizer: looks at the gradient of the physical energy at every node, at the gradient and the
//! update of the iteration before, and proposes the next update. A port of `LearnedOptimizer` in
//! github.com/zhojyu/nedo (nedo/nn/network.py, Apache-2.0) with a narrower network.

use crate::simd::{F4, gelu, silu, splat, tanh};

/// Width of the network. A multiple of eight.
pub const W: usize = 16;
const WIDE: usize = 4 * W;
/// Rows that go through the layers together, small enough to stay in the first level cache.
const ROWS: usize = 16;

/// Neighbours of each node, itself included.
#[derive(Default, Clone)]
pub struct Graph {
    pub start: Vec<u32>,
    pub near: Vec<u16>,
}

/// What the optimizer remembers from one iteration to the next, also across time steps.
#[derive(Clone)]
pub struct History {
    pub gradient: Vec<f32>,
    pub update: Vec<f32>,
    pub log_scale: [f32; 3],
}
/// The step size never shrinks below a hundredth of a millimetre, so that a resting coat can start to move at once.
const LEAST: f32 = -11.512_925;

impl History {
    pub fn new(nodes: usize) -> Self {
        History { gradient: vec![0.0; nodes * 3], update: vec![0.0; nodes * 3], log_scale: [-9.210_34; 3] }
    }
}

struct Linear {
    weight: Vec<f32>, // by input, then by output
    bias: Vec<f32>,
}
struct Norm {
    gain: Vec<f32>,
    bias: Vec<f32>,
}

pub struct Net {
    encode: [Linear; 2],
    norm1: Norm,
    project: Linear,
    norm2: Norm,
    mlp: [Linear; 2],
    norm3: Norm,
    direction: [Linear; 2],
    scale: [Linear; 2],
    hidden: Vec<f32>,
    normed: Vec<f32>,
}

impl Net {
    /// Reads the weights that native/train/net.py writes. None if the size does not fit.
    pub fn new(data: &[f32]) -> Option<Net> {
        let mut rest = data;
        let mut take = |n: usize| -> Option<Vec<f32>> {
            let (a, b) = rest.split_at_checked(n)?;
            rest = b;
            Some(a.to_vec())
        };
        let mut linear = |i: usize, o: usize| Some(Linear { weight: take(i * o)?, bias: take(o)? });
        let encode = [linear(9, W)?, linear(W, W)?];
        let as_norm = |l: Linear| Norm { gain: l.weight, bias: l.bias };
        let norm1 = as_norm(linear(1, W)?);
        let project = linear(W, W)?;
        let norm2 = as_norm(linear(1, W)?);
        let mlp = [linear(W, WIDE)?, linear(WIDE, W)?];
        let norm3 = as_norm(linear(1, W)?);
        let direction = [linear(W, W)?, linear(W, 3)?];
        let scale = [linear(W, W)?, linear(W, 3)?];
        rest.is_empty().then_some(Net { encode, norm1, project, norm2, mlp, norm3, direction, scale, hidden: vec![], normed: vec![] })
    }

    /// One iteration for one graph: writes the proposed update into the history and returns it through there.
    pub fn propose(&mut self, gradient: &[f32], graph: &Graph, h: &mut History) {
        let nodes = gradient.len() / 3;
        if nodes == 0 {
            return;
        }
        let rms = (gradient.iter().map(|g| (g * g) as f64).sum::<f64>() / gradient.len() as f64).sqrt().max(1e-20) as f32;
        let (by_rms, by_scale) = (1.0 / rms, h.log_scale.map(|s| (-s).exp()));
        self.hidden.resize(nodes * W, 0.0);
        self.normed.resize(nodes * W, 0.0);
        let (mut a, mut b, mut wide) = ([0.0f32; ROWS * W], [0.0f32; ROWS * W], [0.0f32; ROWS * WIDE]);

        // what each node sees by itself
        let mut features = [0.0f32; ROWS * 9 + 4];
        for first in (0..nodes).step_by(ROWS) {
            let rows = ROWS.min(nodes - first);
            for r in 0..rows {
                let i = (first + r) * 3;
                for c in 0..3 {
                    features[r * 9 + c] = gradient[i + c] * by_rms;
                    features[r * 9 + 3 + c] = h.gradient[i + c] * by_rms;
                    features[r * 9 + 6 + c] = h.update[i + c] * by_scale[c];
                }
            }
            for f in features[..(rows * 9).next_multiple_of(4)].chunks_exact_mut(4) {
                tanh(F4::load(f).mul(splat(0.1))).mul(splat(10.0)).store(f);
            }
            self.encode[0].run::<9, W>(&features, rows, &mut a);
            each(&mut a[..rows * W], silu);
            let hidden = &mut self.hidden[first * W..][..rows * W];
            self.encode[1].run::<W, W>(&a, rows, hidden);
            self.norm1.run(hidden, &mut self.normed[first * W..][..rows * W]);
        }

        // and what it makes of its neighbourhood
        let mut pool = [0.0f32; W];
        for first in (0..nodes).step_by(ROWS) {
            let rows = ROWS.min(nodes - first);
            for r in 0..rows {
                let near = &graph.near[graph.start[first + r] as usize..graph.start[first + r + 1] as usize];
                let mean = &mut a[r * W..][..W];
                mean.fill(0.0);
                for &n in near {
                    for (m, v) in mean.chunks_exact_mut(4).zip(self.normed[n as usize * W..][..W].chunks_exact(4)) {
                        F4::load(m).add(F4::load(v)).store(m);
                    }
                }
                let share = splat(1.0 / near.len().max(1) as f32);
                mean.chunks_exact_mut(4).for_each(|m| F4::load(m).mul(share).store(m));
            }
            let hidden = &mut self.hidden[first * W..][..rows * W];
            self.project.run::<W, W>(&a, rows, &mut b);
            add(hidden, &b);
            self.norm2.run(hidden, &mut a);
            self.mlp[0].run::<W, WIDE>(&a, rows, &mut wide);
            each(&mut wide[..rows * WIDE], gelu);
            self.mlp[1].run::<WIDE, W>(&wide, rows, &mut b);
            add(hidden, &b);
            self.norm3.run(hidden, &mut a);
            for row in a[..rows * W].chunks_exact(W) {
                add(&mut pool, row);
            }
            self.direction[0].run::<W, W>(&a, rows, &mut b);
            each(&mut b[..rows * W], silu);
            let mut out = [0.0f32; ROWS * 3];
            self.direction[1].run::<W, 3>(&b, rows, &mut out);
            each(&mut out, tanh);
            h.update[first * 3..][..rows * 3].copy_from_slice(&out[..rows * 3]);
        }

        // one step size per axis for the whole coat
        pool.iter_mut().for_each(|v| *v /= nodes as f32);
        self.scale[0].run::<W, W>(&pool, 1, &mut b);
        each(&mut b[..W], silu);
        let mut s = [0.0f32; 3];
        self.scale[1].run::<W, 3>(&b, 1, &mut s);
        let mut size = [0.0f32; 3];
        for c in 0..3 {
            h.log_scale[c] = (h.log_scale[c] + 2.0 * (s[c] * 0.5).tanh() - 1.0).max(LEAST);
            size[c] = h.log_scale[c].exp();
        }
        for u in h.update.chunks_exact_mut(3) {
            u.iter_mut().zip(size).for_each(|(u, s)| *u *= s);
        }
        h.gradient.copy_from_slice(gradient);
    }
}

#[inline(always)]
fn each(v: &mut [f32], f: impl Fn(F4) -> F4) {
    for c in v.chunks_exact_mut(4) {
        f(F4::load(c)).store(c);
    }
}
#[inline(always)]
fn add(to: &mut [f32], from: &[f32]) {
    for (t, f) in to.chunks_exact_mut(4).zip(from.chunks_exact(4)) {
        F4::load(t).add(F4::load(f)).store(t);
    }
}

impl Linear {
    /// out = in * weight + bias for a few rows; four rows and eight outputs at a time stay in the registers.
    fn run<const I: usize, const O: usize>(&self, x: &[f32], rows: usize, out: &mut [f32]) {
        // arrays of known size spare the inner loop all checks of bounds
        let w: &[[f32; O]; I] = self.weight.as_chunks::<O>().0.try_into().unwrap();
        let b: &[f32; O] = self.bias.as_slice().try_into().unwrap();
        let (x, y) = (&x.as_chunks::<I>().0[..rows], &mut out.as_chunks_mut::<O>().0[..rows]);
        let (mut x, mut y) = (x.chunks_exact(4), y.chunks_exact_mut(4));
        for (x, y) in x.by_ref().zip(y.by_ref()) {
            tile::<I, O, 4>(x.try_into().unwrap(), w, b, y.try_into().unwrap());
        }
        for (x, y) in x.remainder().iter().zip(y.into_remainder()) {
            tile::<I, O, 1>(std::array::from_ref(x), w, b, std::array::from_mut(y));
        }
    }
}
#[inline(always)]
fn tile<const I: usize, const O: usize, const R: usize>(x: &[[f32; I]; R], w: &[[f32; O]; I], b: &[f32; O], y: &mut [[f32; O]; R]) {
    let mut o = 0;
    while o + 8 <= O {
        let mut s = [[splat(0.0); 2]; R];
        for i in 0..I {
            let (w0, w1) = (F4::load(&w[i][o..o + 4]), F4::load(&w[i][o + 4..o + 8]));
            for r in 0..R {
                let v = splat(x[r][i]);
                s[r][0] = s[r][0].add(v.mul(w0));
                s[r][1] = s[r][1].add(v.mul(w1));
            }
        }
        for r in 0..R {
            s[r][0].add(F4::load(&b[o..o + 4])).store(&mut y[r][o..o + 4]);
            s[r][1].add(F4::load(&b[o + 4..o + 8])).store(&mut y[r][o + 4..o + 8]);
        }
        o += 8;
    }
    for o in o..O {
        for r in 0..R {
            y[r][o] = b[o] + (0..I).map(|i| x[r][i] * w[i][o]).sum::<f32>();
        }
    }
}

impl Norm {
    fn run(&self, x: &[f32], out: &mut [f32]) {
        for (x, y) in x.chunks_exact(W).zip(out.chunks_exact_mut(W)) {
            let sum = x.chunks_exact(4).fold(splat(0.0), |s, v| s.add(F4::load(v)));
            let mean = splat(sum.sum() / W as f32);
            let var = x.chunks_exact(4).fold(splat(0.0), |s, v| { let d = F4::load(v).sub(mean); s.add(d.mul(d)) });
            let k = splat(1.0 / (var.sum() / W as f32 + 1e-5).sqrt());
            for (((x, y), g), b) in x.chunks_exact(4).zip(y.chunks_exact_mut(4)).zip(self.gain.chunks_exact(4)).zip(self.bias.chunks_exact(4)) {
                F4::load(x).sub(mean).mul(k).mul(F4::load(g)).add(F4::load(b)).store(y);
            }
        }
    }
}
