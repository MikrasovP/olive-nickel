import type { MastraStorage } from '@mastra/core/storage';

/**
 * Creates the appropriate storage backend depending on the environment.
 * - If DATABASE_URL is set: uses PostgresStore (requires @mastra/pg).
 * - Otherwise: uses LibSQLStore with a local file database.
 *
 * The selection is made lazily at module evaluation time so the server
 * can boot without either env var set when just doing type-checks.
 */
export async function createStorage(): Promise<MastraStorage> {
  if (process.env.DATABASE_URL) {
    console.log('[storage] DATABASE_URL detected → using PostgresStore');
    const { PostgresStore } = await import('@mastra/pg');
    return new PostgresStore({
      connectionString: process.env.DATABASE_URL,
    });
  }

  console.log('[storage] No DATABASE_URL → using LibSQLStore (file:./local.db)');
  const { LibSQLStore } = await import('@mastra/libsql');
  return new LibSQLStore({
    id: 'libsql-storage',
    url: 'file:./local.db',
  });
}
