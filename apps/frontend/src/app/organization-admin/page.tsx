"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  apiRequest,
  authApi,
  orgAdminApi,
  type AliasRow,
  type DistributionGroupRow,
  type DomainRow,
  type MailboxRow,
  type MeResponse,
  type MigrationJobRow,
  type OnboardingState,
  type OrgMailOperations,
  type OrgSubscriptionSummary,
} from "@/lib/api/client";
import { ErrorBanner, LoadingState } from "@/components/ui/StateViews";
import {
  AdminConsole,
  type AuditLogRow,
  type OrgMember,
} from "@/panels/organization-admin/AdminConsole";

export default function OrgAdminPage() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [subscription, setSubscription] = useState<OrgSubscriptionSummary | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [mailboxes, setMailboxes] = useState<MailboxRow[]>([]);
  const [aliases, setAliases] = useState<AliasRow[]>([]);
  const [groups, setGroups] = useState<DistributionGroupRow[]>([]);
  const [migrations, setMigrations] = useState<MigrationJobRow[]>([]);
  const [mailOps, setMailOps] = useState<OrgMailOperations | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    try {
      const [session, memberRows, sub, ob, doms, mbxs, als, grps] = await Promise.all([
        authApi.me(),
        apiRequest<OrgMember[]>("/organization-admin/members"),
        orgAdminApi.subscription(),
        orgAdminApi.onboarding(),
        orgAdminApi.listDomains(),
        orgAdminApi.listMailboxes(),
        orgAdminApi.listAliases(),
        orgAdminApi.listGroups(),
      ]);

      const isCompleted =
        session.onboarding_completed ||
        ob.progress.current_state === "COMPLETED" ||
        Boolean(ob.progress.completed_at);

      if (!isCompleted) {
        router.replace("/organization-admin/setup");
        return;
      }

      setMe(session);
      setMembers(memberRows);
      setSubscription(sub);
      setOnboarding(ob);
      setDomains(doms);
      setMailboxes(mbxs);
      setAliases(als);
      setGroups(grps);

      void Promise.all([
        orgAdminApi.listMigrations().then(setMigrations),
        orgAdminApi.mailOperations(50).then(setMailOps),
        apiRequest<AuditLogRow[]>("/organization-admin/audit-logs?limit=50").then(setAuditLogs),
      ]).catch(() => {});
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load organization details. Please try again.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSwitchOrg(orgId: string) {
    if (!me) return;
    await authApi.switchOrganization(orgId, me.csrf_token);
    await loadData();
  }

  async function handleLogout() {
    if (!me) return;
    await authApi.logout(me.csrf_token);
    router.push("/login");
  }

  if (loading && !me) return <LoadingState label="Loading Organization Admin..." />;
  if (error && !me) return <ErrorBanner message={error} onRetry={loadData} />;
  if (!me) return null;

  return (
    <AdminConsole
      me={me}
      members={members}
      subscription={subscription}
      onboarding={onboarding}
      domains={domains}
      mailboxes={mailboxes}
      aliases={aliases}
      groups={groups}
      migrations={migrations}
      mailOps={mailOps}
      auditLogs={auditLogs}
      refreshing={refreshing}
      onRefresh={loadData}
      onSwitchOrg={handleSwitchOrg}
      onLogout={handleLogout}
    />
  );
}
