import { useState } from "react";

/** Sets state during render, not in an effect. The lint rule `react-hooks/set-state-in-effect` flags the effect form. */
export function usePasswordEntry({ submitting, serverError }: { submitting: boolean; serverError?: string }) {
  const [password, setPassword] = useState("");
  const [clearedFor, setClearedFor] = useState<string | undefined>(undefined);
  if (submitting && clearedFor !== undefined) setClearedFor(undefined);
  if (!submitting && serverError && serverError !== clearedFor) {
    setClearedFor(serverError);
    setPassword("");
  }
  return { password, setPassword };
}
