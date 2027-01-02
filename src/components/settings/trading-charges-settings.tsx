"use client";

import * as React from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export function TradingChargesSettings() {
  const { data, mutate: mutateCharges } = useSWR<Record<string, number | boolean>>("/api/settings/charges");
  const [saving, setSaving] = React.useState(false);

  const fields = [
    { key: "brokeragePercent", label: "Brokerage %", hint: "Zerodha: 0% for delivery" },
    { key: "brokerageFlat", label: "Brokerage flat (₹)", hint: "Flat fee per order (0 for delivery)" },
    { key: "sttBuyPercent", label: "STT Buy %", hint: "0.1% for equity delivery" },
    { key: "sttSellPercent", label: "STT Sell %", hint: "0.1% for equity delivery" },
    { key: "exchangeTxnPercent", label: "Exchange Txn %", hint: "NSE: 0.00297%" },
    { key: "sebiPerCrore", label: "SEBI fee (₹/crore)", hint: "₹10 per crore turnover" },
    { key: "stampDutyBuyPercent", label: "Stamp Duty Buy %", hint: "0.015% on buy side" },
    { key: "stampDutySellPercent", label: "Stamp Duty Sell %", hint: "0% on sell" },
    { key: "gstPercent", label: "GST %", hint: "18% on brokerage + exchange + SEBI" },
    { key: "dpCharges", label: "DP Charges (₹)", hint: "₹15.93 per sell (Zerodha)" },
  ];

  const [values, setValues] = React.useState<Record<string, string>>({});
  const [enabled, setEnabled] = React.useState(false);

  React.useEffect(() => {
    if (data) {
      const v: Record<string, string> = {};
      for (const f of fields) v[f.key] = String(data[f.key] ?? 0);
      setValues(v);
      setEnabled(Boolean(data.enabled));
    }
  }, [data]);

  const onSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, number | boolean> = { enabled };
      for (const f of fields) payload[f.key] = Number(values[f.key] ?? 0);
      await fetch("/api/settings/charges", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      toast.success("Trading charges updated");
      mutateCharges();
    } catch {
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Trading charges (equity delivery)</CardTitle>
        <CardDescription>
          Turn this on to deduct configured charges when buying or selling stocks. Rates are pre-filled with the default delivery values and can be adjusted for your broker.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!data ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <div>
                <p className="text-sm font-medium">Apply trading charges</p>
                <p className="text-xs text-muted-foreground">
                  {enabled ? "Stock buy/sell transactions use net amounts after charges." : "Stock buy/sell transactions ignore trading charges."}
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map((f) => (
                <div key={f.key} className="space-y-1">
                  <Label className="text-xs">{f.label}</Label>
                  <Input
                    inputMode="decimal"
                    disabled={!enabled}
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                  <p className="text-[10px] text-muted-foreground">{f.hint}</p>
                </div>
              ))}
            </div>
            <Button onClick={onSave} disabled={saving} className="mt-2">
              {saving ? "Saving..." : "Save charges"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
