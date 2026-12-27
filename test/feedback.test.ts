import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { describe, expect, it } from 'vitest';
import { LONGEST_FEEDBACK, feedbackOf } from '../src/cloud/api.ts';
import { openTurso, saveFeedback } from '../src/cloud/feedback.ts';
import { feedback } from '../src/cloud/schema.ts';
import { appendTranscript, cleanTranscript, hasSpeech, mergeChunks, resampleLinear } from '../src/site/dictate.ts';

describe('visitor feedback', () => {
  it('validates and normalizes feedback payloads', () => {
    expect(feedbackOf(null)).toEqual({ error: expect.any(String) });
    expect(feedbackOf({ message: '   \u0000\n\t  ' })).toEqual({ error: expect.any(String) });
    expect(feedbackOf({ message: 'x'.repeat(LONGEST_FEEDBACK + 1) })).toEqual({ error: expect.stringContaining(String(LONGEST_FEEDBACK)) });
    expect(feedbackOf({ message: '  Works great on Quest!\r\nSecond line\u0000\t  ', dictated: true, page: '/s/meadow-abc234' })).toEqual({
      message: 'Works great on Quest!\nSecond line',
      dictated: true,
      page: '/s/meadow-abc234',
    });
    expect(feedbackOf({ message: 'Hello', dictated: 'yes', page: 'https://evil.example' })).toEqual({
      message: 'Hello',
      dictated: false,
      page: '/',
    });
  });

  it('stores feedback in libSQL through Drizzle ORM using the generated schema', async () => {
    const client = createClient({ url: ':memory:' });
    try {
      const migrationDir = join(process.cwd(), 'drizzle');
      const sqlFiles = readdirSync(migrationDir).filter((f) => f.endsWith('.sql')).sort();
      expect(sqlFiles.length).toBeGreaterThan(0);
      for (const file of sqlFiles) {
        const sql = readFileSync(join(migrationDir, file), 'utf8');
        for (const stmt of sql.split('--> statement-breakpoint')) {
          if (stmt.trim()) await client.execute(stmt);
        }
      }

      const when = new Date('2026-12-27T01:30:00.000Z');
      const ua = `Mozilla/5.0 (X11; Linux x86_64) OculusBrowser/35.0 ${'x'.repeat(400)}`;
      const id1 = await saveFeedback(client, { message: 'Love the meadows in VR!', dictated: true, page: '/' }, ua, when);
      const id2 = await saveFeedback(client, { message: 'Could we have lanterns?', dictated: false, page: '/s/hollow-123456' }, 'Desktop', when);
      expect([id1, id2]).toEqual([1, 2]);

      const rows = await drizzle(client).select().from(feedback);
      expect(rows).toEqual([
        { id: 1, message: 'Love the meadows in VR!', dictated: true, page: '/', userAgent: ua.slice(0, 300), createdAt: when },
        { id: 2, message: 'Could we have lanterns?', dictated: false, page: '/s/hollow-123456', userAgent: 'Desktop', createdAt: when },
      ]);
    } finally {
      client.close();
    }
  });

  it('returns null from openTurso when no database URL is configured', () => {
    expect(openTurso({})).toBeNull();
    expect(openTurso({ TURSO_DATABASE_URL: '   ' })).toBeNull();
  });
});

describe('local dictation helpers', () => {
  it('cleans Whisper silence markers while preserving spoken text', () => {
    expect(cleanTranscript('  [BLANK_AUDIO]  ')).toBe('');
    expect(cleanTranscript(' (silence) ... ')).toBe('');
    expect(cleanTranscript(' [Music]   Hello   from Quest! [BLANK_AUDIO] ')).toBe('Hello from Quest!');
  });

  it('appends dictated text neatly within the character limit', () => {
    expect(appendTranscript('', 'First sentence.', 100)).toBe('First sentence.');
    expect(appendTranscript('First sentence.', 'Second one.', 100)).toBe('First sentence. Second one.');
    expect(appendTranscript('First line.\n', 'Second line.', 100)).toBe('First line.\nSecond line.');
    expect(appendTranscript('12345678', 'abcdef', 11)).toBe('12345678 ab');
  });

  it('merges chunks, downsamples to 16 kHz, and rejects silence', () => {
    const joined = mergeChunks([new Float32Array([1, 1, 1]), new Float32Array([0, 0, 0])]);
    expect([...joined]).toEqual([1, 1, 1, 0, 0, 0]);
    const down = resampleLinear(joined, 48000, 16000);
    expect(down.length).toBe(2);
    expect(down[0]).toBeCloseTo(1, 5);
    expect(down[1]).toBeCloseTo(0, 5);

    expect(hasSpeech(new Float32Array(16000))).toBe(false);
    expect(hasSpeech(new Float32Array(100).fill(0.5))).toBe(false); // too short
    const tone = new Float32Array(16000);
    for (let i = 0; i < tone.length; i++) tone[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / 16000);
    expect(hasSpeech(tone)).toBe(true);
  });
});
