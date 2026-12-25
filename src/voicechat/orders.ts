// What the page, its worker for the voices and the two audio threads say to each other.

/** Not at all, as it is, or whispered. */
export type How = 0 | 1 | 2;
export type ToWorker =
  /** Where pieces of 20 ms come from, straight out of the thread of the microphone. Null = it is gone. */
  | { mouth: MessagePort | null }
  /** Where voices go to be heard, see ears.ts. */
  | { ears: MessagePort }
  /** The line to the server, and the word that opens it. Null hangs up. */
  | { line: string | null; word: string }
  /** Whether a key has to be held, from which level on it is speech otherwise, and whether nobody may hear anything. */
  | { push: boolean; level: number; muted: boolean }
  /** The key goes down or up. */
  | { hold: How }
  /** Everybody else who has voice chat on, and at which of the ears they are. */
  | { seats: [id: number, seat: number][] }
  /** The player does not want to hear them. */
  | { hush: number[] }
  /** Somebody looks at the level of the microphone. */
  | { meter: boolean };
export type FromWorker =
  | { ready: true }
  | { failed: string }
  /** The line to the server is open, or gone. */
  | { line: boolean }
  /** Somebody begins to speak, or stops. */
  | { who: number; how: How }
  /** What the microphone hears is on its way to others, or not any more. */
  | { live: How }
  /** How loud it is right now, in dB. */
  | { level: number };
/** To the ears: `n`, `pcm` and `last` see Flow.put. Without `n` somebody else sits there from now on. */
export type ToEars = { port: MessagePort } | { seat: number; n?: number; pcm?: Float32Array | null; last?: boolean };
