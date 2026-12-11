"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TransactionDialog } from "./transaction-dialog";
import { useAppSettings } from "@/hooks/use-settings";
import { OPEN_TRANSACTION_EVENT } from "@/lib/app-events";

export function QuickAddButton() {
  const [open, setOpen] = React.useState(false);
  const { defaultAccountId } = useAppSettings();

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "n" ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable) ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }

      event.preventDefault();
      setOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    const handleOpenTransaction = () => setOpen(true);
    window.addEventListener(OPEN_TRANSACTION_EVENT, handleOpenTransaction);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(OPEN_TRANSACTION_EVENT, handleOpenTransaction);
    };
  }, []);

  return (
    <>
      {/* The global action stays quiet (outline) so each page's own primary
          action is the only filled button on screen. */}
      <Button variant="outline" onClick={() => setOpen(true)} className="group h-10 gap-2 pl-1.5 pr-2.5">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-200 group-hover:rotate-90">
          <Plus className="h-4 w-4" />
        </span>
        New transaction
        <kbd className="hidden h-5 min-w-5 place-items-center rounded-md border border-border px-1 text-[10px] font-medium text-muted-foreground lg:grid">
          N
        </kbd>
      </Button>
      <TransactionDialog open={open} onOpenChange={setOpen} defaultAccountId={defaultAccountId} />
    </>
  );
}
