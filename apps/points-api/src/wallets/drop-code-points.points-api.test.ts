// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { scoresForDevice } from "../points/score";
import { admitInstall, createTestDb } from "../testing/test-db";
import { createTestDevice, createTestWallet, leaveBody, registerBody, type TestDevice, type TestWallet } from "../testing/test-signers";
import { createDropCode, endDropCode, formatDropCode, parseDropCodeArgs } from "./drop-codes";
import { checkInviteCode } from "./invite";

const NOW = new Date("2027-01-10T12:00:00Z");
const NOW_SECONDS = NOW.getTime() / 1000;

let alice: TestWallet;
let bob: TestWallet;

beforeAll(async () => {
  [alice, bob] = await Promise.all([createTestWallet(), createTestWallet()]);
}, 60_000);

async function setup() {
  const db = await createTestDb();
  let next = 0;
  const app = createApp({ db, now: () => NOW, newInviteCode: () => `MEMBER0${++next}`, pointsPhase: 1 });
  const post = async (path: string, body: unknown) => {
    const response = await app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(response.status).toBe(200);
  };
  const drop = await createDropCode(db, parseDropCodeArgs(["--label", "Box", "--unlimited", "--points", "100"]));
  return {
    db,
    drop,
    install: async () => {
      const device = await createTestDevice();
      await admitInstall(db, device, drop.code);
      return device;
    },
    join: async (wallet: TestWallet, device: TestDevice) => post("/register", await registerBody(wallet, device, { issuedAt: NOW_SECONDS })),
    leave: async (wallet: TestWallet) => post("/leave", await leaveBody(wallet, NOW_SECONDS)),
    points: async (device: TestDevice) => {
      const { wallets } = await scoresForDevice(db, device.id, 1, NOW);
      return Object.fromEntries(wallets.map((wallet) => [wallet.address, BigInt(wallet.totalAtomic) / 10n ** 12n]));
    },
  };
}

describe("a drop code with points", () => {
  it("prints its points beside the seats", async () => {
    const { drop } = await setup();
    expect(formatDropCode(drop)).toContain("unlimited seats  100 points  Box");
  });

  it("pays the install's first wallet and no other", async () => {
    const { install, join, points } = await setup();
    const device = await install();
    await join(alice, device);
    await join(bob, device);
    expect(await points(device)).toEqual({ [alice.address]: 100n, [bob.address]: 0n });
  });

  it("pays a wallet once, however many installs it is on", async () => {
    const { install, join, points } = await setup();
    await join(alice, await install());
    const second = await install();
    await join(alice, second);
    expect(await points(second)).toEqual({ [alice.address]: 100n });
  });

  it("doesn't add up when a wallet leaves and rejoins", async () => {
    const { db, drop, install, join, leave, points } = await setup();
    const device = await install();
    await join(alice, device);
    await leave(alice);
    await admitInstall(db, device, drop.code);
    await join(alice, device);
    expect(await points(device)).toEqual({ [alice.address]: 100n });
  });

  it("lets nobody in and pays nobody once ended, and keeps points already paid", async () => {
    const { db, drop, install, join, points } = await setup();
    const early = await install();
    const late = await install();
    await join(alice, early);

    await endDropCode(db, drop.code.toLowerCase());

    for (const phase of [1, 2] as const) {
      expect(await checkInviteCode(db, drop.code, phase)).toEqual({ exists: true, kind: "drop", seatsLeft: 0 });
    }
    await join(bob, late);
    expect(await points(late)).toEqual({ [bob.address]: 0n });
    expect(await points(early)).toEqual({ [alice.address]: 100n });
  });

  it("refuses to end a code that doesn't exist", async () => {
    const { db } = await setup();
    await expect(endDropCode(db, "GLEAMNOPE")).rejects.toThrow(/No drop code/);
  });
});
