// What goes over the second line of somebody who has voice chat on: nothing but voices, so that they and the reports of the game never wait for each other.
// Nothing in here may need the game.

/**
 * The first byte says what it is.
 * TALK: flags, number of the piece (2 bytes), who says it, which the server fills in, and what is said, packed by Opus.
 * GOT: how many of those have arrived so far (2 bytes). Both sides say so, and whoever sends leaves out what would only pile up on a line that is too slow.
 * HUSH: somebody they do not want to hear, or want to hear again. KNOCK: comes back as it is, which shows that the line is alive.
 */
export const TALK = 1, GOT = 2, HUSH = 3, KNOCK = 4;
/** Flags: it is whispered, and nothing follows for now. */
export const WHISPER = 1, LAST = 2;
/** Bytes before what is said, and how many that may be. */
export const HEAD = 5, LONGEST = 250;
/** How long a piece takes, in ms, and how many samples it has. */
export const PIECE = 20, RATE = 48000, FRAME = 960;
/** How far a voice carries, in blocks: as it is, and whispered. */
export const FAR = 48, NEAR = 24;
/** How much of a voice is left so many blocks away. It fades evenly, down to nothing at the end of its reach. */
export const carries = (away: number, whispered: boolean) => Math.max(0, 1 - away / (whispered ? NEAR : FAR));

/** Numbers of pieces and counts start over after 65535. How far a is ahead of b. */
export const ahead = (a: number, b: number) => (((a - b) & 0xffff) ^ 0x8000) - 0x8000;
export const got = (n: number) => Uint8Array.of(GOT, (n >> 8) & 255, n & 255);
/** The number in the bytes at `i`. */
export const two = (d: Uint8Array, i: number) => (d[i]! << 8) | d[i + 1]!;
