"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR, { mutate } from "swr";
import { ArrowLeft, Archive, ArchiveRestore, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TransactionDialog } from "@/components/transactions/transaction-dialog";
import { AccountEditDialog } from "@/components/accounts/account-edit-dialog";
import type { AccountPeriodInsights } from "@/components/accounts/account-insights";
import {
  ActivityHeatmapCard,
  BalanceHero,
  CategoriesCard,
  MoneyInCard,
  MovementCard,
  PeriodTiles,
  RecentActivityCard,
  StatusCard,
} from "@/components/accounts/account-detail";
import { useAccountLedger } from "@/components/accounts/use-account-ledger";
import { StatementsCard, UtilisationCard } from "@/components/accounts/card-cycles";
import { cn } from "@/lib/utils";
import { LoanPaymentsCard, LoanPayoffCard } from "@/components/accounts/loan-cards";
import { LoanPlanCard } from "@/components/accounts/loan-plan-card";
import { ACCOUNT_META } from "@/components/accounts/account-meta";
import { IconChip } from "@/components/kit/widget";
import { PrivacyProvider } from "@/components/kit/money";
import { buildRangeQuery, type RangeValue } from "@/components/dashboard/range-picker";
import { useConfirm } from "@/components/confirm-provider";
import { delJson, patchJson } from "@/lib/fetcher";
import type { TransactionRow as TxRow, AccountWithBalance } from "@/hooks/use-data";

interface DetailsResponse {
  account: AccountWithBalance & { createdAt: string; openingBalance: string; loanEndDate?: string | null; loanStartDate?: string | null; loanPrincipal?: string | null };
  balance: string;
  recentTransactions: TxRow[];
  insights: AccountPeriodInsights | null;
}

export default function AccountDetailPage() {
  const params = useParams<{ id: string }>();
  const [range, setRange] = React.useState<RangeValue>({ kind: "MONTH" });
  const rangeQuery = buildRangeQuery(range);
  const { data, isLoading } = useSWR<DetailsResponse>(`/api/accounts/${params.id}?${rangeQuery}`, {
    keepPreviousData: true,
  });
  const [editOpen, setEditOpen] = React.useState(false);
  const [txOpen, setTxOpen] = React.useState(false);
  const ledger = useAccountLedger(data?.account, data ? Number(data.balance) : 0, range);
  const confirm = useConfirm();

  // Changing the range keeps the page up; only the first load, or another account, starts blank.
  if (isLoading && data?.account.id !== params.id)
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading account">
        <div className="shimmer h-10 w-64 rounded-full" />
        <div className="grid gap-4 md:gap-5 xl:grid-cols-12">
          <div className="shimmer h-[380px] rounded-card xl:col-span-8" />
          <div className="shimmer h-[380px] rounded-card xl:col-span-4" />
        </div>
        <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="shimmer h-[104px] rounded-card" />
          ))}
        </div>
      </div>
    );

  if (!data)
    return (
      <EmptyState
        art="cards"
        title="Account not found"
        description="It may have been removed."
        action={
          <Button asChild variant="outline">
            <Link href="/accounts">Back to accounts</Link>
          </Button>
        }
      />
    );

  const a = data.account;
  const meta = ACCOUNT_META[a.type];
  const balance = Number(data.balance);

  const onArchive = async () => {
    const ok = await confirm({
      title: `Archive "${a.name}"?`,
      description:
        "The account will be hidden from lists but all transactions will be preserved. You can restore it later.",
      confirmLabel: "Archive",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await delJson(`/api/accounts/${a.id}`);
      toast.success("Account archived");
      mutate("/api/accounts");
      window.location.href = "/accounts";
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to archive");
    }
  };

  const onRestore = async () => {
    try {
      await patchJson(`/api/accounts/${a.id}`, { archived: false });
      toast.success("Account restored");
      mutate((key) => typeof key === "string" && key.startsWith("/api/accounts"), undefined, { revalidate: true });
      mutate(`/api/accounts/${a.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to restore");
    }
  };

  return (
    <PrivacyProvider>
      <div className="space-y-5">
        {/* Phones: back on the left, the main action and a menu on the right;
            the account's name sits on its own row underneath. */}
        <div className="-mb-2 flex items-center justify-between gap-2 sm:hidden">
          <Button asChild variant="ghost" size="icon" className="-ml-2 h-10 w-10 rounded-full">
            <Link href="/accounts">
              <ArrowLeft className="h-5 w-5" />
              <span className="sr-only">Back to accounts</span>
            </Link>
          </Button>
          <div className="flex items-center gap-2">
            {a.archived ? null : (
              <Button className="h-9 gap-1.5 rounded-full px-3.5" onClick={() => setTxOpen(true)}>
                <Plus className="h-4 w-4" /> Record
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label="Account actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[11rem]">
                <DropdownMenuItem onSelect={() => window.setTimeout(() => setEditOpen(true))}>
                  <Pencil className="mr-2 h-4 w-4" /> Edit account
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {a.archived ? (
                  <DropdownMenuItem onSelect={() => void onRestore()}>
                    <ArchiveRestore className="mr-2 h-4 w-4" /> Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    // Let the menu close before the confirm dialog takes focus.
                    onSelect={() => window.setTimeout(() => void onArchive())}
                    className="text-destructive"
                  >
                    <Archive className="mr-2 h-4 w-4" /> Archive
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button asChild variant="outline" size="icon" className="h-10 w-10 shrink-0 max-sm:hidden">
              <Link href="/accounts">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back</span>
              </Link>
            </Button>
            <IconChip icon={<meta.Icon />} tint={meta.tint} />
            <div className="min-w-0">
              <h2 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.025em] md:text-[26px]">
                {a.name}
              </h2>
              <p className="flex items-center gap-2 truncate text-xs text-muted-foreground">
                {meta.label}
                {a.institution ? ` · ${a.institution}` : ""}
                {a.archived ? (
                  <span className="rounded-full bg-caution-fill/15 px-2 py-0.5 text-[10px] font-semibold text-caution">
                    Archived
                  </span>
                ) : null}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 max-sm:hidden">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10"
                  onClick={() => setEditOpen(true)}
                  aria-label="Edit account"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Edit account</TooltipContent>
            </Tooltip>
            {a.archived ? (
              <Button variant="outline" className="h-10 gap-2" onClick={onRestore}>
                <ArchiveRestore className="h-4 w-4" /> Restore
              </Button>
            ) : (
              <>
                <Button variant="outline" className="h-10 gap-2" onClick={onArchive}>
                  <Archive className="h-4 w-4" /> Archive
                </Button>
                <Button className="h-10 gap-1.5" onClick={() => setTxOpen(true)}>
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Record transaction</span>
                  <span className="sm:hidden">Record</span>
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
          <BalanceHero
            account={a}
            balance={balance}
            ledger={ledger}
            range={range}
            onRangeChange={setRange}
            className="xl:col-span-8"
          />
          <StatusCard account={a} balance={balance} insights={data.insights} className="xl:col-span-4" />
        </div>

        <PeriodTiles account={a} balance={balance} insights={data.insights} ledger={ledger} />
        {/* Two independent columns: each card keeps its own height, so a card
            growing (more statements, "Show more") never stretches its neighbour. */}
        <div
          className={cn(
            "grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12",
            // A loan has one card on each side; those two do line up.
            a.type === "LOAN" ? "items-stretch" : "items-start",
          )}
        >
          <div className="flex min-w-0 flex-col gap-4 md:gap-5 xl:col-span-7">
            {a.type === "CREDIT" ? (
              <>
                <UtilisationCard accountId={a.id} index={7} />
                <MovementCard account={a} ledger={ledger} />
                <ActivityHeatmapCard account={a} ledger={ledger} />
              </>
            ) : a.type === "LOAN" ? (
              <LoanPaymentsCard account={a} className="flex-1" />
            ) : (
              <>
                <MovementCard account={a} ledger={ledger} />
                <ActivityHeatmapCard account={a} ledger={ledger} />
              </>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4 md:gap-5 xl:col-span-5">
            {a.type === "CREDIT" ? (
              <>
                <StatementsCard accountId={a.id} onEdit={() => setEditOpen(true)} index={6} />
                <CategoriesCard ledger={ledger} insights={data.insights} />
              </>
            ) : a.type === "LOAN" ? (
              <LoanPayoffCard account={a} balance={balance} className="flex-1" />
            ) : (
              <>
                <CategoriesCard ledger={ledger} insights={data.insights} />
                <MoneyInCard ledger={ledger} />
              </>
            )}
          </div>
        </div>

        {a.type === "LOAN" ? <LoanPlanCard account={a} balance={balance} index={8} /> : null}

        <RecentActivityCard transactions={data.recentTransactions} wide />

        <AccountEditDialog open={editOpen} onOpenChange={setEditOpen} account={a} />
        <TransactionDialog
          open={txOpen}
          onOpenChange={setTxOpen}
          defaultAccountId={a.id}
          defaultType={a.type === "CREDIT" ? "EXPENSE" : undefined}
        />

        <p className="text-center text-xs text-muted-foreground">
          Account created {format(new Date(a.createdAt), "PP")}
        </p>
      </div>
    </PrivacyProvider>
  );
}
