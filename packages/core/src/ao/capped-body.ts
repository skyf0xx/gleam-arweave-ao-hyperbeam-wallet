/**
 * The response body as text, or null if it's too big. Reads in small
 * pieces and stops as soon as the limit is passed, so an oversized body
 * never gets fully buffered. If the declared length is already over the
 * limit, it skips reading entirely. This replaces `text()`/`json()`
 * because anyone can run a HyperBEAM node, and those would buffer
 * whatever a node sends, no matter the size.
 */
export async function readCappedText(response: Response, maxBytes: number): Promise<string | null> {
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const body = response.body;
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const decoder = new TextDecoder();
  return chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode();
}

export async function readCappedDigits(response: Response, maxBytes: number): Promise<string | null> {
  const text = ((await readCappedText(response, maxBytes)) ?? "").trim();
  return /^\d+$/.test(text) ? text : null;
}
