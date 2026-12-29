// The little that the public servers need of Cloudflare, spelled out, so that all the rest can be tried out without it.

export type Value = string | number | null | ArrayBuffer;
export interface Sql { exec(query: string, ...values: Value[]): { toArray(): Record<string, Value>[] } }
/** What an object holds on to: a small database of its own, and an alarm that wakes it up. */
export interface Storage { readonly sql: Sql; transactionSync<T>(f: () => T): T; deleteAll(): Promise<void>; setAlarm(at: number): Promise<void>; deleteAlarm(): Promise<void> }
export interface State { readonly storage: Storage; waitUntil(p: Promise<unknown>): void }

/** This end of a line to somebody's browser. */
export interface Socket {
  binaryType?: string;
  accept(): void;
  send(d: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(what: 'message', f: (e: { data: string | ArrayBuffer }) => void): void;
  addEventListener(what: 'close', f: (e: { code: number; reason: string }) => void): void;
  addEventListener(what: 'error', f: (e: unknown) => void): void;
}

/** An object that lives somewhere else. Whatever one asks it is answered later. */
export type Far<T> = { [K in keyof T as T[K] extends (...a: never[]) => unknown ? K : never]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never } & { fetch(r: Request): Promise<Response> };
/** All objects of a kind, each with a name of its own. */
export interface Kind<T> { idFromName(name: string): { toString(): string }; get(id: { toString(): string }): Far<T> }
/** Counts how often somebody comes. */
export interface Turnstile { limit(o: { key: string }): Promise<{ success: boolean }> }
export interface Files { fetch(r: Request | string): Promise<Response> }

/** Private R2 storage for inactive worlds. */
export interface Bucket {
  put(key: string, bytes: ArrayBuffer, options: { sha256: string }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
}
