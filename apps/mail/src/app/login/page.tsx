"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Mail } from "lucide-react";
import { authApi, FRONTEND_APP_URL } from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function MailLoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await authApi.login({ email: email.trim(), password });
      toast.success("Signed in.", "Loading your mailbox.");
      router.push("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--simca-bg)] px-4 py-12">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-[var(--simca-border)] bg-[var(--simca-surface)] p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[var(--simca-text)]">Simca Mail</h1>
            <p className="text-xs text-[var(--simca-text-muted)]">Sign in to your business mailbox</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="mail-email" className="mb-1 block text-xs font-medium text-[var(--simca-text)]">
              Business Email
            </label>
            <input
              id="mail-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-lg border border-[var(--simca-border)] bg-transparent px-3 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="mail-password" className="mb-1 block text-xs font-medium text-[var(--simca-text)]">
              Password
            </label>
            <div className="relative">
              <input
                id="mail-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[var(--simca-border)] bg-transparent px-3 py-2 pr-10 text-sm outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-2.5 text-[var(--simca-text-muted)] hover:text-[var(--simca-text)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-6 border-t border-[var(--simca-border)] pt-4 text-center text-xs text-[var(--simca-text-muted)]">
          Need to manage your organization or domain?{" "}
          <a href={`${FRONTEND_APP_URL}/login`} className="font-medium text-blue-600 hover:underline">
            Go to Organization Portal
          </a>
        </div>
      </div>
    </div>
  );
}
