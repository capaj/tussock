import { X509Certificate, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createSecureContext } from 'node:tls';

/** What a server needs to speak to browsers over a safe line (https): a certificate, and the key that goes with it. */
export interface Seal { cert: string; key: string }

/** How many days one is good for. Macs and iPhones turn away any that is made for more than 825, and let nobody go on regardless. */
const GOOD = 820, DAY = 864e5;

// A certificate is a tree in which every piece says what kind it is, how long it is, and then what is in it (X.509, written in DER).
const piece = (kind: number, ...inside: (Uint8Array | number[])[]): Buffer => {
  const all = Buffer.concat(inside.map((b) => Buffer.from(b))), n = all.length;
  return Buffer.concat([Buffer.from(n < 128 ? [kind, n] : n < 256 ? [kind, 0x81, n] : [kind, 0x82, n >> 8, n & 255]), all]);
};
const list = (...inside: Uint8Array[]) => piece(0x30, ...inside), word = (hex: string) => piece(6, Buffer.from(hex, 'hex')), time = (t: number) => piece(0x17, Buffer.from(new Date(t).toISOString().slice(2).replace(/[-:T]|\.\d+/g, '')));
/** The words of that language: how it is signed, what somebody is called, their other names, whether they may vouch for others, what the key is for, and that this is a web server. */
const SIGNED = list(word('2a8648ce3d040302')), CALLED = word('550403'), NAMES = word('551d11'), VOUCHES = word('551d13'), PURPOSE = word('551d25'), WEB = word('2b06010505070301');

/** A server in a home network has no name that anybody else could vouch for, so it does so itself. `hosts`: the names and addresses it answers to. */
export function seal(hosts: readonly string[], now = Date.now()): Seal {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), who = list(piece(0x31, list(CALLED, piece(0x0c, Buffer.from('Tussock server')))));
  const others = list(...hosts.map((h) => (/^\d+\.\d+\.\d+\.\d+$/.test(h) ? piece(0x87, h.split('.').map(Number)) : piece(0x82, Buffer.from(h, 'latin1')))));
  const said = list(
    piece(0xa0, piece(2, [2])), piece(2, [1], randomBytes(15)), SIGNED, who, list(time(now - 2 * DAY), time(now + GOOD * DAY)), who, publicKey.export({ type: 'spki', format: 'der' }),
    piece(0xa3, list(list(NAMES, piece(4, others)), list(VOUCHES, piece(1, [255]), piece(4, list())), list(PURPOSE, piece(4, list(WEB))))),
  );
  const cert = list(said, SIGNED, piece(3, [0], sign('sha256', said, privateKey))).toString('base64').replace(/.{64}(?=.)/g, '$&\n');
  return { cert: `-----BEGIN CERTIFICATE-----\n${cert}\n-----END CERTIFICATE-----\n`, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string };
}

/** Finds both in a file, or null if they are not in there, do not belong together or have run out. */
function read(text: string): Seal | null {
  const all = (what: string) => text.match(new RegExp(`-----BEGIN ${what}-----[^-]+-----END ${what}-----`, 'g')) ?? [], cert = `${all('CERTIFICATE').join('\n')}\n`, [key = ''] = all('[A-Z ]*PRIVATE KEY');
  // the first look only takes in the first certificate, the second one all of them, as the server will
  try { const own = new X509Certificate(cert); createSecureContext({ cert, key }); return own.checkPrivateKey(createPrivateKey(key)) && Date.parse(own.validTo) > Date.now() + DAY ? { cert, key: `${key}\n` } : null; } catch { return null; }
}

/** The one that is kept in a file. It has to stay the same: whoever has told their browser that they know this server would otherwise be asked again after every start. Somebody who has a better one puts it there. */
export async function kept(path: string, hosts: readonly string[], tell: (text: string) => void = () => {}): Promise<Seal> {
  const text = await readFile(path, 'utf8').catch(() => ''), old = text && read(text);
  if (old) return old;
  const fresh = seal(hosts);
  try {
    await mkdir(dirname(path), { recursive: true });
    if (text) { await rename(path, `${path}.old`); tell(`There is no certificate in ${path} that is still good, so there is a new one now. What was there is kept as ${path}.old`); }
    await writeFile(path, fresh.cert + fresh.key, { mode: 0o600 });
    await chmod(path, 0o600); // an empty file that lay there already would have kept its own
  } catch (e) { tell(`The certificate for https could not be kept (${(e as Error).message}). Browsers will ask about it again after the next start`); }
  return fresh;
}
