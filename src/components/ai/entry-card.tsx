"use client";

import * as React from "react";
import useSWR, { mutate } from "swr";
import { motion, useReducedMotion } from "motion/react";
import { format, isToday, isYesterday } from "date-fns";
import { Pencil, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Amount } from "@/components/kit/money";
import { TransactionDialog } from "@/components/transactions/transaction-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAccounts, useCategories, type TransactionRow } from "@/hooks/use-data";
import { ApiError, delJson, fetcher, patchJson } from "@/lib/fetcher";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const TITLE: Record<TransactionRow["type"], string> = {
  EXPENSE: "Expense",
  INCOME: "Income",
  TRANSFER: "Transfer",
  CREDIT_PAYMENT: "Card payment",
  LOAN_PAYMENT: "Loan payment",
};

/** Everything that shows money reads it again. */
export function refreshMoney() {
  return mutate(
    (key) => typeof key === "string" && /^\/api\/(transactions|accounts|budgets|dashboard|commitments|reports|bills)/.test(key),
    undefined,
    { revalidate: true },
  );
}

const when = (date: Date) => (isToday(date) ? "Today" : isYesterday(date) ? "Yesterday" : format(date, "d MMM yyyy"));

/** Undefined while it loads, null once the entry is gone. */
async function readEntry(url: string): Promise<TransactionRow | null> {
  try {
    return await fetcher<TransactionRow>(url);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * Something the assistant just saved. It is already in the books, so nothing
 * here asks to confirm: undo takes it out, and the two things it may have
 * guessed, the category and the account, change in place.
 */
export function EntryCard({ id, delay = 0 }: { id: string; delay?: number }) {
  const reduce = useReducedMotion();
  const { data: entry, error, mutate: reload } = useSWR<TransactionRow | null>(`/api/transactions/${id}`, readEntry);
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const { data: accounts } = useAccounts();
  const plain = entry?.type === "EXPENSE" || entry?.type === "INCOME";
  const { data: categories } = useCategories(entry?.type === "INCOME" ? "INCOME" : "EXPENSE");

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      haptic("success");
      await refreshMoney();
    } catch (e) {
      haptic("error");
      toast.error(e instanceof Error ? e.message : "Couldn't change it");
    } finally {
      setBusy(false);
    }
  };

  if (error && entry === undefined) {
    return (
      <p className="rounded-[22px] bg-card px-4 py-3.5 text-sm text-muted-foreground md:bg-muted/60">
        It is saved, but couldn&apos;t be shown here. You will find it in Transactions.
      </p>
    );
  }
  if (entry === undefined) return <div className="shimmer h-[168px] rounded-[22px]" aria-busy="true" aria-label="Loading the entry" />;
  if (entry === null) {
    return <p className="rounded-[22px] bg-card px-4 py-3.5 text-sm text-muted-foreground md:bg-muted/60">Removed. Nothing was kept.</p>;
  }

  const usable = (accounts ?? []).filter((a) =>
    entry.type === "INCOME" ? a.type !== "LOAN" : ["SAVINGS", "CASH", "CREDIT"].includes(a.type),
  );
  return (
    <motion.section
      aria-label={`${TITLE[entry.type]} saved`}
      initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay }}
      className={cn("rounded-[22px] bg-card p-4 transition-opacity md:bg-muted/60", busy && "pointer-events-none opacity-60")}
    >
      <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted-foreground">
        <h4>{TITLE[entry.type]}</h4>
        <span>{when(new Date(entry.occurredAt))}</span>
      </div>
      <Amount value={entry.amount} className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.035em]" />
      <p className="mt-2 truncate text-sm text-muted-foreground">
        {plain ? entry.description || "No description" : `${entry.fromAccount?.name ?? ""} → ${entry.toAccount?.name ?? ""}`}
      </p>

      {plain ? (
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <Pick
            label="Category"
            value={entry.category?.id}
            placeholder="No category"
            options={categories ?? []}
            current={entry.category}
            onPick={(categoryId) => act(() => patchJson(`/api/transactions/${id}`, { categoryId }))}
          />
          <Pick
            label="Account"
            value={entry.account?.id}
            placeholder="Account"
            options={usable}
            current={entry.account}
            onPick={(accountId) => act(() => patchJson(`/api/transactions/${id}/account`, { accountId }))}
          />
        </div>
      ) : null}

      <div className="mt-2.5 flex gap-2">
        <CardButton onClick={() => act(() => delJson(`/api/transactions/${id}`))}>
          <Undo2 className="h-4 w-4" aria-hidden /> Undo
        </CardButton>
        <CardButton onClick={() => setEditing(true)}>
          <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
        </CardButton>
      </div>
      <TransactionDialog
        open={editing}
        onOpenChange={(open) => {
          setEditing(open);
          if (!open) void reload();
        }}
        editTransaction={entry}
      />
    </motion.section>
  );
}

function CardButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-medium outline-none ring-1 ring-inset ring-border transition-[transform,background-color] hover:bg-foreground/[0.04] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}

function Pick({
  label,
  value,
  placeholder,
  options,
  current,
  onPick,
}: {
  label: string;
  value?: string;
  placeholder: string;
  options: Array<{ id: string; name: string }>;
  current: { id: string; name: string } | null;
  onPick: (id: string) => void;
}) {
  // What is chosen stays listed even if it has been archived since.
  const all = current && !options.some((o) => o.id === current.id) ? [current, ...options] : options;
  return (
    <Select value={value ?? ""} onValueChange={(next) => next && next !== value && onPick(next)}>
      <SelectTrigger aria-label={label} className="h-10 min-w-0 rounded-full bg-transparent px-3.5 text-[13px] font-medium">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {all.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
