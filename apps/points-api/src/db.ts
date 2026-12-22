import type { PGlite, Transaction } from "@electric-sql/pglite";
import type { Pool, PoolClient } from "pg";

export interface Queryable {
  query<Row>(text: string, params?: unknown[]): Promise<{ rows: Row[] }>;
}

export interface Db extends Queryable {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  withLock<T>(lockId: number, work: () => Promise<T>): Promise<T | null>;
}

// The SQL returns counts and sums as text. Large values overflow a JS number.
async function queryText(db: Queryable, sql: string, params: unknown[], column: string): Promise<string> {
  const { rows } = await db.query<Record<string, string>>(sql, params);
  return rows[0]![column]!;
}

export async function queryNumber(db: Queryable, sql: string, params: unknown[], column: string): Promise<number> {
  return Number(await queryText(db, sql, params, column));
}

export async function queryBigInt(db: Queryable, sql: string, params: unknown[], column: string): Promise<bigint> {
  return BigInt(await queryText(db, sql, params, column));
}

export function dbFromPool(pool: Pool): Db {
  const asQueryable = (client: Pool | PoolClient): Queryable => ({
    query: async <Row>(text: string, params?: unknown[]) => {
      const result = await client.query(text, params);
      return { rows: result.rows as Row[] };
    },
  });

  return {
    ...asQueryable(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(asQueryable(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    // Advisory locks belong to one session. Lock and unlock use the same pooled connection.
    async withLock(lockId, work) {
      const client = await pool.connect();
      try {
        const { rows } = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [lockId]);
        if (!rows[0]?.locked) return null;
        try {
          return await work();
        } finally {
          await client.query("SELECT pg_advisory_unlock($1)", [lockId]);
        }
      } finally {
        client.release();
      }
    },
  };
}

export function dbFromPglite(pg: PGlite): Db {
  const asQueryable = (client: PGlite | Transaction): Queryable => ({
    query: async <Row>(text: string, params?: unknown[]) => {
      const result = await client.query<Row>(text, params);
      return { rows: result.rows };
    },
  });

  return {
    ...asQueryable(pg),
    transaction: (work) => pg.transaction((tx) => work(asQueryable(tx))),
    withLock: (_lockId, work) => work(),
  };
}
