//! A coat of fur on one box of a creature: guide strands that swing, bend and rub against each other. Every time step
//! of implicit Euler is the minimum of an energy, and NeDO's network walks towards that minimum.
//! The equations are written down in ../train/strands.py.

use crate::net::{Graph, History, Net};

pub type V3 = [f32; 3];
fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn mul(a: V3, k: f32) -> V3 {
    [a[0] * k, a[1] * k, a[2] * k]
}
fn dot(a: V3, b: V3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn len(a: V3) -> f32 {
    dot(a, a).sqrt()
}

/// Turns (and scales) the space of a part into the axes of the world. By rows.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Turn(pub [V3; 3]);
impl Turn {
    pub fn out(&self, v: V3) -> V3 {
        self.0.map(|r| dot(r, v))
    }
    /// The way back, without undoing the scale.
    fn back(&self, v: V3) -> V3 {
        std::array::from_fn(|c| self.0[0][c] * v[0] + self.0[1][c] * v[1] + self.0[2][c] * v[2])
    }
    fn scale(&self) -> f32 {
        len([self.0[0][0], self.0[1][0], self.0[2][0]])
    }
    fn mix(&self, o: &Turn, k: f32) -> Turn {
        Turn(std::array::from_fn(|i| add(mul(self.0[i], 1.0 - k), mul(o.0[i], k))))
    }
}

/// The box and its fur. The resting shape is the one the shaders draw.
#[derive(Clone, Copy, Debug)]
pub struct Shape {
    pub half: V3,
    pub round: f32,
    pub fur: f32,
    pub comb: V3,
}
/// How the fur feels.
#[derive(Clone, Copy, Debug)]
pub struct Feel {
    /// Swings per second of the tips, and how much stiffer the middle of a strand is.
    pub stiff: f32,
    pub mid: f32,
    /// Friction inside the coat and against the air, per second.
    pub rub: f32,
    pub air: f32,
    /// How firmly neighbouring strands hold together, as a frequency.
    pub cling: f32,
}

/// Metres between guide strands, and the most of them along one edge.
const CELL: f32 = 0.30;
pub const MOST: usize = 6;
const SAG: f32 = -0.22;
/// Stiffness against stretching and of the skin, as multiples of the inertia of a time step.
const STRETCH: f32 = 40.0;
const SKIN: f32 = 30.0;
/// Fur this long has two moving nodes per strand.
pub const LONG: f32 = 0.2;
/// Longest time step that is solved at once.
const STEP: f32 = 1.0 / 28.0;
/// Texels per part: six faces, twice (middle and tips).
pub const ROW: usize = MOST * 6 * 2;
pub const TEXELS: usize = ROW * MOST;

/// Everything that stays the same during one time step.
struct Step {
    a: [f32; 2],
    cling: f32,
}

/// The skin of the box in its present orientation.
struct Skin {
    turn: Turn,
    core: V3,
    round: f32,
    scale: f32,
}
impl Skin {
    /// Height of a point above the skin, and which way is up.
    #[inline(always)]
    fn above(&self, x: V3) -> (f32, V3) {
        let q = mul(self.turn.back(x), 1.0 / (self.scale * self.scale));
        let o: V3 = std::array::from_fn(|c| q[c].abs() - self.core[c]);
        let out = o.map(|v| v.max(0.0));
        let far = dot(out, out);
        let (d, n) = if far > 0.0 {
            let d = far.sqrt();
            (d, mul(out, 1.0 / d))
        } else {
            let axis = if o[0] > o[1] && o[0] > o[2] { 0 } else if o[1] > o[2] { 1 } else { 2 };
            let mut n = [0.0; 3];
            n[axis] = 1.0;
            (o[axis], n)
        };
        let n: V3 = std::array::from_fn(|c| n[c].copysign(q[c]) / self.scale);
        ((d - self.round) * self.scale, self.turn.out(n))
    }
}

pub struct Coat {
    shape: Shape,
    pub feel: Feel,
    levels: usize,
    skin: Vec<V3>,
    normal: Vec<V3>,
    edges: Vec<(u16, u16)>,
    graph: Graph,
    /// For every texel the four guides around it.
    blend: Vec<([u16; 4], [f32; 4])>,
    turn: Turn,
    // positions are relative to the centre of the box, in the axes of the world
    root: Vec<V3>,
    pub rest: Vec<V3>,
    pub x: Vec<V3>,
    v: Vec<V3>,
    start: Vec<V3>,
    goal: Vec<V3>,
    length: Vec<f32>,
    lift: Vec<f32>,
    grad: Vec<f32>,
    off: Vec<V3>,
    history: History,
}

/// Point and normal of a rounded box; m goes from -1 to 1 on every axis.
fn surface(m: V3, half: V3, r: f32) -> (V3, V3) {
    let (mut p, mut n) = ([0.0; 3], [0.0; 3]);
    for c in 0..3 {
        let (u, core) = (m[c].abs() * half[c], (half[c] - r).max(0.0));
        n[c] = m[c].signum() * (u - core).max(0.0) / r;
        p[c] = m[c].signum() * u.min(core);
    }
    let n = mul(n, 1.0 / len(n).max(1e-12));
    (add(p, mul(n, r)), n)
}

impl Coat {
    pub fn new(shape: Shape, feel: Feel, turn: Turn) -> Coat {
        let shape = Shape { round: shape.round.max(1e-3), ..shape };
        let n = shape.half.map(|h| ((2.0 * h / CELL + 1.5).floor() as usize).clamp(2, MOST));
        let levels = if shape.fur >= LONG { 2 } else { 1 };
        // guides sit on the surface points of a lattice
        let mut at = vec![u16::MAX; n[0] * n[1] * n[2]];
        let slot = |c: [usize; 3]| (c[0] * n[1] + c[1]) * n[2] + c[2];
        let rim = |c: [usize; 3], a: usize| c[a] == 0 || c[a] == n[a] - 1;
        let mut cells = vec![];
        for i in 0..at.len() {
            let c = [i / (n[1] * n[2]), i / n[2] % n[1], i % n[2]];
            if (0..3).any(|a| rim(c, a)) {
                at[i] = cells.len() as u16;
                cells.push(c);
            }
        }
        let place = |c: &[usize; 3]| surface(std::array::from_fn(|a| 2.0 * c[a] as f32 / (n[a] - 1) as f32 - 1.0), shape.half, shape.round);
        let (skin, normal): (Vec<V3>, Vec<V3>) = cells.iter().map(place).unzip();
        let mut edges = vec![];
        for (i, c) in cells.iter().enumerate() {
            for a in 0..3 {
                let mut d = *c;
                d[a] += 1;
                // both ends lie on one face, so that opposite sides of a thin box stay independent
                if d[a] < n[a] && (0..3).any(|b| c[b] == d[b] && rim(*c, b)) {
                    edges.push((i as u16, at[slot(d)]));
                }
            }
        }
        let mut near: Vec<Vec<u16>> = (0..cells.len() * levels).map(|i| vec![i as u16]).collect();
        let mut link = |a: usize, b: usize| {
            near[a].push(b as u16);
            near[b].push(a as u16);
        };
        for k in 0..levels {
            edges.iter().for_each(|&(a, b)| link(a as usize * levels + k, b as usize * levels + k));
            if k > 0 {
                (0..cells.len()).for_each(|g| link(g * levels + k - 1, g * levels + k));
            }
        }
        let mut graph = Graph { start: vec![0], near: vec![] };
        for l in near {
            graph.near.extend(l);
            graph.start.push(graph.near.len() as u32);
        }
        // the shaders read the offsets from six small pictures, in the order +x -x +y -y +z -z
        let mut blend = vec![];
        for row in 0..MOST {
            for face in 0..6 {
                let (a, t, b) = FACES[face];
                for col in 0..MOST {
                    let spot = |axis: (usize, f32), i: usize| {
                        let m = (2.0 * i as f32 / (MOST - 1) as f32 - 1.0) * axis.1;
                        let f = (m * 0.5 + 0.5) * (n[axis.0] - 1) as f32;
                        let i = (f + 1e-4).floor().min((n[axis.0] - 2) as f32);
                        (i as usize, (f - i).clamp(0.0, 1.0))
                    };
                    let ((i, u), (j, v)) = (spot(t, col), spot(b, row));
                    let mut c = [0; 3];
                    c[a] = if face % 2 == 0 { n[a] - 1 } else { 0 };
                    let corner = |di: usize, dj: usize| {
                        let mut c = c;
                        c[t.0] = i + di;
                        c[b.0] = j + dj;
                        at[slot(c)]
                    };
                    blend.push(([corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)], [(1.0 - u) * (1.0 - v), u * (1.0 - v), (1.0 - u) * v, u * v]));
                }
            }
        }
        let (guides, nodes) = (cells.len(), cells.len() * levels);
        let zero = || vec![[0.0; 3]; nodes];
        let mut c = Coat { shape, feel, levels, skin, normal, edges, graph, blend, turn, root: vec![[0.0; 3]; guides], rest: zero(), x: zero(), v: zero(), start: zero(), goal: zero(), length: vec![0.0; nodes], lift: vec![0.0; nodes], grad: vec![0.0; nodes * 3], off: zero(), history: History::new(nodes) };
        c.pose();
        c.calm();
        c
    }
    pub fn nodes(&self) -> usize {
        self.x.len()
    }

    /// Back to the resting shape, without movement.
    pub fn calm(&mut self) {
        self.x.copy_from_slice(&self.rest);
        self.v.fill([0.0; 3]);
        self.history = History::new(self.x.len());
    }

    /// Where the strands would rest in the present orientation.
    fn pose(&mut self) {
        let (l, k) = (self.shape.fur, self.levels);
        let comb = self.turn.out(self.shape.comb);
        let lie = len(self.shape.comb).min(1.0);
        for g in 0..self.skin.len() {
            let (root, n) = (self.turn.out(self.skin[g]), self.turn.out(self.normal[g]));
            let mut lean = sub(comb, mul(n, dot(comb, n) * 0.7));
            lean[1] += SAG;
            self.root[g] = root;
            let mut before = root;
            for i in 0..k {
                let h = (i + 1) as f32 / k as f32;
                let r = add(root, mul(add(mul(n, h - 0.42 * h * h * lie), mul(lean, h * h * 0.8)), l));
                self.rest[g * k + i] = r;
                self.length[g * k + i] = len(sub(r, before));
                before = r;
            }
        }
        let skin = self.skin();
        for (l, r) in self.lift.iter_mut().zip(&self.rest) {
            *l = 0.5 * skin.above(*r).0.max(0.0);
        }
    }

    fn skin(&self) -> Skin {
        Skin { turn: self.turn, core: self.shape.half.map(|h| (h - self.shape.round).max(0.0)), round: self.shape.round, scale: self.turn.scale() }
    }

    /// Slope of the energy at x, into self.grad. Returns the energy, which costs little more.
    fn slope(&mut self, s: &Step) -> f32 {
        let (k, skin) = (self.levels, self.skin());
        let g = self.grad.as_chunks_mut::<3>().0;
        let (mut near, mut deep, mut long, mut apart) = (0.0, 0.0, 0.0, 0.0);
        // what pulls on each node by itself: the goal, and the skin when it gets too close
        for ((((g, x), goal), lift), i) in g.iter_mut().zip(&self.x).zip(&self.goal).zip(&self.lift).zip(0..) {
            let a = s.a[i % k];
            let d = sub(*x, *goal);
            *g = mul(d, a);
            near += a * dot(d, d);
            let (h, n) = skin.above(*x);
            let sunk = lift - h;
            if sunk > 0.0 {
                *g = sub(*g, mul(n, SKIN * sunk));
                deep += sunk * sunk;
            }
        }
        // strands keep their length
        for (((root, x), length), g) in self.root.iter().zip(self.x.chunks_exact(k)).zip(self.length.chunks_exact(k)).zip(g.chunks_exact_mut(k)) {
            let mut before = *root;
            for i in 0..k {
                let d = sub(x[i], before);
                let l = len(d).max(1e-9);
                let more = l - length[i];
                let f = mul(d, STRETCH * more / l);
                long += more * more;
                g[i] = add(g[i], f);
                if i > 0 {
                    g[i - 1] = sub(g[i - 1], f);
                }
                before = x[i];
            }
        }
        // and stay beside their neighbours
        for ((o, x), r) in self.off.iter_mut().zip(&self.x).zip(&self.rest) {
            *o = sub(*x, *r);
        }
        for &(a, b) in &self.edges {
            for i in 0..k {
                let (a, b) = (a as usize * k + i, b as usize * k + i);
                let d = sub(self.off[a], self.off[b]);
                let f = mul(d, s.cling);
                g[a] = add(g[a], f);
                g[b] = sub(g[b], f);
                apart += dot(d, d);
            }
        }
        0.5 * (near + SKIN * deep + STRETCH * long + s.cling * apart)
    }

    /// Prepares a time step: the box has turned to `turn` and its centre went by `shift`.
    fn begin(&mut self, turn: Turn, shift: V3, dt: f32, wind: &dyn Fn(V3, V3) -> V3) -> Step {
        let k = self.levels;
        for i in 0..self.x.len() {
            self.start[i] = sub(self.x[i], shift);
            self.goal[i] = sub(self.rest[i], shift); // for now: where the resting strand was before
        }
        self.turn = turn;
        self.pose();
        let f = self.feel;
        let part = |i: usize| {
            let h = (i + 1) as f32 / k as f32;
            let w = std::f32::consts::TAU * f.stiff * dt * if h < 1.0 { f.mid } else { 1.0 };
            (w * w, f.rub * dt, f.air * dt * h)
        };
        let mut a = [0.0; 2];
        for (i, a) in a[..k].iter_mut().enumerate() {
            let (w2, rub, air) = part(i);
            *a = 1.0 + w2 + rub + air;
        }
        for g in 0..self.root.len() {
            let blow = wind(self.root[g], self.turn.out(self.normal[g]));
            for (l, a) in a[..k].iter().enumerate() {
                let i = g * k + l;
                let (w2, rub, air) = part(l);
                let x0 = self.start[i];
                for c in 0..3 {
                    let r = self.rest[i][c];
                    self.goal[i][c] = (x0[c] + dt * self.v[i][c] + w2 * r + rub * (x0[c] + r - self.goal[i][c]) + air * (x0[c] + dt * blow[c])) / a;
                }
            }
        }
        // this alone solves everything but the coupling of the strands, so it is a good place to start from
        self.x.copy_from_slice(&self.goal);
        let w = std::f32::consts::TAU * f.cling * dt;
        Step { a, cling: w * w }
    }

    /// Moves the coat on by `dt` seconds. `wind(root, normal)` is the speed of the air at a guide.
    pub fn advance(&mut self, net: &mut Net, turn: Turn, shift: V3, dt: f32, iterations: usize, wind: &dyn Fn(V3, V3) -> V3) {
        if len(shift) > 3.0 {
            self.turn = turn;
            self.pose();
            self.calm();
            return;
        }
        let parts = (dt / STEP).ceil().clamp(1.0, 3.0);
        let (from, h) = (self.turn, (dt / parts).clamp(1.0 / 140.0, STEP));
        for p in 1..=parts as usize {
            let s = self.begin(from.mix(&turn, p as f32 / parts), mul(shift, 1.0 / parts), h, wind);
            self.solve(net, &s, iterations);
            self.finish(h);
        }
    }

    /// Returns the energy that is left.
    fn solve(&mut self, net: &mut Net, s: &Step, iterations: usize) -> f32 {
        let first = self.slope(s);
        let mut last = first;
        for _ in 0..iterations {
            net.propose(&self.grad, &self.graph, &mut self.history);
            for (x, u) in self.x.iter_mut().zip(self.history.update.as_chunks::<3>().0) {
                *x = add(*x, *u);
            }
            last = self.slope(s);
        }
        // a network gives no guarantees: keep its answer only if it is one
        if last <= first * 1.0001 + 1e-9 {
            return last;
        }
        self.x.copy_from_slice(&self.goal);
        self.history = History::new(self.x.len());
        first
    }

    fn finish(&mut self, dt: f32) {
        let (k, skin) = (self.levels, self.skin());
        let mut fine = true;
        for g in 0..self.root.len() {
            let mut reach = 0.0;
            for i in g * k..g * k + k {
                // strands hardly stretch, whatever happens
                reach += self.length[i] * 1.12;
                let d = sub(self.x[i], self.root[g]);
                let l = len(d);
                if l > reach {
                    self.x[i] = add(self.root[g], mul(d, reach / l));
                }
                let (h, n) = skin.above(self.x[i]);
                if h < self.lift[i] * 0.5 {
                    self.x[i] = add(self.x[i], mul(n, self.lift[i] * 0.5 - h));
                }
                self.v[i] = mul(sub(self.x[i], self.start[i]), 1.0 / dt);
                fine &= l.is_finite();
            }
        }
        if !fine {
            self.calm();
        }
    }

    /// Writes how far the strands are from their resting shape: middles and tips, as half floats.
    pub fn draw(&self, out: &mut [u16]) {
        let k = self.levels;
        for (i, (guides, share)) in self.blend.iter().enumerate() {
            let at = |level: usize| {
                let mut o = [0.0; 3];
                for (g, s) in guides.iter().zip(share) {
                    let n = *g as usize * k + level;
                    o = add(o, mul(sub(self.x[n], self.rest[n]), *s));
                }
                o
            };
            let tip = at(k - 1);
            let mid = if k > 1 { at(0) } else { mul(tip, 0.25) };
            let (row, col) = (i / (MOST * 6), i % (MOST * 6));
            for (o, first) in [(mid, 0), (tip, MOST * 6)] {
                let to = &mut out[(row * ROW + first + col) * 4..][..4];
                (0..3).for_each(|c| to[c] = half(o[c]));
                to[3] = 0;
            }
        }
    }

    #[cfg(test)]
    pub fn graph(&self) -> &Graph {
        &self.graph
    }
    /// A time step exactly as the training code does it, without the safety net. Returns the energy.
    #[cfg(test)]
    pub fn raw_step(&mut self, net: &mut Net, turn: Turn, shift: V3, dt: f32, iterations: usize, wind: &dyn Fn(V3, V3) -> V3) -> f32 {
        let s = self.begin(turn, shift, dt, wind);
        let energy = self.solve(net, &s, iterations);
        for i in 0..self.x.len() {
            self.v[i] = mul(sub(self.x[i], self.start[i]), 1.0 / dt);
        }
        energy
    }

    /// How far the furthest strand is from rest, relative to its length.
    pub fn stir(&self) -> f32 {
        self.x.iter().zip(&self.rest).map(|(x, r)| len(sub(*x, *r))).fold(0.0, f32::max) / self.shape.fur
    }
}

/// Axis of each face, and the axes (with direction) of its picture: the same as NRM, TNG and BTG in the shaders.
const FACES: [(usize, (usize, f32), (usize, f32)); 6] = [
    (0, (2, -1.0), (1, 1.0)),
    (0, (2, 1.0), (1, 1.0)),
    (1, (0, 1.0), (2, -1.0)),
    (1, (0, 1.0), (2, 1.0)),
    (2, (0, 1.0), (1, 1.0)),
    (2, (0, -1.0), (1, 1.0)),
];

/// f32 to the bits of an f16; values too small for it become 0.
pub fn half(v: f32) -> u16 {
    let b = v.to_bits();
    let (sign, e, m) = ((b >> 16 & 0x8000) as u16, (b >> 23 & 0xff) as i32 - 112, b & 0x7f_ffff);
    match e {
        ..=0 => sign,
        31.. => sign | 0x7bff,
        _ => sign | ((e as u16) << 10) + ((m + 0x1000) >> 13) as u16,
    }
}
