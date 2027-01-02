"use client";

import * as React from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { format } from "date-fns";
import { Pencil, Trash2 } from "lucide-react";
import { Masked, useMoney } from "@/components/kit/money";
import type { TransactionRow } from "@/hooks/use-data";

/** What to do with a tapped transaction: one sheet for the whole list, in reach of the thumb. */
export function TransactionActions({
  tx,
  title,
  onClose,
  onEdit,
  onDelete,
}: {
  tx: TransactionRow | null;
  title: string;
  onClose: () => void;
  onEdit: (tx: TransactionRow) => void;
  onDelete: (tx: TransactionRow) => void;
}) {
  const money = useMoney();
  // Keeps its words while it slides away.
  const [shown, setShown] = React.useState({ tx, title });
  if (tx && shown.tx !== tx) setShown({ tx, title });
  const after = React.useRef<(() => void) | null>(null);
  const choose = (action: (tx: TransactionRow) => void) => {
    const chosen = shown.tx;
    if (!chosen) return;
    // The next dialog opens once this one has let go of the page.
    after.current = () => action(chosen);
    onClose();
  };
  const entry = shown.tx;
  return (
    <SheetPrimitive.Root open={tx !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetPrimitive.Portal>
        <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <SheetPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            if (!after.current) return;
            e.preventDefault();
            const next = after.current;
            after.current = null;
            next();
          }}
          className="safe-area-sheet-bottom fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[28px] bg-canvas px-4 pt-2 shadow-float outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom data-[state=closed]:duration-200 data-[state=open]:duration-300"
        >
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-foreground/15" aria-hidden />
          {entry ? (
            <div className="px-2 pb-4">
              <SheetPrimitive.Title className="truncate text-base font-semibold tracking-tight">{shown.title}</SheetPrimitive.Title>
              <p className="mt-1 truncate text-sm text-muted-foreground">
                <Masked className="tabular font-medium text-foreground">{money.format(Number(entry.amount))}</Masked>
                {" · "}
                {entry.account?.name ?? `${entry.fromAccount?.name ?? "?"} → ${entry.toAccount?.name ?? "?"}`}
                {" · "}
                {format(new Date(entry.occurredAt), "d MMM yyyy")}
              </p>
            </div>
          ) : null}
          <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            <button
              type="button"
              onClick={() => choose(onEdit)}
              className="flex h-14 w-full items-center gap-3 px-4 text-[15px] font-medium outline-none active:bg-muted focus-visible:bg-muted"
            >
              <Pencil className="h-[18px] w-[18px] text-muted-foreground" aria-hidden /> Edit
            </button>
            <button
              type="button"
              onClick={() => choose(onDelete)}
              className="flex h-14 w-full items-center gap-3 border-t border-border px-4 text-[15px] font-medium text-destructive outline-none active:bg-muted focus-visible:bg-muted"
            >
              <Trash2 className="h-[18px] w-[18px]" aria-hidden /> Delete
            </button>
          </div>
        </SheetPrimitive.Content>
      </SheetPrimitive.Portal>
    </SheetPrimitive.Root>
  );
}
