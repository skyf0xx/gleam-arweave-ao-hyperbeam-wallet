import type { Db } from "./db";
import { runSnapshot, type SnapshotOptions } from "./points/snapshot";
import { errorMessage } from "@gleam/core/src/models/error-message.ts";

const SNAPSHOT_LOCK_ID = 0x61e4_0001;

// An interrupted or missed run is picked up by the next check.
export function startSnapshotScheduler(
  db: Db,
  options: SnapshotOptions & { intervalMs?: number },
): () => void {
  const log = options.log ?? console.log;
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const summary = await db.withLock(SNAPSHOT_LOCK_ID, () => runSnapshot(db, new Date(), options));
      if (summary) {
        log(
          `Snapshot ${summary.day}: ${summary.walletCount} wallets, ${summary.liveCount} live, ${summary.failedCount} failed`,
        );
      }
    } catch (error) {
      log(`Snapshot failed: ${errorMessage(error)}`);
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => void tick(), options.intervalMs ?? 10 * 60_000);
  return () => clearInterval(timer);
}
