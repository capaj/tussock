import { createClient, type Client } from '@libsql/client/web';
import { drizzle } from 'drizzle-orm/libsql/web';
import type { Feedback } from './api.ts';
import { feedback } from './schema.ts';

/** Connection details for the Turso database holding visitor feedback. */
export interface TursoEnv {
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
}

/** Opens the Turso database over HTTPS when configured. */
export function openTurso(env: TursoEnv): Client | null {
  const url = env.TURSO_DATABASE_URL?.trim();
  if (!url) return null;
  const authToken = env.TURSO_AUTH_TOKEN?.trim();
  return createClient(authToken ? { url, authToken } : { url });
}

/** Stores one piece of feedback through Drizzle ORM and returns its row id. */
export async function saveFeedback(client: Client, item: Feedback, userAgent = '', at = new Date()): Promise<number> {
  const db = drizzle(client);
  const [row] = await db.insert(feedback).values({
    message: item.message,
    dictated: item.dictated,
    page: item.page,
    userAgent: userAgent.slice(0, 300),
    createdAt: at,
  }).returning({ id: feedback.id });
  return row?.id ?? 0;
}
