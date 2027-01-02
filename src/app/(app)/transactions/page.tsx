"use client";

import * as React from "react";
import { mutate } from "swr";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarIcon, Plus, Receipt, Search, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { RangeCalendar, usePreloadRangeCalendar } from "@/components/ui/range-calendar-lazy";
import { spanLabel, type DaySpan } from "@/lib/day-span";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { TransactionDialog } from "@/components/transactions/transaction-dialog";
import { DuesTab } from "@/components/transactions/dues-tab";
import {
  FlowRaceCard,
  TransactionList,
  WhereItWentCard,
  useTransactionSummary,
} from "@/components/transactions/transactions-overview";
import { Segmented } from "@/components/kit/segmented";
import { PrivacyProvider } from "@/components/kit/money";
import { useConfirm } from "@/components/confirm-provider";
import { useCurrency } from "@/components/currency-provider";
import { useAppSettings } from "@/hooks/use-settings";
import { useAccounts } from "@/hooks/use-data";
import { LoadMore } from "@/components/transactions/load-more";
import { useTransactionPages } from "@/components/transactions/use-transaction-pages";
import { useIsPhone } from "@/hooks/use-is-phone";
import { delJson } from "@/lib/fetcher";
import { financeDayOf, rangeForKind } from "@/lib/finance/dates";
import { cn } from "@/lib/utils";
import type { TransactionRow } from "@/hooks/use-data";

const TYPE_LABELS = {
  INCOME: "Income",
  EXPENSE: "Expense",
  TRANSFER: "Transfer",
  CREDIT_PAYMENT: "Credit payment",
  LOAN_PAYMENT: "Loan payment",
} as const;

export default function TransactionsPage() {
  return (
    <PrivacyProvider>
      <TransactionsView />
    </PrivacyProvider>
  );
}

function TransactionsView() {
  const { data: accounts } = useAccounts();
  const confirm = useConfirm();
  const { formatCurrency } = useCurrency();
  const { defaultAccountId: defaultAccId } = useAppSettings();
  const [tab, setTab] = React.useState("transactions");
  // Deep link: /transactions?tab=dues opens the Dues tab (used by the bills calendar).
  React.useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "dues") setTab("dues");
  }, []);
  const [open, setOpen] = React.useState(false);
  const [editTx, setEditTx] = React.useState<TransactionRow | null>(null);
  const [type, setType] = React.useState<string>("");
  const [accountId, setAccountId] = React.useState<string>("");
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [dates, setDates] = React.useState<DaySpan | null>(null);
  const [datesOpen, setDatesOpen] = React.useState(false);
  usePreloadRangeCalendar();
  const [page, setPage] = React.useState(0);
  const flowing = useIsPhone();
  const listRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  // From the start of the first day to the end of the last, so both days count.
  const period = React.useMemo(
    () => (dates ? rangeForKind("CUSTOM", { from: financeDayOf(dates.from), to: financeDayOf(dates.to) }) : null),
    [dates],
  );

  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (accountId) params.set("accountId", accountId);
  if (debounced) params.set("search", debounced);
  if (period) {
    params.set("from", period.from.toISOString());
    params.set("to", period.to.toISOString());
  }

  const { data, isLoading, pageSize, hasMore, waiting, failed, retry, more } = useTransactionPages(
    params.toString(),
    page,
    flowing,
  );
  const turnPage = (to: number) => {
    setPage(to);
    // The next page reads from its top, not from where the buttons were.
    listRef.current?.scrollIntoView({ block: "start" });
  };
  const summary = useTransactionSummary({ type, accountId, search: debounced }, period);

  const onDelete = async (tx: TransactionRow) => {
    const ok = await confirm({
      title: "Delete this transaction?",
      description: `This will permanently remove the ${TYPE_LABELS[tx.type].toLowerCase()} of ${formatCurrency(tx.amount)}${tx.description ? ` — "${tx.description}"` : ""}. Account balances and budget usage will be recalculated.`,
      confirmLabel: "Delete",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await delJson(`/api/transactions/${tx.id}`);
      toast.success("Transaction deleted");
      mutate(
        (key) =>
          typeof key === "string" &&
          (key.startsWith("/api/transactions") ||
            key.startsWith("/api/accounts") ||
            key.startsWith("/api/budgets") ||
            key.startsWith("/api/dashboard")),
        undefined,
        { revalidate: true },
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    }
  };

  const onEdit = (tx: TransactionRow) => {
    setEditTx(tx);
  };

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const filtersActive = Boolean(type || accountId || debounced || dates);
  const nothingYet = !isLoading && !!data && total === 0 && !filtersActive;
  const clearFilters = () => {
    setType("");
    setAccountId("");
    setSearch("");
    setDebounced("");
    setDates(null);
    setPage(0);
  };

  const recordButton = (label: string) => (
    <Button className="gap-1.5" onClick={() => setOpen(true)}>
      <Plus className="h-4 w-4" /> {label}
    </Button>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 sm:items-end">
        {/* Phones: title and actions share one row; the description is for wider screens. */}
        <div className="min-w-0">
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Transactions</h2>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            All movement of money: income, expenses, transfers, credit and loan payments.
          </p>
        </div>
        {tab === "transactions" && nothingYet ? null : (
          // Phones add from the tab bar's + button.
          <div className="max-sm:hidden">{recordButton("Record transaction")}</div>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="dues">Dues & Receivables</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="mt-5 space-y-5">
          {nothingYet ? (
            <EmptyState
              art="list"
              icon={<Receipt />}
              title="No transactions yet"
              description="Record income, spending and transfers to see where your money goes."
              hints={[
                { icon: <ArrowDownLeft />, label: "Income" },
                { icon: <ArrowUpRight />, label: "Expenses" },
                { icon: <ArrowLeftRight />, label: "Transfers" },
              ]}
              action={recordButton("Record your first transaction")}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
                <FlowRaceCard summary={summary} className="xl:col-span-8" />
                <WhereItWentCard summary={summary} className="xl:col-span-4" />
              </div>

              {/* Filters: search + account + dates share a row on phones; type gets its own. */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative order-1 w-full sm:w-auto sm:min-w-[260px] sm:flex-1 xl:w-[310px] xl:flex-none">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search description, category, amount"
                    className="h-10 w-full rounded-full pl-10"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(0);
                    }}
                  />
                </div>
                <div className="order-3 w-full min-w-0 overflow-x-auto no-scrollbar xl:order-2 xl:w-auto xl:flex-1">
                  <Segmented
                    label="Transaction type"
                    value={type || "ALL"}
                    onChange={(v) => {
                      setType(v === "ALL" ? "" : v);
                      setPage(0);
                    }}
                    options={[
                      { value: "ALL", label: "All types" },
                      { value: "INCOME", label: "Income" },
                      { value: "EXPENSE", label: "Expense" },
                      { value: "TRANSFER", label: "Transfer" },
                      { value: "CREDIT_PAYMENT", label: "Credit payment" },
                      { value: "LOAN_PAYMENT", label: "Loan payment" },
                    ]}
                  />
                </div>
                <div className="order-2 flex min-w-0 flex-1 items-center gap-3 sm:flex-none xl:order-3">
                  <Select
                    value={accountId || "ALL"}
                    onValueChange={(v) => {
                      setAccountId(v === "ALL" ? "" : v);
                      setPage(0);
                    }}
                  >
                    <SelectTrigger
                      className="h-10 min-w-0 flex-1 rounded-full sm:w-[180px] sm:flex-none"
                      aria-label="Account"
                    >
                      <SelectValue placeholder="All accounts" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All accounts</SelectItem>
                      {(accounts ?? []).map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Popover open={datesOpen} onOpenChange={setDatesOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn("h-10 shrink-0 gap-1.5 rounded-full px-3.5", dates && "border-foreground/30")}
                      >
                        <CalendarIcon className="h-4 w-4" />
                        <span className="max-sm:sr-only">{dates ? spanLabel(dates) : "Date range"}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-auto p-0">
                      <RangeCalendar
                        value={dates ?? undefined}
                        onSelect={(span) => {
                          setDates(span);
                          setPage(0);
                          setDatesOpen(false);
                        }}
                        footer={
                          dates ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDates(null);
                                setPage(0);
                                setDatesOpen(false);
                              }}
                            >
                              Clear dates
                            </Button>
                          ) : null
                        }
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <section ref={listRef} className="surface scroll-mt-4 p-3 md:p-4" aria-label="Transaction list">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 pt-1">
                  <p className="text-sm font-semibold">
                    {filtersActive ? "Matching transactions" : "All transactions"}
                    {data ? (
                      <span className="tabular ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {total}
                      </span>
                    ) : null}
                  </p>
                  {filtersActive ? (
                    <Button variant="ghost" size="sm" className="h-8 gap-1 rounded-full" onClick={clearFilters}>
                      <X className="h-3.5 w-3.5" /> Clear filters
                    </Button>
                  ) : null}
                </div>

                {isLoading ? (
                  <div className="space-y-2 px-1" aria-busy="true" aria-label="Loading transactions">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="shimmer h-14 rounded-2xl" />
                    ))}
                  </div>
                ) : !data || data.items.length === 0 ? (
                  <EmptyState
                    bare
                    art="list"
                    icon={<Search />}
                    title="Nothing matches these filters"
                    description="Try a different search, type, account or date range."
                    action={
                      <Button variant="outline" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <TransactionList
                    items={data.items}
                    runningBalances={data.runningBalances}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                )}

                {data && flowing && data.total > pageSize ? (
                  hasMore ? (
                    <LoadMore key={data.items.length} waiting={waiting} failed={failed} onMore={more} onRetry={retry} />
                  ) : (
                    <p className="py-5 text-center text-xs text-muted-foreground">All {data.total} shown</p>
                  )
                ) : null}

                {data && !flowing && data.total > pageSize ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 pt-3 text-sm text-muted-foreground">
                    <span className="tabular">
                      Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, data.total)} of {data.total}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        disabled={page === 0}
                        onClick={() => turnPage(Math.max(0, page - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        disabled={page >= totalPages - 1}
                        onClick={() => turnPage(page + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                ) : null}
              </section>
            </>
          )}
        </TabsContent>

        <TabsContent value="dues" className="mt-5">
          <DuesTab />
        </TabsContent>
      </Tabs>

      {/* Create dialog */}
      <TransactionDialog open={open} onOpenChange={setOpen} defaultAccountId={defaultAccId} />
      {/* Edit dialog */}
      <TransactionDialog
        open={Boolean(editTx)}
        onOpenChange={(o) => {
          if (!o) setEditTx(null);
        }}
        editTransaction={editTx}
      />
    </div>
  );
}
