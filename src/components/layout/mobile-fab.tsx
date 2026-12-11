"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TransactionDialog } from "@/components/transactions/transaction-dialog";
import * as React from "react";

export function MobileFab() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        size="icon"
        className="safe-area-fab group fixed right-4 z-40 h-14 w-14 rounded-[20px] shadow-float active:scale-90 md:hidden [&_svg]:size-6"
        onClick={() => setOpen(true)}
        aria-label="Add transaction"
      >
        <Plus className="transition-transform duration-300 group-active:rotate-90" />
      </Button>
      <TransactionDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
