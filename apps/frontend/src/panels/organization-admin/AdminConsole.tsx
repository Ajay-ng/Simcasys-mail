"use client";

import React, { useMemo, useState } from "react";
import { orgAdminApi, type MailboxRow } from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import {
  AdminShell,
  AdminDashboardSection,
  AdminUsersSection,
  AdminGroupsSection,
  AdminMigrationSection,
  AdminDomainsSection,
  AdminMailSettingsSection,
  AdminOrganizationProfileSection,
  AdminReportsSection,
  AdminEdiscoverySection,
  AdminOtherAppsSection,
  AdminSubscriptionSection,
  type AdminSection,
  type AdminConsoleProps,
  type OrgMember,
  type AuditLogRow,
} from "@/features/admin-console";
import { AdminSecurityPanel } from "./AdminSecurityPanel";

export type { OrgMember, AuditLogRow };

export function AdminConsole({
  me,
  members,
  subscription,
  onboarding,
  domains,
  mailboxes,
  aliases,
  groups,
  migrations,
  mailOps,
  auditLogs,
  refreshing,
  onRefresh,
  onSwitchOrg,
  onLogout,
}: AdminConsoleProps) {
  const toast = useToast();
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [groupSubTab, setGroupSubTab] = useState<"distribution" | "shared">("distribution");
  const [migSubTab, setMigSubTab] = useState<"migrations" | "servers" | "settings" | "apps">(
    "migrations",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const activeOrg = me.organizations.find((o) => o.organization_id === me.active_organization_id);
  const verifiedDomain = domains.find((d) => d.ownership_verified_at) ?? domains[0];

  const mailboxByMembership = useMemo(() => {
    const map = new Map<string, MailboxRow>();
    for (const mbx of mailboxes) {
      if (mbx.membership_id) {
        map.set(mbx.membership_id, mbx);
      }
    }
    return map;
  }, [mailboxes]);

  const sharedMailboxes = useMemo(
    () => mailboxes.filter((m) => m.mailbox_type === "shared"),
    [mailboxes],
  );

  const storagePct = subscription
    ? Math.min(
        100,
        Math.round(
          (subscription.pooled_storage_used_bytes /
            Math.max(1, subscription.effective_pooled_storage_bytes)) *
            100,
        ),
      )
    : 0;

  const sectionTitle: Record<AdminSection, string> = {
    dashboard: "Dashboard",
    organization: "Organization",
    domains: "Domains",
    users: "Users",
    groups:
      groupSubTab === "distribution"
        ? "Groups - Distribution List"
        : "Groups - Shared Mailbox",
    migration: "Data Migration",
    "mail-settings": "Mail Settings",
    security: "Security & Compliance",
    ediscovery: "eDiscovery",
    subscription: "Subscription",
    "other-apps": "Other App Settings",
    reports: "Reports",
  };

  async function handleRecheckDns(domainId: string) {
    try {
      const res = await orgAdminApi.checkDomainDns(domainId);
      await onRefresh();
      if (res.domain.mail_enabled) {
        toast.success("DNS health verified.", "MX, SPF, and DKIM checks passed.");
      } else {
        toast.warning("DNS configuration issue detected.", "Check MX, SPF, and DKIM records.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to check DNS health.");
    }
  }

  return (
    <AdminShell
      me={me}
      section={section}
      title={sectionTitle[section]}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      onSelectSection={(next) => {
        setSection(next);
        setMobileNavOpen(false);
      }}
      mobileNavOpen={mobileNavOpen}
      onToggleMobileNav={() => setMobileNavOpen((p) => !p)}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onSwitchOrg={onSwitchOrg}
      onLogout={onLogout}
      onboarding={onboarding}
    >
      <div className="flex flex-1 bg-card">
        {section === "groups" ? (
          <div className="w-56 shrink-0 border-r border-border bg-card p-3">
            <p className="px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
              Groups
            </p>
            {(
              [
                { id: "distribution", label: "Distribution List" },
                { id: "shared", label: "Shared Mailbox" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGroupSubTab(tab.id)}
                className={`mt-1 block w-full rounded-lg px-3 py-2 text-left text-[14px] font-medium ${
                  groupSubTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground/85 hover:bg-secondary"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        {section === "migration" ? (
          <div className="w-56 shrink-0 border-r border-border bg-card p-3">
            <p className="px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
              Data Migration
            </p>
            {(
              [
                { id: "migrations", label: "Migrations" },
                { id: "servers", label: "Saved Server Details" },
                { id: "settings", label: "Saved Settings" },
                { id: "apps", label: "Applications" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMigSubTab(tab.id)}
                className={`mt-1 block w-full rounded-lg px-3 py-2 text-left text-[14px] font-medium ${
                  migSubTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground/85 hover:bg-secondary"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        <main className="min-w-0 flex-1 p-6">
          {section === "dashboard" ? (
            <AdminDashboardSection
              me={me}
              activeOrgName={activeOrg?.name ?? "Organization"}
              verifiedDomain={verifiedDomain}
              subscription={subscription}
              domains={domains}
              members={members}
              groups={groups}
              mailOps={mailOps}
              onNavigate={setSection}
            />
          ) : null}

          {section === "users" ? (
            <AdminUsersSection
              members={members}
              domains={domains}
              verifiedDomain={verifiedDomain}
              mailboxByMembership={mailboxByMembership}
              searchQuery={searchQuery}
              onNavigateToSecurity={() => setSection("security")}
              onRefresh={onRefresh}
            />
          ) : null}

          {section === "groups" ? (
            <AdminGroupsSection
              groupSubTab={groupSubTab}
              groups={groups}
              sharedMailboxes={sharedMailboxes}
              members={members}
              verifiedDomain={verifiedDomain}
              searchQuery={searchQuery}
              onRefresh={onRefresh}
            />
          ) : null}

          {section === "migration" ? (
            <AdminMigrationSection
              migSubTab={migSubTab}
              migrations={migrations}
              searchQuery={searchQuery}
              onRefresh={onRefresh}
            />
          ) : null}

          {section === "domains" ? (
            <AdminDomainsSection domains={domains} onRecheckDns={handleRecheckDns} />
          ) : null}

          {section === "mail-settings" ? (
            <AdminMailSettingsSection mailOps={mailOps} />
          ) : null}

          {section === "organization" ? (
            <AdminOrganizationProfileSection
              me={me}
              activeOrgName={activeOrg?.name ?? "Organization"}
              aliases={aliases}
              groups={groups}
            />
          ) : null}

          {section === "security" ? (
            <AdminSecurityPanel
              members={members}
              mailOps={mailOps}
              auditLogs={auditLogs}
              onRefreshOrg={onRefresh}
            />
          ) : null}

          {section === "reports" ? <AdminReportsSection mailOps={mailOps} /> : null}

          {section === "ediscovery" ? (
            <AdminEdiscoverySection mailOps={mailOps} searchQuery={searchQuery} />
          ) : null}

          {section === "other-apps" ? <AdminOtherAppsSection /> : null}

          {section === "subscription" ? (
            <AdminSubscriptionSection
              subscription={subscription}
              mailboxesCount={mailboxes.length}
              storagePct={storagePct}
            />
          ) : null}
        </main>
      </div>
    </AdminShell>
  );
}
