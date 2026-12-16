"use client";

import { useTheme } from "next-themes";
import * as React from "react";
import { Toaster as Sonner } from "sonner";
import { haptic } from "@/lib/haptics";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/* Each kind gets a round badge whose mark draws itself in; see .toast-mark in globals.css.
   The badge mounting is also the moment to buzz (Android; nothing on iPhone or desktop). */

function useToastHaptic(kind: "success" | "error" | "warning") {
  React.useEffect(() => haptic(kind), [kind]);
}

function SuccessMark() {
  useToastHaptic("success");
  return (
    <span className="toast-mark bg-positive-fill" data-kind="success">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M6.5 12.5l3.6 3.6L17.5 8.5" />
      </svg>
    </span>
  );
}

function ErrorMark() {
  useToastHaptic("error");
  return (
    <span className="toast-mark bg-negative-fill" data-kind="error">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M8 8l8 8" />
        <path d="M16 8l-8 8" />
      </svg>
    </span>
  );
}

function InfoMark() {
  return (
    <span className="toast-mark bg-brand" data-kind="info">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M12 11v6" />
        <path d="M12 7.5v.01" />
      </svg>
    </span>
  );
}

function WarningMark() {
  useToastHaptic("warning");
  return (
    <span className="toast-mark bg-caution-fill" data-kind="warning">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M12 7v6" />
        <path d="M12 16.5v.01" />
      </svg>
    </span>
  );
}

function LoadingMark() {
  return (
    <span className="toast-mark bg-white/10" data-kind="loading">
      <svg viewBox="0 0 24 24" className="animate-spin" aria-hidden>
        <path d="M12 4a8 8 0 0 1 8 8" />
      </svg>
    </span>
  );
}

/**
 * Toasts appear as a dark island at the bottom centre in both themes, rising
 * in on a spring. On phones they sit just above the floating tab bar.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();
  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="bottom-center"
      offset={{ bottom: 24 }}
      mobileOffset={{ bottom: "calc(5.75rem + env(safe-area-inset-bottom))", left: 12, right: 12 }}
      gap={10}
      visibleToasts={3}
      className="toaster group"
      icons={{
        success: <SuccessMark />,
        error: <ErrorMark />,
        info: <InfoMark />,
        warning: <WarningMark />,
        loading: <LoadingMark />,
      }}
      toastOptions={{
        classNames: {
          toast: "group toast finarc-toast",
          content: "min-w-0 gap-0.5",
          title: "text-[13px] font-semibold leading-snug text-white",
          description: "text-xs leading-snug !text-white/60",
          icon: "finarc-toast-icon",
          actionButton: "!h-7 !rounded-full !bg-white !px-3 !text-xs !font-semibold !text-black",
          cancelButton: "!h-7 !rounded-full !bg-white/10 !px-3 !text-xs !font-medium !text-white",
          closeButton: "!border-white/10 !bg-shell !text-white/70 hover:!text-white",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
