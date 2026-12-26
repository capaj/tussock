import { X509Certificate, createPrivateKey } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kept, seal } from '../src/server/seal.ts';

const DAY = 864e5, hosts = ['localhost', 'box', '127.0.0.1', '192.168.1.20'];

describe('the certificate of a server at home', () => {
  let dir = '';
  beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'tussock-')); });
  afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

  it('is one that browsers understand', () => {
    const { cert, key } = seal(hosts), c = new X509Certificate(cert);
    expect(c.subjectAltName).toBe('DNS:localhost, DNS:box, IP Address:127.0.0.1, IP Address:192.168.1.20');
    expect([c.checkHost('box'), c.checkIP('192.168.1.20'), c.checkHost('elsewhere')]).toEqual(['box', '192.168.1.20', undefined]);
    expect(c.checkPrivateKey(createPrivateKey(key))).toBe(true);
    expect(c.verify(c.publicKey)).toBe(true);
    expect([c.subject, c.issuer, c.ca]).toEqual(['CN=Tussock server', 'CN=Tussock server', false]); // whoever trusts it trusts this server, and nobody it might name
    expect(Date.parse(c.validFrom)).toBeLessThan(Date.now()); // also for a clock that is a little slow
    expect(Date.parse(c.validTo)).toBeGreaterThan(Date.now() + 2 * 365 * DAY);
    expect(Date.parse(c.validTo) - Date.parse(c.validFrom)).toBeLessThanOrEqual(825 * DAY); // Apple's limit
    expect(seal(hosts).cert).not.toBe(cert);
  });
  it('has room for a server with many addresses', () => {
    const many = Array.from({ length: 60 }, (_, i) => `10.0.${i}.${255 - i}`);
    expect(new X509Certificate(seal(many).cert).subjectAltName!.split(', ')).toEqual(many.map((h) => `IP Address:${h}`));
  });
  it('stays the same from one start to the next, so that nobody is asked about it again', async () => {
    const path = join(dir, 'worlds', 'https.pem'), told: string[] = [], tell = (t: string) => { told.push(t); }, first = await kept(path, hosts, tell);
    expect((await stat(path)).mode & 0o777).toBe(0o600); // the key is nobody else's business
    expect(await kept(path, ['192.168.1.77'], tell)).toEqual(first);
    expect(told).toEqual([]);
  });
  it('can be one that somebody has brought', async () => {
    const path = join(dir, 'own.pem'), own = seal(['tussock.example']);
    await writeFile(path, `Bag Attributes\n    friendlyName: mine\n${own.key}${own.cert}`); // in whatever order, and with remarks
    const got = await kept(path, hosts);
    expect([got.cert.trim(), got.key.trim()]).toEqual([own.cert.trim(), own.key.trim()]);
  });
  it('is made anew when it is of no use any more, and nothing is thrown away', async () => {
    const other = seal(hosts), { cert } = seal(hosts), old = seal(hosts, Date.now() - 3 * 365 * DAY), chain = other.cert + cert.replace(/\n(.{60})/, '\n'); // the second one of those is damaged, and a server would not start with it
    for (const [name, text] of [['half', cert.slice(0, 200)], ['pair', cert + other.key], ['old', old.cert + old.key], ['chain', chain + other.key]] as const) {
      const path = join(dir, `${name}.pem`), told: string[] = [];
      await writeFile(path, text);
      const fresh = await kept(path, hosts, (t) => { told.push(t); });
      expect(new X509Certificate(fresh.cert).checkPrivateKey(createPrivateKey(fresh.key)), name).toBe(true);
      expect(told.length, name).toBe(1);
      expect(await readFile(`${path}.old`, 'utf8'), name).toBe(text);
      expect(await kept(path, hosts), name).toEqual(fresh);
    }
  });
  it('keeps the key to itself, even in a file that was there already', async () => {
    const path = join(dir, 'empty.pem');
    await writeFile(path, '', { mode: 0o644 });
    await kept(path, hosts);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  });
  it('does without a place to keep it', async () => {
    const told: string[] = [], got = await kept(join(dir, 'half.pem', 'https.pem'), hosts, (t) => { told.push(t); }); // a file is no folder
    expect(new X509Certificate(got.cert).checkHost('box')).toBe('box');
    expect(told[0]).toMatch(/could not be kept/);
  });
});
