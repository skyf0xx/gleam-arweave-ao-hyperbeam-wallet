import { readdir, readFile } from "node:fs/promises";
import type { Db } from "./db";

const MIGRATIONS_DIR = new URL("./migrations/", import.meta.url);

// Never edit an applied migration. A schema change goes in a new file.
export async function migrate(db: Db): Promise<string[]> {
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const { rows } = await db.query<{ name: string }>("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((row) => row.name));
  const pending = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith(".sql") && !applied.has(name)).sort();

  for (const name of pending) {
    const sql = await readFile(new URL(name, MIGRATIONS_DIR), "utf8");
    await db.transaction(async (tx) => {
      for (const statement of splitStatements(sql)) await tx.query(statement);
      await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    });
  }
  return pending;
}

// Runs statements one at a time. Some clients reject multi-statement strings that have no parameters.
function splitStatements(sql: string): string[] {
  return sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}
