import type { Contact, RuntimePort, WalletSummary } from "@gleam/core";
import { useContacts, useSaveContact } from "../../activity";
import { useOtherWallets } from "../../activity";

export function useKnownAddresses(runtime: RuntimePort, walletId: string) {
  const contactsQuery = useContacts(runtime);
  const otherWalletsQuery = useOtherWallets(runtime, walletId);
  const saveContactMutation = useSaveContact(runtime);
  const contacts = contactsQuery.data ?? [];
  const otherWallets = otherWalletsQuery.data ?? [];

  const contactFor = (address: string): Contact | undefined => contacts.find((candidate) => candidate.address === address);
  const ownWalletFor = (address: string): WalletSummary | undefined => otherWallets.find((candidate) => candidate.address === address);

  return {
    contacts,
    otherWallets,
    contactFor,
    ownWalletFor,
    knownNameFor: (address: string): string | undefined => (contactFor(address) ?? ownWalletFor(address))?.name,
    isKnown: (address: string): boolean => contactFor(address) !== undefined || ownWalletFor(address) !== undefined,
    saveContactMutation,
    listProps: {
      contacts,
      contactsLoading: contactsQuery.isLoading,
      otherWallets,
      otherWalletsLoading: otherWalletsQuery.isLoading,
    },
    successSaveProps: (recipient: string) => ({
      isSaved: contactFor(recipient) !== undefined || ownWalletFor(recipient) !== undefined,
      onSaveAddress: (name: string) => saveContactMutation.mutate({ address: recipient, name }),
      saving: saveContactMutation.isPending,
    }),
  };
}
