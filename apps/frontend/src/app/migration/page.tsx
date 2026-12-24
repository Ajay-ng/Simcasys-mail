import Link from "next/link";
import { ArrowRight, Check, Globe, MailCheck, ShieldCheck } from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";

const MIGRATION_STEPS = [
  {
    step: "Step 1",
    title: "Choose your plan",
    description:
      "Select the Simca Mail plan that fits your team’s mailbox count, pooled storage, and migration needs.",
    icon: MailCheck,
  },
  {
    step: "Step 2",
    title: "Connect your domain",
    description:
      "Verify ownership of your business domain with a DNS TXT record and configure MX, SPF, DKIM, and DMARC.",
    icon: Globe,
  },
  {
    step: "Step 3",
    title: "Migrate your data",
    description:
      "Import existing emails, folders, attachments, contacts, and calendars safely with checkpointed background jobs.",
    icon: ShieldCheck,
  },
];

export default function PublicMigrationPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />

      <main className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
        <div className="max-w-3xl">
          <span className="inline-block rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300">
            Guided Email Migration
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Switch to better business email, without losing what matters.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
            Move your organization’s mailboxes from Google Workspace, Microsoft 365, or standard
            IMAP providers with encrypted credential handling, duplicate protection, and
            customer-controlled DNS cutover.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Get Started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/help?category=domain-setup"
              className="rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-900"
            >
              Read Domain Setup Guide
            </Link>
          </div>
        </div>

        {/* 3-Step Migration Process */}
        <section className="mt-14 grid gap-6 md:grid-cols-3">
          {MIGRATION_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-blue-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {item.step}
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.description}
                </p>
              </div>
            );
          })}
        </section>

        {/* Safety & Data Guarantees */}
        <section className="mt-14 rounded-2xl border border-slate-200 bg-slate-50 p-8 dark:border-slate-800 dark:bg-slate-900/50">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Migration Safety &amp; Supported Data
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              "Source data is never deleted automatically",
              "MX cutover only happens with your approval",
              "Idempotent retries prevent duplicate messages",
              "Folders, attachments, timestamps & read/starred state",
              "Encrypted source credentials & audit trails",
              "Progress tracking and downloadable reports",
            ].map((point) => (
              <div key={point} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>{point}</span>
              </div>
            ))}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
