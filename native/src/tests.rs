use crate::coat::*;
use crate::net::*;
use crate::rope::{self, FREE, Faces, Pull, Rope};
use crate::{Cords, Stage, rope_weights, weights};

struct Numbers(std::vec::IntoIter<f32>);
impl Numbers {
    fn read(name: &str) -> Numbers {
        let b = std::fs::read(format!("{}/tests/{name}.bin", env!("CARGO_MANIFEST_DIR"))).unwrap();
        Numbers(b.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect::<Vec<_>>().into_iter())
    }
    fn take(&mut self, n: usize) -> Vec<f32> {
        let v: Vec<f32> = self.0.by_ref().take(n).collect();
        assert_eq!(v.len(), n);
        v
    }
}
fn worst(a: &[f32], b: &[f32]) -> f32 {
    assert_eq!(a.len(), b.len());
    a.iter().zip(b).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max)
}
const BODY: Shape = Shape { half: [0.42, 0.42, 0.84], round: 0.16, fur: 0.27, comb: [0.0, -1.0, -0.12] };
const LOOSE: Feel = Feel { stiff: 1.7, mid: 1.6, rub: 1.2, air: 1.5, cling: 2.0 };
const UPRIGHT: Turn = Turn([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]);
fn yaw(a: f32) -> Turn {
    Turn([[a.cos(), 0.0, a.sin()], [0.0, 1.0, 0.0], [-a.sin(), 0.0, a.cos()]])
}
const STILL: &dyn Fn(V3, V3) -> V3 = &|_, _| [0.0; 3];

/// The network and the physics give the same numbers as the PyTorch code they were trained with.
#[test]
fn same_as_pytorch() {
    let (mut n, mut net) = (Numbers::read("numbers"), Net::new(&weights()).unwrap());
    let coat = Coat::new(BODY, LOOSE, UPRIGHT);
    let nodes = coat.nodes();
    assert_eq!(nodes, 160);
    let gradient = n.take(nodes * 3);
    let mut h = History { gradient: n.take(nodes * 3), update: n.take(nodes * 3), log_scale: n.take(3).try_into().unwrap() };
    net.propose(&gradient, coat.graph(), &mut h);
    let (update, scale) = (n.take(nodes * 3), n.take(3));
    let size = update.iter().fold(0.0f32, |a, b| a.max(b.abs()));
    assert!(worst(&h.update, &update) < size * 1e-4, "update off by {} of {size}", worst(&h.update, &update));
    assert!(worst(&h.log_scale, &scale) < 1e-4);

    // a coat that is torn out of its rest to 3.5 m/s within one step, dragged along, and thrown down in the sixth step
    let mut coat = Coat::new(BODY, LOOSE, yaw(0.4));
    let (mut off, mut miss) = (0.0f32, [0.0f32; 2]);
    for step in 0..12 {
        let m = n.take(9);
        let turn = Turn([[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]]);
        let (shift, wind) = (n.take(3), n.take(nodes / 2 * 3));
        let guide = std::cell::Cell::new(0);
        let blow = |_: V3, _: V3| {
            let g = guide.replace(guide.get() + 1) * 3;
            [wind[g], wind[g + 1], wind[g + 2]]
        };
        let energy = coat.raw_step(&mut net, turn, [shift[0], shift[1], shift[2]], 1.0 / 60.0, 6, &blow);
        let (e, x, best) = (n.take(1)[0], n.take(nodes * 3), n.take(nodes * 3));
        // rounding errors grow from step to step; PyTorch in single and in double precision drifts apart as fast
        let (d, early) = (worst(coat.x.as_flattened(), &x), step < 5);
        assert!((energy - e).abs() < e * if early { 1e-3 } else { 1e-2 }, "energy {energy} instead of {e} in step {step}");
        assert!(d < if early { 5e-5 } else { 1e-2 }, "a strand is {d} m away from where PyTorch puts it in step {step}");
        off = off.max(d);
        let calm = usize::from(step >= 3 && step != 5);
        miss[calm] = miss[calm].max(worst(coat.x.as_flattened(), &best));
    }
    println!("furthest from PyTorch {off} m, from the exact minimum {} m when jerked and {} m otherwise", miss[0], miss[1]);
    // six iterations cannot follow a jerk all the way, but have to catch up right after it
    assert!(miss[0] < 0.27 * 0.2, "a strand is {} m away from the exact minimum", miss[0]);
    assert!(miss[1] < 0.27 * 0.08, "a strand is still {} m away from the exact minimum", miss[1]);
}

/// A coat at rest stays at rest, one that is pushed swings and calms down again.
#[test]
fn swings_and_settles() {
    let mut net = Net::new(&weights()).unwrap();
    let mut c = Coat::new(BODY, LOOSE, UPRIGHT);
    for _ in 0..240 {
        c.advance(&mut net, UPRIGHT, [0.0; 3], 1.0 / 60.0, 5, STILL);
    }
    assert!(c.stir() < 1e-3, "restless: {}", c.stir());
    // three metres per second, then a dead stop
    for _ in 0..30 {
        c.advance(&mut net, UPRIGHT, [0.0, 0.0, 0.05], 1.0 / 60.0, 5, STILL);
    }
    let mut peak = 0.0f32;
    for _ in 0..30 {
        c.advance(&mut net, UPRIGHT, [0.0; 3], 1.0 / 60.0, 5, STILL);
        peak = peak.max(c.stir());
    }
    assert!((0.15..1.6).contains(&peak), "swings by {peak} of its length");
    for _ in 0..300 {
        c.advance(&mut net, UPRIGHT, [0.0; 3], 1.0 / 60.0, 5, STILL);
    }
    assert!(c.stir() < 0.01, "still swings by {}", c.stir());
}

/// Nothing breaks when creatures are teleported, spun and thrown, at any frame rate.
#[test]
fn survives_abuse() {
    let mut net = Net::new(&weights()).unwrap();
    let mut seed = 7u32;
    let mut r = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as f32 / u32::MAX as f32 * 2.0 - 1.0
    };
    for shape in [BODY, Shape { half: [0.045, 0.10, 0.045], round: 0.02, fur: 0.15, comb: [0.0, -0.8, 0.0] }, Shape { half: [0.034, 0.165, 0.004], round: 0.0018, fur: 0.05, comb: [0.0; 3] }] {
        let mut c = Coat::new(shape, LOOSE, UPRIGHT);
        for i in 0..700 {
            let (kick, blow) = (if i % 40 < 3 { 0.9 } else { 0.05 }, r() * 30.0);
            c.advance(&mut net, yaw(r() * 3.0), [r() * kick, r() * kick, r() * kick], (r() + 1.0) * 0.06, 5, &|_, n| [blow * n[1], blow, -blow]);
            assert!(c.stir().is_finite() && c.stir() < 3.2, "{} at {i}", c.stir());
        }
    }
}

/// The interface used by the page: buffers in, pictures out.
#[test]
fn draws_pictures() {
    let mut s = Stage::new();
    let mut one = |new: f32, z: f32| {
        s.input_mut()[..8].copy_from_slice(&[1.0, 0.8, 0.6, 1.0, 5.0, 0.0, 0.0, 0.0]);
        let rec = [3.0, new, 1.0 / 60.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 10.0, 60.0, 10.0, 0.0, 0.0, z, 0.38, 0.33, 0.54, 0.19, 0.15, 0.0, -0.12, 0.0, 3.0, 1.5, 2.0, 1.0, 3.0, 1.0];
        s.input_mut()[8..40].copy_from_slice(&rec);
        let nodes = s.advance(1);
        (nodes, s.output()[..TEXELS * 4].to_vec())
    };
    let (nodes, first) = one(1.0, 0.0);
    assert_eq!(nodes, 54);
    assert!(first.iter().all(|&v| v & 0x7fff == 0));
    for _ in 0..10 {
        one(0.0, 0.05);
    }
    let moved = one(0.0, 0.0).1;
    assert!(moved.iter().any(|&v| v & 0x7fff > half(0.004)));
    // neighbouring faces agree along their common edge: +x at its left border is +z at its right one
    for row in 0..MOST {
        let (a, b) = ((row * ROW + MOST * 6) * 4, (row * ROW + MOST * 6 + 4 * MOST + MOST - 1) * 4);
        assert_eq!(moved[a..a + 3], moved[b..b + 3]);
    }
}

#[test]
fn half_floats() {
    for (v, h) in [(0.0, 0), (1.0, 0x3c00), (-2.0, 0xc000), (0.1, 0x2e66), (65504.0, 0x7bff), (1e-9, 0), (1e9, 0x7bff)] {
        assert_eq!(half(v), h, "{v}");
    }
}

// ------------------------------------------------------------------ ropes

const NOTHING: Faces = [[[0.0, 0.0, 0.0, -1.0]; 2]; FREE];
fn floor(y: f32) -> Faces {
    [[[0.0, 1.0, 0.0, y], [0.0, 0.0, 0.0, -1.0]]; FREE]
}
fn between(a: V3, b: V3, length: f32) -> Pull {
    Pull { ends: [a, b], length, weight: 9.81, air: 1.2, rub: 9.0, bend: 0.4 }
}
fn long(r: &Rope, p: &Pull) -> f32 {
    let mut at = p.ends[0];
    r.x.iter().chain([&p.ends[1]]).map(|x| {
        let l = (0..3).map(|c| (x[c] - at[c]).powi(2)).sum::<f32>().sqrt();
        at = *x;
        l
    }).sum()
}

/// A rope that is swung over a floor and against a wall, step by step as in PyTorch.
#[test]
fn ropes_same_as_pytorch() {
    let (mut n, mut net) = (Numbers::read("ropes"), Net::new(&rope_weights()).unwrap());
    let ends = |v: Vec<f32>| [[v[0], v[1], v[2]], [v[3], v[4], v[5]]];
    let faces = |v: Vec<f32>| -> Faces { std::array::from_fn(|_| [[v[0], v[1], v[2], v[3]], [v[4], v[5], v[6], v[7]]]) };
    let (first, faces) = (ends(n.take(6)), faces(n.take(8)));
    let mut r = Rope::new(first, 4.2);
    assert!(worst(r.x.as_flattened(), &n.take(FREE * 3)) < 1e-5);
    let (mut off, mut miss) = (0.0f32, 0.0f32);
    // the first step throws the rope out of the ground
    for step in 0..24 {
        let (ends, wind) = (ends(n.take(6)), n.take(FREE * 3));
        let p = Pull { ends, length: 4.2, weight: 9.81, air: 1.2, rub: 9.0, bend: 0.4 };
        let energy = r.step(&mut net, &p, 1.0 / 60.0, 12, &faces, &|i, _| [wind[i * 3], wind[i * 3 + 1], wind[i * 3 + 2]]);
        let (e, x, best) = (n.take(1)[0], n.take(FREE * 3), n.take(FREE * 3));
        let d = worst(r.x.as_flattened(), &x);
        assert!((energy - e).abs() < e * 2e-2 + 1e-6, "energy {energy} instead of {e} in step {step}");
        // a rope in the air is chaotic: rounding errors triple with every step until they are as large as the solver's own
        assert!(d < if step < 2 { 5e-5 } else { 2e-2 }, "a node is {d} m away from where PyTorch puts it in step {step}");
        off = off.max(d);
        if step > 0 {
            miss = miss.max(worst(r.x.as_flattened(), &best));
        }
    }
    println!("furthest from PyTorch {off} m, from the exact minimum {miss} m");
    assert!(miss < 0.02, "a node is {miss} m away from the exact minimum");
}

/// Left alone, a rope hangs in a curve, keeps its length and comes to rest.
#[test]
fn rope_hangs() {
    let mut net = Net::new(&rope_weights()).unwrap();
    for (span, length) in [(1.0, 3.0), (3.0, 4.0), (6.0, 6.5), (9.0, 9.7)] {
        let p = between([0.0; 3], [span, 0.4, 0.0], length);
        let mut r = Rope::new(p.ends, length);
        for _ in 0..600 {
            r.advance(&mut net, &p, [0.0; 3], 1.0 / 60.0, 12, &NOTHING, &|_, _| [0.0; 3]);
        }
        assert!(r.stir() < 0.06, "{span}: still moves with {} m/s", r.stir());
        assert!((long(&r, &p) / length - 1.0).abs() < 0.03, "{span}: {} m instead of {length} m", long(&r, &p));
        let low = r.x.iter().map(|x| x[1]).fold(9.0, f32::min);
        let sag = rope::hang(p.ends, length).iter().map(|x| x[1]).fold(9.0, f32::min);
        assert!((low - sag).abs() < 0.25, "{span}: lowest at {low}, a parabola at {sag}");
        // what is shaken comes to rest again
        for i in 0..30 {
            let p = between([0.0, (i as f32 * 0.7).sin() * 0.3, 0.0], p.ends[1], length);
            r.advance(&mut net, &p, [0.0; 3], 1.0 / 60.0, 12, &NOTHING, &|_, _| [0.0; 3]);
        }
        assert!(r.stir() > 0.3);
    }
}

/// A slack rope lies on the ground, and one that is dragged over it stays above.
#[test]
fn rope_lies_down() {
    let mut net = Net::new(&rope_weights()).unwrap();
    let faces = floor(-0.8);
    let mut p = between([0.0; 3], [3.0, 0.0, 0.0], 5.5);
    let mut r = Rope::new(p.ends, p.length);
    let deep = |r: &Rope| r.x.iter().map(|x| -0.8 - x[1]).fold(-9.0, f32::max);
    for _ in 0..240 {
        r.advance(&mut net, &p, [0.0; 3], 1.0 / 60.0, 12, &faces, &|_, _| [0.0; 3]);
    }
    assert!(deep(&r) < 0.02, "{} m under the ground", deep(&r));
    assert!(r.x.iter().filter(|x| x[1] < -0.76).count() > 8, "does not lie: {:?}", r.x.map(|x| x[1]));
    for _ in 0..120 {
        p.ends = p.ends.map(|e| [e[0] + 0.07, e[1], e[2]]);
        r.advance(&mut net, &p, [0.0; 3], 1.0 / 60.0, 12, &faces, &|_, _| [0.0; 3]);
        assert!(deep(&r) < 0.03, "{} m under the ground", deep(&r));
    }
    // a rope cut to a shorter length is pulled off the ground without a jump
    for _ in 0..120 {
        p.length = (p.length - 0.02).max(3.2);
        r.advance(&mut net, &p, [0.0; 3], 1.0 / 60.0, 12, &faces, &|_, _| [0.0; 3]);
        assert!(r.stir() < 6.0);
    }
}

/// The origin follows the player: moving it changes nothing else.
#[test]
fn rope_does_not_care_where_it_is() {
    let mut net = Net::new(&rope_weights()).unwrap();
    let (mut a, mut b) = (Rope::new([[0.0; 3], [3.0, 0.0, 0.0]], 4.0), Rope::new([[0.0; 3], [3.0, 0.0, 0.0]], 4.0));
    let mut origin = 0.0;
    for i in 0..60 {
        let end = [3.0 + i as f32 * 0.02, 0.0, 0.0];
        a.advance(&mut net, &between([0.0; 3], end, 4.5), [0.0; 3], 1.0 / 60.0, 12, &NOTHING, &|_, _| [0.0; 3]);
        let shift = if i % 7 == 0 { 0.5 } else { 0.0 };
        origin += shift;
        b.advance(&mut net, &between([-origin, 0.0, 0.0], [end[0] - origin, 0.0, 0.0], 4.5), [shift, 0.0, 0.0], 1.0 / 60.0, 12, &NOTHING, &|_, _| [0.0; 3]);
    }
    let back = b.x.map(|x| [x[0] + origin, x[1], x[2]]);
    assert!(worst(a.x.as_flattened(), back.as_flattened()) < 5e-3);
}

/// Ends that jump about, any frame rate, storms, walls that appear out of nowhere.
#[test]
fn rope_survives_abuse() {
    let mut net = Net::new(&rope_weights()).unwrap();
    let mut seed = 5u32;
    let mut r = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as f32 / u32::MAX as f32 * 2.0 - 1.0
    };
    let mut p = between([0.0; 3], [2.0, 0.0, 0.0], 3.0);
    let mut c = Rope::new(p.ends, p.length);
    for i in 0..4000 {
        let kick = if i % 50 < 2 { 3.0 } else { 0.15 };
        p.ends = p.ends.map(|e| [e[0] * 0.97 + r() * kick, e[1] * 0.97 + r() * kick, e[2] * 0.97 + r() * kick]);
        p.length = 0.6 + (r() + 1.0) * 5.0;
        let (faces, blow) = (if i % 90 < 45 { floor(r()) } else { NOTHING }, r() * 30.0);
        c.advance(&mut net, &p, [0.0; 3], (r() + 1.0) * 0.08, 12, &faces, &|_, _| [blow, 0.0, -blow]);
        let far = c.x.iter().flatten().fold(0.0f32, |m, v| m.max(v.abs()));
        assert!(far < 40.0, "{far} at {i}");
    }
}

/// The interface used by the page.
#[test]
fn cords_through_memory() {
    let mut s = Cords::new();
    let size = 24 + FREE * 8;
    for (n, slot) in [(0usize, 5.0), (1, 9.0)] {
        let r = &mut s.input[8 + n * size..][..size];
        r[..21].copy_from_slice(&[slot, 1.0, 0.0, 4.0, 0.0, 0.0, 0.0, 3.0, n as f32, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 9.81, 1.2, 9.0, 0.4, 1.0]);
        r[24..].fill(0.0);
        r[24..].iter_mut().skip(3).step_by(4).for_each(|d| *d = -1.0);
    }
    s.input[4] = 12.0;
    s.advance(2);
    assert_eq!(s.output[..3], rope::hang([[0.0; 3], [3.0, 0.0, 0.0]], 4.0)[0]);
    let before = s.output.clone();
    for n in 0..2 {
        s.input[8 + n * size + 1] = 0.0;
        s.input[8 + n * size + 2] = 1.0 / 60.0;
        s.input[8 + n * size + 4] = 0.2;
    }
    s.advance(2);
    assert!(worst(&s.output[..6], &before[..6]) > 1e-3);
    assert!(s.output.iter().all(|v| v.is_finite()));
}

/// `cargo test --release speed -- --nocapture --ignored`
#[test]
#[ignore]
fn speed() {
    let mut net = Net::new(&weights()).unwrap();
    let mut c = Coat::new(BODY, LOOSE, UPRIGHT);
    let t = std::time::Instant::now();
    let steps = 4000;
    for i in 0..steps {
        c.advance(&mut net, yaw((i as f32 * 0.05).sin()), [0.0, 0.0, 0.03], 1.0 / 60.0, 5, STILL);
    }
    let s = t.elapsed().as_secs_f64();
    let mut h = History::new(c.nodes());
    let (g, t) = (vec![0.01; c.nodes() * 3], std::time::Instant::now());
    for _ in 0..4000 {
        net.propose(&g, c.graph(), &mut h);
    }
    println!("network alone: {:.3} us per node", t.elapsed().as_secs_f64() / 4000.0 / c.nodes() as f64 * 1e6);
    let (mut net, p) = (Net::new(&rope_weights()).unwrap(), between([0.0; 3], [3.0, 0.0, 0.0], 4.0));
    let (mut r, t) = (Rope::new(p.ends, p.length), std::time::Instant::now());
    for i in 0..4000 {
        r.advance(&mut net, &between([0.0, (i as f32 * 0.1).sin() * 0.2, 0.0], p.ends[1], 4.0), [0.0; 3], 1.0 / 60.0, 12, &NOTHING, &|_, _| [0.0; 3]);
    }
    println!("{:.1} us per step of a rope", t.elapsed().as_secs_f64() / 4000.0 * 1e6);
    println!("{:.1} us per step of {} nodes, {:.3} us per node and iteration", s / steps as f64 * 1e6, c.nodes(), s / steps as f64 / c.nodes() as f64 / 5.0 * 1e6);
}
