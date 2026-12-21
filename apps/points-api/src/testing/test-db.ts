import { PGlite } from "@electric-sql/pglite";
import { onTestFinished } from "vitest";
import { dbFromPglite, type Db } from "../db";
import { migrate } from "../migrate";
import type { TestDevice } from "./test-signers";

let migratedSnapshot: Promise<File | Blob> | undefined;

function snapshot(): Promise<File | Blob> {
  migratedSnapshot ??= (async () => {
    const pg = new PGlite();
    await migrate(dbFromPglite(pg));
    const dump = await pg.dumpDataDir("none");
    await pg.close();
    return dump;
  })();
  return migratedSnapshot;
}

// PGlite's WASM memory is outside the JS heap, and garbage collection does not free it. Close each instance.
export async function createTestDb(): Promise<Db> {
  const pg = new PGlite({ loadDataDir: await snapshot() });
  onTestFinished(() => pg.close());
  return dbFromPglite(pg);
}

export async function admitInstall(db: Db, device: TestDevice, code = "TESTDROP"): Promise<void> {
  await db.query("INSERT INTO devices (id, public_key_jwk) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [
    device.id,
    JSON.stringify(device.publicKey),
  ]);
  await db.query(
    "INSERT INTO invite_redemptions (device_id, code, redeemed_at) VALUES ($1, $2, now()) ON CONFLICT (device_id) DO NOTHING",
    [device.id, code],
  );
}
