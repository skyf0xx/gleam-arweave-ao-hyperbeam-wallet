import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Contact, RuntimePort } from "@gleam/core";
import { walletQueryKeys } from "./queryKeys";

/**
 * Shared, cached source of truth for the address book. One list for the
 * whole vault, not scoped to a single wallet address. `SendView`'s
 * recipient list and Settings' contacts screen both read through this
 * one query.
 */
export function useContacts(runtime: RuntimePort) {
  return useQuery({
    queryKey: walletQueryKeys.contacts(),
    queryFn: () => runtime.send<void, Contact[]>({ type: "listContacts", payload: undefined }),
  });
}

export interface SaveContactVariables {
  address: string;
  name: string;
}

export function useSaveContact(runtime: RuntimePort) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: SaveContactVariables) =>
      runtime.send<SaveContactVariables, Contact>({ type: "saveContact", payload: variables }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.contacts() });
    },
  });
}

/**
 * Settings' Contacts screen deletes with no confirmation dialog beyond
 * an undo toast. Undo just calls `useSaveContact` again with the same
 * address and name. There's no separate "undelete" message.
 */
export function useDeleteContact(runtime: RuntimePort) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (address: string) => runtime.send<{ address: string }, void>({ type: "deleteContact", payload: { address } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.contacts() });
    },
  });
}
