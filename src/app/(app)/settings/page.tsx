"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Download, Upload, Moon, Sun, Monitor, Database, Globe, Trash2, ShieldCheck, Palette, Receipt, Bell, Sparkles } from "lucide-react";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { DownloadAllDocuments } from "@/components/vault/download-all";
import { AISettings } from "@/components/settings/ai-settings";
import { useCurrency } from "@/components/currency-provider";
import { useConfirm } from "@/components/confirm-provider";
import { CURRENCIES } from "@/lib/currencies";
import { SecuritySettings } from "@/components/settings/security-settings";
import { TradingChargesSettings } from "@/components/settings/trading-charges-settings";
import { TelegramSettings } from "@/components/settings/notification-settings";
import { HapticsSetting } from "@/components/settings/haptics-setting";

const SETTINGS_TABS = [
  { value: "appearance", label: "Appearance", short: "Theme", Icon: Palette },
  { value: "currency", label: "Currency", short: "Currency", Icon: Globe },
  { value: "security", label: "Security", short: "Security", Icon: ShieldCheck },
  { value: "charges", label: "Trading Charges", short: "Charges", Icon: Receipt },
  { value: "telegram", label: "Notifications", short: "Alerts", Icon: Bell },
  { value: "ai", label: "AI Assistant", short: "AI", Icon: Sparkles },
  { value: "data", label: "Data", short: "Data", Icon: Database },
] as const;

/** Links elsewhere can open a section directly: /settings?tab=security. */
function tabFromAddress() {
  const asked = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
  return SETTINGS_TABS.find((t) => t.value === asked)?.value ?? "appearance";
}

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { currency, setCurrency } = useCurrency();
  const confirm = useConfirm();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const tabListRef = React.useRef<HTMLDivElement>(null);
  const [importing, setImporting] = React.useState(false);
  const [fyStart, setFyStart] = React.useState(4);
  const [defaultAccountId, setDefaultAccountId] = React.useState("");
  const [defaultInvestmentAccountId, setDefaultInvestmentAccountId] = React.useState("");
  const { data: allAccounts } = useSWR<Array<{ id: string; name: string; type: string }>>("/api/accounts");

  // Load settings
  React.useEffect(() => {
    fetch("/api/settings").then(r => r.json()).then(d => {
      if (d?.data?.financialYearStart) setFyStart(d.data.financialYearStart);
      if (d?.data?.defaultAccountId) setDefaultAccountId(d.data.defaultAccountId);
      if (d?.data?.defaultInvestmentAccountId) setDefaultInvestmentAccountId(d.data.defaultInvestmentAccountId);
    }).catch(() => {});
  }, []);

  const handleExport = () => { window.open("/api/backup/export", "_blank"); };

  const handleImport = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await fetch("/api/backup/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err?.error?.message ?? "Import failed"); }
      toast.success("Backup restored");
      mutate(() => true, undefined, { revalidate: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleCurrencyChange = async (code: string) => {
    try {
      await setCurrency(code);
      toast.success(`Currency set to ${code}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to update currency");
    }
  };

  const handleClear = async () => {
    const ok = await confirm({
      title: "Clear all financial data?",
      description: "This permanently deletes every account, transaction, budget, category, recurring rule, and vault document. Your settings (currency, theme) will be kept. This cannot be undone — consider exporting a backup first.",
      confirmLabel: "Yes, delete everything",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      const res = await fetch("/api/backup/clear", { method: "POST" });
      if (!res.ok) throw new Error("Failed to clear");
      toast.success("All data cleared — fresh start");
      mutate(() => true, undefined, { revalidate: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to clear data");
    }
  };

  const handleFYChange = async (month: number) => {
    setFyStart(month);
    await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ financialYearStart: month }) });
    toast.success(`Financial year starts in ${["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month]}`);
  };

  const handleDefaultAccount = async (id: string) => {
    const val = id === "none" ? "" : id;
    setDefaultAccountId(val);
    await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ defaultAccountId: val }) });
    toast.success(val ? "Default account set" : "Default account cleared");
  };

  const handleDefaultInvestmentAccount = async (id: string) => {
    const val = id === "none" ? "" : id;
    setDefaultInvestmentAccountId(val);
    await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ defaultInvestmentAccountId: val }) });
    toast.success(val ? "Default investment account set" : "Cleared");
  };

  const handleExportCSV = () => { window.open("/api/backup/export-csv", "_blank"); };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Settings</h2>
        <p className="mt-1 hidden text-sm text-muted-foreground sm:block">Manage appearance, currency, and your data backup.</p>
      </div>

      <Tabs
        defaultValue={tabFromAddress()}
        onValueChange={() => {
          // On phones the section strip scrolls; keep the chosen section in view.
          requestAnimationFrame(() =>
            tabListRef.current
              ?.querySelector<HTMLElement>('[data-state="active"]')
              ?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
          );
        }}
      >
        <div>
          {/* Phones: every section visible at once as a grid of tiles, nothing to swipe. */}
          <TabsList
            ref={tabListRef}
            className="max-md:grid max-md:h-auto max-md:w-full max-md:grid-flow-row max-md:grid-cols-4 max-md:gap-1 max-md:rounded-[22px] max-md:p-1.5 md:inline-grid md:w-auto md:rounded-full md:border md:bg-card md:px-1 md:[mask-image:linear-gradient(to_right,transparent,#000_16px,#000_calc(100%-28px),transparent)] xl:[mask-image:none]"
          >
            {SETTINGS_TABS.map(({ value, label, short, Icon }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="shrink-0 gap-1.5 max-md:h-[58px] max-md:min-w-0 max-md:flex-col max-md:gap-1 max-md:rounded-2xl max-md:px-1 max-md:text-[11px] md:min-w-[5.5rem] md:px-4"
              >
                <Icon className="h-3.5 w-3.5 max-md:h-[18px] max-md:w-[18px]" aria-hidden />
                <span className="md:hidden">{short}</span>
                <span className="max-md:hidden">{label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="appearance">
          <Card>
            <CardHeader><CardTitle className="text-sm">Theme</CardTitle><CardDescription>Light, dark, or follow your system.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-2 sm:max-w-md">
                <ThemeOption Icon={Sun} label="Light" active={theme === "light"} onClick={() => setTheme("light")} />
                <ThemeOption Icon={Moon} label="Dark" active={theme === "dark"} onClick={() => setTheme("dark")} />
                <ThemeOption Icon={Monitor} label="System" active={theme === "system"} onClick={() => setTheme("system")} />
              </div>
            </CardContent>
          </Card>
          <HapticsSetting />
        </TabsContent>

        <TabsContent value="currency">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2"><Globe className="h-4 w-4 text-muted-foreground" /><CardTitle className="text-sm">Display currency</CardTitle></div>
              <CardDescription>All monetary values across the platform will be displayed in this currency. This does not convert amounts — it only changes the formatting symbol.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-xs space-y-1.5">
                <Label>Currency</Label>
                <Select value={currency} onValueChange={handleCurrencyChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        <span className="font-medium">{c.code}</span>
                        <span className="ml-2 text-muted-foreground">{c.symbol} — {c.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                Currently set to <strong>{currency}</strong>. Supported: {CURRENCIES.map((c) => c.code).join(", ")}.
              </p>

              <Separator className="my-4" />

              <div className="max-w-xs space-y-1.5">
                <Label>Financial year start</Label>
                <Select value={String(fyStart)} onValueChange={(v) => handleFYChange(Number(v))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">January</SelectItem>
                    <SelectItem value="2">February</SelectItem>
                    <SelectItem value="3">March</SelectItem>
                    <SelectItem value="4">April (India)</SelectItem>
                    <SelectItem value="7">July</SelectItem>
                    <SelectItem value="10">October</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground">Used for yearly reports. India uses April-March.</p>
              </div>

              <Separator className="my-4" />

              <div className="max-w-xs space-y-1.5">
                <Label>Default account</Label>
                <Select value={defaultAccountId} onValueChange={handleDefaultAccount}>
                  <SelectTrigger><SelectValue placeholder="None (ask every time)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None (ask every time)</SelectItem>
                    {(allAccounts ?? []).map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name} ({a.type})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground">Pre-selected when creating new transactions.</p>
              </div>

              <Separator className="my-4" />

              <div className="max-w-xs space-y-1.5">
                <Label>Default investment account</Label>
                <Select value={defaultInvestmentAccountId} onValueChange={handleDefaultInvestmentAccount}>
                  <SelectTrigger><SelectValue placeholder="None (ask every time)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None (ask every time)</SelectItem>
                    {(allAccounts ?? []).filter((a: any) => ["SAVINGS", "CASH", "INVESTMENT"].includes(a.type)).map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name} ({a.type})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground">Pre-selected when buying investments.</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <SecuritySettings />
        </TabsContent>

        <TabsContent value="charges">
          <TradingChargesSettings />
        </TabsContent>

        <TabsContent value="telegram">
          <TelegramSettings />
        </TabsContent>

        <TabsContent value="ai">
          <AISettings />
        </TabsContent>

        <TabsContent value="data">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2"><Database className="h-4 w-4 text-muted-foreground" /><CardTitle className="text-sm">Backup &amp; restore</CardTitle></div>
              <CardDescription>Export all of your data, including encrypted vault documents, to a single JSON file. Imports must come from a Finarc-format file and replace all current data.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Button onClick={handleExport} className="gap-2"><Download className="h-4 w-4" /> Export JSON</Button>
                <Button variant="outline" onClick={handleExportCSV} className="gap-2"><Download className="h-4 w-4" /> Export CSV</Button>
                <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={importing} className="gap-2"><Upload className="h-4 w-4" />{importing ? "Restoring..." : "Restore backup"}</Button>
              </div>
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImport(f); }} />
              <p className="text-xs text-muted-foreground">The JSON backup holds everything, including your vault files, but those stay locked inside it: they open only after restoring into a Finarc with the same vault secret.</p>

              <Separator className="my-4" />

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Vault files</p>
                  <p className="text-xs text-muted-foreground">Save your PDFs and photos as normal files you can open anywhere, in one ZIP.</p>
                </div>
                <DownloadAllDocuments className="shrink-0 gap-2">Download files (ZIP)</DownloadAllDocuments>
              </div>

              <Separator className="my-4" />

              <div className="space-y-2">
                <p className="text-sm font-medium text-destructive">Danger zone</p>
                <p className="text-xs text-muted-foreground">
                  Permanently delete all financial data — accounts, transactions, budgets, categories, recurring rules, and vault documents. Your settings (currency, theme) will be preserved.
                </p>
                <Button variant="destructive" className="gap-2" onClick={handleClear}>
                  <Trash2 className="h-4 w-4" /> Clear all data
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ThemeOption({ Icon, label, active, onClick }: { Icon: typeof Sun; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-2 rounded-2xl p-4 text-sm font-medium transition-[background-color,box-shadow,transform] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}
    >
      <Icon className="h-4 w-4" />{label}
    </button>
  );
}
