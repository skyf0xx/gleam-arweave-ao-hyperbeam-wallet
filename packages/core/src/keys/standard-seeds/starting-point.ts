import { concatBytes, sha256 } from "../../models/bytes";
import { bigIntFromBytes } from "./big-int";

type Bytes = Uint8Array<ArrayBuffer>;

/** Permaweb Standard Seeds v1.0's form byte. The legacy form uses 0x00. */
const FORM = 0x01;
const BLOCKS = 8;

/**
 * Section 6: the 2048-bit starting point for prime `index` (0 or 1), with
 * the top two bits set so that 3 * 2^2046 <= s < 2^2048.
 */
export async function startingPoint(secret: Bytes, index: 0 | 1): Promise<bigint> {
  const blocks: Bytes[] = [];
  for (let counter = 0; counter < BLOCKS; counter++) {
    const input = concatBytes(Uint8Array.of(FORM, index), secret, Uint8Array.of(counter));
    blocks.push(await sha256(input));
    input.fill(0);
  }
  const bytes = concatBytes(...blocks);
  bytes[0]! |= 0xc0;
  const start = bigIntFromBytes(bytes);
  bytes.fill(0);
  for (const block of blocks) block.fill(0);
  return start;
}
