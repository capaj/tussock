//! A rope between two ends that go where they like: a chain of 23 nodes that hangs, swings, drags over the ground
//! and is never quite taut. Every time step of implicit Euler is the minimum of an energy, and the network that
//! moves the fur, with weights of its own, walks towards that minimum.
//! The equations are written down in ../train/ropes.py.

use crate::net::{Graph, History, Net};

type V3 = [f32; 3];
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
fn mix(a: V3, b: V3, k: f32) -> V3 {
    add(mul(a, 1.0 - k), mul(b, k))
}

pub const LINKS: usize = 24;
/// Nodes between the two ends.
pub const FREE: usize = LINKS - 1;
/// The longest time step the network knows, and the shortest.
const LONG: f32 = 1.0 / 28.0;
const SHORT: f32 = 1.0 / 140.0;
/// How firmly links keep their length and blocks keep the rope out, relative to the mass of a node.
const TAUT: f32 = 16.0;
const SOLID: f32 = 16.0;

/// A plane that a node must stay in front of: outward normal, and distance from the origin.
pub type Face = [f32; 4];
pub type Faces = [[Face; 2]; FREE];

/// Everything that works on a rope for a moment.
#[derive(Clone, Copy, Debug)]
pub struct Pull {
    /// Where the ends are at the end of the step.
    pub ends: [V3; 2],
    pub length: f32,
    /// Metres per second squared.
    pub weight: f32,
    /// Friction against the air and against the ground, per second.
    pub air: f32,
    pub rub: f32,
    pub bend: f32,
}

pub struct Rope {
    pub x: [V3; FREE],
    v: [V3; FREE],
    ends: [V3; 2],
    grad: Vec<f32>,
    graph: Graph,
    history: History,
}

/// Everything that stays fixed while one time step is solved.
struct Step<'a> {
    y: [V3; FREE],
    a: [f32; FREE],
    ends: [V3; 2],
    link: f32,
    bend: f32,
    faces: &'a Faces,
}

/// A rope of this length that sags between two points.
pub fn hang([a, b]: [V3; 2], length: f32) -> [V3; FREE] {
    let d = len(sub(b, a));
    let sag = 0.43 * (length * length - d * d).max(0.0).sqrt();
    std::array::from_fn(|i| {
        let t = (i + 1) as f32 / LINKS as f32;
        let mut p = mix(a, b, t);
        p[1] -= sag * 4.0 * t * (1.0 - t);
        p
    })
}

impl Rope {
    pub fn new(ends: [V3; 2], length: f32) -> Rope {
        let mut graph = Graph { start: vec![0], near: vec![] };
        for i in 0..FREE {
            graph.near.extend((i.saturating_sub(1)..(i + 2).min(FREE)).map(|n| n as u16));
            graph.start.push(graph.near.len() as u32);
        }
        Rope { x: hang(ends, length), v: [[0.0; 3]; FREE], ends, grad: vec![0.0; FREE * 3], graph, history: History::new(FREE) }
    }

    /// Lets the rope live for `dt` seconds. `shift` is how far the origin has moved since the last time.
    pub fn advance(&mut self, net: &mut Net, p: &Pull, shift: V3, dt: f32, iterations: usize, faces: &Faces, wind: &dyn Fn(usize, V3) -> V3) {
        for x in self.x.iter_mut().chain(&mut self.ends) {
            *x = sub(*x, shift);
        }
        // whoever is carried off by magic takes the rope along
        if (0..2).any(|i| len(sub(p.ends[i], self.ends[i])) > 4.0) {
            *self = Rope::new(p.ends, p.length);
            return;
        }
        let (from, parts) = (self.ends, (dt / LONG).ceil().clamp(1.0, 4.0));
        for part in 1..=parts as usize {
            let k = part as f32 / parts;
            let now = Pull { ends: [mix(from[0], p.ends[0], k), mix(from[1], p.ends[1], k)], ..*p };
            self.step(net, &now, (dt / parts).clamp(SHORT, LONG), iterations, faces, wind);
        }
    }

    /// Returns the energy that is left.
    pub fn step(&mut self, net: &mut Net, p: &Pull, dt: f32, iterations: usize, faces: &Faces, wind: &dyn Fn(usize, V3) -> V3) -> f32 {
        let (x0, mut a) = (self.x, [0.0; FREE]);
        let y = std::array::from_fn(|i| {
            let (x, air) = (x0[i], p.air * dt);
            let touch = faces[i].iter().any(|f| dot([f[0], f[1], f[2]], x) - f[3] < 0.01);
            let rub = if touch { p.rub * dt } else { 0.0 };
            a[i] = 1.0 + air + rub;
            let mut y = add(x, mul(self.v[i], dt));
            y[1] -= p.weight * dt * dt;
            let y = add(add(y, mul(add(x, mul(wind(i, x), dt)), air)), mul(x, rub));
            mul(y, 1.0 / a[i])
        });
        let s = Step { y, a, ends: p.ends, link: p.length / LINKS as f32, bend: p.bend, faces };
        self.x = y;
        self.ends = p.ends;
        let energy = self.solve(net, &s, iterations);
        for i in 0..FREE {
            self.v[i] = mul(sub(self.x[i], x0[i]), 1.0 / dt);
        }
        if !self.x.iter().chain(&self.v).flatten().all(|v| v.abs() < 1e4) {
            *self = Rope::new(p.ends, p.length);
        }
        energy
    }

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
        // a network gives no guarantees: where it fails, plain descent does, which is slow but certain
        if last <= first * 1.0001 + 1e-9 {
            return last;
        }
        self.x = s.y;
        self.history = History::new(FREE);
        self.descend(s, 60)
    }

    /// Accelerated gradient descent with restarts.
    fn descend(&mut self, s: &Step, rounds: usize) -> f32 {
        let top = s.a.iter().fold(0.0f32, |a, b| a.max(*b)) + 4.0 * TAUT + 16.0 * s.bend + 2.0 * SOLID;
        let (mut x, mut t) = (self.x, 1.0f32);
        for _ in 0..rounds {
            self.slope(s);
            let g = self.grad.as_chunks::<3>().0;
            let new: [V3; FREE] = std::array::from_fn(|i| sub(self.x[i], mul(g[i], 1.0 / top)));
            let back = (0..FREE).map(|i| dot(g[i], sub(new[i], x[i]))).sum::<f32>() > 0.0;
            let t1 = 0.5 * (1.0 + (1.0 + 4.0 * t * t).sqrt());
            let k = if back { 0.0 } else { (t - 1.0) / t1 };
            self.x = std::array::from_fn(|i| add(new[i], mul(sub(new[i], x[i]), k)));
            (x, t) = (new, t1);
        }
        self.x = x;
        self.slope(s)
    }

    /// Energy and gradient of the state.
    fn slope(&mut self, s: &Step) -> f32 {
        let at = |i: usize| if i == 0 { s.ends[0] } else if i == LINKS { s.ends[1] } else { self.x[i - 1] };
        let (mut g, mut e) = ([[0.0f32; 3]; LINKS + 1], 0.0);
        for i in 0..FREE {
            let d = sub(self.x[i], s.y[i]);
            e += s.a[i] * dot(d, d);
            g[i + 1] = mul(d, s.a[i]);
        }
        for k in 1..=LINKS {
            let d = sub(at(k), at(k - 1));
            let l = len(d).max(1e-9);
            e += TAUT * (l - s.link) * (l - s.link);
            let f = mul(d, TAUT * (l - s.link) / l);
            g[k] = add(g[k], f);
            g[k - 1] = sub(g[k - 1], f);
        }
        for k in 1..LINKS {
            let c = add(sub(at(k - 1), mul(at(k), 2.0)), at(k + 1));
            e += s.bend * dot(c, c);
            let c = mul(c, s.bend);
            g[k] = sub(g[k], mul(c, 2.0));
            g[k - 1] = add(g[k - 1], c);
            g[k + 1] = add(g[k + 1], c);
        }
        for i in 0..FREE {
            for f in &s.faces[i] {
                let n = [f[0], f[1], f[2]];
                let deep = f[3] - dot(n, self.x[i]);
                if deep > 0.0 {
                    e += SOLID * deep * deep;
                    g[i + 1] = sub(g[i + 1], mul(n, SOLID * deep));
                }
            }
        }
        self.grad.copy_from_slice(g[1..LINKS].as_flattened());
        e * 0.5
    }

    /// Fastest node, in metres per second.
    pub fn stir(&self) -> f32 {
        self.v.iter().fold(0.0, |m, v| m.max(len(*v)))
    }
}
