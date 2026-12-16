"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { Download, Upload, Moon, Sun, Monitor, Database, Globe, Trash2, Send, ArrowUpRight, Newspaper, ShieldCheck, Smartphone, KeyRound, Copy, Plus, X, Palette, Receipt, Bell, Sparkles } from "lucide-react";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { useCurrency } from "@/components/currency-provider";
import { useConfirm } from "@/components/confirm-provider";
import { CURRENCIES } from "@/lib/currencies";
import { haptic, hapticsEnabled, hapticsSupported, setHapticsEnabled } from "@/lib/haptics";

const SETTINGS_TABS = [
  { value: "appearance", label: "Appearance", short: "Theme", Icon: Palette },
  { value: "currency", label: "Currency", short: "Currency", Icon: Globe },
  { value: "security", label: "Security", short: "Security", Icon: ShieldCheck },
  { value: "charges", label: "Trading Charges", short: "Charges", Icon: Receipt },
  { value: "telegram", label: "Notifications", short: "Alerts", Icon: Bell },
  { value: "ai", label: "AI Assistant", short: "AI", Icon: Sparkles },
  { value: "data", label: "Data", short: "Data", Icon: Database },
] as const;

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
        defaultValue="appearance"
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
              <p className="text-xs text-muted-foreground">Backups preserve relationships across accounts, transactions, budgets, recurring rules, and vault documents. Document restores require the same vault encryption secret.</p>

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

function PrefRow({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-0.5"><Label className="text-sm">{title}</Label><p className="text-xs text-muted-foreground">{description}</p></div>
      <div className="pt-0.5">{children}</div>
    </div>
  );
}

interface AuthConfig {
  authPrimaryMethod: "pin" | "totp";
  pinEnabled: boolean;
  totpEnabled: boolean;
  webAuthnEnabled: boolean;
  webAuthnCredentials: Array<{ id: string; name: string; createdAt: string; lastUsedAt?: string }>;
}

function SecuritySettings() {
  return (
    <div className="space-y-4">
      <UnlockMethodCard />
      <PinResetCard />
      <AuthenticatorAppCard />
      <SecurityKeysCard />
    </div>
  );
}

function UnlockMethodCard() {
  const { data: config, mutate: mutateConfig } = useSWR<AuthConfig>("/api/auth/config");
  const [saving, setSaving] = React.useState(false);
  const method = config?.authPrimaryMethod ?? "pin";

  const onChange = async (next: "pin" | "totp") => {
    setSaving(true);
    try {
      const res = await fetch("/api/auth/method", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: next }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message ?? "Failed to update unlock method");
      }
      toast.success(next === "totp" ? "Authenticator set as unlock method" : "PIN set as unlock method");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to update unlock method");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-sm">Unlock method</CardTitle>
        </div>
        <CardDescription>Choose whether Finarc asks for your 6-digit PIN or authenticator code. Security keys stay available as an optional alternate unlock.</CardDescription>
      </CardHeader>
      <CardContent className="max-w-sm space-y-2">
        <Label className="text-xs">Primary unlock</Label>
        <Select value={method} onValueChange={(value) => onChange(value as "pin" | "totp")} disabled={saving}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pin">6-digit PIN</SelectItem>
            <SelectItem value="totp" disabled={!config?.totpEnabled}>Authenticator code</SelectItem>
          </SelectContent>
        </Select>
        {!config?.totpEnabled && (
          <p className="text-[10px] text-muted-foreground">Set up the authenticator app below before selecting it here.</p>
        )}
      </CardContent>
    </Card>
  );
}

function AuthenticatorAppCard() {
  const { data: config, mutate: mutateConfig } = useSWR<AuthConfig>("/api/auth/config");
  const [setup, setSetup] = React.useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const onSetup = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/totp/setup", { method: "POST" });
      if (!res.ok) throw new Error("Failed to start setup");
      const body = await res.json();
      setSetup(body.data);
      toast.success("Authenticator setup started");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to start setup");
    } finally {
      setLoading(false);
    }
  };

  const onEnable = async () => {
    if (code.length !== 6) {
      toast.error("Enter the 6-digit code");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/totp/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message ?? "Failed to enable authenticator app");
      }
      toast.success("Authenticator app enabled");
      setSetup(null);
      setCode("");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to enable authenticator app");
    } finally {
      setLoading(false);
    }
  };

  const onDisable = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/totp/disable", { method: "POST" });
      if (!res.ok) throw new Error("Failed to disable authenticator app");
      toast.success("Authenticator app disabled");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to disable authenticator app");
    } finally {
      setLoading(false);
    }
  };

  const onCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied");
    } catch {
      toast.error("Copy failed");
    }
  };

  const enabled = Boolean(config?.totpEnabled);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm">Authenticator app</CardTitle>
          </div>
          <Badge variant={enabled ? "success" : "muted"}>{enabled ? "Enabled" : "Optional"}</Badge>
        </div>
        <CardDescription>Use a 6-digit code from Google Authenticator, 1Password, Authy, or any TOTP app.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!enabled && !setup && (
          <Button onClick={onSetup} disabled={loading} className="gap-2">
            <Plus className="h-4 w-4" /> Set up authenticator
          </Button>
        )}

        {!enabled && setup && (
          <div className="space-y-3 rounded-md border p-3">
            <div className="space-y-1">
              <Label className="text-xs">Secret key</Label>
              <div className="flex gap-2">
                <Input readOnly value={setup.secret} className="min-w-0 font-mono text-xs" />
                <Button type="button" variant="outline" size="icon" onClick={() => onCopy(setup.secret)}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">Add this key manually in your authenticator app, then enter the current code below.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-1">
                <Label className="text-xs">Verification code</Label>
                <Input
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                />
              </div>
              <Button onClick={onEnable} disabled={loading || code.length !== 6}>Enable</Button>
            </div>
          </div>
        )}

        {enabled && (
          <Button variant="outline" onClick={onDisable} disabled={loading} className="gap-2">
            <X className="h-4 w-4" /> Disable authenticator
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function SecurityKeysCard() {
  const { data: config, mutate: mutateConfig } = useSWR<AuthConfig>("/api/auth/config");
  const [name, setName] = React.useState("YubiKey");
  const [loading, setLoading] = React.useState(false);
  const [supported, setSupported] = React.useState(false);

  React.useEffect(() => {
    setSupported(browserSupportsWebAuthn());
  }, []);

  const onAdd = async () => {
    if (!supported) {
      toast.error("This browser does not support security keys");
      return;
    }
    setLoading(true);
    try {
      const optionsRes = await fetch("/api/auth/webauthn/register-options", { method: "POST" });
      if (!optionsRes.ok) throw new Error("Failed to start security key setup");
      const optionsBody = await optionsRes.json();
      const response = await startRegistration({ optionsJSON: optionsBody.data });
      const verifyRes = await fetch("/api/auth/webauthn/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, response }),
      });
      if (!verifyRes.ok) {
        const err = await verifyRes.json().catch(() => ({}));
        throw new Error(err?.error?.message ?? "Failed to register security key");
      }
      toast.success("Security key registered");
      setName("YubiKey");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to register security key");
    } finally {
      setLoading(false);
    }
  };

  const onDelete = async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/auth/webauthn/credentials/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to remove security key");
      toast.success("Security key removed");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to remove security key");
    } finally {
      setLoading(false);
    }
  };

  const credentials = config?.webAuthnCredentials ?? [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm">Security keys and passkeys</CardTitle>
          </div>
          <Badge variant={credentials.length ? "success" : "muted"}>{credentials.length ? `${credentials.length} added` : "Optional"}</Badge>
        </div>
        <CardDescription>Add a hardware key like YubiKey or a platform passkey supported by your browser.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_auto] sm:items-end">
          <div className="space-y-1">
            <Label className="text-xs">Key name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="YubiKey" />
          </div>
          <Button onClick={onAdd} disabled={loading || !supported} className="gap-2">
            <ShieldCheck className="h-4 w-4" /> Add key
          </Button>
        </div>
        {!supported && <p className="text-xs text-muted-foreground">Use a modern HTTPS browser, localhost, or your Vercel/custom domain to add a security key.</p>}
        {credentials.length > 0 && (
          <div className="space-y-2">
            {credentials.map((credential) => (
              <div key={credential.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                <div>
                  <p className="text-sm font-medium">{credential.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Added {new Date(credential.createdAt).toLocaleDateString()}
                    {credential.lastUsedAt ? ` · Last used ${new Date(credential.lastUsedAt).toLocaleDateString()}` : ""}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon" onClick={() => onDelete(credential.id)} disabled={loading}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TradingChargesSettings() {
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

function PinResetCard() {
  const [currentPin, setCurrentPin] = React.useState("");
  const [newPin, setNewPin] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const onReset = async () => {
    if (currentPin.length !== 6 || newPin.length !== 6) {
      toast.error("Both PINs must be exactly 6 digits");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/reset-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPin, newPin }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message ?? "Failed");
      }
      toast.success("PIN updated");
      setCurrentPin("");
      setNewPin("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to reset PIN");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Security PIN</CardTitle>
        <CardDescription>Change the 6-digit PIN used to unlock the app. Default is 123456.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 max-w-md">
          <div className="space-y-1">
            <Label className="text-xs">Current PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••••"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">New PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••••"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </div>
        </div>
        <Button onClick={onReset} disabled={saving || currentPin.length !== 6 || newPin.length !== 6}>
          {saving ? "Updating..." : "Update PIN"}
        </Button>
      </CardContent>
    </Card>
  );
}

function TelegramSettings() {
  const { data: config, mutate: mutateConfig } = useSWR<{
    botToken: string;
    chatId: string;
    configured: boolean;
    webhookUrl: string;
    notifications: { creditDue: boolean; budgetExceeded: boolean; recurringDue: boolean; lowBalance: boolean; duesDue?: boolean; weeklySummary?: boolean; botInput: boolean };
  }>("/api/telegram/config");

  const [botToken, setBotToken] = React.useState("");
  const [chatId, setChatId] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  React.useEffect(() => {
    if (config) {
      setChatId(config.chatId);
    }
  }, [config]);

  const onSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { chatId };
      if (botToken) payload.botToken = botToken;
      await fetch("/api/telegram/config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      toast.success("Telegram config saved");
      mutateConfig();
      setBotToken("");
    } catch { toast.error("Failed to save"); }
    finally { setSaving(false); }
  };

  const onTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/telegram/test", { method: "POST" });
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err?.error?.message ?? "Failed"); }
      toast.success("Test message sent to Telegram");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to send test"); }
    finally { setTesting(false); }
  };

  const onToggle = async (key: string, value: boolean) => {
    await fetch("/api/telegram/config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [key]: value }) });
    mutateConfig();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Telegram Bot Configuration</CardTitle>
          <CardDescription>
            Connect a Telegram bot to receive notifications. Create a bot via @BotFather, then paste the token and your chat ID here.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 max-w-lg">
            <div className="space-y-1">
              <Label className="text-xs">Bot Token</Label>
              <Input
                type="password"
                placeholder={config?.configured ? "••••••(configured)" : "123456:ABC-DEF..."}
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Chat ID</Label>
              <Input
                placeholder="Your numeric chat ID"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save config"}</Button>
            <Button variant="outline" onClick={onTest} disabled={testing || !config?.configured} className="gap-1.5">
              <Send className="h-4 w-4" /> {testing ? "Sending..." : "Test message"}
            </Button>
          </div>
          {config?.configured && <p className="text-xs text-emerald-600">Connected and configured</p>}
          {config?.configured && (
            <div className="space-y-2 border-t pt-3 mt-3">
              <p className="text-xs font-medium">Webhook setup (for bot input)</p>
              <p className="text-[10px] text-muted-foreground">
                To receive messages from Telegram, set your webhook URL. Use your Vercel URL or Tailscale Funnel URL.
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="https://your-app.vercel.app/api/telegram/webhook"
                  className="h-8 min-w-0 flex-1 text-xs"
                  id="webhook-url"
                  defaultValue={config?.webhookUrl ?? ""}
                />
                <Button variant="outline" size="sm" className="h-8 text-xs" onClick={async () => {
                  const url = (document.getElementById("webhook-url") as HTMLInputElement)?.value;
                  if (!url) { toast.error("Enter webhook URL"); return; }
                  const res = await fetch("/api/telegram/setup-webhook", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ webhookUrl: url }) });
                  if (res.ok) { toast.success("Webhook registered"); mutateConfig(); }
                  else { const err = await res.json().catch(() => ({})); toast.error(err?.error?.message ?? "Failed"); }
                }}>Setup</Button>
              </div>
              {config?.webhookUrl && <p className="text-[10px] text-emerald-600">Active: {config.webhookUrl}</p>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Notification Triggers</CardTitle>
          <CardDescription>Choose which events send a Telegram notification.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Credit card due reminders</p><p className="text-xs text-muted-foreground">Notify once, 2 days before a credit card payment is due</p></div>
            <Switch checked={config?.notifications.creditDue ?? false} onCheckedChange={(v) => onToggle("notifyCreditDue", v)} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Budget exceeded</p><p className="text-xs text-muted-foreground">Notify when a budget goes over the allocated limit</p></div>
            <Switch checked={config?.notifications.budgetExceeded ?? false} onCheckedChange={(v) => onToggle("notifyBudgetExceeded", v)} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Recurring transactions due</p><p className="text-xs text-muted-foreground">Notify when a recurring transaction is about to trigger</p></div>
            <Switch checked={config?.notifications.recurringDue ?? false} onCheckedChange={(v) => onToggle("notifyRecurring", v)} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Low balance warning</p><p className="text-xs text-muted-foreground">Notify 1 day before a recurring payment if account balance is insufficient</p></div>
            <Switch checked={config?.notifications.lowBalance ?? false} onCheckedChange={(v) => onToggle("notifyLowBalance", v)} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Dues reminders</p><p className="text-xs text-muted-foreground">Notify when money lent or borrowed is due tomorrow or overdue</p></div>
            <Switch checked={config?.notifications.duesDue ?? false} onCheckedChange={(v) => onToggle("notifyDuesDue", v)} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Weekly summary</p><p className="text-xs text-muted-foreground">Every Sunday: what you spent, budgets to watch and bills due in the next 7 days</p></div>
            <Switch checked={config?.notifications.weeklySummary ?? false} onCheckedChange={(v) => onToggle("notifyWeeklySummary", v)} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-medium">Bot transaction input</p><p className="text-xs text-muted-foreground">Allow recording income/expense by messaging the bot in natural language</p></div>
            <Switch checked={config?.notifications.botInput ?? false} onCheckedChange={(v) => onToggle("telegramBotInput", v)} />
          </div>
        </CardContent>
      </Card>

      <IpoAlertSettings />
      <MarketAlertSettings />
    </div>
  );
}

function IpoAlertSettings() {
  const { data: config, mutate: mutateConfig } = useSWR<{ enabled: boolean; source: string }>("/api/ipo-alerts/config");
  const [enabled, setEnabled] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!config) return;
    setEnabled(config.enabled);
  }, [config]);

  const onSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/ipo-alerts/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error("Failed to save IPO alerts");
      toast.success("IPO alerts saved");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><Newspaper className="h-4 w-4" /> Indian IPO Alerts</CardTitle>
        <CardDescription>Telegram alerts when NSE-listed Indian IPOs are open or about to open for application.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between rounded-md border px-3 py-3">
          <div>
            <p className="text-sm font-medium">Enable Indian IPO alerts</p>
            <p className="text-xs text-muted-foreground">Checks NSE current and upcoming IPO issues once per daily notification run.</p>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save IPO alerts"}</Button>
        </div>
      </CardContent>
    </Card>
  );
}

type MarketAlertScanResult = {
  sent?: boolean;
  message?: string;
  checked?: number;
  candidates?: number;
  alerts?: Array<{
    symbol: string;
    company: string;
    title: string;
    source: string;
    url: string;
    tone: "Positive" | "Negative" | "Risk";
    impact: "High" | "Medium";
    reason: string;
  }>;
};

function MarketAlertSettings() {
  const { data: config, mutate: mutateConfig } = useSWR<{
    enabled: boolean;
    time: string;
    symbols: string[];
    hasMarketauxKey: boolean;
    hasNewsdataKey: boolean;
    stocks: Array<{ symbol: string; name: string; quantity: number }>;
    sources: Array<{ name: string; kind: "free-rss" | "optional-api"; url: string }>;
  }>("/api/market-alerts/config");
  const [enabled, setEnabled] = React.useState(false);
  const [time, setTime] = React.useState("08:45");
  const [symbols, setSymbols] = React.useState<string[]>([]);
  const [marketauxKey, setMarketauxKey] = React.useState("");
  const [newsdataKey, setNewsdataKey] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [scanResult, setScanResult] = React.useState<MarketAlertScanResult | null>(null);

  React.useEffect(() => {
    if (!config) return;
    setEnabled(config.enabled);
    setTime(config.time);
    setSymbols(config.symbols);
  }, [config]);

  const toggleSymbol = (symbol: string, checked: boolean) => {
    setSymbols((cur) => checked ? Array.from(new Set([...cur, symbol])) : cur.filter((s) => s !== symbol));
  };

  const onSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { enabled, time, symbols };
      if (marketauxKey.trim()) payload.marketauxApiKey = marketauxKey.trim();
      if (newsdataKey.trim()) payload.newsdataApiKey = newsdataKey.trim();
      const res = await fetch("/api/market-alerts/config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error("Failed to save market alerts");
      toast.success("Market alerts saved");
      setMarketauxKey("");
      setNewsdataKey("");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const runScan = async (send: boolean) => {
    send ? setSending(true) : setScanning(true);
    try {
      const res = await fetch("/api/market-alerts/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true, send }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message ?? "Scan failed");
      setScanResult(json?.data ?? null);
      const count = json?.data?.alerts?.length ?? 0;
      if (send) {
        if (json?.data?.sent) toast.success(`Sent ${count} market alert${count === 1 ? "" : "s"} to Telegram`);
        else toast.info(json?.data?.message ?? "No market alert was sent");
      } else {
        toast.success(count ? `Found ${count} material alert${count === 1 ? "" : "s"}` : `Fetched ${json?.data?.checked ?? 0} item${json?.data?.checked === 1 ? "" : "s"}; no material alerts`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : send ? "Send failed" : "Scan failed");
    } finally {
      send ? setSending(false) : setScanning(false);
    }
  };

  const onScan = () => runScan(false);
  const onSendNow = () => runScan(true);

  const allSelected = Boolean(config?.stocks.length) && config!.stocks.every((s) => symbols.includes(s.symbol));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><Newspaper className="h-4 w-4" /> Market Stock Alerts</CardTitle>
        <CardDescription>Telegram alerts only when selected stock holdings have material news worth reviewing.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between rounded-md border px-3 py-3">
          <div>
            <p className="text-sm font-medium">Enable market stock alerts</p>
            <p className="text-xs text-muted-foreground">Uses your AI provider to filter noisy headlines before Telegram is notified.</p>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} />
        </div>

        {enabled ? (
          <>
          <div className="space-y-1">
            <Label className="text-xs">Trigger time</Label>
            <TimeSelect value={time} onChange={setTime} />
            <p className="text-[10px] text-muted-foreground">Daily scan time in India time. No Telegram message is sent unless a material alert is found.</p>
          </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">Marketaux API key</Label>
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={() => window.open("https://www.marketaux.com/", "_blank")}>
                Get key <ArrowUpRight className="h-3 w-3" />
              </Button>
            </div>
            <Input type="password" placeholder={config?.hasMarketauxKey ? "••••••(configured)" : "Optional, recommended"} value={marketauxKey} onChange={(e) => setMarketauxKey(e.target.value)} />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">NewsData.io API key</Label>
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={() => window.open("https://newsdata.io/", "_blank")}>
                Get key <ArrowUpRight className="h-3 w-3" />
              </Button>
            </div>
            <Input type="password" placeholder={config?.hasNewsdataKey ? "••••••(configured)" : "Optional backup"} value={newsdataKey} onChange={(e) => setNewsdataKey(e.target.value)} />
          </div>
        </div>

        <div className="rounded-md border">
          <div className="flex items-center justify-between gap-3 border-b px-3 py-2">
            <div>
              <p className="text-sm font-medium">Tracked stocks</p>
              <p className="text-xs text-muted-foreground">Only direct stock holdings are shown. ETFs and mutual funds are excluded.</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setSymbols(allSelected ? [] : (config?.stocks ?? []).map((s) => s.symbol))}>
              {allSelected ? "Clear" : "Select all"}
            </Button>
          </div>
          <div className="max-h-52 space-y-2 overflow-y-auto p-3">
            {!config?.stocks.length ? (
              <p className="text-sm text-muted-foreground">No direct stock holdings found.</p>
            ) : (
              config.stocks.map((stock) => (
                <label key={stock.symbol} className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50">
                  <Checkbox checked={symbols.includes(stock.symbol)} onCheckedChange={(v) => toggleSymbol(stock.symbol, Boolean(v))} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{stock.name}</span>
                    <span className="text-xs text-muted-foreground">{stock.symbol} · {stock.quantity.toLocaleString("en-IN")} units</span>
                  </span>
                </label>
              ))
            )}
          </div>
        </div>

        <div className="rounded-md border bg-muted/20 p-3">
          <p className="text-xs font-medium">Sources used</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Optional APIs: Marketaux and NewsData.io. Free/public sources: Moneycontrol RSS, Livemint Markets RSS, Business Standard Markets RSS, and SEBI RSS. AI filtering decides whether anything is important enough to notify.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onScan} disabled={scanning || symbols.length === 0}>{scanning ? "Scanning..." : "Preview scan"}</Button>
          <Button variant="secondary" onClick={onSendNow} disabled={sending || scanning || symbols.length === 0}>{sending ? "Sending..." : "Send test alert"}</Button>
        </div>
        {scanResult ? (
          <div className="rounded-md border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant={scanResult.sent ? "success" : "muted"}>{scanResult.message ?? (scanResult.sent ? "Sent" : "Preview")}</Badge>
              <span>Fetched {scanResult.checked ?? 0}</span>
              <span>After dedupe {scanResult.candidates ?? 0}</span>
              <span>Material {scanResult.alerts?.length ?? 0}</span>
            </div>
            {scanResult.alerts?.length ? (
              <div className="mt-3 space-y-2">
                {scanResult.alerts.map((alert) => (
                  <a key={`${alert.symbol}-${alert.url}`} href={alert.url} target="_blank" rel="noreferrer" className="block rounded-md border bg-background px-3 py-2 hover:bg-muted/40">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{alert.company}</span>
                      <Badge variant={alert.tone === "Positive" ? "success" : alert.tone === "Negative" ? "destructive" : "warning"}>{alert.tone}</Badge>
                      <Badge variant="outline">{alert.impact}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs">{alert.title}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{alert.reason}</p>
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
          </>
        ) : (
          <div className="rounded-md bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            Turn this on to choose scan time, sources, and which stock holdings should be monitored.
          </div>
        )}
        <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save stock alerts"}</Button>
      </CardContent>
    </Card>
  );
}

function TimeSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [hour = "08", minute = "45"] = value.split(":");
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const minutes = Array.from(new Set(["00", "15", "30", "45", minute])).sort();
  const setPart = (nextHour: string, nextMinute: string) => onChange(`${nextHour}:${nextMinute}`);

  return (
    <div className="flex max-w-xs items-center gap-2">
      <Select value={hour} onValueChange={(next) => setPart(next, minute)}>
        <SelectTrigger className="h-9 w-24"><SelectValue /></SelectTrigger>
        <SelectContent>
          {hours.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}
        </SelectContent>
      </Select>
      <span className="text-sm text-muted-foreground">:</span>
      <Select value={minute} onValueChange={(next) => setPart(hour, next)}>
        <SelectTrigger className="h-9 w-24"><SelectValue /></SelectTrigger>
        <SelectContent>
          {minutes.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function AISettings() {
  const openaiModels = [
    { value: "gpt-5-mini", label: "GPT-5 mini", description: "Recommended: strong finance reasoning, efficient cost" },
    { value: "gpt-5-nano", label: "GPT-5 nano", description: "Cheapest: quick summaries and simple transaction parsing" },
    { value: "gpt-4.1-nano", label: "GPT-4.1 nano", description: "Very low-cost non-reasoning option" },
    { value: "gpt-4.1-mini", label: "GPT-4.1 mini", description: "Fast, reliable, large context" },
    { value: "gpt-4o-mini", label: "GPT-4o mini", description: "Very cheap legacy-friendly option" },
    { value: "gpt-5", label: "GPT-5", description: "Higher quality for deeper analysis" },
    { value: "gpt-5.2", label: "GPT-5.2", description: "Latest premium option" },
    { value: "gpt-4.1", label: "GPT-4.1", description: "Strong non-reasoning fallback" },
  ];
  const ollamaModels = [
    { value: "llama3.2", label: "Llama 3.2", description: "Good general local default" },
    { value: "llama3.1", label: "Llama 3.1", description: "Reliable finance/chat fallback" },
    { value: "qwen2.5", label: "Qwen 2.5", description: "Strong structured extraction" },
    { value: "mistral", label: "Mistral", description: "Lightweight local option" },
    { value: "gemma2", label: "Gemma 2", description: "Efficient local model" },
    { value: "phi3", label: "Phi-3", description: "Small and fast" },
  ];

  const { data: config, mutate: mutateConfig } = useSWR<{
    provider: string;
    hasOpenAIKey: boolean;
    ollamaUrl: string;
    shareDetails: boolean;
    openaiModel: string;
    ollamaModel: string;
  }>("/api/ai/config");

  const [provider, setProvider] = React.useState("openai");
  const [openaiKey, setOpenaiKey] = React.useState("");
  const [ollamaUrl, setOllamaUrl] = React.useState("http://localhost:11434");
  const [openaiModel, setOpenaiModel] = React.useState("gpt-5-mini");
  const [ollamaModel, setOllamaModel] = React.useState("llama3.2");
  const [openaiCustomModel, setOpenaiCustomModel] = React.useState(false);
  const [ollamaCustomModel, setOllamaCustomModel] = React.useState(false);
  const [shareDetails, setShareDetails] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (config) {
      setProvider(config.provider);
      setOllamaUrl(config.ollamaUrl);
      setShareDetails(config.shareDetails);
      setOpenaiModel(config.openaiModel);
      setOllamaModel(config.ollamaModel);
      setOpenaiCustomModel(!openaiModels.some((m) => m.value === config.openaiModel));
      setOllamaCustomModel(!ollamaModels.some((m) => m.value === config.ollamaModel));
    }
  }, [config]);

  const onSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { provider, ollamaUrl, shareDetails, openaiModel, ollamaModel };
      if (openaiKey) payload.openaiApiKey = openaiKey;
      await fetch("/api/ai/config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      toast.success("AI settings saved");
      mutateConfig();
      setOpenaiKey("");
    } catch { toast.error("Failed to save"); }
    finally { setSaving(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">AI Assistant Configuration</CardTitle>
        <CardDescription>Configure the AI provider for the chat assistant.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-sm space-y-1.5">
          <Label className="text-xs">Provider</Label>
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="openai">OpenAI</SelectItem>
              <SelectItem value="ollama">Ollama (Local)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {provider === "openai" && (
          <>
            <div className="max-w-sm space-y-1.5">
              <Label className="text-xs">OpenAI API Key</Label>
              <Input type="password" placeholder={config?.hasOpenAIKey ? "••••••(configured)" : "sk-..."} value={openaiKey} onChange={(e) => setOpenaiKey(e.target.value)} />
            </div>
            <div className="max-w-sm space-y-1.5">
              <Label className="text-xs">Model</Label>
              <Select value={openaiCustomModel ? "custom" : openaiModel} onValueChange={(value) => {
                setOpenaiCustomModel(value === "custom");
                if (value !== "custom") setOpenaiModel(value);
              }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {openaiModels.map((model) => (
                    <SelectItem key={model.value} value={model.value}>{model.label}</SelectItem>
                  ))}
                  <SelectItem value="custom">Custom model ID</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                Recommended: GPT-5 mini for quality/cost, GPT-5 nano or GPT-4.1 nano for cheapest, GPT-4.1 mini or GPT-4o mini for fast low-cost use.
              </p>
              {openaiCustomModel && (
                <Input value={openaiModel} onChange={(e) => setOpenaiModel(e.target.value)} placeholder="gpt-5-mini" />
              )}
            </div>
          </>
        )}

        {provider === "ollama" && (
          <>
            <div className="max-w-sm space-y-1.5">
              <Label className="text-xs">Ollama URL</Label>
              <Input value={ollamaUrl} onChange={(e) => setOllamaUrl(e.target.value)} />
            </div>
            <div className="max-w-sm space-y-1.5">
              <Label className="text-xs">Model</Label>
              <Select value={ollamaCustomModel ? "custom" : ollamaModel} onValueChange={(value) => {
                setOllamaCustomModel(value === "custom");
                if (value !== "custom") setOllamaModel(value);
              }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ollamaModels.map((model) => (
                    <SelectItem key={model.value} value={model.value}>{model.label}</SelectItem>
                  ))}
                  <SelectItem value="custom">Custom local model</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                Recommended local picks: Llama 3.2, Qwen 2.5, Mistral, Gemma 2, or any model you have pulled in Ollama.
              </p>
              {ollamaCustomModel && (
                <Input value={ollamaModel} onChange={(e) => setOllamaModel(e.target.value)} placeholder="llama3.2" />
              )}
            </div>
          </>
        )}

        <Separator />

        <div className="flex items-center justify-between max-w-sm">
          <div>
            <p className="text-sm font-medium">Share full transaction details</p>
            <p className="text-xs text-muted-foreground">Off = AI sees only summaries. On = AI sees individual transactions.</p>
          </div>
          <Switch checked={shareDetails} onCheckedChange={setShareDetails} />
        </div>

        <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save AI settings"}</Button>
      </CardContent>
    </Card>
  );
}

/** Only on phones that can vibrate (Android); iPhones and desktops never see it. */
function HapticsSetting() {
  const [supported, setSupported] = React.useState(false);
  const [on, setOn] = React.useState(true);
  React.useEffect(() => {
    setSupported(hapticsSupported());
    setOn(hapticsEnabled());
  }, []);
  if (!supported) return null;
  return (
    <Card className="mt-4">
      <CardContent className="flex items-center justify-between gap-4 pt-6">
        <div>
          <p className="text-sm font-medium">Haptic feedback</p>
          <p className="text-xs text-muted-foreground">A light buzz when you save, tap the tab bar or numbers roll in</p>
        </div>
        <Switch
          checked={on}
          aria-label="Haptic feedback"
          onCheckedChange={(v) => {
            setHapticsEnabled(v);
            setOn(v);
            if (v) haptic("success");
          }}
        />
      </CardContent>
    </Card>
  );
}
