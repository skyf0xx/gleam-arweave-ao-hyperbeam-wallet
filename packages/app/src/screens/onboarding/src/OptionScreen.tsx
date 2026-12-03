import type { ReactNode } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";

/** A step that only asks which way to go: a header and one list of `OptionRow`s. */
export interface OptionScreenProps {
  title: string;
  onBack: () => void;
  busy?: boolean;
  children: ReactNode;
}

export function OptionScreen({ title, onBack, busy, children }: OptionScreenProps) {
  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={title} onBack={onBack} busy={busy} />
      <div className="flex flex-1 flex-col px-6 phone:px-5 py-6">{children}</div>
    </div>
  );
}
