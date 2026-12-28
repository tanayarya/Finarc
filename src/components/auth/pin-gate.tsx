"use client";

import * as React from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { useSWRConfig } from "swr";
import { motion, useAnimationControls } from "motion/react";
import { Delete, KeyRound, Loader2 } from "lucide-react";
import { Logo } from "@/components/kit/logo";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";

interface Props {
  children: React.ReactNode;
}

const SESSION_KEY = "finarc_auth";

interface AuthConfig {
  authPrimaryMethod: "pin" | "totp";
  pinEnabled: boolean;
  totpEnabled: boolean;
  webAuthnEnabled: boolean;
}

export function PinGate({ children }: Props) {
  const [authenticated, setAuthenticated] = React.useState(false);
  const [pin, setPin] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [checking, setChecking] = React.useState(true);
  const [config, setConfig] = React.useState<AuthConfig>({ authPrimaryMethod: "pin", pinEnabled: true, totpEnabled: false, webAuthnEnabled: false });
  const lastTotpAttempt = React.useRef("");
  const useTotp = config.authPrimaryMethod === "totp" && config.totpEnabled;

  React.useEffect(() => {
    async function checkSession() {
      try {
        const sessionRes = await fetch("/api/auth/session");
        const sessionBody = await sessionRes.json().catch(() => ({}));
        if (sessionBody?.data?.authenticated) {
          sessionStorage.setItem(SESSION_KEY, "true");
          setAuthenticated(true);
          return;
        }
        sessionStorage.removeItem(SESSION_KEY);

        const configRes = await fetch("/api/auth/config");
        const configBody = await configRes.json().catch(() => ({}));
        if (configBody?.data) setConfig(configBody.data);
      } catch {
        sessionStorage.removeItem(SESSION_KEY);
      } finally {
        setChecking(false);
      }
    }

    void checkSession();
  }, []);

  const { mutate } = useSWRConfig();
  const markAuthenticated = React.useCallback(() => {
    sessionStorage.setItem(SESSION_KEY, "true");
    haptic("success");
    setAuthenticated(true);
    // Anything requested while locked (e.g. the currency setting) was refused;
    // fetch it again now that the session is valid.
    void mutate(() => true);
  }, [mutate]);

  const onSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (pin.length !== 6) { setError("Enter 6-digit PIN"); return; }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (res.ok) {
        markAuthenticated();
      } else {
        setError("Incorrect PIN");
        setPin("");
      }
    } catch {
      setError("Connection error");
    } finally {
      setLoading(false);
    }
  };

  const verifyTotpCode = React.useCallback(async (code: string) => {
    if (code.length !== 6) { setError("Enter 6-digit code"); return; }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: "totp", code }),
      });
      if (res.ok) {
        markAuthenticated();
      } else {
        setError("Incorrect authenticator code");
        setTotpCode("");
        lastTotpAttempt.current = "";
      }
    } catch {
      setError("Connection error");
    } finally {
      setLoading(false);
    }
  }, [markAuthenticated]);

  const onTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    lastTotpAttempt.current = totpCode;
    await verifyTotpCode(totpCode);
  };

  React.useEffect(() => {
    if (!useTotp || loading || totpCode.length !== 6 || lastTotpAttempt.current === totpCode) return;
    lastTotpAttempt.current = totpCode;
    void verifyTotpCode(totpCode);
  }, [loading, totpCode, useTotp, verifyTotpCode]);

  const onSecurityKey = async () => {
    setLoading(true);
    setError("");
    try {
      const optionsRes = await fetch("/api/auth/webauthn/authentication-options", { method: "POST" });
      if (!optionsRes.ok) throw new Error("Security key is not configured");
      const optionsBody = await optionsRes.json();
      const authentication = await startAuthentication({ optionsJSON: optionsBody.data });
      const verifyRes = await fetch("/api/auth/webauthn/authenticate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authentication),
      });
      if (!verifyRes.ok) throw new Error("Security key verification failed");
      markAuthenticated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Security key verification failed");
    } finally {
      setLoading(false);
    }
  };

  // The PIN unlocks as soon as the sixth digit is in, like a phone lock screen.
  const lastPinAttempt = React.useRef("");
  React.useEffect(() => {
    if (useTotp || loading || pin.length !== 6 || lastPinAttempt.current === pin) return;
    lastPinAttempt.current = pin;
    void onSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, loading, useTotp]);

  // Shake the dots when a code is refused.
  const shake = useAnimationControls();
  React.useEffect(() => {
    if (!error) return;
    haptic("error");
    void shake.start({ x: [0, -10, 10, -7, 7, -3, 0], transition: { duration: 0.42 } });
  }, [error, shake]);

  const inputRef = React.useRef<HTMLInputElement>(null);
  const [finePointer, setFinePointer] = React.useState(false);
  React.useEffect(() => {
    setFinePointer(window.matchMedia("(pointer: fine)").matches);
  }, []);

  if (checking) return null;
  if (authenticated) return <>{children}</>;

  const value = useTotp ? totpCode : pin;
  const setValue = (next: string) => {
    const digits = next.replace(/\D/g, "").slice(0, 6);
    setError("");
    if (useTotp) {
      setTotpCode(digits);
      if (digits.length < 6) lastTotpAttempt.current = "";
    } else {
      setPin(digits);
      if (digits.length < 6) lastPinAttempt.current = "";
    }
  };
  const press = (digit: string) => {
    if (loading || value.length >= 6) return;
    haptic("tap");
    setValue(value + digit);
  };
  const backspace = () => {
    if (loading) return;
    haptic("selection");
    setValue(value.slice(0, -1));
  };

  return (
    <div
      // Desktop: a click anywhere puts the cursor back in the PIN field.
      onMouseDown={(e) => {
        if (finePointer && !(e.target as HTMLElement).closest("button, input, a")) {
          e.preventDefault();
          inputRef.current?.focus();
        }
      }}
      className="relative flex min-h-dvh flex-col bg-background px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      {/* A soft brand glow behind the lock, nothing else on screen. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[45dvh] bg-[radial-gradient(60%_70%_at_50%_0%,hsl(var(--brand)/0.14),transparent_70%)]"
      />

      <form
        onSubmit={useTotp ? onTotpSubmit : onSubmit}
        className="relative mx-auto flex w-full max-w-[320px] flex-1 flex-col items-center justify-center"
      >
        <Logo className="h-8" />

        <h1 className="mt-10 text-[22px] font-semibold tracking-[-0.02em]">
          {useTotp ? "Authenticator code" : "Enter your PIN"}
        </h1>
        <p className="mt-1.5 text-center text-sm text-muted-foreground">
          {useTotp ? "Open your authenticator app for the 6-digit code." : "Unlock to see your finances."}
        </p>

        {/* The real field: typing, paste and password managers on desktop; the keypad below on touch. */}
        <label htmlFor="unlock-code" className="sr-only">
          {useTotp ? "Authenticator code" : "6-digit PIN"}
        </label>
        <input
          ref={inputRef}
          id="unlock-code"
          type={useTotp ? "text" : "password"}
          inputMode="numeric"
          autoComplete={useTotp ? "one-time-code" : "current-password"}
          maxLength={6}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus={finePointer}
          readOnly={!finePointer}
          aria-invalid={Boolean(error)}
          aria-describedby="unlock-status"
          className="peer sr-only"
        />

        <motion.button
          type="button"
          animate={shake}
          onClick={() => inputRef.current?.focus()}
          tabIndex={-1}
          aria-hidden
          className="mt-9 flex items-center gap-3.5 rounded-full px-4 py-3 outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
        >
          {Array.from({ length: 6 }).map((_, i) => {
            const filled = i < value.length;
            return useTotp ? (
              <span
                key={i}
                className={cn(
                  "grid h-11 w-9 place-items-center rounded-xl text-lg font-semibold tabular-nums ring-1 transition-colors",
                  error ? "ring-destructive/60" : filled ? "ring-foreground/30" : "ring-border",
                  i === value.length && !error && "ring-2 ring-foreground/50",
                )}
              >
                {value[i] ?? ""}
              </span>
            ) : (
              <motion.span
                key={i}
                animate={{ scale: filled ? 1 : 0.86 }}
                transition={{ type: "spring", stiffness: 600, damping: 24 }}
                className={cn(
                  "h-3.5 w-3.5 rounded-full transition-colors duration-150",
                  error
                    ? "bg-destructive"
                    : filled
                      ? cn("bg-foreground", loading && "animate-pulse")
                      : "bg-foreground/[0.12]",
                )}
              />
            );
          })}
        </motion.button>

        <p id="unlock-status" role="status" className="mt-3 h-5 text-center text-sm">
          {error ? (
            <span className="text-destructive">{error}</span>
          ) : loading ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking…
            </span>
          ) : finePointer ? (
            <span className="text-muted-foreground/70">Type to unlock</span>
          ) : null}
        </p>

        {/* Touch keypad. Desktop types into the field above. */}
        <div
          className={cn("mt-6 grid w-full grid-cols-3 gap-x-6 gap-y-3.5 px-2", finePointer && "hidden")}
          role="group"
          aria-label="Keypad"
        >
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <KeypadKey key={d} onPress={() => press(d)} label={d}>
              {d}
            </KeypadKey>
          ))}
          {config.webAuthnEnabled ? (
            <KeypadKey onPress={onSecurityKey} label="Use security key" quiet disabled={loading}>
              <KeyRound className="h-6 w-6" />
            </KeypadKey>
          ) : (
            <span />
          )}
          <KeypadKey onPress={() => press("0")} label="0">
            0
          </KeypadKey>
          <KeypadKey onPress={backspace} label="Delete" quiet disabled={!value}>
            <Delete className="h-6 w-6" />
          </KeypadKey>
        </div>

        {config.webAuthnEnabled && finePointer ? (
          <button
            type="button"
            onClick={onSecurityKey}
            disabled={loading}
            className="mt-8 inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-muted-foreground outline-none ring-1 ring-border transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            Use security key
          </button>
        ) : null}
      </form>
    </div>
  );
}

function KeypadKey({
  children,
  onPress,
  label,
  quiet,
  disabled,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  quiet?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      disabled={disabled}
      className={cn(
        "mx-auto grid h-[68px] w-[68px] place-items-center rounded-full text-[26px] font-normal tabular-nums outline-none transition-[transform,background-color] duration-100 active:scale-95 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30",
        quiet
          ? "text-muted-foreground active:bg-foreground/[0.06]"
          : "bg-foreground/[0.06] text-foreground active:bg-foreground/[0.14]",
      )}
    >
      {children}
    </button>
  );
}
