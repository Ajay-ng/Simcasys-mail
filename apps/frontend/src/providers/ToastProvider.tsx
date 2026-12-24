"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { Toaster } from "sonner";

export type ToastType = "success" | "error" | "warning" | "info";

export interface ToastInput {
  type: ToastType;
  title: string;
  description?: string;
  dedupeKey?: string;
}

interface ToastItem extends ToastInput {
  id: string;
  exiting: boolean;
}

interface TimerRecord {
  timeoutId: ReturnType<typeof setTimeout> | null;
  startedAt: number | null;
  remainingMs: number;
  paused: boolean;
}

export interface ToastService {
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  dismiss: (id: string) => void;
  dismissAll: () => void;
}

const DEFAULT_DURATION_MS = 5000;
const EXIT_ANIMATION_MS = 220;

export function sanitizeNotificationText(raw: string): string {
  const msg = raw.trim();
  const lower = msg.toLowerCase();
  if (!msg) return "Something went wrong. Please try again.";
  if (
    lower.includes("sqlx") ||
    lower.includes("postgres") ||
    lower.includes("relation \"") ||
    lower.includes("stack backtrace") ||
    lower.includes("syntax error at")
  ) {
    return "Something went wrong. Please try again.";
  }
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

const TYPE_STYLES: Record<
  ToastType,
  {
    label: string;
    container: string;
    iconBg: string;
    titleColor: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  success: {
    label: "SUCCESS",
    container:
      "border-emerald-200/90 bg-white/95 text-slate-900 dark:border-emerald-900/60 dark:bg-slate-900/95 dark:text-slate-100",
    iconBg:
      "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400",
    titleColor: "text-emerald-700 dark:text-emerald-300",
    Icon: CheckCircle2,
  },
  error: {
    label: "ERROR",
    container:
      "border-red-200/90 bg-white/95 text-slate-900 dark:border-red-900/60 dark:bg-slate-900/95 dark:text-slate-100",
    iconBg: "bg-red-50 text-red-600 dark:bg-red-950/70 dark:text-red-400",
    titleColor: "text-red-700 dark:text-red-300",
    Icon: AlertCircle,
  },
  warning: {
    label: "WARNING",
    container:
      "border-amber-200/90 bg-white/95 text-slate-900 dark:border-amber-900/60 dark:bg-slate-900/95 dark:text-slate-100",
    iconBg:
      "bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400",
    titleColor: "text-amber-700 dark:text-amber-300",
    Icon: AlertTriangle,
  },
  info: {
    label: "INFO",
    container:
      "border-blue-200/90 bg-white/95 text-slate-900 dark:border-blue-900/60 dark:bg-slate-900/95 dark:text-slate-100",
    iconBg: "bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-blue-400",
    titleColor: "text-blue-700 dark:text-blue-300",
    Icon: Info,
  },
};

type Listener = (action: { kind: "add"; item: ToastInput; id: string } | { kind: "dismiss"; id: string } | { kind: "dismissAll" }) => void;

const listeners = new Set<Listener>();
let seq = 0;

function nextId(): string {
  seq += 1;
  return `toast-${seq}`;
}

function emit(
  action:
    | { kind: "add"; item: ToastInput; id: string }
    | { kind: "dismiss"; id: string }
    | { kind: "dismissAll" },
) {
  listeners.forEach((listener) => listener(action));
}

export const toast: ToastService = {
  success(title, description) {
    const id = nextId();
    emit({ kind: "add", id, item: { type: "success", title, description } });
    return id;
  },
  error(title, description) {
    const id = nextId();
    emit({
      kind: "add",
      id,
      item: {
        type: "error",
        title: sanitizeNotificationText(title),
        description: description ? sanitizeNotificationText(description) : undefined,
      },
    });
    return id;
  },
  warning(title, description) {
    const id = nextId();
    emit({ kind: "add", id, item: { type: "warning", title, description } });
    return id;
  },
  info(title, description) {
    const id = nextId();
    emit({ kind: "add", id, item: { type: "info", title, description } });
    return id;
  },
  dismiss(id) {
    emit({ kind: "dismiss", id });
  },
  dismissAll() {
    emit({ kind: "dismissAll" });
  },
};

const ToastContext = createContext<ToastService>(toast);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, TimerRecord>>(new Map());
  const exitTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimersFor = useCallback((id: string) => {
    const rec = timersRef.current.get(id);
    if (rec?.timeoutId) {
      clearTimeout(rec.timeoutId);
    }
    timersRef.current.delete(id);

    const exitId = exitTimersRef.current.get(id);
    if (exitId) {
      clearTimeout(exitId);
      exitTimersRef.current.delete(id);
    }
  }, []);

  const dismissNow = useCallback(
    (id: string) => {
      clearTimersFor(id);
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)),
      );
      const exitId = setTimeout(() => {
        exitTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, EXIT_ANIMATION_MS);
      exitTimersRef.current.set(id, exitId);
    },
    [clearTimersFor],
  );

  const scheduleDismiss = useCallback(
    (id: string, durationMs: number) => {
      const existing = timersRef.current.get(id);
      if (existing?.timeoutId) {
        clearTimeout(existing.timeoutId);
      }
      const timeoutId = setTimeout(() => {
        dismissNow(id);
      }, Math.max(0, durationMs));
      timersRef.current.set(id, {
        timeoutId,
        startedAt: Date.now(),
        remainingMs: durationMs,
        paused: false,
      });
    },
    [dismissNow],
  );

  const pauseTimer = useCallback((id: string) => {
    const rec = timersRef.current.get(id);
    if (!rec || rec.paused) return;
    if (rec.timeoutId) {
      clearTimeout(rec.timeoutId);
    }
    const elapsed = rec.startedAt ? Date.now() - rec.startedAt : 0;
    const remainingMs = Math.max(0, rec.remainingMs - elapsed);
    timersRef.current.set(id, {
      timeoutId: null,
      startedAt: null,
      remainingMs,
      paused: true,
    });
  }, []);

  const resumeTimer = useCallback(
    (id: string) => {
      const rec = timersRef.current.get(id);
      if (!rec || !rec.paused) return;
      if (rec.remainingMs <= 0) {
        dismissNow(id);
        return;
      }
      scheduleDismiss(id, rec.remainingMs);
    },
    [dismissNow, scheduleDismiss],
  );

  useEffect(() => {
    const handler: Listener = (action) => {
      if (action.kind === "dismiss") {
        dismissNow(action.id);
        return;
      }
      if (action.kind === "dismissAll") {
        Array.from(timersRef.current.keys()).forEach(clearTimersFor);
        setToasts([]);
        return;
      }
      const { id, item } = action;
      setToasts((prev) => {
        const duplicate = prev.find(
          (t) =>
            !t.exiting &&
            t.type === item.type &&
            t.title === item.title &&
            (t.description ?? "") === (item.description ?? ""),
        );
        if (duplicate) {
          scheduleDismiss(duplicate.id, DEFAULT_DURATION_MS);
          return prev;
        }
        const next = [...prev.slice(-4), { ...item, id, exiting: false }];
        return next;
      });
      scheduleDismiss(id, DEFAULT_DURATION_MS);
    };

    listeners.add(handler);
    return () => {
      listeners.delete(handler);
      Array.from(timersRef.current.keys()).forEach(clearTimersFor);
    };
  }, [clearTimersFor, dismissNow, scheduleDismiss]);

  const value = useMemo<ToastService>(() => toast, []);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((item) => {
          const style = TYPE_STYLES[item.type];
          const Icon = style.Icon;
          return (
            <div
              key={item.id}
              role={item.type === "error" ? "alert" : "status"}
              aria-live={item.type === "error" ? "assertive" : "polite"}
              onMouseEnter={() => pauseTimer(item.id)}
              onMouseLeave={() => resumeTimer(item.id)}
              onFocus={() => pauseTimer(item.id)}
              onBlur={() => resumeTimer(item.id)}
              className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 shadow-lg shadow-slate-900/10 backdrop-blur-sm transition-all duration-200 ease-out dark:shadow-black/40 ${style.container} ${
                item.exiting
                  ? "-translate-y-2 scale-95 opacity-0"
                  : "translate-y-0 scale-100 opacity-100"
              }`}
            >
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${style.iconBg}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-[11px] font-bold tracking-wider ${style.titleColor}`}>
                  {style.label}
                </p>
                <p className="mt-0.5 text-[15px] font-semibold leading-snug">
                  {item.title}
                </p>
                {item.description ? (
                  <p className="mt-0.5 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissNow(item.id)}
                className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <Toaster position="top-center" duration={5000} richColors closeButton />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastService {
  return useContext(ToastContext);
}
