"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Building2,
  FileSearch,
  HardDrive,
  LogOut,
  Mail,
  Shield,
  Users,
} from "lucide-react";
import {
  authApi,
  formatStorageBytes,
  superAdminApi,
  type AdminOrganizationRow,
  type AuditLogEntry,
  type PlatformAdminAssignment,
  type PlatformContext,
  type PlatformMonitoringOverview,
  type PlatformPermission,
  type PlatformRole,
  type SubscriptionPlan,
} from "@/lib/api/client";
import { ErrorBanner, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/providers/ToastProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SuperAdminPlanManager } from "./SuperAdminPlanManager";
import { SuperAdminRoleManager } from "./SuperAdminRoleManager";

type AdminTab = "overview" | "organizations" | "plans" | "roles" | "audit";

export function SuperAdminPanel() {
  const router = useRouter();
  const toast = useToast();
  const [ctx, setCtx] = useState<PlatformContext | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<PlatformMonitoringOverview | null>(null);
  const [orgs, setOrgs] = useState<AdminOrganizationRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [roles, setRoles] = useState<PlatformRole[]>([]);
  const [assignments, setAssignments] = useState<PlatformAdminAssignment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hasPerm = (p: PlatformPermission) => ctx?.permissions.includes(p) ?? false;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meRes, adminCtx] = await Promise.all([authApi.me(), superAdminApi.me()]);
      setCsrfToken(meRes.csrf_token);
      setCtx(adminCtx);

      const perms = new Set(adminCtx.permissions);
      const tasks: Promise<void>[] = [];

      if (perms.has("platform_dashboard_view")) {
        tasks.push(superAdminApi.overview().then(setOverview));
      }
      if (perms.has("organizations_manage") || perms.has("platform_dashboard_view")) {
        tasks.push(superAdminApi.listOrganizations().then(setOrgs));
      }
      if (
        perms.has("plans_manage") ||
        perms.has("storage_configure") ||
        perms.has("subscriptions_manage")
      ) {
        tasks.push(superAdminApi.listPlans().then(setPlans));
      }
      if (perms.has("platform_roles_manage")) {
        tasks.push(superAdminApi.listRoles().then(setRoles));
        tasks.push(superAdminApi.listRoleAssignments().then(setAssignments));
      }
      if (perms.has("audit_logs_view")) {
        tasks.push(superAdminApi.listAuditLogs().then(setAuditLogs));
      }

      await Promise.all(tasks);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Super Admin authentication or permission required.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleToggleOrgStatus(org: AdminOrganizationRow) {
    const next = org.status === "suspended" ? "active" : "suspended";
    try {
      await superAdminApi.updateOrganizationStatus(org.id, next);
      toast.success("Organization updated successfully.", `${org.name} is now ${next}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update organization status");
    }
  }

  async function handleLogout() {
    if (csrfToken) {
      await authApi.logout(csrfToken);
    }
    router.push("/login");
  }

  if (loading) return <LoadingState label="Loading Super Admin control plane..." />;

  if (!ctx) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorBanner message={error ?? "Super Admin access required."} />
        <button
          type="button"
          onClick={() => router.push("/login")}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Go to Super Admin Login
        </button>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof Shield; visible: boolean }[] = [
    {
      id: "overview",
      label: "Monitoring Overview",
      icon: Activity,
      visible: hasPerm("platform_dashboard_view"),
    },
    {
      id: "organizations",
      label: "Organizations",
      icon: Building2,
      visible: hasPerm("organizations_manage") || hasPerm("platform_dashboard_view"),
    },
    {
      id: "plans",
      label: "Plans & Storage",
      icon: HardDrive,
      visible: hasPerm("plans_manage") || hasPerm("storage_configure"),
    },
    {
      id: "roles",
      label: "Custom Roles & Access",
      icon: Users,
      visible: hasPerm("platform_roles_manage"),
    },
    {
      id: "audit",
      label: "Audit Logs",
      icon: FileSearch,
      visible: hasPerm("audit_logs_view"),
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              Simca Mail Super Admin
            </span>
            <span className="ml-2 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              {ctx.role_name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <span className="hidden text-xs text-slate-500 sm:inline">{ctx.email}</span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 lg:flex-row lg:px-8">
        <aside className="w-full shrink-0 space-y-1 lg:w-60">
          {navItems
            .filter((i) => i.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-blue-600 text-white"
                      : "text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </aside>

        <main className="flex-1 space-y-6">
          {error ? <ErrorBanner message={error} onRetry={loadAll} /> : null}

          {tab === "overview" && overview ? (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: "Total Organizations", value: String(overview.total_organizations) },
                  { label: "Active Organizations", value: String(overview.active_organizations) },
                  { label: "Total Users", value: String(overview.total_users) },
                  {
                    label: "Pooled Storage Allocated",
                    value: formatStorageBytes(overview.total_pooled_storage_quota_bytes),
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-xs font-medium text-slate-500">{stat.label}</p>
                    <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Mail Infrastructure &amp; Delivery Monitoring
                  </h2>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Postfix, Dovecot, Rspamd, and ClamAV telemetry hooks into this panel as Phase 3
                  mail containers are activated. Custom monitoring roles can be granted granular
                  access via <strong>Custom Roles &amp; Access</strong>.
                </p>
              </div>
            </div>
          ) : null}

          {tab === "organizations" ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Customer Organizations ({orgs.length})
                </h2>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">Organization</th>
                    <th className="px-4 py-3">Slug</th>
                    <th className="px-4 py-3">Storage Quota</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orgs.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {o.name}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{o.slug}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                        {formatStorageBytes(o.pooled_storage_used_bytes)} /{" "}
                        {formatStorageBytes(o.pooled_storage_quota_bytes)}
                      </td>
                      <td className="px-4 py-3">{o.status}</td>
                      <td className="px-4 py-3 text-right">
                        {hasPerm("organizations_manage") ? (
                          <button
                            type="button"
                            onClick={() => handleToggleOrgStatus(o)}
                            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            {o.status === "suspended" ? "Reactivate" : "Suspend"}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {tab === "plans" ? <SuperAdminPlanManager plans={plans} onRefresh={loadAll} /> : null}

          {tab === "roles" ? (
            <SuperAdminRoleManager roles={roles} assignments={assignments} onRefresh={loadAll} />
          ) : null}

          {tab === "audit" ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Platform Audit Logs ({auditLogs.length})
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {log.target_type} {log.target_id ? `(${log.target_id})` : ""}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
