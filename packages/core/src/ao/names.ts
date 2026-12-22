import { trimTrailingSlashes } from "../models/network";
import { ARWEAVE_ID } from "../models/arweave-id";
import { z } from "zod";
import { tagMap, type Tag } from "../models/tag";
import { isPlainRecord } from "../models/guards";

/**
 * Permaweb Names: a name is a carrier process, a supply-1 asset, that
 * this namespace's path manifest maps the name to. The manifest is what
 * makes a carrier the real name, not its own name tag. Anyone can spawn
 * a carrier tagged with any name they like.
 */
export const PERMAWEB_NAMESPACE_ID = "fQXYPE9MAcfI1wV2CwJ3sJIhgT9btBOlYFOKFDGhAs0";

const NAME_LABEL = /^[a-z0-9_-]{1,75}$/;
const DID_PREFIX = "uri-did-ar-";
const LIVE_ORDER_STATUSES: ReadonlySet<string> = new Set(["open", "reserved"]);

export interface CarrierHolding {
  /** `listed` means the holder put it into an open sale order. It can't be sent while listed. */
  status: "held" | "listed";
  /** The id the name points to, when the state names one. */
  target?: string;
}

export function nameCarrierLabel(tags: Tag[]): string | null {
  const t = tagMap(tags);
  if (t.device !== "process@1.0" || t["execution-device"] !== "carrier@1.0") return null;
  if (t.ticker !== "NAME" || t["total-supply"] !== "1" || t.denomination !== "0") return null;
  const label = t.name ?? "";
  return NAME_LABEL.test(label) ? label : null;
}

/**
 * Node state keys come back lowercased, with underscores as dashes, and
 * some wrap an address with a prefix and suffix. Both sides are folded
 * the same way before comparing. Finding a different address that folds
 * to the same 43 characters isn't practically possible.
 */
function foldAccount(key: string): string {
  const bare = key.startsWith(DID_PREFIX) ? key.slice(DID_PREFIX.length) : key;
  return bare.slice(0, 43).toLowerCase().split("_").join("-");
}

function sameAccount(key: unknown, address: string): boolean {
  return typeof key === "string" && key.length >= 43 && foldAccount(key) === foldAccount(address);
}

function isOne(value: unknown): boolean {
  return value === 1 || value === "1";
}

const orderSchema = z.object({ creator: z.unknown().optional(), quantity: z.unknown().optional(), status: z.unknown().optional() });

const carrierStateSchema = z.object({
  "execution-device": z.literal("carrier@1.0"),
  value: z.unknown().optional(),
  balances: z.record(z.string(), z.unknown()).catch({}),
  orders: z.record(z.string(), z.unknown()).catch({}),
});

export function readCarrierHolding(state: unknown, address: string): CarrierHolding | null {
  const parsed = carrierStateSchema.safeParse(state);
  if (!parsed.success) return null;
  const { value, balances, orders } = parsed.data;
  const target = carrierTarget(value);
  const withTarget = target === undefined ? {} : { target };
  const held = Object.entries(balances).some(([key, quantity]) => sameAccount(key, address) && isOne(quantity));
  if (held) return { status: "held", ...withTarget };
  const listed = Object.values(orders).some((raw) => {
    const order = orderSchema.safeParse(raw);
    return (
      order.success &&
      sameAccount(order.data.creator, address) &&
      isOne(order.data.quantity) &&
      typeof order.data.status === "string" &&
      LIVE_ORDER_STATUSES.has(order.data.status)
    );
  });
  return listed ? { status: "listed", ...withTarget } : null;
}

function carrierTarget(value: unknown): string | undefined {
  const target = isPlainRecord(value) ? value.target : value;
  return typeof target === "string" && ARWEAVE_ID.test(target) ? target : undefined;
}

// Throws when no host returns valid JSON. That lets a caller tell an
// outage apart from "not held".
export async function readCarrierState(processId: string, hosts: readonly string[], fetchImpl: typeof fetch): Promise<unknown> {
  let lastError: unknown = new Error("no host to read the carrier from");
  for (const host of hosts) {
    try {
      const response = await fetchImpl(
        `${trimTrailingSlashes(host)}/${processId}~process@1.0/now?require-codec=json%401.0&accept-bundle=true`,
        { headers: { accept: "application/json" } },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const state: unknown = await response.json();
      if (isPlainRecord(state)) return state;
      throw new Error("unreadable state");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/**
 * Whether the namespace maps a label to a process id. A gateway
 * resolving the namespace path returns a `hashpath` header whose last
 * step is the resolved process. This needs two hosts to agree: a single
 * lying gateway can't put a name on the wrong carrier. A host that
 * can't resolve the path proves nothing, so the next one is asked instead.
 */
export async function isNamespaceEntry(
  label: string,
  processId: string,
  hosts: readonly string[],
  fetchImpl: typeof fetch,
): Promise<boolean> {
  if (!NAME_LABEL.test(label) || !ARWEAVE_ID.test(processId)) return false;
  let confirmations = 0;
  for (const host of hosts) {
    try {
      const response = await fetchImpl(`${trimTrailingSlashes(host)}/${PERMAWEB_NAMESPACE_ID}/${label}`, { method: "HEAD" });
      if (!response.ok) continue;
      if (hashpathTarget(response.headers.get("hashpath")) === processId && ++confirmations >= 2) return true;
    } catch {
      // Try the next host.
    }
  }
  return false;
}

// The hashpath format is `ao:<base>/ao:<step>.<id>`.
export function hashpathTarget(hashpath: string | null): string | undefined {
  if (!hashpath) return undefined;
  const last = hashpath.slice(hashpath.lastIndexOf("/") + 1);
  const id = last.slice(last.lastIndexOf(".") + 1).replace(/^ao:/, "");
  return ARWEAVE_ID.test(id) ? id : undefined;
}
