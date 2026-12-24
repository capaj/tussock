//! Four floats at a time: SIMD in the browser, plain arrays (which the compiler vectorizes) everywhere else.

#[cfg(target_arch = "wasm32")]
mod imp {
    use core::arch::wasm32::*;
    #[derive(Clone, Copy)]
    pub struct F4(v128);
    #[inline(always)]
    pub fn splat(v: f32) -> F4 {
        F4(f32x4_splat(v))
    }
    impl F4 {
        #[inline(always)]
        pub fn load(s: &[f32]) -> F4 {
            assert!(s.len() >= 4);
            // SAFETY: four floats are in bounds, and wasm allows loads without alignment.
            F4(unsafe { v128_load(s.as_ptr().cast()) })
        }
        #[inline(always)]
        pub fn store(self, s: &mut [f32]) {
            assert!(s.len() >= 4);
            // SAFETY: as above.
            unsafe { v128_store(s.as_mut_ptr().cast(), self.0) }
        }
        #[inline(always)]
        pub fn add(self, o: F4) -> F4 {
            F4(f32x4_add(self.0, o.0))
        }
        #[inline(always)]
        pub fn sub(self, o: F4) -> F4 {
            F4(f32x4_sub(self.0, o.0))
        }
        #[inline(always)]
        pub fn mul(self, o: F4) -> F4 {
            F4(f32x4_mul(self.0, o.0))
        }
        #[inline(always)]
        pub fn div(self, o: F4) -> F4 {
            F4(f32x4_div(self.0, o.0))
        }
        #[inline(always)]
        pub fn min(self, o: F4) -> F4 {
            F4(f32x4_pmin(self.0, o.0))
        }
        #[inline(always)]
        pub fn max(self, o: F4) -> F4 {
            F4(f32x4_pmax(self.0, o.0))
        }
        #[inline(always)]
        pub fn abs(self) -> F4 {
            F4(f32x4_abs(self.0))
        }
        /// The size of self with the sign of o.
        #[inline(always)]
        pub fn signed(self, o: F4) -> F4 {
            F4(v128_bitselect(o.0, self.0, u32x4_splat(0x8000_0000)))
        }
        /// self = whole + rest: returns 2^whole and the rest.
        #[inline(always)]
        pub fn split(self) -> (F4, F4) {
            let whole = f32x4_floor(f32x4_add(self.0, f32x4_splat(0.5)));
            let bits = i32x4_shl(i32x4_add(i32x4_trunc_sat_f32x4(whole), i32x4_splat(127)), 23);
            (F4(bits), F4(whole))
        }
        #[inline(always)]
        pub fn sum(self) -> f32 {
            f32x4_extract_lane::<0>(self.0) + f32x4_extract_lane::<1>(self.0) + f32x4_extract_lane::<2>(self.0) + f32x4_extract_lane::<3>(self.0)
        }
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod imp {
    #[derive(Clone, Copy)]
    pub struct F4([f32; 4]);
    #[inline(always)]
    pub fn splat(v: f32) -> F4 {
        F4([v; 4])
    }
    impl F4 {
        #[inline(always)]
        fn zip(self, o: F4, f: impl Fn(f32, f32) -> f32) -> F4 {
            F4([f(self.0[0], o.0[0]), f(self.0[1], o.0[1]), f(self.0[2], o.0[2]), f(self.0[3], o.0[3])])
        }
        #[inline(always)]
        pub fn load(s: &[f32]) -> F4 {
            F4([s[0], s[1], s[2], s[3]])
        }
        #[inline(always)]
        pub fn store(self, s: &mut [f32]) {
            s[..4].copy_from_slice(&self.0);
        }
        #[inline(always)]
        pub fn add(self, o: F4) -> F4 {
            self.zip(o, |a, b| a + b)
        }
        #[inline(always)]
        pub fn sub(self, o: F4) -> F4 {
            self.zip(o, |a, b| a - b)
        }
        #[inline(always)]
        pub fn mul(self, o: F4) -> F4 {
            self.zip(o, |a, b| a * b)
        }
        #[inline(always)]
        pub fn div(self, o: F4) -> F4 {
            self.zip(o, |a, b| a / b)
        }
        #[inline(always)]
        pub fn min(self, o: F4) -> F4 {
            self.zip(o, |a, b| if b < a { b } else { a })
        }
        #[inline(always)]
        pub fn max(self, o: F4) -> F4 {
            self.zip(o, |a, b| if a < b { b } else { a })
        }
        #[inline(always)]
        pub fn abs(self) -> F4 {
            F4(self.0.map(f32::abs))
        }
        /// The size of self with the sign of o.
        #[inline(always)]
        pub fn signed(self, o: F4) -> F4 {
            self.zip(o, f32::copysign)
        }
        /// self = whole + rest: returns 2^whole and the rest.
        #[inline(always)]
        pub fn split(self) -> (F4, F4) {
            let whole = self.0.map(|v| (v + 0.5).floor());
            (F4(whole.map(|v| f32::from_bits(((v as i32 + 127) as u32) << 23))), F4(whole))
        }
        #[inline(always)]
        pub fn sum(self) -> f32 {
            self.0[0] + self.0[1] + self.0[2] + self.0[3]
        }
    }
}

pub use imp::{F4, splat};

/// e^x, accurate to about one unit in the last place (Cephes polynomial).
#[inline(always)]
pub fn exp(x: F4) -> F4 {
    let x = x.max(splat(-87.0)).min(splat(88.0));
    let (power, whole) = x.mul(splat(std::f32::consts::LOG2_E)).split();
    let x = x.sub(whole.mul(splat(0.693_359_4))).add(whole.mul(splat(2.121_944_4e-4)));
    let mut y = splat(1.987_569_1e-4);
    for c in [1.398_2e-3, 8.333_452e-3, 4.166_579_6e-2, 1.666_666_5e-1, 0.5] {
        y = y.mul(x).add(splat(c));
    }
    y.mul(x).mul(x).add(x).add(splat(1.0)).mul(power)
}
/// x * sigmoid(x)
#[inline(always)]
pub fn silu(x: F4) -> F4 {
    x.div(splat(1.0).add(exp(splat(0.0).sub(x))))
}
/// Exact GELU; the error function after Abramowitz and Stegun 7.1.26 (error below 1.5e-7).
#[inline(always)]
pub fn gelu(x: F4) -> F4 {
    let z = x.mul(splat(std::f32::consts::FRAC_1_SQRT_2));
    let a = z.abs();
    let t = splat(1.0).div(splat(1.0).add(a.mul(splat(0.327_591_1))));
    let mut p = splat(1.061_405_4);
    for c in [-1.453_152, 1.421_413_7, -0.284_496_74, 0.254_829_6] {
        p = p.mul(t).add(splat(c));
    }
    let erf = splat(1.0).sub(p.mul(t).mul(exp(splat(0.0).sub(a.mul(a))))).signed(z);
    x.mul(splat(0.5)).mul(splat(1.0).add(erf))
}
/// tanh through e^2x; precise enough for bounded features.
#[inline(always)]
pub fn tanh(x: F4) -> F4 {
    let e = exp(x.max(splat(-9.0)).min(splat(9.0)).mul(splat(2.0)));
    e.sub(splat(1.0)).div(e.add(splat(1.0)))
}
