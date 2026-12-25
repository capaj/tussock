// Nobody's password, key or address is ever kept. What is kept only tells whether something is the same as before.

const bytes = (s: string) => new TextEncoder().encode(s), hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, '0')).join('');

/** Something nobody guesses. */
export const random = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const digest = async (salt: string, text: string) => hex(await crypto.subtle.digest('SHA-256', bytes(`${salt}:${text}`)));
/** The same for what people make up themselves: slow on purpose, so that trying one after the other leads nowhere. 100,000 rounds are as many as the platform allows. */
export async function locked(salt: string, password: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 100000 }, key, 256));
}
/** Takes equally long, however much of it is right. */
export function alike(a: string, b: string): boolean { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
