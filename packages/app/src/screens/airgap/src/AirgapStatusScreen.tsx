import type { ReactNode } from "react";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";

export interface AirgapStatusScreenProps {
  title: string;
  icon: ReactNode;
  heading: string;
  body: string;
  primary: { label: string; onClick: () => void };
  secondary: { label: string; onClick: () => void };
  onBack: () => void;
}

/** A step of the signing flow that stops to explain something: a scan that failed, or the camera permission. */
export function AirgapStatusScreen({ title, icon, heading, body, primary, secondary, onBack }: AirgapStatusScreenProps) {
  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={title} onBack={onBack} />
      <div className="flex flex-1 flex-col px-6 pb-6 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
          <span className="mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-mist text-foreground">{icon}</span>
          <h1 className="text-h2 font-semibold text-foreground">{heading}</h1>
          <p className="max-w-[300px] text-body text-muted">{body}</p>
        </div>
        <ScreenFooter>
          <Button type="button" onClick={primary.onClick}>
            {primary.label}
          </Button>
          <Button type="button" variant="secondary" onClick={secondary.onClick}>
            {secondary.label}
          </Button>
        </ScreenFooter>
      </div>
    </div>
  );
}
