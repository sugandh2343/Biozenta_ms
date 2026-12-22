import { Pool, type PoolClient } from "pg";
interface Queryable {
  query<T = unknown>(sql: string, args?: any[]): Promise<{ rows: T[] }>;
}
export interface Database extends Queryable {
  transaction<T>(fn: (t: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<unknown>;
  close(): Promise<void>;
}
function queries(connection: Pool | PoolClient): Queryable {
  return {
    async query<T>(sql: string, args?: any[]) {
      const result = await connection.query(sql, args);
      return { rows: result.rows as T[] };
    },
  };
}
export function database(dir: string): Database {
  if (!dir.startsWith("postgresql://")) {
    const { PGlite } = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
    return new PGlite(dir);
  }
  const pool = new Pool({ connectionString: dir, max: 6 });
  return {
    ...queries(pool),
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
    async transaction(fn) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const result = await fn(queries(c));
        await c.query("COMMIT");
        return result;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    },
  };
}
