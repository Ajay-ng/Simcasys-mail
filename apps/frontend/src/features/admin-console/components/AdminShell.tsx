"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownUp,
  Bell,
  Building2,
  CreditCard,
  FileBarChart2,
  FolderCog,
  Globe,
  HelpCircle,
  Home,
  LayoutGrid,
  Mail,
  Menu,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import type { MeResponse, OnboardingState } from "@/lib/api/client";
import { SimcasysLogo } from "@/components/ui/SimcasysLogo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ProfileMenu } from "@/features/profile/components/ProfileMenu";
import type { AdminSection } from "../types/admin.types";

const NAV_ITEMS: {
  id: AdminSection;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "dashboard", label: "Dashboard", Icon: LayoutGrid },
  { id: "organization", label: "Organization", Icon: Building2 },
  { id: "domains", label: "Domains", Icon: Globe },
  { id: "users", label: "Users", Icon: Users },
  { id: "groups", label: "Groups", Icon: UsersRound },
  { id: "migration", label: "Data Migration", Icon: ArrowDownUp },
  { id: "mail-settings", label: "Mail Settings", Icon: Mail },
  { id: "security", label: "Security & Compliance", Icon: ShieldCheck },
  { id: "ediscovery", label: "eDiscovery", Icon: Search },
  { id: "subscription", label: "Subscription", Icon: CreditCard },
  { id: "other-apps", label: "Other App Settings", Icon: FolderCog },
  { id: "reports", label: "Reports", Icon: FileBarChart2 },
];

export function AdminShell({
  me,
  section,
  title,
  searchQuery,
  onSearchChange,
  onSelectSection,
  mobileNavOpen,
  onToggleMobileNav,
  refreshing,
  onRefresh,
  onSwitchOrg,
  onLogout,
  onboarding,
  children,
}: {
  me: MeResponse;
  section: AdminSection;
  title: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectSection: (s: AdminSection) => void;
  mobileNavOpen: boolean;
  onToggleMobileNav: () => void;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onSwitchOrg: (orgId: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onboarding: OnboardingState | null;
  children: React.ReactNode;
}) {
  const hasMailHealthWarning =
    onboarding !== null && !onboarding.eligibility.provisioning_enabled;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Dark Navy Left Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? "fixed inset-y-0 left-0 z-40 flex" : "hidden md:flex"
        } w-56 shrink-0 flex-col overflow-y-auto bg-[#161D2E] py-4 text-slate-300`}
      >
        <div className="mb-4 flex items-center gap-2.5 px-4">
          <SimcasysLogo variant="dark" />
        </div>

        <nav aria-label="Admin Console Navigation" className="flex w-full flex-1 flex-col gap-1 px-2.5">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectSection(id)}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "bg-[#222C45] text-white"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon className="h-[21px] w-[21px] shrink-0" aria-hidden="true" />
                <span className="truncate text-[14.5px] font-medium leading-snug">{label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleMobileNav}
              aria-label="Toggle navigation menu"
              className="rounded-md p-2 text-muted-foreground hover:bg-secondary md:hidden"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <h1 className="text-[22px] font-semibold tracking-tight text-foreground">{title}</h1>
            {me.organizations.length > 1 ? (
              <select
                aria-label="Switch organization"
                value={me.active_organization_id ?? ""}
                onChange={(e) => void onSwitchOrg(e.target.value)}
                className="h-9 rounded-lg border border-input bg-secondary/50 px-3 py-1 text-[14px] text-foreground"
              >
                {me.organizations.map((org) => (
                  <option key={org.organization_id} value={org.organization_id}>
                    {org.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center overflow-hidden rounded-lg border border-input bg-secondary/40 text-[14px] sm:flex">
              <span className="border-r border-input px-3 py-1.5 font-medium text-muted-foreground">
                {section === "dashboard" ? "Quick Access" : title.split(" ")[0]}
              </span>
              <div className="flex items-center gap-2 px-3">
                <Search className="h-[18px] w-[18px] text-muted-foreground" aria-hidden="true" />
                <input
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search (Alt + q)"
                  className="w-48 bg-transparent py-1.5 text-[14.5px] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onRefresh()}
              title="Refresh"
              aria-label="Refresh admin data"
              className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"
            >
              <RefreshCw className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <Link
              href="/help"
              aria-label="Help documentation"
              className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"
            >
              <HelpCircle className="h-5 w-5" />
            </Link>
            <button
              type="button"
              onClick={() => onSelectSection("mail-settings")}
              aria-label="Operational alerts"
              className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"
            >
              <Bell className="h-5 w-5" />
            </button>
            <Link
              href="/mail"
              title="Open Employee Mail Workspace"
              aria-label="Open Employee Mail Workspace"
              className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"
            >
              <Home className="h-5 w-5" />
            </Link>
            <ThemeToggle />
            <ProfileMenu me={me} onLogout={onLogout} />
          </div>
        </header>

        {hasMailHealthWarning ? (
          <div className="flex items-center justify-between gap-4 border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-[13.5px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                <strong>Mail configuration attention needed:</strong>{" "}
                {onboarding?.eligibility.blocking_reasons[0] ??
                  "Verify MX, SPF, and DKIM DNS health in Domains."}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectSection("domains")}
              className="shrink-0 font-semibold text-amber-800 underline dark:text-amber-300"
            >
              Review Domains
            </button>
          </div>
        ) : null}

        {children}
      </div>
    </div>
  );
}
