"use client";

import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import { mutate } from "swr";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/field-error";
import { fundsErrorMessage, useFundsCheck } from "@/hooks/use-funds-check";
import { postJson, fetcher } from "@/lib/fetcher";
import { useCurrency } from "@/components/currency-provider";

interface HoldingItem {
  id: string;
  symbol: string;
  name: string;
  type: string;
  assetClass: string;
  accountId: string;
  accountName: string;
  units: number;
  avgBuyPrice: number;
  currentPrice: number;
}

interface FormValues {
  units: string;
  pricePerUnit: string;
  occurredAt: Date;
}

export function AddQuantityDialog({
  open,
  onOpenChange,
  holding,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  holding: HoldingItem | null;
}) {
  const { formatCurrency } = useCurrency();
  const [fetchingPrice, setFetchingPrice] = React.useState(false);
  const [serverFundsError, setServerFundsError] = React.useState<string | null>(null);

  const form = useForm<FormValues>({
    defaultValues: {
      units: "",
      pricePerUnit: "",
      occurredAt: new Date(),
    },
  });

  const units = Number(form.watch("units")) || 0;
  const price = Number(form.watch("pricePerUnit")) || 0;
  const cost = units * price;
  const funds = useFundsCheck(holding?.accountId, cost);
  const fundsError = funds.error ?? serverFundsError;
  React.useEffect(() => setServerFundsError(null), [cost, holding?.accountId]);

  // Fetch current market price when dialog opens
  React.useEffect(() => {
    if (open && holding) {
      form.reset({ units: "", pricePerUnit: "", occurredAt: new Date() });
      fetchCurrentPrice(holding.symbol);
    }
  }, [open, holding, form]);

  const fetchCurrentPrice = async (symbol: string) => {
    setFetchingPrice(true);
    try {
      // Use the refresh endpoint to get latest price, or fetch directly
      const results = await fetcher<Array<{ id: string; symbol: string; price: number | null }>>(
        "/api/investments/refresh",
        { method: "POST" }
      );
      const match = results.find((r) => r.symbol === symbol);
      if (match?.price) {
        form.setValue("pricePerUnit", match.price.toFixed(2));
      } else if (holding?.currentPrice) {
        form.setValue("pricePerUnit", holding.currentPrice.toFixed(2));
      }
    } catch {
      // Fallback to the holding's last known price
      if (holding?.currentPrice) {
        form.setValue("pricePerUnit", holding.currentPrice.toFixed(2));
      }
    } finally {
      setFetchingPrice(false);
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (!holding) return;
    if (!values.units || Number(values.units) <= 0) { toast.error("Enter number of units"); return; }
    if (!values.pricePerUnit || Number(values.pricePerUnit) <= 0) { toast.error("Enter buy price"); return; }
    if (funds.error) { form.setFocus("units"); return; }

    try {
      await postJson("/api/investments", {
        type: holding.type,
        assetClass: holding.assetClass,
        symbol: holding.symbol,
        name: holding.name,
        units: values.units,
        pricePerUnit: values.pricePerUnit,
        occurredAt: values.occurredAt,
        accountId: holding.accountId,
        applyCharges: holding.type === "STOCK",
      });
      toast.success(`Added ${values.units} units of ${holding.symbol}`);
      onOpenChange(false);
      mutate("/api/investments");
      mutate((key) => typeof key === "string" && ["/api/accounts", "/api/dashboard", "/api/transactions"].some((p) => key.startsWith(p)), undefined, { revalidate: true });
    } catch (e) {
      const message = fundsErrorMessage(e);
      if (message) setServerFundsError(message);
      else toast.error(e instanceof Error ? e.message : "Failed to add");
    }
  });

  if (!holding) return null;

  const totalUnits = holding.units + units;
  const newAverage = totalUnits > 0 ? (holding.units * holding.avgBuyPrice + cost) / totalUnits : holding.avgBuyPrice;
  const ready = units > 0 && price > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-snug">Add units</DialogTitle>
          <DialogDescription>
            {holding.name} · {holding.symbol}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="add-units">Units to add</Label>
            <Input
              id="add-units"
              inputMode="decimal"
              placeholder="0"
              className="tabular h-12 text-lg font-semibold"
              aria-invalid={fundsError ? true : undefined}
              aria-describedby={fundsError ? "add-funds" : undefined}
              {...form.register("units")}
              autoFocus
            />
            <FieldError id="add-funds">{fundsError}</FieldError>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="add-price" className="flex h-3.5 items-center gap-1.5">
                Price per unit
                {fetchingPrice && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </Label>
              <Input id="add-price" inputMode="decimal" placeholder="0.00" {...form.register("pricePerUnit")} />
            </div>
            <div className="space-y-1.5">
              <Label className="flex h-3.5 items-center">Purchase date</Label>
              <Controller control={form.control} name="occurredAt" render={({ field }) => (
                <DatePicker value={field.value} onChange={field.onChange} />
              )} />
            </div>
          </div>

          <dl className="rounded-2xl bg-muted/50 px-4 py-1 text-sm">
            <SummaryRow label="Total cost" value={ready ? formatCurrency(cost) : "—"} strong />
            <SummaryRow
              label={`From ${holding.accountName}`}
              value={funds.available ? `${funds.available} available` : "—"}
            />
            <SummaryRow
              label="Units after"
              value={ready ? `${formatUnits(holding.units)} → ${formatUnits(totalUnits)}` : formatUnits(holding.units)}
            />
            <SummaryRow
              label="Average price after"
              value={ready ? `${formatCurrency(holding.avgBuyPrice)} → ${formatCurrency(newAverage)}` : formatCurrency(holding.avgBuyPrice)}
            />
          </dl>

          <p className="text-xs text-muted-foreground">
            The price is filled in from the market; change it to what you paid. Trading charges are added only if they are on in Settings.
          </p>

          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Adding..." : "Add units"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2.5 last:border-0">
      <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
      <dd className={strong ? "tabular shrink-0 text-base font-semibold" : "tabular shrink-0 text-right"}>{value}</dd>
    </div>
  );
}

function formatUnits(value: number) {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 4 });
}
