"use client";

import * as React from "react";
import { Send, ArrowUpRight, Newspaper } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";

/** Telegram, IPO and market alerts. */
export function TelegramSettings() {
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
