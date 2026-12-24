"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Mail } from "lucide-react";
import { ApiClientError, authApi } from "@/lib/api/client";
import { LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/providers/ToastProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

function ActivateForm() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const [token, setToken] = useState(searchParams.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 10) {
      toast.warning("Invalid password.", "Password must be at least 10 characters.");
      return;
    }
    if (password !== confirm) {
      toast.warning("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await authApi.activateEmployee(token.trim(), password);
      toast.success("Account activated.", "You can now sign in to your Simca Mail account.");
      setDone(true);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Activation failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto my-12 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">
        Activate your Simca Mail account
      </h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Set your password to finish activating your organization account.
      </p>

      {done ? (
        <div className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <span className="font-semibold">Account activated</span>
          </div>
          <Link
            href="/login"
            className="block rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-blue-700"
          >
            Sign in now
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Activation Token
            </label>
            <input
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              New Password (min 10 chars)
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Confirm Password
            </label>
            <input
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "Activating..." : "Activate Account"}
          </button>
        </form>
      )}
    </main>
  );
}

export default function ActivatePage() {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 dark:bg-slate-950">
      <div className="mx-auto flex max-w-md items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Mail className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Simca Mail</span>
        </Link>
        <ThemeToggle />
      </div>
      <Suspense fallback={<LoadingState label="Loading activation..." />}>
        <ActivateForm />
      </Suspense>
    </div>
  );
}
