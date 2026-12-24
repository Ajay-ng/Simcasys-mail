"use client";

import React, { useState } from "react";
import { Plus, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import {
  superAdminApi,
  type PlatformAdminAssignment,
  type PlatformPermission,
  type PlatformRole,
} from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";

export const ALL_PLATFORM_PERMISSIONS: {
  key: PlatformPermission;
  label: string;
  category: string;
}[] = [
  { key: "platform_dashboard_view", label: "Platform Dashboard", category: "Overview" },
  { key: "mail_delivery_monitor", label: "Mail Delivery Monitoring", category: "Mail Monitoring" },
  { key: "domains_monitor", label: "Domain Monitoring", category: "Mail Monitoring" },
  { key: "mailboxes_monitor", label: "Mailbox Monitoring", category: "Mail Monitoring" },
  { key: "infrastructure_monitor", label: "Mail Queue & Infra Health", category: "Mail Monitoring" },
  { key: "abuse_manage", label: "Abuse & Spam Management", category: "Security" },
  { key: "migrations_monitor", label: "Migration Monitoring", category: "Operations" },
  { key: "organizations_manage", label: "Organization Management", category: "Tenants" },
  { key: "plans_manage", label: "Plans & Pricing", category: "Billing" },
  { key: "storage_configure", label: "Storage Configuration", category: "Billing" },
  { key: "subscriptions_manage", label: "Subscription Management", category: "Billing" },
  { key: "audit_logs_view", label: "Audit Logs View", category: "Security" },
  { key: "platform_roles_manage", label: "Custom Role Management", category: "Security" },
];

export function SuperAdminRoleManager({
  roles,
  assignments,
  onRefresh,
}: {
  roles: PlatformRole[];
  assignments: PlatformAdminAssignment[];
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [roleName, setRoleName] = useState("");
  const [roleDesc, setRoleDesc] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<PlatformPermission[]>([
    "platform_dashboard_view",
    "mail_delivery_monitor",
    "domains_monitor",
    "mailboxes_monitor",
  ]);
  const [assignEmail, setAssignEmail] = useState("");
  const [assignRoleId, setAssignRoleId] = useState(roles[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  function togglePerm(perm: PlatformPermission) {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await superAdminApi.createRole({
        name: roleName,
        description: roleDesc,
        permissions: selectedPerms,
      });
      toast.success("Custom role created.", `"${roleName}" is ready for assignment.`);
      setRoleName("");
      setRoleDesc("");
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create custom role");
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignRole(e: React.FormEvent) {
    e.preventDefault();
    const targetRole = assignRoleId || roles[0]?.id;
    if (!targetRole) {
      toast.warning("Select a role first.", "Create or select a role before assigning.");
      return;
    }
    setBusy(true);
    try {
      await superAdminApi.assignRole(assignEmail, targetRole);
      toast.success("Role assigned.", `Updated permissions for ${assignEmail}.`);
      setAssignEmail("");
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to assign role");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRole(roleId: string) {
    try {
      await superAdminApi.deleteRole(roleId);
      toast.success("Role deleted.");
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete role");
    }
  }

  async function handleRevokeAssignment(id: string) {
    try {
      await superAdminApi.revokeRoleAssignment(id);
      toast.success("Role assignment revoked.");
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke assignment");
    }
  }

  return (
    <div className="space-y-6">

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create Custom Monitoring Role */}
        <form
          onSubmit={handleCreateRole}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Create Custom Super Admin Role
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Create granular monitoring or operational roles and grant access only to selected
            platform features.
          </p>

          <div>
            <label
              htmlFor="custom-role-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Role Name
            </label>
            <input
              id="custom-role-name"
              required
              placeholder="e.g. Mail Delivery Monitor"
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="custom-role-desc"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Description
            </label>
            <input
              id="custom-role-desc"
              placeholder="Monitors SMTP queues, domains, and delivery events"
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              Monitoring &amp; Feature Permissions ({selectedPerms.length} selected)
            </p>
            <div className="grid max-h-56 gap-2 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-2">
              {ALL_PLATFORM_PERMISSIONS.map((perm) => (
                <label
                  key={perm.key}
                  className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <input
                    type="checkbox"
                    checked={selectedPerms.includes(perm.key)}
                    onChange={() => togglePerm(perm.key)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    <span className="block font-medium text-slate-900 dark:text-slate-100">
                      {perm.label}
                    </span>
                    <span className="text-[11px] text-slate-500">{perm.category}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Custom Role
          </button>
        </form>

        {/* Assign Role to Platform User */}
        <div className="space-y-6">
          <form
            onSubmit={handleAssignRole}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Assign Monitoring Role to User
              </h2>
            </div>

            <div>
              <label
                htmlFor="assign-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Registered User Email
              </label>
              <input
                id="assign-email"
                type="email"
                required
                placeholder="operator@simcamail.com"
                value={assignEmail}
                onChange={(e) => setAssignEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="assign-role-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Platform Role
              </label>
              <select
                id="assign-role-select"
                value={assignRoleId || roles[0]?.id || ""}
                onChange={(e) => setAssignRoleId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.permissions.length} permissions)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              Assign Role
            </button>
          </form>

          {/* Existing Roles List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Platform Roles ({roles.length})
            </h3>
            <div className="mt-3 space-y-2.5">
              {roles.map((r) => (
                <div
                  key={r.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {r.name}
                      </span>
                      {r.is_system ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          System
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{r.description}</p>
                    <p className="mt-1 text-[11px] text-blue-600 dark:text-blue-400">
                      {r.permissions.length} permissions
                    </p>
                  </div>
                  {!r.is_system ? (
                    <button
                      type="button"
                      aria-label={`Delete role ${r.name}`}
                      onClick={() => handleDeleteRole(r.id)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Role Assignments Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Assigned Platform Operators ({assignments.length})
          </h3>
        </div>
        {assignments.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            No custom platform role assignments yet.
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Assigned Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {assignments.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-white">{a.full_name}</div>
                    <div className="text-xs text-slate-500">{a.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                      {a.role_name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{a.status}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleRevokeAssignment(a.id)}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
