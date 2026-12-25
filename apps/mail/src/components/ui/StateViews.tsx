"use client";

"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Inbox, Loader2, X } from "lucide-react";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-3 py-12 text-slate-500 dark:text-slate-400"
    >
      <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
      <Inbox className="mb-3 h-8 w-8 text-slate-400 dark:text-slate-500" aria-hidden="true" />
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function toFriendlyAlertMessage(raw: string): string {
  const msg = raw.trim();
  const lower = msg.toLowerCase();
  if (!msg) return "Something went wrong. Please try again.";
  if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
    return "Cannot connect to the server. Please check your connection and try again.";
  }
  if (lower.includes("401") || lower.includes("unauthorized")) {
    return "Your session has expired. Please sign in again.";
  }
  if (lower.includes("403") || lower.includes("forbidden")) {
    return "You don't have permission to do this.";
  }
  if (lower.includes("429") || lower.includes("rate limit")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (lower.startsWith("validation failed:")) {
    return msg.slice("validation failed:".length).trim();
  }
  return msg;
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const [mounted, setMounted] = useState(true);
  const [showing, setShowing] = useState(false);
  const displayMessage = toFriendlyAlertMessage(message);

  useEffect(() => {
    setMounted(true);
    const enterTimer = setTimeout(() => setShowing(true), 10);
    const hideTimer = setTimeout(() => setShowing(false), 5000);
    const unmountTimer = setTimeout(() => setMounted(false), 5300);
    return () => {
      clearTimeout(enterTimer);
      clearTimeout(hideTimer);
      clearTimeout(unmountTimer);
    };
  }, [message]);

  if (!mounted) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-5 z-50 flex justify-center px-4">
      <div
        role="alert"
        className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border border-red-200/90 bg-white/95 px-4 py-3 text-sm text-red-700 shadow-xl shadow-slate-900/10 backdrop-blur-sm transition-all duration-300 ease-out dark:border-red-900/60 dark:bg-slate-900/95 dark:text-red-300 ${
          showing
            ? "translate-y-0 scale-100 opacity-100"
            : "-translate-y-2 scale-95 opacity-0"
        }`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/70 dark:text-red-400">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="flex-1 font-medium leading-snug">{displayMessage}</span>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
          >
            Retry
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Dismiss alert"
          onClick={() => {
            setShowing(false);
            setMounted(false);
          }}
          className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
