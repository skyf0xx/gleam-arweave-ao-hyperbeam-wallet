import { z } from "zod";

const SUFFIXES = ["k", "m", "g", "t", "p", "e"];

// A gateway serves the message at `<number><unit>.<gateway host>` when
// number * unit lands inside the message's bytes. Units are powers of
// 1000 (`k`, `m`, ...) and of 1024 (`ki`, `mi`, ...), plus a bare byte count.
const UNITS: ReadonlyArray<readonly [string, bigint]> = [
  ["", 1n],
  ...SUFFIXES.flatMap((suffix, index): Array<readonly [string, bigint]> => [
    [suffix, 1000n ** BigInt(index + 1)],
    [`${suffix}i`, 1024n ** BigInt(index + 1)],
  ]),
];

const digits = z
  .string()
  .regex(/^\d{1,24}$/)
  .transform((value) => BigInt(value));

const rangeHeaders = z.object({
  offset: digits,
  headerLength: digits,
  dataOffset: digits,
  dataLength: digits,
});

export interface ByteRange {
  start: bigint;
  end: bigint;
}

/**
 * The message's byte range from a gateway's `/raw/<id>` headers. The
 * data must follow the header with no gap. Without a `data-length`, a
 * `content-length` stands in unless the body is encoded.
 */
export function readByteRange(headers: Headers): ByteRange | null {
  const dataLength = headers.get("data-length") ?? (headers.has("content-encoding") ? null : headers.get("content-length"));
  const parsed = rangeHeaders.safeParse({
    offset: headers.get("offset"),
    headerLength: headers.get("header-length"),
    dataOffset: headers.get("data-offset"),
    dataLength,
  });
  if (!parsed.success) return null;
  const { offset, headerLength, dataOffset, dataLength: length } = parsed.data;
  if (headerLength <= 0n || offset + headerLength !== dataOffset) return null;
  return { start: offset, end: dataOffset + length };
}

/** The shortest `<number><unit>` label whose byte offset falls inside the range. Ties go to the label that sorts first. */
export function shortestOffsetLabel({ start, end }: ByteRange): string | undefined {
  let best: string | undefined;
  for (const [suffix, size] of UNITS) {
    const first = (start + size - 1n) / size;
    if (first * size >= end) continue;
    const label = `${first}${suffix}`;
    if (best === undefined || label.length < best.length || (label.length === best.length && label < best)) best = label;
  }
  return best;
}
