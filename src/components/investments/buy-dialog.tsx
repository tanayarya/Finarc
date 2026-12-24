"use client";

import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import { mutate } from "swr";
import { addMonths, format } from "date-fns";
import { Search, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/field-error";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { postJson, fetcher } from "@/lib/fetcher";
import { useAccounts } from "@/hooks/use-data";
import { fundsErrorMessage, useFundsCheck } from "@/hooks/use-funds-check";
import { useAppSettings } from "@/hooks/use-settings";
import { useCurrency } from "@/components/currency-provider";
import { ASSET_CLASS_LIST, isSipEligible, getTypeForAssetClass } from "@/lib/finance/asset-classes";

interface SearchResult { symbol: string; name: string; exchange?: string; type: string }

interface FormValues {
  assetClass: string;
  symbol: string;
  name: string;
  units: string;
  pricePerUnit: string;
  occurredAt: Date;
  accountId: string;
  notes: string;
  interestRate: string;
  interestFreq: string;
  maturityDate: string;
  bondPayoutDay: string;
  bondTdsRate: string;
  isRecurring: boolean;
  sipAmount: string;
  sipFrequency: string;
}

export function BuyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: accounts } = useAccounts();
  const { defaultInvestmentAccountId } = useAppSettings();
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<SearchResult[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [skipTransaction, setSkipTransaction] = React.useState(false);
  const [fetchingPrice, setFetchingPrice] = React.useState(false);
  // Missing fields are pointed out only after a first try to save.
  const [tried, setTried] = React.useState(false);
  const [serverFundsError, setServerFundsError] = React.useState<string | null>(null);
  const { formatCurrency } = useCurrency();

  const form = useForm<FormValues>({
    defaultValues: getDefaults(),
  });

  const assetClass = form.watch("assetClass");
  const isRecurring = form.watch("isRecurring");
  const behaviorType = getTypeForAssetClass(assetClass);
  const sipEligible = isSipEligible(assetClass);
  const isFixedIncome = ["BOND", "FIXED_DEPOSIT"].includes(assetClass);
  const isBond = assetClass === "BOND";
  const isPF = assetClass === "PROVIDENT_FUND";
  const isRD = assetClass === "RECURRING_DEPOSIT";
  const isCommodity = ["GOLD", "SILVER"].includes(assetClass);
  const needsSearch = ["STOCKS_INDIA", "STOCKS_US", "ETF", "MUTUAL_FUND"].includes(assetClass);

  // What this purchase takes out of the account today. Existing holdings and SIPs take nothing now.
  const accountId = form.watch("accountId");
  const units = Number(form.watch("units")) || 0;
  const pricePerUnit = Number(form.watch("pricePerUnit")) || 0;
  const amount = isRD || isPF || isFixedIncome ? units : units * pricePerUnit;
  const cost = isRD || (!isRecurring && !skipTransaction) ? amount : 0;
  const funds = useFundsCheck(accountId, cost);
  const fundsError = funds.error ?? serverFundsError;
  React.useEffect(() => setServerFundsError(null), [cost, accountId]);

  const occurredAt = form.watch("occurredAt");
  const maturityDate = form.watch("maturityDate");
  const paysOnMaturity = isRD || (isFixedIncome && form.watch("interestFreq") === "ON_MATURITY");
  const maturityMissing = paysOnMaturity && !maturityDate;
  const maturityTooEarly =
    (isRD || isFixedIncome) && Boolean(maturityDate) && new Date(maturityDate) <= new Date(occurredAt);
  const maturityError = maturityTooEarly
    ? "Must be after the purchase date"
    : maturityMissing && tried
      ? "Pick the maturity date"
      : null;
  const rate = Number(form.watch("interestRate")) || 0;
  const maturityDays = maturityDate ? Math.round((new Date(maturityDate).getTime() - new Date(occurredAt).getTime()) / 86_400_000) : 0;
  const maturityValue =
    assetClass === "FIXED_DEPOSIT" && paysOnMaturity && units > 0 && rate > 0 && maturityDays > 0
      ? units + (units * rate * maturityDays) / 36_500
      : null;

  // On phones the option list opens over the save button; a tap that closes a
  // list must never carry through and save the form.
  const listClosedAt = React.useRef(0);
  const onListOpenChange = (listOpen: boolean) => {
    if (!listOpen) listClosedAt.current = Date.now();
  };

  const refresh = () => {
    mutate("/api/investments");
    mutate("/api/recurring");
    mutate(
      (key) =>
        typeof key === "string" &&
        ["/api/accounts", "/api/dashboard", "/api/transactions", "/api/commitments"].some((p) => key.startsWith(p)),
      undefined,
      { revalidate: true },
    );
  };
  const showError = (e: unknown) => {
    const message = fundsErrorMessage(e);
    if (message) setServerFundsError(message);
    else toast.error(e instanceof Error ? e.message : "Failed");
  };

  React.useEffect(() => {
    if (open) {
      form.reset({ ...getDefaults(), accountId: defaultInvestmentAccountId ?? "" });
      setSearchQuery("");
      setSearchResults([]);
      setSkipTransaction(false);
      setTried(false);
      setServerFundsError(null);
    }
  }, [open, form]);

  // Reset recurring when switching to non-SIP-eligible asset class
  // Only reset search when the asset class actually changes (not on toggle)
  const prevAssetClass = React.useRef(assetClass);
  React.useEffect(() => {
    if (prevAssetClass.current !== assetClass) {
      // Asset class changed — reset everything
      if (!sipEligible) {
        form.setValue("isRecurring", false);
      }
      setSearchQuery("");
      setSearchResults([]);
      form.setValue("symbol", "");
      form.setValue("name", "");
      form.setValue("units", "");
      form.setValue("pricePerUnit", "");
      form.setValue("sipAmount", "");
      form.setValue("interestRate", "");
      form.setValue("maturityDate", "");
      setTried(false);
      prevAssetClass.current = assetClass;
    }
  }, [assetClass, sipEligible, form]);

  const onSearch = React.useCallback(async (q: string) => {
    setSearchQuery(q);
    if (q.length < 2) { setSearchResults([]); return; }
    setSearching(true);
    try {
      const searchType = behaviorType === "MUTUAL_FUND" ? "MUTUAL_FUND" : "STOCK";
      const results = await fetcher<SearchResult[]>(`/api/investments/search?q=${encodeURIComponent(q)}&type=${searchType}`);
      setSearchResults(results);
    } catch { setSearchResults([]); }
    finally { setSearching(false); }
  }, [behaviorType]);

  const onSelectResult = (r: SearchResult) => {
    form.setValue("symbol", r.symbol);
    form.setValue("name", r.name);
    setSearchQuery(r.name);
    setSearchResults([]);
  };

  const onFetchPrice = async () => {
    const symbol = form.getValues("symbol");
    if (!symbol) { toast.error("Select an instrument first"); return; }
    setFetchingPrice(true);
    try {
      const type = behaviorType === "MUTUAL_FUND" ? "MUTUAL_FUND" : assetClass === "GOLD" ? "GOLD" : assetClass === "SILVER" ? "SILVER" : "STOCK";
      const res = await fetch(`/api/investments/price?symbol=${encodeURIComponent(symbol)}&type=${type}`);
      const json = await res.json();
      if (json.data?.price) {
        form.setValue("pricePerUnit", json.data.price.toFixed(2));
        toast.success(`Current price: ${json.data.price.toFixed(2)}`);
      } else {
        toast.error("Could not fetch price");
      }
    } catch { toast.error("Failed to fetch price"); }
    finally { setFetchingPrice(false); }
  };

  const save = form.handleSubmit(async (values) => {
    setTried(true);
    if (!values.accountId) { toast.error("Select an account"); return; }
    if (funds.error) { form.setFocus("units"); return; }

    const type = getTypeForAssetClass(values.assetClass);

    // Recurring Deposit: first installment now, future monthly installments until maturity.
    if (values.assetClass === "RECURRING_DEPOSIT") {
      if (!values.units || Number(values.units) <= 0) { toast.error("Enter monthly RD installment"); return; }
      if (!values.interestRate || Number(values.interestRate) <= 0) { toast.error("Enter RD interest rate"); return; }
      if (maturityMissing || maturityTooEarly) return;
      try {
        const holdingName = values.name || "Recurring Deposit";
        const investment = await postJson<{ holdingId: string }>("/api/investments", {
          type: "FIXED_DEPOSIT",
          assetClass: "RECURRING_DEPOSIT",
          symbol: values.symbol || holdingName.replace(/\s+/g, "-").toUpperCase(),
          name: holdingName,
          units: values.units,
          pricePerUnit: 1,
          occurredAt: values.occurredAt,
          accountId: values.accountId,
          interestRate: Number(values.interestRate),
          interestFreq: "ON_MATURITY",
          maturityDate: values.maturityDate,
          applyCharges: false,
          skipTransaction: false,
        });
        await postJson("/api/recurring", {
          name: `RD: ${holdingName}`,
          type: "EXPENSE",
          amount: values.units,
          frequency: "MONTHLY",
          interval: 1,
          startDate: addMonths(values.occurredAt, 1),
          endDate: values.maturityDate,
          description: `Recurring deposit installment for ${holdingName}`,
          accountId: values.accountId,
          holdingId: investment.holdingId,
        });
        toast.success("Recurring deposit set up");
        onOpenChange(false);
        refresh();
      } catch (e) { showError(e); }
      return;
    }

    // Recurring SIP/PF
    if (values.isRecurring && sipEligible) {
      if (!values.sipAmount || Number(values.sipAmount) <= 0) { toast.error("Enter recurring amount"); return; }
      try {
        // Determine the symbol for this holding
        const holdingSymbol = values.symbol || values.assetClass;
        const holdingName = values.name || getAssetLabel(values.assetClass);

        const investment = await postJson<{ holdingId: string }>("/api/investments", {
          type,
          assetClass: values.assetClass,
          symbol: holdingSymbol,
          name: holdingName,
          units: 0,
          pricePerUnit: 0,
          occurredAt: values.occurredAt,
          accountId: values.accountId,
          applyCharges: false,
          skipTransaction: true,
          skipTrade: true,
        });

        await postJson("/api/recurring", {
          name: `${isPF ? "PF" : "SIP"}: ${holdingName}`,
          type: "EXPENSE",
          amount: values.sipAmount,
          frequency: values.sipFrequency,
          interval: 1,
          startDate: values.occurredAt,
          description: `Recurring ${getAssetLabel(values.assetClass)} contribution`,
          accountId: values.accountId,
          holdingId: investment.holdingId,
        });

        toast.success(isPF ? "PF contribution set up" : "Recurring investment set up");
        onOpenChange(false);
        refresh();
      } catch (e) { showError(e); }
      return;
    }

    // One-time PF
    if (isPF) {
      if (!values.units || Number(values.units) <= 0) { toast.error("Enter PF balance"); return; }
      try {
        await postJson("/api/investments", {
          type: "PROVIDENT_FUND",
          assetClass: values.assetClass,
          symbol: values.assetClass,
          name: values.name || "Provident Fund",
          units: 1,
          pricePerUnit: values.units,
          occurredAt: values.occurredAt,
          accountId: values.accountId,
          interestRate: values.interestRate ? Number(values.interestRate) : undefined,
          applyCharges: false, skipTransaction,
        });
        toast.success("PF balance recorded");
        onOpenChange(false);
        refresh();
      } catch (e) { showError(e); }
      return;
    }

    // One-time commodity (gold/silver physical)
    if (isCommodity) {
      if (!values.units || Number(values.units) <= 0) { toast.error("Enter weight in grams"); return; }
      if (!values.pricePerUnit || Number(values.pricePerUnit) <= 0) { toast.error("Enter price per gram"); return; }
      try {
        await postJson("/api/investments", {
          type: "COMMODITY",
          assetClass: values.assetClass,
          symbol: values.assetClass === "GOLD" ? "GOLD" : "SILVER",
          name: values.name || (values.assetClass === "GOLD" ? "Physical Gold" : "Physical Silver"),
          units: values.units,
          pricePerUnit: values.pricePerUnit,
          occurredAt: values.occurredAt,
          accountId: values.accountId,
          applyCharges: false, skipTransaction,
        });
        toast.success("Commodity recorded");
        onOpenChange(false);
        refresh();
      } catch (e) { showError(e); }
      return;
    }

    // One-time fixed income: bonds and fixed deposits are entered as a single amount.
    if (isFixedIncome) {
      if (!values.units || Number(values.units) <= 0) { toast.error("Enter valid amount"); return; }
      if (maturityMissing || maturityTooEarly) return;
      const holdingName = values.name.trim() || (isBond ? "Bond" : "Fixed Deposit");
      try {
        await postJson("/api/investments", {
          type,
          assetClass: values.assetClass,
          symbol: values.symbol || holdingName.replace(/\s+/g, "-").toUpperCase(),
          name: holdingName,
          units: values.units,
          pricePerUnit: 1,
          occurredAt: values.occurredAt,
          accountId: values.accountId,
          notes: values.notes || undefined,
          interestRate: values.interestRate ? Number(values.interestRate) : undefined,
          interestFreq: values.interestFreq,
          maturityDate: values.maturityDate || undefined,
          bondPayoutDay: values.assetClass === "BOND" && ["MONTHLY", "QUARTERLY"].includes(values.interestFreq) && values.bondPayoutDay
            ? Number(values.bondPayoutDay)
            : undefined,
          bondTdsRate: values.assetClass === "BOND" && values.bondTdsRate !== "" ? Number(values.bondTdsRate) : undefined,
          applyCharges: false,
          skipTransaction,
        });
        toast.success("Investment recorded");
        onOpenChange(false);
        refresh();
      } catch (e) { showError(e); }
      return;
    }

    // Standard: stocks, MF, ETF, bonds, FD
    if (needsSearch && !values.symbol) { toast.error("Search and select an instrument"); return; }
    if (!values.units || Number(values.units) <= 0) { toast.error("Enter valid units/amount"); return; }
    if (!values.pricePerUnit || Number(values.pricePerUnit) <= 0) { toast.error("Enter valid price"); return; }

    try {
      await postJson("/api/investments", {
        type,
        assetClass: values.assetClass,
        symbol: values.symbol || values.name.replace(/\s+/g, "-").toUpperCase(),
        name: values.name,
        units: values.units,
        pricePerUnit: values.pricePerUnit,
        occurredAt: values.occurredAt,
        accountId: values.accountId,
          notes: values.notes || undefined,
          interestRate: values.interestRate ? Number(values.interestRate) : undefined,
          interestFreq: undefined,
          maturityDate: undefined,
        applyCharges: type === "STOCK" && !skipTransaction,
        skipTransaction,
      });
      toast.success("Investment recorded");
      onOpenChange(false);
      refresh();
    } catch (e) { showError(e); }
  });
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    if (Date.now() - listClosedAt.current < 400) {
      event.preventDefault();
      return;
    }
    return save(event);
  };

  const showsPayoutDay = isBond && ["MONTHLY", "QUARTERLY"].includes(form.watch("interestFreq"));
  const invalid = fundsError ? { "aria-invalid": true, "aria-describedby": "buy-funds" } : {};
  const investmentAccounts = (accounts ?? []).filter((a) => ["SAVINGS", "CASH", "INVESTMENT"].includes(a.type));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Add investment</DialogTitle>
          <DialogDescription>Record a purchase or set up a recurring SIP.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          {/* Asset class selector */}
          <div className="space-y-1.5">
            <Label>Asset class</Label>
            <Controller control={form.control} name="assetClass" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} onOpenChange={onListOpenChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ASSET_CLASS_LIST.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )} />
          </div>

          {/* SIP toggle — only for eligible classes */}
          {sipEligible && !isRD && (
            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <div>
                <p className="text-sm font-medium">{isRecurring ? "Recurring SIP" : "One-time purchase"}</p>
                <p className="text-xs text-muted-foreground">
                  {isRecurring ? "Auto-deduct on a schedule" : "Single buy at a specific price"}
                </p>
              </div>
              <Controller control={form.control} name="isRecurring" render={({ field }) => (
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              )} />
            </div>
          )}

          {/* Search for stocks/MF/ETF — show even in recurring mode for MF/ETF */}
          {needsSearch && (
            <div className="space-y-1.5">
              <Label>Search {assetClass === "MUTUAL_FUND" ? "mutual fund" : "stock / ETF"}</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-8" placeholder={assetClass === "MUTUAL_FUND" ? "Axis Bluechip..." : "RELIANCE, AAPL, GOLDBEES..."} value={searchQuery} onChange={(e) => onSearch(e.target.value)} />
              </div>
              {searchResults.length > 0 && (
                <ul className="max-h-40 overflow-y-auto rounded-md border bg-popover p-1 text-sm">
                  {searchResults.map((r) => (
                    <li key={r.symbol}><button type="button" className="w-full rounded-sm px-2 py-1.5 text-left hover:bg-accent" onClick={() => onSelectResult(r)}><span className="font-medium">{r.symbol}</span><span className="ml-2 text-muted-foreground">{r.name}</span></button></li>
                  ))}
                </ul>
              )}
              {form.watch("symbol") && <p className="text-xs text-muted-foreground">Selected: <strong>{form.watch("symbol")}</strong> — {form.watch("name")}</p>}
            </div>
          )}

          {/* Name for manual entries (bonds, FD, gold, silver, PF) */}
          {!needsSearch && !isPF && (
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input placeholder={isRD ? "HDFC RD" : isCommodity ? "Physical Gold 24K" : isFixedIncome ? "SGB 2028 / HDFC FD" : "Name"} {...form.register("name")} onChange={(e) => { form.setValue("name", e.target.value); if (!needsSearch) form.setValue("symbol", e.target.value.replace(/\s+/g, "-").toUpperCase()); }} />
            </div>
          )}

          {/* Recurring: amount + frequency */}
          {isRecurring && !isRD && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{isPF ? "Monthly PF contribution" : "SIP amount"}</Label>
                <Input inputMode="decimal" placeholder="5000" {...form.register("sipAmount")} />
              </div>
              <div className="space-y-1.5">
                <Label>Frequency</Label>
                <Controller control={form.control} name="sipFrequency" render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} onOpenChange={onListOpenChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WEEKLY">Weekly</SelectItem>
                      <SelectItem value="MONTHLY">Monthly</SelectItem>
                      <SelectItem value="YEARLY">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                )} />
              </div>
            </div>
          )}

          {/* One-time: units + price */}
          {!isRecurring && !isPF && !isRD && !isFixedIncome && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{isCommodity ? "Weight (grams)" : "Units"}</Label>
                <Input inputMode="decimal" placeholder="10" {...invalid} {...form.register("units")} />
              </div>
              <div className="space-y-1.5">
                <Label>{isCommodity ? "Price per gram" : assetClass === "MUTUAL_FUND" ? "NAV" : "Price per unit"}</Label>
                <div className="relative">
                  <Input inputMode="decimal" placeholder="0.00" className="pr-9" {...form.register("pricePerUnit")} />
                  <button
                    type="button"
                    onClick={onFetchPrice}
                    disabled={fetchingPrice || !form.watch("symbol")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground disabled:opacity-30"
                    aria-label="Fetch current price"
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", fetchingPrice && "animate-spin")} />
                  </button>
                </div>
              </div>
              {fundsError ? (
                <div className="col-span-2"><FieldError id="buy-funds">{fundsError}</FieldError></div>
              ) : amount > 0 ? (
                <p className="col-span-2 text-xs text-muted-foreground">
                  Total <span className="tabular font-medium text-foreground">{formatCurrency(amount)}</span>
                </p>
              ) : null}
            </div>
          )}

          {/* Recurring deposit: monthly installment */}
          {isRD && (
            <div className="space-y-1.5">
              <Label>Monthly installment</Label>
              <Input inputMode="decimal" placeholder="10000" {...invalid} {...form.register("units")} />
              <FieldError id="buy-funds">{fundsError}</FieldError>
            </div>
          )}

          {/* Fixed income one-time: just amount */}
          {!isRecurring && isFixedIncome && (
            <div className="space-y-1.5">
              <Label>Amount</Label>
              <Input inputMode="decimal" placeholder="100000" {...invalid} {...form.register("units")} />
              {fundsError ? (
                <FieldError id="buy-funds">{fundsError}</FieldError>
              ) : (
                <p className="text-[11px] text-muted-foreground">Principal invested in this {isBond ? "bond" : "fixed deposit"}.</p>
              )}
            </div>
          )}

          {/* PF one-time: just amount */}
          {!isRecurring && isPF && (
            <div className="space-y-1.5">
              <Label>Current PF balance</Label>
              <Input inputMode="decimal" placeholder="500000" {...invalid} {...form.register("units")} />
              {fundsError ? (
                <FieldError id="buy-funds">{fundsError}</FieldError>
              ) : (
                <p className="text-[11px] text-muted-foreground">Total accumulated PF corpus. Already have it? Turn on “Record existing holding”.</p>
              )}
            </div>
          )}

          {/* Fixed income fields: FD/Bond payout, RD maturity-only */}
          {isFixedIncome && !isRecurring && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Interest %</Label>
                <Input inputMode="decimal" placeholder="7.5" {...form.register("interestRate")} />
              </div>
              <div className="space-y-1.5">
                <Label>Payout</Label>
                <Controller control={form.control} name="interestFreq" render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} onOpenChange={onListOpenChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MONTHLY">Monthly</SelectItem>
                      <SelectItem value="QUARTERLY">Quarterly</SelectItem>
                      <SelectItem value="HALF_YEARLY">Half-yearly</SelectItem>
                      <SelectItem value="YEARLY">Yearly</SelectItem>
                      <SelectItem value="ON_MATURITY">On maturity</SelectItem>
                    </SelectContent>
                  </Select>
                )} />
              </div>
              {showsPayoutDay ? (
                <div className="space-y-1.5">
                  <Label>Payout day</Label>
                  <Input type="number" min={1} max={31} placeholder="27" {...form.register("bondPayoutDay")} />
                </div>
              ) : null}
              {isBond ? (
                <div className="space-y-1.5">
                  <Label>TDS %</Label>
                  <Input inputMode="decimal" placeholder="10" {...form.register("bondTdsRate")} />
                </div>
              ) : null}
              <div className={cn("space-y-1.5", (!isBond || showsPayoutDay) && "max-sm:col-span-2")}>
                <Label>Maturity</Label>
                <Controller control={form.control} name="maturityDate" render={({ field }) => (
                  <DatePicker value={field.value} placeholder="Pick a date" invalid={Boolean(maturityError)} onChange={(d) => field.onChange(d.toISOString())} />
                )} />
                <FieldError>{maturityError}</FieldError>
              </div>
              {maturityValue ? (
                <p className="col-span-full text-xs text-muted-foreground">
                  About <span className="tabular font-medium text-foreground">{formatCurrency(maturityValue)}</span> back on{" "}
                  {format(new Date(maturityDate), "PP")}
                </p>
              ) : null}
            </div>
          )}

          {isRD && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Interest %</Label>
                <Input inputMode="decimal" placeholder="7.5" {...form.register("interestRate")} />
              </div>
              <div className="space-y-1.5">
                <Label>Maturity</Label>
                <Controller control={form.control} name="maturityDate" render={({ field }) => (
                  <DatePicker value={field.value} placeholder="Pick a date" invalid={Boolean(maturityError)} onChange={(d) => field.onChange(d.toISOString())} />
                )} />
                <FieldError>{maturityError}</FieldError>
              </div>
            </div>
          )}

          {/* Date + Account */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Controller control={form.control} name="occurredAt" render={({ field }) => (
                <DatePicker value={field.value} onChange={field.onChange} />
              )} />
            </div>
            <div className="space-y-1.5">
              <Label>From account</Label>
              <Controller control={form.control} name="accountId" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} onOpenChange={onListOpenChange}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>{investmentAccounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                </Select>
              )} />
              {funds.available ? (
                <p className="tabular truncate text-[11px] text-muted-foreground">Available {funds.available}</p>
              ) : null}
            </div>
          </div>

          {/* Record existing holding toggle — skip transaction */}
          {!isRecurring && !isRD && (
            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <div>
                <p className="text-sm font-medium">Record existing holding</p>
                <p className="text-xs text-muted-foreground">
                  {skipTransaction ? "No money will be deducted from your account" : "Amount will be deducted from the selected account"}
                </p>
              </div>
              <Switch checked={skipTransaction} onCheckedChange={setSkipTransaction} />
            </div>
          )}

          {behaviorType === "STOCK" && !isRecurring && (
            <p className="text-xs text-muted-foreground">Trading charges are applied for stocks only when enabled in Settings.</p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Recording..." : isRD ? "Set up RD" : isRecurring ? (isPF ? "Set up contribution" : "Set up SIP") : "Record purchase"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function getDefaults(): FormValues {
  return {
    assetClass: "STOCKS_INDIA",
    symbol: "",
    name: "",
    units: "",
    pricePerUnit: "",
    occurredAt: new Date(),
    accountId: "",
    notes: "",
    interestRate: "",
    interestFreq: "YEARLY",
    maturityDate: "",
    bondPayoutDay: "",
    bondTdsRate: "10",
    isRecurring: false,
    sipAmount: "",
    sipFrequency: "MONTHLY",
  };
}

function getAssetLabel(cls: string) {
  const item = ASSET_CLASS_LIST.find((c) => c.value === cls);
  return item?.label ?? cls;
}
