"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Contact,
  FileText,
  Globe,
  Inbox,
  Lock,
  Mail,
  MessageSquareOff,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import {
  RegistrationCard,
  RegistrationPromoPanel,
} from "@/components/auth/RegistrationCard";
import { Accordion, type AccordionItem } from "@/components/ui/Accordion";
import {
  formatCurrencyCents,
  formatStorageBytes,
  publicApi,
  type SubscriptionPlan,
} from "@/lib/api/client";

const PRODUCT_OVERVIEW = [
  {
    title: "Business Email",
    description:
      "Ad-free custom-domain email with folders, threads, search, signatures, and filters.",
    icon: Mail,
    href: "#business-email",
  },
  {
    title: "Calendar",
    description:
      "Day, week, and month views with meeting invites, reminders, and shared schedules.",
    icon: Calendar,
    href: "#productivity",
  },
  {
    title: "Contacts",
    description:
      "Personal and organization directories with groups, search, and import/export.",
    icon: Contact,
    href: "#productivity",
  },
  {
    title: "Tasks",
    description:
      "Personal and team task lists with priorities, due dates, and status tracking.",
    icon: CheckSquare,
    href: "#productivity",
  },
  {
    title: "Notes",
    description:
      "Rich-text notes organized into folders with pinning, search, and team sharing.",
    icon: FileText,
    href: "#productivity",
  },
  {
    title: "Bookmarks",
    description:
      "Save, categorize, and share important team web resources in one place.",
    icon: Bookmark,
    href: "#productivity",
  },
  {
    title: "Team Collaboration",
    description:
      "Shared discussions, @mentions, announcements, and unified activity feeds.",
    icon: Users,
    href: "#productivity",
  },
  {
    title: "Organization Management",
    description:
      "Centralized team onboarding, access policies, and pooled storage controls.",
    icon: Building2,
    href: "#organization-control",
  },
  {
    title: "Domain Management",
    description:
      "Connect your own business domains with guided DNS ownership verification.",
    icon: Globe,
    href: "#organization-control",
  },
  {
    title: "Mailbox Management",
    description:
      "Provision employee mailboxes, routing aliases, and internal distribution groups.",
    icon: Inbox,
    href: "#organization-control",
  },
  {
    title: "Email Security",
    description:
      "SPF, DKIM, DMARC readiness, spam filtering, malware scanning, and MFA.",
    icon: Shield,
    href: "#security",
  },
];

// Shared premium hover effect for all cards
const CARD_HOVER_CLASS =
  "group relative isolate overflow-hidden rounded-2xl transition-all duration-300 ease-out hover:-translate-y-1 hover:border-blue-400 hover:shadow-xl focus-within:-translate-y-1 focus-within:border-blue-400 focus-within:shadow-xl before:pointer-events-none before:absolute before:inset-0 before:z-0 before:content-[''] before:bg-gradient-to-br before:from-blue-500/10 before:via-indigo-500/5 before:to-cyan-400/10 before:opacity-0 before:transition-opacity before:duration-500 hover:before:opacity-100 focus-within:before:opacity-100 motion-reduce:transform-none motion-reduce:transition-none motion-reduce:before:transition-none [&>*]:relative [&>*]:z-10";

const FAQ_ITEMS: AccordionItem[] = [
  {
    id: "what-is",
    question: "What is SIMCA MAIL?",
    answer:
      "SIMCA MAIL is an independent business email hosting and productivity platform that brings custom-domain email, calendar, contacts, tasks, notes, bookmarks, and team collaboration together for organizations.",
  },
  {
    id: "own-domain",
    question: "Can I use my own business domain?",
    answer:
      "Yes. Organizations connect their own custom business domains (such as yourcompany.com) and verify domain ownership using a DNS TXT record before creating mailboxes.",
  },
  {
    id: "create-addresses",
    question: "How do I create business email addresses?",
    answer:
      "After registering your organization and verifying ownership of your custom domain via DNS, you can provision business email addresses (such as name@yourcompany.com) directly from your organization settings.",
  },
  {
    id: "employee-mailboxes",
    question: "How do I create employee mailboxes?",
    answer:
      "Organization administrators can add employees individually or in bulk via CSV upload, send secure activation links, and provision a dedicated personal mailbox for each employee.",
  },
  {
    id: "multiple-addresses",
    question: "Can I manage multiple email addresses?",
    answer:
      "Yes. Each employee receives a personal mailbox, and organizations can configure email aliases (such as sales@ or info@) and internal distribution groups based on their plan.",
  },
  {
    id: "attachments",
    question: "Does SIMCA MAIL support attachments?",
    answer:
      "Yes. You can attach files when composing emails, download attachments safely, and rely on automated malware scanning and size validation to protect your team.",
  },
  {
    id: "organize-emails",
    question: "How do I organize emails?",
    answer:
      "SIMCA MAIL includes Inbox, Sent, Drafts, Spam, Trash, Archive, Starred, Important, custom folders, conversation threading, search, and automated filter rules.",
  },
  {
    id: "productivity-tools",
    question: "What productivity tools are included?",
    answer:
      "Alongside Business Email, SIMCA MAIL is designed with Calendar, Contacts, Tasks, Notes, Bookmarks, and Team Collaboration so teams stay aligned without switching tools.",
  },
  {
    id: "domain-verification",
    question: "How does domain verification work?",
    answer:
      "When you add a domain, SIMCA MAIL provides a unique TXT record to place in your DNS provider. Once ownership is verified and MX, SPF, DKIM, and DMARC records are ready, mail delivery is enabled.",
  },
  {
    id: "contact-support",
    question: "How can I contact support?",
    answer:
      "You can browse guides in our public Help Center or reach our team directly through the Contact page for onboarding, billing, or technical assistance.",
  },
];

export default function PublicHomePage() {
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    "monthly",
  );
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [plansLoaded, setPlansLoaded] = useState(false);

  const fetchPlans = useCallback(async () => {
    try {
      const data = await publicApi.listPlans();
      setPlans(data);
    } catch {
      // Backend may be offline during static preview; show configurable notice
    } finally {
      setPlansLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchPlans();
    if (typeof EventSource === "undefined") return;
    const es = new EventSource(publicApi.planEventsUrl);
    es.addEventListener("plan_updated", () => {
      void fetchPlans();
    });
    return () => es.close();
  }, [fetchPlans]);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />

      <main>
        {/* Same-Page Registration & Promotional Section */}
        <section
          id="get-started"
          className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-br from-[#F4F8FF] via-[#FFFFFF] to-[#EEF0FF] py-12 dark:border-slate-800 dark:from-[#0B1220] dark:via-[#0F172A] dark:to-[#171A33] lg:py-16"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 lg:flex-row lg:items-center lg:gap-12 lg:px-8">
            <RegistrationPromoPanel showBrandLink={false} headingAs="h2" />
            <RegistrationCard />
          </div>
        </section>

        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-blue-50/70 via-white to-white py-16 dark:border-slate-800 dark:from-slate-900 dark:via-slate-950 dark:to-slate-950 lg:py-24">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 lg:grid-cols-2 lg:px-8">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Business Email &amp; Productivity SaaS
              </span>

              <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
                Business email that works the way your team does.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
                Professional business email and productivity tools designed to
                keep your team connected, organized and in control.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="#get-started"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>

                <Link
                  href="#product"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  Explore Features
                </Link>
              </div>
            </div>

            {/* Workspace Preview */}
            <div
              className={`${CARD_HOVER_CLASS} border border-blue-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />

                  <span className="ml-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    Simca Mail Workspace Preview (Illustrative Layout)
                  </span>
                </div>

                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  Custom Domain Ready
                </span>
              </div>

              <div className="mt-4 grid grid-cols-12 gap-3 text-xs">
                <div className="col-span-4 space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <div className="rounded-lg bg-blue-600 px-3 py-1.5 text-center font-semibold text-white">
                    Compose
                  </div>

                  {[
                    "Inbox",
                    "Sent",
                    "Drafts",
                    "Archive",
                    "Calendar",
                    "Tasks",
                  ].map((item, idx) => (
                    <div
                      key={item}
                      className={`rounded-md px-2.5 py-1.5 font-medium ${
                        idx === 0
                          ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {item}
                    </div>
                  ))}
                </div>

                <div className="col-span-8 space-y-2.5">
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-400 dark:border-slate-700">
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Search conversations, contacts, and attachments...
                    </span>
                  </div>

                  {[
                    {
                      sender: "Product Operations",
                      subject: "Q1 Domain & Team Rollout Checklist",
                      time: "10:24 AM",
                    },
                    {
                      sender: "Finance Team",
                      subject: "Updated Vendor Onboarding Policy",
                      time: "Yesterday",
                    },
                    {
                      sender: "Design Review",
                      subject: "Meeting Notes & Action Items",
                      time: "Dec 16",
                    },
                  ].map((row) => (
                    <div
                      key={row.subject}
                      className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                        <span>{row.sender}</span>
                        <span className="text-[11px] font-normal text-slate-500">
                          {row.time}
                        </span>
                      </div>

                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                        {row.subject}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Problem & Solution Section */}
        <section className="py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-4 lg:px-8">
            <div className="text-center">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Three email headaches. Now sorted.
              </h2>

              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Built to replace scattered inboxes and rigid administration with
                one cohesive platform.
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {/* Problem Card 1 */}
              <div
                className={`${CARD_HOVER_CLASS} border border-blue-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900`}
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <MessageSquareOff className="h-5 w-5" aria-hidden="true" />
                </span>

                <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Problem
                </p>

                <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  Disconnected communication
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Scattered conversations and disorganized inboxes can make
                  everyday work harder.
                </p>
              </div>

              {/* Problem Card 2 */}
              <div
                className={`${CARD_HOVER_CLASS} border border-blue-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900`}
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </span>

                <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Problem
                </p>

                <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  Limited business control
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Managing business domains, mailboxes and team access should be
                  simple and transparent.
                </p>
              </div>

              {/* Card 3 — Solution */}
              <div
                className={`${CARD_HOVER_CLASS} border border-blue-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900`}
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>

                <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Solution
                </p>

                <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  A better way to work
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Bring professional email, organization management and
                  productivity tools together in one platform.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Comparison Section */}
        <section className="border-t border-slate-200 bg-slate-50 py-16 dark:border-slate-800 dark:bg-slate-900/40 lg:py-20">
          <div className="mx-auto max-w-7xl px-4 lg:px-8">
            <div className="text-center">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                A smarter way to manage business email.
              </h2>
              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Compare unified organization-controlled email hosting with fragmented setups.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl border-2 border-blue-600 bg-white p-7 shadow-sm dark:border-blue-500 dark:bg-slate-900">
                <h3 className="text-lg font-bold text-blue-700 dark:text-blue-400">
                  With SIMCA MAIL
                </h3>
                <ul className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-200">
                  {[
                    "Centralized business email management",
                    "Custom-domain mailbox management",
                    "Organization-level controls",
                    "Integrated productivity tools",
                    "Configurable storage",
                    "Guided migration",
                    "Clear mailbox administration",
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-lg font-bold text-slate-700 dark:text-slate-300">
                  Without a unified business email platform
                </h3>
                <ul className="mt-5 space-y-3 text-sm text-slate-600 dark:text-slate-400">
                  {[
                    "Disconnected email services",
                    "Manual domain and mailbox administration",
                    "Scattered access management",
                    "Multiple productivity tools",
                    "Less visibility into storage",
                    "Complex manual migration",
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <X className="h-4 w-4 shrink-0 text-slate-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Product Overview */}
        <section
          id="product"
          className="border-t border-slate-200 bg-slate-50 py-16 dark:border-slate-800 dark:bg-slate-900/40 lg:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Everything your team needs to stay connected.
              </h2>

              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Core business email hosting paired with integrated productivity
                and domain controls.
              </p>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {PRODUCT_OVERVIEW.map((item) => {
                const Icon = item.icon;

                return (
                  <div
                    key={item.title}
                    className={`${CARD_HOVER_CLASS} flex flex-col justify-between border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900`}
                  >
                    <div>
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>

                      <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.description}
                      </p>
                    </div>

                    <Link
                      href={item.href}
                      className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Learn More
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Business Email Section */}
        <section id="business-email" className="py-16 lg:py-20">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 lg:grid-cols-2 lg:px-8">
            <div>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Your business deserves a better inbox.
              </h2>

              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Communicate under your own company domain with a clean,
                distraction-free inbox built for speed and clarity.
              </p>

              <ul className="mt-6 grid grid-cols-2 gap-3 text-sm text-slate-700 dark:text-slate-200">
                {[
                  "Professional email addresses",
                  "Custom business domains",
                  "Inbox organization",
                  "Email conversations",
                  "Attachments",
                  "Signatures",
                  "Fast search & filters",
                  "Custom folders",
                  "Scheduled sending",
                  "Spam protection",
                ].map((feature) => (
                  <li key={feature} className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              className={`${CARD_HOVER_CLASS} border border-blue-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Standards-Based Mail Delivery
                </p>

                <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                  Built for real external interoperability
                </h3>

                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Designed around standard SMTP, IMAP, SPF, DKIM, and DMARC
                  protocols so your organization communicates reliably with
                  teams on Gmail, Outlook, Yahoo, Apple Mail, and Thunderbird.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Productivity Section */}
        <section
          id="productivity"
          className="border-t border-slate-200 bg-slate-50 py-16 dark:border-slate-800 dark:bg-slate-900/40 lg:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                More than just an inbox.
              </h2>

              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Keep schedules, contacts, tasks, notes, bookmarks, and team
                discussions connected to your workday.
              </p>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  title: "Calendar",
                  body: "Coordinate meetings across day, week, and month views with recurring events, reminders, and shared team calendars.",
                },
                {
                  title: "Contacts",
                  body: "Maintain personal and organization-wide directories with contact groups, duplicate checks, and import/export.",
                },
                {
                  title: "Tasks",
                  body: "Turn priorities into trackable personal and team tasks with deadlines, categories, comments, and status updates.",
                },
                {
                  title: "Notes",
                  body: "Capture meeting minutes and project specs in rich-text notes organized by folders, pins, and attachments.",
                },
                {
                  title: "Bookmarks",
                  body: "Curate and share essential links and collections across your team without losing them in chat threads.",
                },
                {
                  title: "Team Collaboration",
                  body: "Keep everyone aligned with structured discussions, @mentions, announcements, and shared activity feeds.",
                },
              ].map((tool) => (
                <div
                  key={tool.title}
                  className={`${CARD_HOVER_CLASS} border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900`}
                >
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {tool.title}
                  </h3>

                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {tool.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Organization Management & Security */}
        <section id="organization-control" className="py-16 lg:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 lg:grid-cols-2 lg:px-8">
            <div
              className={`${CARD_HOVER_CLASS} border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900`}
            >
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Your organization. Your control.
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Manage your company’s email presence with straightforward
                administrative controls.
              </p>

              <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                {[
                  "Employee onboarding & CSV bulk creation",
                  "Custom domain setup & DNS verification",
                  "Dedicated employee mailbox provisioning",
                  "Email aliases & internal distribution groups",
                  "Customizable team roles & permissions",
                  "Pooled organization storage & subscription controls",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              id="security"
              className={`${CARD_HOVER_CLASS} border border-blue-200 bg-blue-50/40 p-8 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                <Lock className="h-5 w-5" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Security
                </span>
              </div>

              <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                Your business communication deserves protection.
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Security controls built into authentication, mail routing, and
                organization access.
              </p>

              <ul className="mt-6 grid grid-cols-2 gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                {[
                  "Secure authentication",
                  "Multi-factor authentication",
                  "Domain verification",
                  "SPF, DKIM & DMARC",
                  "Spam filtering",
                  "Malware scanning",
                  "Organization permissions",
                  "Audit logging",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Configurable Pricing Section */}
        <section
          id="pricing"
          className="border-t border-slate-200 bg-slate-50 py-16 dark:border-slate-800 dark:bg-slate-900/40 lg:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 lg:px-8">
            <div className="flex flex-col items-center text-center">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Plans that grow with your team.
              </h2>

              <p className="mt-3 max-w-xl text-sm text-slate-600 dark:text-slate-300">
                Pricing tiers are configurable per deployment. Contact our team
                for current commercial rates or start an organization account to
                explore.
              </p>

              <div
                role="group"
                aria-label="Billing interval"
                className="mt-6 inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => setBillingCycle("monthly")}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                    billingCycle === "monthly"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Monthly
                </button>

                <button
                  type="button"
                  onClick={() => setBillingCycle("yearly")}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                    billingCycle === "yearly"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Yearly
                </button>
              </div>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
              {plans.length > 0 ? (
                plans.map((plan, idx) => {
                  const priceCents =
                    billingCycle === "monthly" ? plan.monthly_price_cents : plan.yearly_price_cents;
                  const highlighted = idx === 1;
                  return (
                    <div
                      key={plan.id}
                      className={`${CARD_HOVER_CLASS} flex flex-col justify-between bg-white p-6 dark:bg-slate-900 ${
                        highlighted
                          ? "border-2 border-blue-600 shadow-md dark:border-blue-500"
                          : "border border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                          {plan.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {plan.description}
                        </p>
                        <p className="mt-4 text-xl font-bold text-blue-600 dark:text-blue-400">
                          {formatCurrencyCents(priceCents)}
                          {priceCents > 0 ? (
                            <span className="text-xs font-normal text-slate-500">
                              {plan.per_user_pricing ? " / user" : ""} /{" "}
                              {billingCycle === "monthly" ? "mo" : "yr"}
                            </span>
                          ) : null}
                        </p>
                        <ul className="mt-5 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                          <li className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span>
                              {formatStorageBytes(plan.pooled_storage_bytes)} organization storage
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span>
                              {plan.per_mailbox_storage_bytes
                                ? `${formatStorageBytes(plan.per_mailbox_storage_bytes)} per mailbox`
                                : "Pooled mailbox storage"}
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span>Up to {plan.max_mailboxes} mailboxes</span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span>{plan.max_aliases_per_mailbox} aliases per mailbox</span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span>
                              {plan.migration_enabled
                                ? "Guided email migration included"
                                : "Standard onboarding"}
                            </span>
                          </li>
                        </ul>
                      </div>

                      <Link
                        href={plan.code === "business-enterprise" ? "/contact" : "/register"}
                        className={`mt-7 block rounded-xl px-4 py-2.5 text-center text-sm font-semibold transition-colors ${
                          highlighted
                            ? "bg-blue-600 text-white hover:bg-blue-700"
                            : "border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        {plan.code === "business-enterprise" ? "Contact Sales" : "Get Started"}
                      </Link>
                    </div>
                  );
                })
              ) : (
                <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  {plansLoaded
                    ? "Plans are centrally managed by platform administrators. Start the backend service to load live pricing and storage tiers."
                    : "Loading live plans and storage allocations..."}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="py-16 lg:py-20">
          <div className="mx-auto max-w-4xl px-4 lg:px-8">
            <div className="text-center">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Frequently asked questions
              </h2>

              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Answers to common questions about custom domains, mailboxes, and
                getting started.
              </p>
            </div>

            <div className="mt-10">
              <Accordion items={FAQ_ITEMS} />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
