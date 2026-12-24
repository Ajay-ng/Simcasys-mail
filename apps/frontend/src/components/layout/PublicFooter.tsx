import Link from "next/link";
import { Mail } from "lucide-react";

const FOOTER_COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Business Email", href: "/#business-email" },
      { label: "Calendar", href: "/#productivity" },
      { label: "Contacts", href: "/#productivity" },
      { label: "Tasks", href: "/#productivity" },
      { label: "Notes", href: "/#productivity" },
      { label: "Collaboration", href: "/#productivity" },
    ],
  },
  {
    title: "Solutions",
    links: [
      { label: "Small Businesses", href: "/#organization-control" },
      { label: "Growing Teams", href: "/#organization-control" },
      { label: "Enterprises", href: "/#security" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Help Center", href: "/help" },
      { label: "Getting Started", href: "/help?category=getting-started" },
      { label: "Domain Setup", href: "/help?category=domain-setup" },
      { label: "FAQs", href: "/#faq" },
      { label: "Contact Support", href: "/contact" },
    ],
  },
  {
    title: "Company & Legal",
    links: [
      { label: "About", href: "/#product" },
      { label: "Contact", href: "/contact" },
      { label: "Privacy Policy", href: "/legal/privacy" },
      { label: "Terms of Service", href: "/legal/terms" },
      { label: "Cookie Policy", href: "/legal/cookies" },
    ],
  },
];

export function PublicFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-14 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-lg font-bold text-slate-900 dark:text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Mail className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Simca Mail</span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Professional business email hosting and integrated productivity tools built for
              organizations that value clarity, control, and security.
            </p>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
                {col.title}
              </h3>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-sm text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-slate-200 pt-8 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} Simca Mail. All rights reserved.</p>
          <p>Independent Business Email &amp; Productivity Platform</p>
        </div>
      </div>
    </footer>
  );
}
