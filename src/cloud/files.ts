import type { Files } from './platform.ts';

/**
 * Hands out what lies ready. For up to a minute after a deployment some places do not know its newest files yet. The rule for them says that they never change,
 * and it is said about a missing one as well: a browser that keeps that in mind would not get the file for a year.
 */
export async function handOut(files: Files, r: Request | string): Promise<Response> {
  const a = await files.fetch(r);
  if (a.status !== 404) return a;
  const headers = new Headers(a.headers);
  headers.set('cache-control', 'no-store');
  return new Response(a.body, { status: 404, headers });
}
