//! Fur and ropes for Tussock, simulated with a small Neural Deformable Optimizer (NeDO).
//!
//! The page talks to this module through plain memory: it writes a header and one record per box of fur into the
//! input buffer, calls `advance`, and reads pictures of the displaced strands from the output buffer. See
//! src/render/coatwire.ts and coats.ts for the other side. Ropes work the same way, see src/render/cords.ts.

pub mod coat;
pub mod net;
pub mod rope;
mod simd;
#[cfg(test)]
mod tests;

use coat::{Coat, Feel, Shape, TEXELS, Turn, V3};
use net::Net;
use rope::{FREE, Faces, Pull, Rope};

static WEIGHTS: &[u8] = include_bytes!("../weights.bin");
static ROPES: &[u8] = include_bytes!("../ropes.bin");

/// Boxes that can be simulated at the same time.
pub const SLOTS: usize = 128;
/// Floats before the first record: time, wind x and z, strength, solver iterations.
const HEAD: usize = 8;
/// Floats per box: slot, new?, seconds, turn 9, place 3, shift 3, half 3, round, fur, comb 3, feel 5, exposure.
const RECORD: usize = 32;

/// Ropes that can be simulated at the same time.
pub const CORDS: usize = 48;
/// Floats per rope: slot, new?, seconds, length, ends 6, shift 3, place 3, weight, air, rub, bend, exposure, 3 unused;
/// then two faces for each node.
const CORD: usize = 24 + FREE * 8;

fn floats(b: &[u8]) -> Vec<f32> {
    b.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect()
}
pub fn weights() -> Vec<f32> {
    floats(WEIGHTS)
}
pub fn rope_weights() -> Vec<f32> {
    floats(ROPES)
}

pub struct Stage {
    net: Net,
    coats: Vec<Option<Coat>>,
    input: Vec<f32>,
    output: Vec<u16>,
    noise: Vec<u8>,
}

/// The wind of the shaders (windAt in glsl.ts), with ripples small enough to run through a coat.
struct Air<'a> {
    noise: &'a [u8],
    time: f32,
    dir: [f32; 2],
    strength: f32,
}
impl Air<'_> {
    fn smooth(&self, x: f32, y: f32) -> f32 {
        let ease = |f: f32| f * f * (3.0 - 2.0 * f);
        let (i, j) = (x.floor(), y.floor());
        let (u, v) = (ease(x - i), ease(y - j));
        let cell = |di: i32, dj: i32| self.noise[((j as i32 + dj & 255) << 8 | (i as i32 + di & 255)) as usize] as f32 / 255.0;
        let row = |dj: i32| cell(0, dj) * (1.0 - u) + cell(1, dj) * u;
        row(0) * (1.0 - v) + row(1) * v
    }
    /// Metres per second at a point of the world, next to a surface that faces `normal`.
    fn at(&self, p: V3, normal: V3, exposure: f32) -> V3 {
        let ([dx, dz], t) = (self.dir, self.time);
        let (qx, qz) = (p[0] * 0.045 - dx * t * 0.22, p[2] * 0.045 - dz * t * 0.22);
        let g = self.smooth(qx, qz) * 0.65 + self.smooth(qx * 2.7 + 9.0, qz * 2.7 + 9.0) * 0.35;
        let g = ((g - 0.18) / 0.77).clamp(0.0, 1.0);
        let gust = 0.18 + 0.95 * g * g * (3.0 - 2.0 * g);
        let (x, z) = (p[0] * 2.1 + p[1] * 0.9 - dx * t * 4.4, p[2] * 2.1 - p[1] * 1.3 - dz * t * 4.4);
        let (ripple, lift) = (self.smooth(x, z), self.smooth(x * 1.3 + 40.0, z * 1.3 + 17.0) - 0.5);
        // calm behind the animal, full force on the side the wind comes from
        let shelter = 1.0 - 0.7 * (normal[0] * dx + normal[2] * dz).max(0.0);
        let s = 7.0 * self.strength * exposure * gust * (0.2 + 1.6 * ripple) * shelter;
        [dx * s, lift * s, dz * s]
    }
}

impl Stage {
    pub fn new() -> Stage {
        Stage {
            net: Net::new(&weights()).expect("weights.bin fits the network"),
            coats: (0..SLOTS).map(|_| None).collect(),
            input: vec![0.0; HEAD + RECORD * SLOTS],
            output: vec![0; SLOTS * TEXELS * 4],
            noise: vec![128; 65536],
        }
    }
    /// Simulates the boxes in the input buffer; box n of them ends up in the n-th picture of the output.
    pub fn advance(&mut self, boxes: usize) -> u32 {
        let Stage { net, coats, input, output, noise } = self;
        let air = Air { noise, time: input[0], dir: [input[1], input[2]], strength: input[3] };
        let iterations = (input[4] as usize).clamp(1, 32);
        let mut nodes = 0;
        for (r, out) in input[HEAD..].chunks_exact(RECORD).zip(output.chunks_exact_mut(TEXELS * 4)).take(boxes) {
            let v = |i: usize| [r[i], r[i + 1], r[i + 2]];
            let turn = Turn([v(3), v(6), v(9)]);
            let Some(slot) = coats.get_mut(r[0] as usize) else { continue };
            if r[1] != 0.0 || slot.is_none() {
                let shape = Shape { half: v(18), round: r[21], fur: r[22], comb: v(23) };
                *slot = Some(Coat::new(shape, Feel { stiff: r[26], mid: r[27], rub: r[28], air: r[29], cling: r[30] }, turn));
            }
            let coat = slot.as_mut().unwrap();
            if r[1] == 0.0 {
                let (place, exposure) = (v(12), r[31]);
                coat.advance(net, turn, v(15), r[2], iterations, &|p, n| air.at([place[0] + p[0], place[1] + p[1], place[2] + p[2]], n, exposure));
            }
            coat.draw(out);
            nodes += coat.nodes() as u32;
        }
        nodes
    }
}
#[cfg(test)]
impl Stage {
    fn input_mut(&mut self) -> &mut [f32] {
        &mut self.input
    }
    fn output(&self) -> &[u16] {
        &self.output
    }
}
impl Default for Stage {
    fn default() -> Self {
        Stage::new()
    }
}

/// All ropes in sight. They are few, so the page simulates them between two pictures instead of in a worker.
pub struct Cords {
    net: Net,
    ropes: Vec<Option<Rope>>,
    input: Vec<f32>,
    output: Vec<f32>,
    noise: Vec<u8>,
}
impl Cords {
    pub fn new() -> Cords {
        Cords {
            net: Net::new(&rope_weights()).expect("ropes.bin fits the network"),
            ropes: (0..CORDS).map(|_| None).collect(),
            input: vec![0.0; HEAD + CORD * CORDS],
            output: vec![0.0; CORDS * FREE * 3],
            noise: vec![128; 65536],
        }
    }
    /// Simulates the ropes in the input buffer; the nodes of the n-th of them end up in the n-th row of the output.
    pub fn advance(&mut self, ropes: usize) {
        let Cords { net, ropes: slots, input, output, noise } = self;
        let air = Air { noise, time: input[0], dir: [input[1], input[2]], strength: input[3] };
        let iterations = (input[4] as usize).clamp(1, 32);
        for (r, out) in input[HEAD..].chunks_exact(CORD).zip(output.chunks_exact_mut(FREE * 3)).take(ropes) {
            let v = |i: usize| [r[i], r[i + 1], r[i + 2]];
            let Some(slot) = slots.get_mut(r[0] as usize) else { continue };
            let pull = Pull { ends: [v(4), v(7)], length: r[3], weight: r[16], air: r[17], rub: r[18], bend: r[19] };
            if r[1] != 0.0 || slot.is_none() {
                *slot = Some(Rope::new(pull.ends, pull.length));
            }
            let rope = slot.as_mut().unwrap();
            if r[2] > 0.0 {
                let mut faces: Faces = [[[0.0; 4]; 2]; FREE];
                faces.as_flattened_mut().as_flattened_mut().copy_from_slice(&r[24..]);
                let (shift, place, exposure) = (if r[1] != 0.0 { [0.0; 3] } else { v(10) }, v(13), r[20]);
                rope.advance(net, &pull, shift, r[2], iterations, &faces, &|_, p| air.at([place[0] + p[0], place[1] + p[1], place[2] + p[2]], [0.0; 3], exposure));
            }
            out.copy_from_slice(rope.x.as_flattened());
        }
    }
}
impl Default for Cords {
    fn default() -> Self {
        Cords::new()
    }
}

// ------------------------------------------------------------------ the page's side

#[unsafe(no_mangle)]
pub extern "C" fn create() -> *mut Stage {
    Box::into_raw(Box::new(Stage::new()))
}
/// # Safety
/// `s` comes from `create`. The same goes for the functions below.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn input(s: *mut Stage) -> *mut f32 {
    unsafe { &mut *s }.input.as_mut_ptr()
}
/// # Safety
/// See `input`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn output(s: *mut Stage) -> *const u16 {
    unsafe { &*s }.output.as_ptr()
}
/// # Safety
/// See `input`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn noise(s: *mut Stage) -> *mut u8 {
    unsafe { &mut *s }.noise.as_mut_ptr()
}
/// # Safety
/// See `input`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn advance(s: *mut Stage, boxes: u32) -> u32 {
    unsafe { &mut *s }.advance((boxes as usize).min(SLOTS))
}

#[unsafe(no_mangle)]
pub extern "C" fn cords() -> *mut Cords {
    Box::into_raw(Box::new(Cords::new()))
}
/// # Safety
/// `s` comes from `cords`. The same goes for the functions below.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn cord_input(s: *mut Cords) -> *mut f32 {
    unsafe { &mut *s }.input.as_mut_ptr()
}
/// # Safety
/// See `cord_input`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn cord_output(s: *mut Cords) -> *const f32 {
    unsafe { &*s }.output.as_ptr()
}
/// # Safety
/// See `cord_input`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn cord_noise(s: *mut Cords) -> *mut u8 {
    unsafe { &mut *s }.noise.as_mut_ptr()
}
/// # Safety
/// See `cord_input`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn cord_advance(s: *mut Cords, ropes: u32) {
    unsafe { &mut *s }.advance((ropes as usize).min(CORDS));
}
