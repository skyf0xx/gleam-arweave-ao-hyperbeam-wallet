import type { TimerPort } from "@gleam/core";

interface Schedule {
  periodMs: number;
  /** When the schedule was first created. A repeated `every` call does not move it. */
  scheduledTime: number;
  lastRun: number;
  runs: Array<() => void>;
}

type StartInterval = (tick: () => void, periodMs: number, name: string) => void;

/**
 * The OS suspends JavaScript in the background. Intervals stop then.
 * `catchUp` runs each overdue schedule once on return. Auto-lock counts background time.
 */
export class WorkerTimer implements TimerPort {
  private readonly schedules = new Map<string, Schedule>();

  constructor(private readonly startInterval: StartInterval = (tick, periodMs) => void setInterval(tick, periodMs)) {}

  every(name: string, periodMinutes: number, run: () => void): void {
    const existing = this.schedules.get(name);
    if (existing) {
      existing.runs.push(run);
      return;
    }
    const now = Date.now();
    const periodMs = periodMinutes * 60_000;
    this.schedules.set(name, { periodMs, scheduledTime: now, lastRun: now, runs: [run] });
    this.startInterval(() => this.tick(name), periodMs, name);
  }

  catchUp(): void {
    const now = Date.now();
    for (const [name, schedule] of this.schedules) {
      if (now - schedule.lastRun >= schedule.periodMs) this.tick(name);
    }
  }

  schedule(name: string): { periodMinutes: number; scheduledTime: number } | undefined {
    const schedule = this.schedules.get(name);
    return schedule && { periodMinutes: schedule.periodMs / 60_000, scheduledTime: schedule.scheduledTime };
  }

  private tick(name: string): void {
    const schedule = this.schedules.get(name);
    if (!schedule) return;
    schedule.lastRun = Date.now();
    for (const run of schedule.runs) {
      try {
        run();
      } catch (error) {
        console.error(`The "${name}" timer failed.`, error);
      }
    }
  }
}
