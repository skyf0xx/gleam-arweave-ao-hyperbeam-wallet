import { chunkAddress } from "@gleam/core";

/**
 * A Testing Library text matcher for an address that `ShortAddress` splits
 * across chunk spans: it matches the element holding the whole short form,
 * so `getByText(shortAddressText(a))` works as `getByText(truncateAddress(a))` did.
 */
export function shortAddressText(address: string, ends: 1 | 2 = 2) {
  const chunks = chunkAddress(address, null).flat().map((chunk) => chunk.text);
  const shown = chunks.length <= ends * 2 ? address : `${chunks.slice(0, ends).join("")}···${chunks.slice(-ends).join("")}`;
  return (_content: string, element: Element | null): boolean =>
    element !== null && element.textContent === shown && !Array.from(element.children).some((child) => child.textContent === shown);
}
