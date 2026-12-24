"use client";

import React from "react";
import { CreditCard, Globe, Inbox, Mail, Pencil, Users, UsersRound } from "lucide-react";
import type {
  DomainRow,
  DistributionGroupRow,
  MeResponse,
  OrgMailOperations,
  OrgSubscriptionSummary,
} from "@/lib/api/client";
import { Card } from "@/components/ui/card";
import type { AdminSection, OrgMember } from "../types/admin.types";

export function AdminDashboardSection({
  me,
  activeOrgName,
  verifiedDomain,
  subscription,
  domains,
  members,
  groups,
  mailOps,
  onNavigate,
}: {
  me: MeResponse;
  activeOrgName: string;
  verifiedDomain?: DomainRow;
  subscription: OrgSubscriptionSummary | null;
  domains: DomainRow[];
  members: OrgMember[];
  groups: DistributionGroupRow[];
  mailOps: OrgMailOperations | null;
  onNavigate: (section: AdminSection) => void;
}) {
  const activeCount = members.filter((m) => m.status === "active").length;
  const inactiveCount = members.length - activeCount;

  return (
    <div className="space-y-5">
      {/* Organization Summary Header Card */}
      <Card className="relative flex flex-wrap items-center justify-between gap-6 p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/40 text-primary">
            <Mail className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[19px] font-bold text-foreground">{activeOrgName}</h2>
            <p className="text-[13.5px] text-muted-foreground">
              {verifiedDomain?.domain_name ?? "No domain configured"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-10 gap-y-3 text-[13.5px] sm:pr-10">
          <div>
            <p className="text-muted-foreground">Super Administrator Email Address</p>
            <p className="mt-0.5 font-semibold text-foreground">{me.user.email}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Plan</p>
            <p className="mt-0.5 font-semibold text-foreground">
              {subscription?.plan_name ?? "Standard"}{" "}
              <button
                type="button"
                onClick={() => onNavigate("subscription")}
                className="ml-1.5 font-medium text-primary hover:underline"
              >
                Upgrade
              </button>
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Subscription Duration</p>
            <p className="mt-0.5 font-semibold capitalize text-foreground">
              {subscription?.billing_cycle ?? "-"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Status</p>
            <p className="mt-0.5 font-semibold capitalize text-emerald-600 dark:text-emerald-400">
              {subscription?.status ?? "active"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("organization")}
          aria-label="Edit organization profile"
          className="absolute right-4 top-4 rounded-full border border-border p-1.5 text-muted-foreground hover:bg-secondary"
        >
          <Pencil className="h-4 w-4" />
        </button>
      </Card>

      {/* 4 Colored-Border Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate("domains")}
          className="flex items-center gap-4 rounded-xl border border-red-400/70 bg-card p-5 text-left transition-colors hover:bg-secondary/50 dark:border-red-500/50"
        >
          <Globe className="h-7 w-7 shrink-0 text-red-500" aria-hidden="true" />
          <div>
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-muted-foreground">
              DOMAINS
            </p>
            <p className="mt-0.5 text-2xl font-bold">{domains.length}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("users")}
          className="flex items-center gap-4 rounded-xl border border-emerald-400/70 bg-card p-5 text-left transition-colors hover:bg-secondary/50 dark:border-emerald-500/50"
        >
          <Users className="h-7 w-7 shrink-0 text-emerald-500" aria-hidden="true" />
          <div>
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-muted-foreground">
              ORGANIZATION USERS
            </p>
            <p className="mt-0.5 text-2xl font-bold">{members.length}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("groups")}
          className="flex items-center gap-4 rounded-xl border border-indigo-400/70 bg-card p-5 text-left transition-colors hover:bg-secondary/50 dark:border-indigo-500/50"
        >
          <UsersRound className="h-7 w-7 shrink-0 text-indigo-500" aria-hidden="true" />
          <div>
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-muted-foreground">
              GROUPS
            </p>
            <p className="mt-0.5 text-2xl font-bold">{groups.length}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("subscription")}
          className="flex items-center gap-4 rounded-xl border border-amber-400/70 bg-card p-5 text-left transition-colors hover:bg-secondary/50 dark:border-amber-500/50"
        >
          <CreditCard className="h-7 w-7 shrink-0 text-amber-500" aria-hidden="true" />
          <div>
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-muted-foreground">
              TOTAL LICENSES
            </p>
            <p className="mt-0.5 text-2xl font-bold">{subscription?.max_mailboxes ?? 10}</p>
          </div>
        </button>
      </div>

      {/* Bottom Two Dashboard Panels */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-6 lg:col-span-5">
          <h2 className="text-[16px] font-semibold">Organization Users Summary</h2>
          <div className="mt-6 flex flex-col items-center justify-center">
            <div className="relative flex h-36 w-36 items-center justify-center rounded-full border-[14px] border-emerald-500/90">
              <div className="text-center">
                <p className="text-2xl font-bold">{activeCount}</p>
                <p className="text-[12.5px] text-muted-foreground">Active users</p>
              </div>
            </div>
            <div className="mt-5 flex items-center gap-6 text-[13.5px]">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                Active users ({activeCount})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                Inactive ({inactiveCount})
              </span>
            </div>
          </div>
        </Card>

        <Card className="p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">Email Traffic Stats</h2>
            <button
              type="button"
              onClick={() => onNavigate("reports")}
              className="text-[13.5px] font-medium text-primary hover:underline"
            >
              View all reports
            </button>
          </div>

          {(mailOps?.health.sent_count ?? 0) === 0 &&
          (mailOps?.health.inbound_count ?? 0) === 0 &&
          (mailOps?.health.failed_count ?? 0) === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-muted-foreground">
              <Inbox className="h-10 w-10" aria-hidden="true" />
              <p className="mt-2 text-[14px]">No data available</p>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-4 text-[13.5px] sm:grid-cols-4">
              <div className="rounded-lg border border-border p-4">
                <p className="text-muted-foreground">Sent</p>
                <p className="mt-1 text-xl font-bold text-emerald-600">
                  {mailOps?.health.sent_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border p-4">
                <p className="text-muted-foreground">Received</p>
                <p className="mt-1 text-xl font-bold text-blue-600">
                  {mailOps?.health.inbound_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border p-4">
                <p className="text-muted-foreground">Failed</p>
                <p className="mt-1 text-xl font-bold text-amber-600">
                  {mailOps?.health.failed_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border p-4">
                <p className="text-muted-foreground">Bounced</p>
                <p className="mt-1 text-xl font-bold text-red-600">
                  {mailOps?.health.bounced_count ?? 0}
                </p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
