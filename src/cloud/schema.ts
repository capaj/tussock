import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Feedback sent from the public site, kept in Turso through Drizzle ORM. */
export const feedback = sqliteTable('feedback', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  message: text('message').notNull(),
  dictated: integer('dictated', { mode: 'boolean' }).notNull().default(false),
  page: text('page').notNull().default('/'),
  userAgent: text('user_agent').notNull().default(''),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});
