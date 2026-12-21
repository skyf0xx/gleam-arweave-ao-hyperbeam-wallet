import { browser } from "wxt/browser";
import type { TimerPort } from "@gleam/core";

// Adds the listener synchronously. MV3 wakes the worker for an alarm only when the listener was added in its first turn.
// Creates the alarm only if it is missing. Recreating it restarts its period.
export const alarmTimer: TimerPort = {
  every(name, periodMinutes, run) {
    void browser.alarms.get(name).then((existing) => {
      if (!existing) browser.alarms.create(name, { periodInMinutes: periodMinutes });
    });
    browser.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === name) run();
    });
  },
};
