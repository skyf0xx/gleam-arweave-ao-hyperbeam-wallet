import type { ReactNode } from "react";
import { Drawer } from "vaul";

export interface SheetProps {
  open: boolean;
  /** Called with `false` when the user swipes it down, taps the backdrop or presses Escape. Not called when `open` changes. */
  onOpenChange: (open: boolean) => void;
  /** Screen readers read this. It isn't drawn. */
  label: string;
  /**
   * Where the sheet mounts. It must sit inside the layout root.
   * A portal in `document.body` falls outside `[data-layout="phone"]` and loses its styles.
   */
  container: HTMLElement | null;
  children: ReactNode;
}

export function Sheet({ open, onOpenChange, label, container, children }: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal container={container}>
        {/* `contents` stops the layout root's width rules from applying to the fixed layers. */}
        <div className="contents">
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content
            aria-describedby={undefined}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[calc(100dvh-var(--safe-top,0px)-1rem)] w-full max-w-(--content-max) flex-col overflow-hidden rounded-t-2xl bg-background pb-[var(--safe-bottom,0px)] text-foreground outline-none"
          >
            <Drawer.Title className="sr-only">{label}</Drawer.Title>
            <div aria-hidden className="mx-auto mt-2 h-1 w-9 flex-shrink-0 rounded-full bg-line" />
            {/* The scroller sits inside the capped, clipped sheet. Tall content scrolls. The grabber stays fixed. */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </Drawer.Content>
        </div>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
