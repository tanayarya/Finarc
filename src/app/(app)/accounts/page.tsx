"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Plus, Search, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { AccountDialog } from "@/components/accounts/account-dialog";
import { AccountTile, BalanceSheetCard, CreditHealthCard } from "@/components/accounts/accounts-overview";
import { ACCOUNT_META, ACCOUNT_TYPES } from "@/components/accounts/account-meta";
import { Segmented } from "@/components/kit/segmented";
import { Masked, PrivacyProvider, useMoney } from "@/components/kit/money";
import { useAccounts, type AccountWithBalance } from "@/hooks/use-data";

const TYPE_META = ACCOUNT_META;

export default function AccountsPage() {
  return (
    <PrivacyProvider>
      <AccountsView />
    </PrivacyProvider>
  );
}

function AccountsView() {
  const money = useMoney();
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ACTIVE");
  const { data, isLoading } = useAccounts(statusFilter !== "ACTIVE");

  const allAccounts = data ?? [];
  const matchesSearchAndStatus = (a: AccountWithBalance) => {
    const matchesSearch =
      !search ||
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      (a.institution ?? "").toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "ALL" || (statusFilter === "ARCHIVED" ? a.archived : !a.archived);
    return matchesSearch && matchesStatus;
  };
  const accounts = allAccounts.filter(
    (a) => matchesSearchAndStatus(a) && (typeFilter === "ALL" || a.type === typeFilter),
  );

  const grouped = accounts.reduce<Record<string, AccountWithBalance[]>>((acc, a) => {
    (acc[a.type] ??= []).push(a);
    return acc;
  }, {});

  const activeAccounts = allAccounts.filter((a) => !a.archived);
  const totalAssets = activeAccounts.reduce((s, a) => {
    const balance = Number(a.balance);
    if (TYPE_META[a.type].asset) return s + balance;
    return balance < 0 ? s + Math.abs(balance) : s;
  }, 0);
  const totalLiab = activeAccounts
    .filter((a) => !TYPE_META[a.type].asset)
    .reduce((s, a) => s + Math.max(0, Number(a.balance)), 0);

  const counts = allAccounts.filter(matchesSearchAndStatus).reduce<Record<string, number>>((acc, a) => {
    acc[a.type] = (acc[a.type] ?? 0) + 1;
    return acc;
  }, {});
  const searchedTotal = Object.values(counts).reduce((s, n) => s + n, 0);
  const noAccountsAtAll = !isLoading && activeAccounts.length === 0 && statusFilter === "ACTIVE" && !search;
  const filtered = search !== "" || typeFilter !== "ALL";

  const newAccountButton = (label: string, compact = false) => (
    <AccountDialog
      trigger={
        <Button className={cn("gap-1.5", compact && "max-sm:h-10 max-sm:w-10 max-sm:rounded-full max-sm:px-0")} aria-label={compact ? label : undefined}>
          <Plus className="h-4 w-4" /> <span className={cn(compact && "max-sm:sr-only")}>{label}</span>
        </Button>
      }
    />
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 sm:items-end">
        {/* Phones: title and actions share one row; the description is for wider screens. */}
        <div className="min-w-0">
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Accounts</h2>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            Ledger-style accounts. Balances update only through transactions.
          </p>
        </div>
        {noAccountsAtAll ? null : newAccountButton("New account", true)}
      </div>

      {isLoading ? (
        <AccountsSkeleton />
      ) : noAccountsAtAll ? (
        <EmptyState
          art="cards"
          icon={<Wallet />}
          title="No accounts yet"
          description="Add your first savings, credit, loan, or investment account to start tracking."
          hints={[
            { icon: <TYPE_META.SAVINGS.Icon />, label: "Savings & cash" },
            { icon: <TYPE_META.CREDIT.Icon />, label: "Credit cards" },
            { icon: <TYPE_META.LOAN.Icon />, label: "Loans" },
            { icon: <TYPE_META.INVESTMENT.Icon />, label: "Investments" },
          ]}
          action={newAccountButton("Create account")}
        />
      ) : (
        <>
          {activeAccounts.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
              <BalanceSheetCard
                index={0}
                accounts={activeAccounts}
                totalAssets={totalAssets}
                totalLiabilities={totalLiab}
                className="xl:col-span-8"
              />
              <CreditHealthCard index={1} accounts={activeAccounts} className="xl:col-span-4" />
            </div>
          ) : null}

          {/* Filters: search + status share a row on phones; type gets its own. */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative order-1 min-w-0 flex-1 lg:w-[260px] lg:flex-none">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search accounts..."
                className="h-10 w-full rounded-full pl-10"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="order-3 w-full min-w-0 overflow-x-auto no-scrollbar lg:order-2 lg:w-auto lg:flex-1">
              <Segmented
                label="Account type"
                value={typeFilter}
                onChange={setTypeFilter}
                options={[
                  { value: "ALL", label: "All", count: searchedTotal },
                  ...ACCOUNT_TYPES.map((type) => ({
                    value: type,
                    label: TYPE_META[type].plural,
                    count: counts[type] ?? 0,
                  })),
                ]}
              />
            </div>
            <div className="order-2 shrink-0 lg:order-3">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-10 w-[120px] rounded-full" aria-label="Account status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="ARCHIVED">Archived</SelectItem>
                  <SelectItem value="ALL">All</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {accounts.length === 0 ? (
            <EmptyState
              art="list"
              icon={<Search />}
              title={statusFilter === "ARCHIVED" && !filtered ? "No archived accounts" : "No accounts match"}
              description={
                statusFilter === "ARCHIVED" && !filtered
                  ? "Accounts you archive keep their history and show up here."
                  : "Try a different name, or clear the filters to see every account."
              }
              action={
                filtered ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setTypeFilter("ALL");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            ACCOUNT_TYPES.map((type) => {
              const list = grouped[type] ?? [];
              if (list.length === 0) return null;
              const meta = TYPE_META[type];
              const groupTotal = list.reduce((s, a) => s + Number(a.balance), 0);
              return (
                <section key={type} className="space-y-3" aria-labelledby={`group-${type}`}>
                  <div className="flex items-center gap-2.5">
                    <meta.Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <h3 id={`group-${type}`} className="text-sm font-semibold">
                      {meta.plural}
                    </h3>
                    <span className="tabular rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {list.length}
                    </span>
                    <span className="h-px flex-1 bg-border" aria-hidden />
                    <Masked className="tabular text-xs font-medium text-muted-foreground">
                      {meta.asset ? "" : "Owed "}
                      {money.compact(groupTotal)}
                    </Masked>
                  </div>
                  <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {list.map((a, i) => (
                      <AccountTile
                        key={a.id}
                        account={a}
                        index={i}
                        shareOfAssets={
                          meta.asset && totalAssets > 0 && !a.archived
                            ? Math.max(0, Number(a.balance)) / totalAssets
                            : null
                        }
                      />
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </>
      )}
    </div>
  );
}

function AccountsSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading accounts">
      <div className="grid gap-4 md:gap-5 xl:grid-cols-12">
        <div className="shimmer h-[420px] rounded-card xl:col-span-8" />
        <div className="shimmer h-[420px] rounded-card xl:col-span-4" />
      </div>
      <div className="shimmer h-10 w-full max-w-[720px] rounded-full" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="shimmer h-[170px] rounded-card" />
        ))}
      </div>
    </div>
  );
}
