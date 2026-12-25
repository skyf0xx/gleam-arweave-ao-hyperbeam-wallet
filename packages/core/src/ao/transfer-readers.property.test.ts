import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { Tag } from "../models/tag";
import { readL1TokenTransfer } from "./l1-transfer";
import { readAoTransferMessage } from "./transfer-message";
import { isHarmlessTag, otherTags } from "./other-tags";

const address = fc.string({ unit: fc.constantFrom(..."ABCabc0123_-"), minLength: 43, maxLength: 43 });

/** Tag names a token might read, in the cases a page might send them. */
const name = fc.oneof(
  fc.constantFrom("Action", "action", "ACTION", "Recipient", "recipient", "RECIPIENT", "Quantity", "quantity", "Assign-To", "assign-to"),
  fc.string({ maxLength: 12 }),
);
const value = fc.oneof(fc.constantFrom("Transfer", "transfer", "TRANSFER", "0", "7", "01", "-1"), address, fc.string({ maxLength: 50 }));
const randomTags = fc.array(fc.record({ name, value }), { maxLength: 8 });
/** A clean transfer's tags, maybe recased, with other tags mixed in, in any order. */
const nearTransfer = fc
  .tuple(
    address,
    fc.bigInt({ min: 0n, max: 10n ** 30n }),
    fc.constantFrom("Action", "action"),
    fc.constantFrom("Transfer", "transfer"),
    randomTags,
  )
  .chain(([recipient, amount, actionName, actionValue, extra]) => {
    const all = [
      { name: actionName, value: actionValue },
      { name: "Recipient", value: recipient },
      { name: "Quantity", value: amount.toString() },
      ...extra,
    ];
    return fc.shuffledSubarray(all, { minLength: all.length, maxLength: all.length });
  });
const tags = fc.oneof(randomTags, nearTransfer);

/** Every value carried by a tag whose name is `name` in any case. */
const valuesNamed = (list: readonly Tag[], tagName: string) =>
  list.filter((tag) => tag.name.toLowerCase() === tagName).map((tag) => tag.value);

/**
 * Beside a clean reading, every tag but the three it consumed and the
 * harmless protocol tags is counted, and none of the three ever is.
 */
function expectCountsTheRest(list: readonly Tag[], other: Tag[]): void {
  const harmless = list.filter(isHarmlessTag).length;
  expect(other.every((tag) => list.includes(tag))).toBe(true);
  expect(other.length).toBe(list.length - 3 - harmless);
  expect(other.map((tag) => tag.name.toLowerCase())).not.toEqual(expect.arrayContaining(["action"]));
  expect(other.map((tag) => tag.name.toLowerCase())).not.toEqual(expect.arrayContaining(["recipient"]));
  expect(other.map((tag) => tag.name.toLowerCase())).not.toEqual(expect.arrayContaining(["quantity"]));
}

/**
 * A floor on how many runs reach the transfer branch, so a generator change
 * cannot quietly test nothing. Runs average about 75 transfers in 2000, and
 * the count swings by seed, so the floor sits well below that.
 */
const MIN_TRANSFERS = 20;

describe("a transfer reading names exactly what the tags carry", () => {
  it("readAoTransferMessage", async () => {
    let transfers = 0;
    await fc.assert(
      fc.property(address, tags, (target, list) => {
        const reading = readAoTransferMessage({ target, tags: list });
        if (reading?.kind !== "transfer") return;
        transfers += 1;
        expect(reading.processId).toBe(target);
        expect(valuesNamed(list, "recipient")).toEqual([reading.recipient]);
        expect(valuesNamed(list, "quantity")).toEqual([reading.quantity]);
        expect(valuesNamed(list, "action")).toEqual(["Transfer"]);
        expect(list.find((tag) => tag.name.toLowerCase() === "recipient")!.name).toBe("Recipient");
        expect(reading.quantity).toMatch(/^(0|[1-9]\d*)$/);
        expectCountsTheRest(list, otherTags(list, "ao"));
      }),
      { numRuns: 2000 },
    );
    expect(transfers).toBeGreaterThan(MIN_TRANSFERS);
  });

  it("readL1TokenTransfer", async () => {
    let transfers = 0;
    await fc.assert(
      fc.property(address, tags, fc.constantFrom("0", "", "5"), fc.constantFrom("0", "12"), (target, list, quantity, dataSize) => {
        const reading = readL1TokenTransfer({ target, quantity, data_size: dataSize, tags: list });
        if (reading?.kind !== "transfer") return;
        transfers += 1;
        expect(reading.processId).toBe(target);
        expect(valuesNamed(list, "recipient")).toEqual([reading.recipient]);
        expect(valuesNamed(list, "quantity")).toEqual([reading.quantity]);
        expect(valuesNamed(list, "action").map((action) => action.toLowerCase())).toEqual(["transfer"]);
        expect(valuesNamed(list, "assign-to")).toEqual([]);
        expect(quantity || "0").toBe("0");
        expect(dataSize).toBe("0");
        expectCountsTheRest(list, otherTags(list, "l1"));
      }),
      { numRuns: 2000 },
    );
    expect(transfers).toBeGreaterThan(MIN_TRANSFERS);
  });
});
