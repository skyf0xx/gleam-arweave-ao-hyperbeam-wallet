import type { ActivityPage, Contact, WalletSummary } from "@gleam/core";

export interface NamedAddress {
  address: string;
  name: string;
  own: boolean;
}

export function namedSuggestions(
  contacts: Contact[],
  otherWallets: WalletSummary[],
  activity: ActivityPage | undefined,
): NamedAddress[] {
  const contactAddresses = new Set(contacts.map((contact) => contact.address));
  const named: NamedAddress[] = [
    ...contacts.map(({ address, name }) => ({ address, name, own: false })),
    ...otherWallets
      .filter((candidate) => !contactAddresses.has(candidate.address))
      .map(({ address, name }) => ({ address, name, own: true })),
  ];
  const recency = activity ? recentSendRecipients(activity) : [];
  const rank = (address: string) => {
    const index = recency.indexOf(address);
    return index === -1 ? recency.length : index;
  };
  return named.sort((a, b) => Number(a.own) - Number(b.own) || rank(a.address) - rank(b.address));
}

export function recentSendRecipients(activity: ActivityPage): string[] {
  const sendEntries = activity.entries
    .filter((entry) => entry.type === "send")
    .slice()
    .sort((a, b) => b.timestamp - a.timestamp);

  const seen = new Set<string>();
  const recipients: string[] = [];
  for (const entry of sendEntries) {
    if (seen.has(entry.address)) continue;
    seen.add(entry.address);
    recipients.push(entry.address);
  }
  return recipients;
}
