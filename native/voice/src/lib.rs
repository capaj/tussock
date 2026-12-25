//! Opus for the voice chat: turns speech into small packets and back again. Everything is done by libopus 1.3.1, in its translation to Rust.
//! There is one thread. What goes in and what comes out lies in two buffers whose places never change.

use core::ptr::{addr_of, addr_of_mut, null, null_mut};
use unsafe_libopus::*;

/// Samples in a second, and in the 20 ms that one packet holds.
const RATE: i32 = 48000;
const FRAME: usize = 960;
/// Bytes the longest packet may have.
const LONGEST: usize = 400;

static mut PCM: [f32; FRAME] = [0.0; FRAME];
static mut PACKET: [u8; LONGEST] = [0; LONGEST];

/// Where 20 ms of sound lie, before they are packed and after they are unpacked.
#[unsafe(no_mangle)]
pub extern "C" fn pcm() -> *mut f32 { addr_of_mut!(PCM).cast() }
/// Where a packet lies.
#[unsafe(no_mangle)]
pub extern "C" fn packet() -> *mut u8 { addr_of_mut!(PACKET).cast() }

/// Somebody who talks. `bits` in a second, and how much work goes into them, 0 to 10.
#[unsafe(no_mangle)]
pub extern "C" fn mouth(bits: i32, effort: i32) -> *mut OpusEncoder {
    unsafe {
        let e = opus_encoder_create(RATE, 1, OPUS_APPLICATION_VOIP, null_mut());
        if e.is_null() { return e; }
        opus_encoder_ctl!(e, OPUS_SET_BITRATE_REQUEST, bits);
        opus_encoder_ctl!(e, OPUS_SET_COMPLEXITY_REQUEST, effort);
        opus_encoder_ctl!(e, OPUS_SET_SIGNAL_REQUEST, OPUS_SIGNAL_VOICE);
        e
    }
}
/// Packs what lies in `pcm`. Returns how many bytes that took, below 0 = it did not work.
#[unsafe(no_mangle)]
pub extern "C" fn pack(e: *mut OpusEncoder) -> i32 { unsafe { opus_encode_float(e, addr_of!(PCM).cast(), FRAME as i32, addr_of_mut!(PACKET).cast(), LONGEST as i32) } }
/// Something new is said, which has nothing to do with what came before.
#[unsafe(no_mangle)]
pub extern "C" fn breathe(e: *mut OpusEncoder) { unsafe { opus_encoder_ctl!(e, OPUS_RESET_STATE); } }

/// Somebody who is heard.
#[unsafe(no_mangle)]
pub extern "C" fn ear() -> *mut OpusDecoder { unsafe { opus_decoder_create(RATE, 1, null_mut()) } }
/// Unpacks so many bytes. Without any it makes up what may have been said. Returns how many samples there are, below 0 = that was no packet.
#[unsafe(no_mangle)]
pub extern "C" fn unpack(d: *mut OpusDecoder, bytes: i32) -> i32 {
    let from: *const u8 = if bytes > 0 { addr_of!(PACKET).cast() } else { null() };
    unsafe { opus_decode_float(&mut *d, from, bytes.clamp(0, LONGEST as i32), addr_of_mut!(PCM).cast(), FRAME as i32, 0) }
}
#[unsafe(no_mangle)]
pub extern "C" fn clear(d: *mut OpusDecoder) { unsafe { opus_decoder_ctl!(&mut *d, OPUS_RESET_STATE); } }
#[unsafe(no_mangle)]
pub extern "C" fn close(d: *mut OpusDecoder) { unsafe { opus_decoder_destroy(d) } }
