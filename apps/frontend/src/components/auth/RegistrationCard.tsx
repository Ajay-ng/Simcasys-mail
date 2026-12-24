"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import { z } from "zod";
import { ApiClientError, authApi } from "@/lib/api/client";
import { ErrorBanner } from "@/components/ui/StateViews";

type AccountType = "business" | "personal";

const businessSchema = z.object({
  full_name: z.string().trim().min(2, "Name is required."),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  phone_number: z
    .string()
    .trim()
    .refine(
      (val) => /^\+?[0-9\s-]{7,18}$/.test(val) && val.replace(/\D/g, "").length >= 7 && val.replace(/\D/g, "").length <= 15,
      "Please enter a valid phone number (7 to 15 digits).",
    ),
  accepted_terms: z.literal(true, {
    errorMap: () => ({
      message: "Please agree to the Terms of Service and Privacy Policy.",
    }),
  }),
});

const personalSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, "Username must be at least 2 characters.")
    .regex(
      /^[a-z0-9._-]+$/i,
      "Username may contain letters, numbers, dots, underscores, and hyphens.",
    ),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  first_name: z.string().trim().min(1, "First Name is required."),
  last_name: z.string().trim().min(1, "Last Name is required."),
  phone_number: z
    .string()
    .trim()
    .refine(
      (val) => /^\+?[0-9\s-]{7,18}$/.test(val) && val.replace(/\D/g, "").length >= 7 && val.replace(/\D/g, "").length <= 15,
      "Please enter a valid phone number (7 to 15 digits).",
    ),
  accepted_terms: z.literal(true, {
    errorMap: () => ({
      message: "Please agree to the Terms of Service and Privacy Policy.",
    }),
  }),
});

function toSlug(value: string): string {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || "org"}-${rand}`;
}

export function RegistrationPromoPanel({
  showBrandLink = true,
  headingAs = "h1",
}: {
  showBrandLink?: boolean;
  headingAs?: "h1" | "h2";
}) {
  const HeadingTag = headingAs;
  return (
    <section className="flex flex-col justify-between lg:w-[58%] lg:pr-6">
      <div>
        {showBrandLink ? (
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#101C36] dark:text-white"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>SIMCA MAIL</span>
          </Link>
        ) : null}

        <HeadingTag
          className={`${showBrandLink ? "mt-8" : ""} text-4xl font-extrabold leading-[1.1] tracking-tight text-[#101C36] dark:text-white sm:text-5xl lg:text-6xl`}
        >
          Easy, reliable
          <span className="mt-1 block text-blue-600 dark:text-blue-400">
            business email
          </span>
        </HeadingTag>

        <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
          Professional business email hosting for your organization. Secure
          communication, powerful collaboration, advanced spam protection, and
          reliable email management — all in one platform.
        </p>

        <div className="mt-5 flex items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          <CheckCircle2
            className="h-5 w-5 shrink-0 text-[#0F9D9A]"
            aria-hidden="true"
          />
          <span>
            Everything your business needs to communicate and collaborate securely.
          </span>
        </div>
      </div>

      {/* Original feature cards */}
      <div className="mt-10 hidden grid-cols-2 gap-4 sm:grid">
        <div className="rounded-2xl border border-blue-100 bg-white/85 p-5 shadow-sm backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md shadow-blue-500/20">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            Custom Domain Email
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Connect your company domain with verified MX, SPF, DKIM, and DMARC.
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white/85 p-5 shadow-sm backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-500/20">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            Security &amp; Protection
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Strict tenant isolation, Argon2id auth, and spam/malware defense.
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white/85 p-5 shadow-sm backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20">
            <Cloud className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            Cloud Infrastructure
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Pooled organization storage, IMAP/SMTP access, and guided migration.
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white/85 p-5 shadow-sm backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/20">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            Team Collaboration
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Shared mailboxes, distribution groups, and role-based access control.
          </p>
        </div>
      </div>
    </section>
  );
}

const INPUT_CLASS =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-400";

export function RegistrationCard() {
  const router = useRouter();
  const [accountType, setAccountType] = useState<AccountType>("business");
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    username: "",
    first_name: "",
    last_name: "",
    password: "",
    phone_number: "",
    accepted_terms: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fieldErrors = useMemo(() => {
    const parsed =
      accountType === "business"
        ? businessSchema.safeParse(form)
        : personalSchema.safeParse(form);
    if (parsed.success) return {} as Record<string, string>;
    const map: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !map[key]) {
        map[key] = issue.message;
      }
    }
    return map;
  }, [accountType, form]);

  const isFormValid = Object.keys(fieldErrors).length === 0;

  function markTouched(field: string) {
    setTouched((prev) => ({ ...prev, [field]: true }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTouched({
      full_name: true,
      email: true,
      username: true,
      first_name: true,
      last_name: true,
      password: true,
      phone_number: true,
      accepted_terms: true,
    });

    if (accountType === "business") {
      const parsed = businessSchema.safeParse(form);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Please check your inputs.");
        return;
      }
      const domainPart = parsed.data.email.split("@")[1]?.split(".")[0] ?? "";
      const orgName =
        domainPart.length >= 2
          ? `${domainPart.charAt(0).toUpperCase()}${domainPart.slice(1)}`
          : `${parsed.data.full_name} Workspace`;

      setSubmitting(true);
      try {
        await authApi.registerOrganization({
          full_name: parsed.data.full_name,
          email: parsed.data.email,
          password: parsed.data.password,
          organization_name: orgName,
          organization_slug: toSlug(orgName),
          phone_number: parsed.data.phone_number,
        });
        router.push("/organization-admin");
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to create your account right now. Please try again.",
        );
      } finally {
        setSubmitting(false);
      }
    } else {
      const parsed = personalSchema.safeParse(form);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Please check your inputs.");
        return;
      }
      const fullName = `${parsed.data.first_name} ${parsed.data.last_name}`.trim();
      const email = `${parsed.data.username.toLowerCase()}@simcamail.com`;
      const orgName = `${parsed.data.first_name} Personal`;

      setSubmitting(true);
      try {
        await authApi.registerOrganization({
          full_name: fullName,
          email,
          password: parsed.data.password,
          organization_name: orgName,
          organization_slug: toSlug(parsed.data.username),
          phone_number: parsed.data.phone_number,
        });
        router.push("/organization-admin");
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to create your account right now. Please try again.",
        );
      } finally {
        setSubmitting(false);
      }
    }
  }

  return (
    <section className="w-full lg:w-[42%]">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="text-sm text-slate-600 dark:text-slate-300">
          <span>Already have an account? </span>
          <Link
            href="/login"
            className="font-semibold text-blue-600 underline hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-blue-400"
          >
            Sign In
          </Link>
        </div>

        <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Get started with SIMCA MAIL
        </h2>

        {/* Account Type Radio Selector */}
        <div
          role="radiogroup"
          aria-label="Account type"
          className="mt-4 flex flex-wrap items-center gap-6"
        >
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            <input
              type="radio"
              name="account_type"
              value="business"
              checked={accountType === "business"}
              onChange={() => {
                setAccountType("business");
                setError(null);
                setTouched({});
              }}
              className="h-4 w-4 border-slate-400 text-blue-600 focus:ring-blue-600"
            />
            <span
              className={
                accountType === "business"
                  ? "text-slate-900 dark:text-white"
                  : "text-slate-500 dark:text-slate-400"
              }
            >
              Business Email
            </span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            <input
              type="radio"
              name="account_type"
              value="personal"
              checked={accountType === "personal"}
              onChange={() => {
                setAccountType("personal");
                setError(null);
                setTouched({});
              }}
              className="h-4 w-4 border-slate-400 text-blue-600 focus:ring-blue-600"
            />
            <span
              className={
                accountType === "personal"
                  ? "text-slate-900 dark:text-white"
                  : "text-slate-500 dark:text-slate-400"
              }
            >
              Personal Email
            </span>
          </label>
        </div>

        {error ? (
          <div className="mt-4">
            <ErrorBanner message={error} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3.5">
          {accountType === "business" ? (
            <>
              {/* 1. Name * */}
              <div>
                <input
                  id="full_name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  required
                  aria-label="Name"
                  placeholder="Name *"
                  value={form.full_name}
                  onChange={(e) =>
                    setForm({ ...form, full_name: e.target.value })
                  }
                  onBlur={() => markTouched("full_name")}
                  aria-invalid={Boolean(
                    touched.full_name && fieldErrors.full_name,
                  )}
                  className={INPUT_CLASS}
                />
                {touched.full_name && fieldErrors.full_name ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.full_name}
                  </p>
                ) : null}
              </div>

              {/* 2. Email * */}
              <div>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  aria-label="Email"
                  placeholder="Email *"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  onBlur={() => markTouched("email")}
                  aria-invalid={Boolean(touched.email && fieldErrors.email)}
                  className={INPUT_CLASS}
                />
                {touched.email && fieldErrors.email ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              {/* 3. Password * */}
              <div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    aria-label="Password"
                    placeholder="Password *"
                    value={form.password}
                    onChange={(e) =>
                      setForm({ ...form, password: e.target.value })
                    }
                    onBlur={() => markTouched("password")}
                    aria-invalid={Boolean(
                      touched.password && fieldErrors.password,
                    )}
                    className={`${INPUT_CLASS} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {touched.password && fieldErrors.password ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>

              {/* 4. Phone Number * */}
              <div>
                <input
                  id="phone_number"
                  name="phone_number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  aria-label="Phone Number"
                  placeholder="Phone Number *"
                  value={form.phone_number}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      phone_number: e.target.value.replace(/[^0-9+\s-]/g, ""),
                    })
                  }
                  onBlur={() => markTouched("phone_number")}
                  aria-invalid={Boolean(
                    touched.phone_number && fieldErrors.phone_number,
                  )}
                  className={INPUT_CLASS}
                />
                {touched.phone_number && fieldErrors.phone_number ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.phone_number}
                  </p>
                ) : null}
              </div>
            </>
          ) : (
            <>
              {/* 1. Username * + @simcamail.com */}
              <div>
                <div className="flex h-11 w-full items-center overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950">
                  <input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    required
                    aria-label="Username"
                    placeholder="Username *"
                    value={form.username}
                    onChange={(e) =>
                      setForm({ ...form, username: e.target.value })
                    }
                    onBlur={() => markTouched("username")}
                    aria-invalid={Boolean(
                      touched.username && fieldErrors.username,
                    )}
                    className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none dark:text-white dark:placeholder:text-slate-400"
                  />
                  <span className="flex h-full shrink-0 items-center border-l border-slate-200 bg-slate-100 px-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    @simcamail.com
                  </span>
                </div>
                {touched.username && fieldErrors.username ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.username}
                  </p>
                ) : null}
              </div>

              {/* 2. Password * */}
              <div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    aria-label="Password"
                    placeholder="Password *"
                    value={form.password}
                    onChange={(e) =>
                      setForm({ ...form, password: e.target.value })
                    }
                    onBlur={() => markTouched("password")}
                    aria-invalid={Boolean(
                      touched.password && fieldErrors.password,
                    )}
                    className={`${INPUT_CLASS} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {touched.password && fieldErrors.password ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>

              {/* 3. First Name * & Last Name * */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <input
                    id="first_name"
                    name="first_name"
                    type="text"
                    autoComplete="given-name"
                    required
                    aria-label="First Name"
                    placeholder="First Name *"
                    value={form.first_name}
                    onChange={(e) =>
                      setForm({ ...form, first_name: e.target.value })
                    }
                    onBlur={() => markTouched("first_name")}
                    aria-invalid={Boolean(
                      touched.first_name && fieldErrors.first_name,
                    )}
                    className={INPUT_CLASS}
                  />
                  {touched.first_name && fieldErrors.first_name ? (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {fieldErrors.first_name}
                    </p>
                  ) : null}
                </div>

                <div>
                  <input
                    id="last_name"
                    name="last_name"
                    type="text"
                    autoComplete="family-name"
                    required
                    aria-label="Last Name"
                    placeholder="Last Name *"
                    value={form.last_name}
                    onChange={(e) =>
                      setForm({ ...form, last_name: e.target.value })
                    }
                    onBlur={() => markTouched("last_name")}
                    aria-invalid={Boolean(
                      touched.last_name && fieldErrors.last_name,
                    )}
                    className={INPUT_CLASS}
                  />
                  {touched.last_name && fieldErrors.last_name ? (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {fieldErrors.last_name}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* 4. Phone Number * */}
              <div>
                <input
                  id="phone_number"
                  name="phone_number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  aria-label="Phone Number"
                  placeholder="Phone Number *"
                  value={form.phone_number}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      phone_number: e.target.value.replace(/[^0-9+\s-]/g, ""),
                    })
                  }
                  onBlur={() => markTouched("phone_number")}
                  aria-invalid={Boolean(
                    touched.phone_number && fieldErrors.phone_number,
                  )}
                  className={INPUT_CLASS}
                />
                {touched.phone_number && fieldErrors.phone_number ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.phone_number}
                  </p>
                ) : null}
              </div>
            </>
          )}

          {/* Terms and Privacy Checkbox */}
          <div className="pt-1">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <input
                id="accepted_terms"
                name="accepted_terms"
                type="checkbox"
                checked={form.accepted_terms}
                onChange={(e) => {
                  markTouched("accepted_terms");
                  setForm({ ...form, accepted_terms: e.target.checked });
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>
                I agree to the{" "}
                <Link
                  href="/legal/terms"
                  className="font-medium text-blue-600 underline hover:text-blue-700 dark:text-blue-400"
                >
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link
                  href="/legal/privacy"
                  className="font-medium text-blue-600 underline hover:text-blue-700 dark:text-blue-400"
                >
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            {touched.accepted_terms && fieldErrors.accepted_terms ? (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {fieldErrors.accepted_terms}
              </p>
            ) : null}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting || !isFormValid}
            className="h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-semibold tracking-wide text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {submitting ? "Creating Your Account..." : "CREATE MY ACCOUNT"}
          </button>
        </form>
      </div>
    </section>
  );
}
