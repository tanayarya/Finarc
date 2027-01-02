"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/app-events";
import { whenIdle } from "@/lib/when-idle";

const loadList = () => import("./command-list").then((m) => m.CommandList);
/** The search box and list load once the page has settled, ready for the first ⌘K. */
const CommandList = dynamic(loadList, { ssr: false, loading: () => <div className="h-72" aria-busy="true" /> });

function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

export function CommandPalette() {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        (!event.metaKey && !event.ctrlKey) ||
        event.altKey ||
        isEditableTarget(event.target) ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }

      event.preventDefault();
      setOpen((current) => !current);
    };

    const handleOpen = () => setOpen(true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpen);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpen);
    };
  }, []);

  const close = React.useCallback(() => setOpen(false), []);
  React.useEffect(() => whenIdle(loadList), []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search pages and quick actions.
        </DialogDescription>
        <CommandList onClose={close} />
      </DialogContent>
    </Dialog>
  );
}
