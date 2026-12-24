"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Search } from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";

interface HelpArticle {
  id: string;
  category: string;
  categorySlug: string;
  title: string;
  summary: string;
  content: string;
}

const HELP_CATEGORIES = [
  { slug: "all", label: "All Topics" },
  { slug: "getting-started", label: "Getting Started" },
  { slug: "account-setup", label: "Account Setup" },
  { slug: "domain-setup", label: "Domain Setup" },
  { slug: "dns-configuration", label: "DNS Configuration" },
  { slug: "email-configuration", label: "Email Configuration" },
  { slug: "mailbox-management", label: "Mailbox Management" },
  { slug: "email-troubleshooting", label: "Email Troubleshooting" },
  { slug: "calendar-help", label: "Calendar Help" },
  { slug: "contacts-help", label: "Contacts Help" },
  { slug: "security-privacy", label: "Security & Privacy" },
  { slug: "faqs", label: "FAQs" },
];

const HELP_ARTICLES: HelpArticle[] = [
  {
    id: "gs-1",
    category: "Getting Started",
    categorySlug: "getting-started",
    title: "How to register your organization on Simca Mail",
    summary: "Create your organization workspace and prepare your custom business domain.",
    content:
      "Use the Get Started page to register your organization name, slug, and primary administrator account. Once signed in, add your custom domain to begin DNS verification.",
  },
  {
    id: "as-1",
    category: "Account Setup",
    categorySlug: "account-setup",
    title: "Activating an employee account",
    summary: "Complete account setup using your organization activation link.",
    content:
      "When your organization administrator adds you, you receive a secure single-use activation link. Open the link, choose a strong password (minimum 10 characters), and sign in.",
  },
  {
    id: "ds-1",
    category: "Domain Setup",
    categorySlug: "domain-setup",
    title: "Verify custom domain ownership with a TXT record",
    summary: "Confirm you control your domain before provisioning employee mailboxes.",
    content:
      "Add the generated TXT record at _simca-verify.yourdomain.com in your DNS provider. Once propagated, run domain verification to unlock mailbox provisioning.",
  },
  {
    id: "dns-1",
    category: "DNS Configuration",
    categorySlug: "dns-configuration",
    title: "Configuring MX, SPF, DKIM, and DMARC records",
    summary: "Required DNS records for reliable sending and receiving.",
    content:
      "Configure your MX record to route incoming mail, SPF to authorize sending servers, DKIM to cryptographically sign messages, and DMARC to publish your domain policy.",
  },
  {
    id: "ec-1",
    category: "Email Configuration",
    categorySlug: "email-configuration",
    title: "Connecting Apple Mail, Outlook, or Thunderbird via IMAP/SMTP",
    summary: "Use dedicated application passwords for external mail clients.",
    content:
      "Generate a revocable application password for IMAP (port 993 TLS) and SMTP submission (port 587 STARTTLS) rather than reusing your main portal password.",
  },
  {
    id: "mm-1",
    category: "Mailbox Management",
    categorySlug: "mailbox-management",
    title: "Creating mailboxes, aliases, and distribution groups",
    summary: "Provision one personal mailbox per employee and route team aliases.",
    content:
      "Each employee receives one personal mailbox on a verified domain. Administrators can also create aliases and internal distribution groups subject to plan limits.",
  },
  {
    id: "et-1",
    category: "Email Troubleshooting",
    categorySlug: "email-troubleshooting",
    title: "Why mail sending or receiving is paused on a new domain",
    summary: "Check domain ownership and MX/SPF/DKIM/DMARC readiness.",
    content:
      "Mail delivery remains disabled until domain TXT ownership and all four DNS readiness checks (MX, SPF, DKIM, DMARC) pass. DNS propagation can take up to 24–48 hours.",
  },
  {
    id: "ch-1",
    category: "Calendar Help",
    categorySlug: "calendar-help",
    title: "Scheduling meetings and sharing calendars",
    summary: "Manage day, week, and month views with team availability.",
    content:
      "Create events with reminders, recurring schedules, and attendee invitations, and share calendars with colleagues using permission controls.",
  },
  {
    id: "co-1",
    category: "Contacts Help",
    categorySlug: "contacts-help",
    title: "Managing personal and organization contacts",
    summary: "Organize contact groups and import/export directories.",
    content:
      "Keep personal contacts separate from your shared organization directory, group recipients for quick addressing, and import or export contacts cleanly.",
  },
  {
    id: "sp-1",
    category: "Security & Privacy",
    categorySlug: "security-privacy",
    title: "Protecting your account with multi-factor authentication",
    summary: "Enable TOTP MFA and keep employee mailboxes private.",
    content:
      "Enable TOTP MFA in your security settings for an extra verification step at sign-in. Employee mailbox contents remain private by default.",
  },
  {
    id: "faq-1",
    category: "FAQs",
    categorySlug: "faqs",
    title: "What happens if a subscription payment fails?",
    summary: "Seven-day grace period and data retention policy.",
    content:
      "Failed subscriptions receive a 7-day grace period, followed by restricted service and 30-day data retention (subject to legal holds and applicable law).",
  },
];

export default function HelpCenterPage() {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HELP_ARTICLES.filter((art) => {
      const matchesCat = selectedCategory === "all" || art.categorySlug === selectedCategory;
      const matchesQuery =
        !q ||
        art.title.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q) ||
        art.content.toLowerCase().includes(q) ||
        art.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [query, selectedCategory]);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />

      <main className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-8 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Simca Mail Help Center
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Search guides for getting started, domain verification, DNS setup, and security.
          </p>

          <div className="relative mt-6 max-w-xl">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search Help Center articles"
              placeholder="Search articles (e.g., DKIM, domain, activation, IMAP)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-4">
          <aside className="space-y-1">
            {HELP_CATEGORIES.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                  selectedCategory === cat.slug
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"
                }`}
              >
                {cat.label}
              </button>
            ))}
            <Link
              href="/contact"
              className="mt-3 block rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-slate-50 dark:border-slate-800 dark:text-blue-400 dark:hover:bg-slate-900"
            >
              Contact Support →
            </Link>
          </aside>

          <div className="space-y-4 lg:col-span-3">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400">
                No articles matched &ldquo;{query}&rdquo;. Try another keyword or{" "}
                <Link href="/contact" className="font-semibold text-blue-600 hover:underline">
                  contact support
                </Link>
                .
              </div>
            ) : (
              filtered.map((art) => (
                <article
                  key={art.id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{art.category}</span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                    {art.title}
                  </h2>
                  <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                    {art.summary}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {art.content}
                  </p>
                </article>
              ))
            )}
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
