"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { ApiClientError, authApi, superAdminApi } from "@/lib/api/client";
import { ErrorBanner } from "@/components/ui/StateViews";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function PrivateSuperAdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const me = await authApi.login(email, password);
      try {
        await superAdminApi.me();
        router.push("/");
      } catch {
        await authApi.logout(me.csrf_token);
        setError("Platform administrator or custom monitoring role privileges are required.");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-12 text-slate-100">
      <div className="mb-4 flex w-full max-w-md justify-end">
        <ThemeToggle />
      </div>
      <main className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <div className="flex items-center gap-2.5 text-blue-400">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-wider">
            Restricted Platform Access
          </span>
        </div>
        <h1 className="mt-2 text-xl font-bold text-white">Simca Mail Super Admin</h1>
        <p className="mt-1 text-xs text-slate-400">
          Authorized platform administrators only. All access attempts are audited.
        </p>

        {error ? (
          <div className="mt-4">
            <ErrorBanner message={error} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-sm font-medium text-slate-200">
              Administrator Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="block text-sm font-medium text-slate-200">
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "Verifying..." : "Sign in to Super Admin"}
          </button>
        </form>
      </main>
    </div>
  );
}
