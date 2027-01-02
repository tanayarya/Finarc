"use client";

import * as React from "react";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { Trash2, ShieldCheck, Smartphone, KeyRound, Copy, Plus, X } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface AuthConfig {
  authPrimaryMethod: "pin" | "totp";
  pinEnabled: boolean;
  pinIsDefault?: boolean;
  totpEnabled: boolean;
  webAuthnEnabled: boolean;
  webAuthnCredentials: Array<{ id: string; name: string; createdAt: string; lastUsedAt?: string }>;
}

/** How the app is locked: PIN, authenticator app and security keys. */
export function SecuritySettings() {
  const { data: config } = useSWR<AuthConfig>("/api/auth/config");
  return (
    <div className="space-y-4">
      <PinCard />
      {/* The other ways in are alternatives to the PIN, so they appear once there is one. */}
      {config?.pinEnabled ? (
        <>
          <UnlockMethodCard />
          <AuthenticatorAppCard />
          <SecurityKeysCard />
        </>
      ) : config ? (
        <p className="px-1 text-xs text-muted-foreground">With a PIN set, you can also unlock with an authenticator app or a security key.</p>
      ) : null}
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

const PIN_LENGTH = 6;
const digitsOnly = (value: string) => value.replace(/\D/g, "").slice(0, PIN_LENGTH);

/** The app opens without a PIN until the owner sets one here. */
function PinCard() {
  const { data: config, mutate: mutateConfig } = useSWR<AuthConfig>("/api/auth/config");
  const [currentPin, setCurrentPin] = React.useState("");
  const [newPin, setNewPin] = React.useState("");
  const [repeatPin, setRepeatPin] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  if (!config) return null;

  const locked = config.pinEnabled;
  const mismatch = repeatPin.length === PIN_LENGTH && repeatPin !== newPin;
  const ready = newPin.length === PIN_LENGTH && repeatPin === newPin && (!locked || currentPin.length === PIN_LENGTH);

  const send = async (method: "POST" | "DELETE", body: unknown, done: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/auth/reset-pin", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message ?? "Couldn't save");
      }
      toast.success(done);
      setCurrentPin("");
      setNewPin("");
      setRepeatPin("");
      mutateConfig();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{locked ? "PIN is on" : "No PIN"}</CardTitle>
        <CardDescription>
          {locked
            ? config.pinIsDefault
              ? "You're still on 123456, the PIN every Finarc once started with. Pick your own."
              : "Finarc asks for your 6-digit PIN before it opens."
            : "Finarc opens straight away, for anyone who has its address. Set a PIN if it's online or shared."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready || saving) return;
            void send("POST", { currentPin, newPin }, locked ? "PIN changed" : "PIN is on. Other browsers are locked within 15 minutes.");
          }}
        >
          <div className={cn("grid gap-3", locked ? "max-w-xl sm:grid-cols-3" : "max-w-md sm:grid-cols-2")}>
            {locked ? <PinField label="Current PIN" value={currentPin} onChange={setCurrentPin} /> : null}
            <PinField label="New PIN" value={newPin} onChange={setNewPin} fresh />
            <PinField label="Repeat new PIN" value={repeatPin} onChange={setRepeatPin} fresh invalid={mismatch} />
          </div>
          {mismatch ? <p role="alert" className="text-xs text-destructive">The two PINs don&apos;t match.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving || !ready}>{locked ? "Change PIN" : "Turn on PIN"}</Button>
            {locked ? (
              <Button
                type="button"
                variant="outline"
                disabled={saving || currentPin.length !== PIN_LENGTH}
                onClick={() => send("DELETE", { currentPin }, "PIN is off")}
              >
                Turn off PIN
              </Button>
            ) : null}
          </div>
          {locked ? <p className="text-xs text-muted-foreground">To turn it off, enter your current PIN first.</p> : null}
        </form>
      </CardContent>
    </Card>
  );
}

function PinField({
  label,
  value,
  onChange,
  fresh,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  fresh?: boolean;
  invalid?: boolean;
}) {
  const id = React.useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete={fresh ? "new-password" : "current-password"}
        maxLength={PIN_LENGTH}
        placeholder="••••••"
        aria-invalid={invalid || undefined}
        value={value}
        onChange={(e) => onChange(digitsOnly(e.target.value))}
      />
    </div>
  );
}
