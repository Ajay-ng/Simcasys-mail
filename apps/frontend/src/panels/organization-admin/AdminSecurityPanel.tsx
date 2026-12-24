"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  orgAdminApi,
  type DataSubjectRequestRow,
  type OrgMailOperations,
  type OrgRbacRoleRow,
  type OrgRoleAssignmentRow,
  type OrgSecurityPolicyRow,
  type QuarantinedMessageRow,
  type SecurityOverview,
} from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import type { AuditLogRow, OrgMember } from "./AdminConsole";
import { PERMISSION_CATEGORIES } from "./VisualRoleSelector";

type SecuritySubSection =
  | "dashboard"
  | "security"
  | "roles"
  | "privileges"
  | "spam"
  | "phishing"
  | "quarantine"
  | "dsr"
  | "blocked"
  | "recovery"
  | "recall";

export function AdminSecurityPanel({
  members,
  mailOps,
  auditLogs,
  initialSection = "roles",
  onRefreshOrg,
}: {
  members: OrgMember[];
  mailOps: OrgMailOperations | null;
  auditLogs: AuditLogRow[];
  initialSection?: SecuritySubSection;
  onRefreshOrg: () => Promise<void>;
}) {
  const toast = useToast();
  const [subSection, setSubSection] = useState<SecuritySubSection>(initialSection);
  const [rolesGroupOpen, setRolesGroupOpen] = useState(true);

  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [roles, setRoles] = useState<OrgRbacRoleRow[]>([]);
  const [assignments, setAssignments] = useState<OrgRoleAssignmentRow[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [roleSearch, setRoleSearch] = useState("");
  const [assignSearch, setAssignSearch] = useState("");
  const [selectedAssignIds, setSelectedAssignIds] = useState<string[]>([]);
  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const [customRoleName, setCustomRoleName] = useState("");
  const [customRoleDesc, setCustomRoleDesc] = useState("");
  const [customRolePerms, setCustomRolePerms] = useState<string[]>(["users.view"]);
  const [assignMemberId, setAssignMemberId] = useState(members[0]?.membership_id ?? "");
  const [assignOpen, setAssignOpen] = useState(false);

  const [policy, setPolicy] = useState<OrgSecurityPolicyRow | null>(null);
  const [allowedInput, setAllowedInput] = useState("");
  const [blockedInput, setBlockedInput] = useState("");
  const [quarantine, setQuarantine] = useState<QuarantinedMessageRow[]>([]);
  const [dsrList, setDsrList] = useState<DataSubjectRequestRow[]>([]);
  const [dsrEmail, setDsrEmail] = useState("");
  const [dsrType, setDsrType] = useState<"export" | "erasure" | "rectification">("export");

  const loadSecurityData = useCallback(async () => {
    try {
      const [ov, roleData, pol, qRows, dsrRows] = await Promise.all([
        orgAdminApi.securityOverview(),
        orgAdminApi.listSecurityRoles(),
        orgAdminApi.getSecurityPolicies(),
        orgAdminApi.listQuarantine(),
        orgAdminApi.listDsr(),
      ]);
      setOverview(ov);
      setRoles(roleData.roles);
      setAssignments(roleData.assignments);
      setSelectedRoleId((prev) => prev || roleData.roles[1]?.id || roleData.roles[0]?.id || "");
      setPolicy(pol);
      setAllowedInput((pol.allowed_senders ?? []).join(", "));
      setBlockedInput((pol.blocked_senders ?? []).join(", "));
      setQuarantine(qRows);
      setDsrList(dsrRows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load security data.");
    }
  }, [toast]);

  useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId],
  );

  const roleAssignments = useMemo(() => {
    if (!selectedRole) return [];
    const q = roleSearch.trim().toLowerCase();
    return assignments.filter(
      (a) =>
        a.role_id === selectedRole.id &&
        (!q ||
          a.full_name.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q)),
    );
  }, [assignments, roleSearch, selectedRole]);

  const blockedAccounts = useMemo(
    () => members.filter((m) => m.status !== "active"),
    [members],
  );

  async function handleAssignRole(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRole || !assignMemberId) return;
    try {
      await orgAdminApi.assignSecurityRole(selectedRole.id, assignMemberId);
      toast.success("Role assigned.", `Added user to ${selectedRole.name}.`);
      setAssignOpen(false);
      await loadSecurityData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to assign role.");
    }
  }

  async function handleRemoveAssignment(id: string) {
    try {
      await orgAdminApi.removeSecurityRoleAssignment(id);
      toast.success("Role assignment removed.");
      await loadSecurityData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove assignment.");
    }
  }

  async function handleSavePolicy(nextPolicy: OrgSecurityPolicyRow) {
    try {
      const saved = await orgAdminApi.updateSecurityPolicies({
        spam_action: nextPolicy.spam_action,
        allowed_senders: allowedInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        blocked_senders: blockedInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        phishing_protection: nextPolicy.phishing_protection,
        malware_scan: nextPolicy.malware_scan,
        attachment_scan: nextPolicy.attachment_scan,
      });
      setPolicy(saved);
      toast.success("Security policy saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update security policy.");
    }
  }

  return (
    <div className="flex flex-col bg-white md:h-[calc(100vh-3.5rem)] md:flex-row md:overflow-hidden dark:bg-slate-950">
      {/* Column 2: Security & Compliance Navigation (independent scroll) */}
      <nav
        aria-label="Security & Compliance Navigation"
        className="w-full shrink-0 border-b border-border bg-card p-3.5 md:h-full md:w-64 md:overflow-y-auto md:border-b-0 md:border-r"
      >
        <div className="space-y-1 text-[14.5px]">
          {(
            [
              { id: "dashboard", label: "Dashboard" },
              { id: "security", label: "Security" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubSection(item.id)}
              className={`block w-full rounded-md px-3 py-2 text-left font-medium ${
                subSection === item.id
                  ? "bg-blue-600 text-white"
                  : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {item.label}
            </button>
          ))}

          {/* Expandable Roles and Privileges group matching Reference Image 3 */}
          <button
            type="button"
            onClick={() => setRolesGroupOpen((p) => !p)}
            className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left font-medium ${
              subSection === "roles" || subSection === "privileges"
                ? "bg-blue-600 text-white"
                : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <span>Roles and Privileges</span>
            {rolesGroupOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {rolesGroupOpen ? (
            <div className="space-y-0.5 pl-4">
              <button
                type="button"
                onClick={() => setSubSection("roles")}
                className={`block w-full rounded-md px-3 py-1.5 text-left ${
                  subSection === "roles"
                    ? "font-semibold text-blue-600 dark:text-blue-400"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                Roles
              </button>
              <button
                type="button"
                onClick={() => setSubSection("privileges")}
                className={`block w-full rounded-md px-3 py-1.5 text-left ${
                  subSection === "privileges"
                    ? "font-semibold text-blue-600 dark:text-blue-400"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                Privileges
              </button>
            </div>
          ) : null}

          {(
            [
              { id: "spam", label: "Spam Control" },
              { id: "phishing", label: "Phishing & Malware" },
              { id: "quarantine", label: "Quarantine" },
              { id: "dsr", label: "Data Subject Requests" },
              { id: "blocked", label: "Blocked accounts" },
              { id: "recovery", label: "Deleted Email Recovery" },
              { id: "recall", label: "Email Recall" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubSection(item.id)}
              className={`block w-full rounded-md px-3 py-2 text-left font-medium ${
                subSection === item.id
                  ? "bg-blue-600 text-white"
                  : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Column 3: Security Content (independent scroll) */}
      <div className="min-w-0 flex-1 md:h-full md:overflow-y-auto">
        {/* ROLES — 2-Pane Split View matching Reference Image 3 */}
        {subSection === "roles" ? (
          <div className="grid min-h-full lg:grid-cols-12">
            <div className="divide-y divide-slate-200 border-b border-slate-200 lg:col-span-5 lg:border-b-0 lg:border-r dark:divide-slate-800 dark:border-slate-800">
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Role Profiles ({roles.length})
                </span>
                <button
                  type="button"
                  onClick={() => setCreateRoleOpen((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3 w-3" /> Custom Role
                </button>
              </div>
              {createRoleOpen ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const created = await orgAdminApi.createSecurityRole({
                        name: customRoleName,
                        description: customRoleDesc,
                        permissions: customRolePerms,
                      });
                      toast.success("Custom role created.", created.name);
                      setCustomRoleName("");
                      setCustomRoleDesc("");
                      setCreateRoleOpen(false);
                      await loadSecurityData();
                      setSelectedRoleId(created.id);
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Failed to create role.");
                    }
                  }}
                  className="space-y-2.5 bg-slate-50 p-4 text-xs dark:bg-slate-900"
                >
                  <input
                    required
                    value={customRoleName}
                    onChange={(e) => setCustomRoleName(e.target.value)}
                    placeholder="Custom role name"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    required
                    value={customRoleDesc}
                    onChange={(e) => setCustomRoleDesc(e.target.value)}
                    placeholder="Role responsibilities description"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-950">
                    {PERMISSION_CATEGORIES.flatMap((c) => c.items).map((perm) => (
                      <label key={perm.key} className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={customRolePerms.includes(perm.key)}
                          onChange={(e) =>
                            setCustomRolePerms((prev) =>
                              e.target.checked
                                ? [...prev, perm.key]
                                : prev.filter((k) => k !== perm.key),
                            )
                          }
                        />
                        <span>{perm.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateRoleOpen(false)}
                      className="rounded border border-slate-300 px-2.5 py-1 dark:border-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-blue-600 px-3 py-1 font-semibold text-white"
                    >
                      Create Role
                    </button>
                  </div>
                </form>
              ) : null}
              {roles.map((role) => {
                const selected = selectedRole?.id === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                      selected
                        ? "bg-blue-50/80 dark:bg-blue-950/30"
                        : "hover:bg-slate-50 dark:hover:bg-slate-900"
                    }`}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                      <UserCheck className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {role.name}
                        </p>
                        <span className="text-[10px] font-medium text-slate-500">
                          {role.assigned_count} users
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                        {role.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-6 lg:col-span-7">
              {selectedRole ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {selectedRole.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {selectedRole.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setAssignOpen((p) => !p)}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" /> Assign
                    </button>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-medium text-slate-500">
                        Total: {roleAssignments.length}
                      </span>
                      <div className="flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 dark:border-slate-700">
                        <Search className="h-3.5 w-3.5 text-slate-400" />
                        <input
                          value={roleSearch}
                          onChange={(e) => setRoleSearch(e.target.value)}
                          placeholder={`Search ${selectedRole.name}`}
                          className="w-40 bg-transparent text-xs focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {assignOpen ? (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Assign Users to {selectedRole.name} ({selectedAssignIds.length} selected)
                        </p>
                        <input
                          value={assignSearch}
                          onChange={(e) => setAssignSearch(e.target.value)}
                          placeholder="Search eligible users..."
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div className="max-h-44 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-950">
                        {members
                          .filter((m) => {
                            const q = assignSearch.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              m.full_name.toLowerCase().includes(q) ||
                              m.email.toLowerCase().includes(q)
                            );
                          })
                          .map((m) => {
                            const checked = selectedAssignIds.includes(m.membership_id);
                            return (
                              <label
                                key={m.membership_id}
                                className="flex cursor-pointer items-center justify-between px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-900"
                              >
                                <span className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setSelectedAssignIds((prev) =>
                                        e.target.checked
                                          ? [...prev, m.membership_id]
                                          : prev.filter((id) => id !== m.membership_id),
                                      )
                                    }
                                  />
                                  <span className="font-medium">{m.full_name}</span>
                                  <span className="text-slate-500">({m.email})</span>
                                </span>
                                <span className="capitalize text-slate-400">
                                  {m.role_type.replace("_", " ")}
                                </span>
                              </label>
                            );
                          })}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAssignOpen(false);
                            setSelectedAssignIds([]);
                          }}
                          className="rounded border border-slate-300 px-3 py-1.5 dark:border-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={selectedAssignIds.length === 0}
                          onClick={async () => {
                            try {
                              await orgAdminApi.bulkAssignRole(selectedRole.id, selectedAssignIds);
                              toast.success(
                                "Users assigned to role.",
                                `${selectedAssignIds.length} user(s) updated.`,
                              );
                              setSelectedAssignIds([]);
                              setAssignOpen(false);
                              await loadSecurityData();
                            } catch (err) {
                              toast.error(
                                err instanceof Error ? err.message : "Failed to assign users.",
                              );
                            }
                          }}
                          className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                        >
                          Confirm Assignment
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {roleAssignments.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between py-3 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-sky-500 font-semibold text-white">
                            {a.full_name.slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {a.full_name}
                            </p>
                            <p className="text-[11px] text-slate-500">{a.email}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveAssignment(a.id)}
                          aria-label={`Remove ${a.full_name}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {roleAssignments.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No users assigned to {selectedRole.name} yet.
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* PRIVILEGES */}
        {subSection === "privileges" ? (
          <div className="space-y-4 p-6">
            <h3 className="text-base font-semibold">Role Privileges Matrix</h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Role</th>
                    <th className="px-4 py-2.5 font-medium">Granted Privileges</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {roles.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-semibold">{r.name}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(r.permissions ?? []).map((p) => (
                            <span
                              key={p}
                              className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* SECURITY DASHBOARD */}
        {subSection === "dashboard" ? (
          <div className="grid gap-4 p-6 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
              <p className="text-slate-500">Active Administrators</p>
              <p className="mt-1 text-2xl font-bold">{overview?.active_admins ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
              <p className="text-slate-500">MFA Adoption</p>
              <p className="mt-1 text-2xl font-bold">
                {overview?.mfa_enabled_count ?? 0} / {overview?.total_members ?? members.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
              <p className="text-slate-500">Suspended / Blocked Accounts</p>
              <p className="mt-1 text-2xl font-bold">{overview?.suspended_accounts_count ?? 0}</p>
            </div>
          </div>
        ) : null}

        {/* SECURITY EVENTS */}
        {subSection === "security" ? (
          <div className="space-y-3 p-6 text-xs">
            <h3 className="text-base font-semibold">Recent Security Activity</h3>
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 dark:border-slate-800"
              >
                <span className="font-mono">{log.action}</span>
                <span className="text-slate-500">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        {/* SPAM CONTROL & PHISHING/MALWARE */}
        {(subSection === "spam" || subSection === "phishing") && policy ? (
          <div className="max-w-xl space-y-4 p-6 text-xs">
            <h3 className="text-base font-semibold">
              {subSection === "spam" ? "Spam Control (Rspamd)" : "Phishing & Malware (ClamAV)"}
            </h3>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300">
                Spam Handling Action
              </label>
              <select
                value={policy.spam_action}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    spam_action: e.target.value as OrgSecurityPolicyRow["spam_action"],
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="quarantine">Move to Quarantine</option>
                <option value="tag_subject">Tag Subject ([SPAM])</option>
                <option value="reject">Reject at SMTP</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300">
                Allowed Senders (comma-separated)
              </label>
              <input
                value={allowedInput}
                onChange={(e) => setAllowedInput(e.target.value)}
                placeholder="partner@domain.com, trusted.org"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300">
                Blocked Senders (comma-separated)
              </label>
              <input
                value={blockedInput}
                onChange={(e) => setBlockedInput(e.target.value)}
                placeholder="spammer@bad.com"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={policy.phishing_protection}
                onChange={(e) =>
                  setPolicy({ ...policy, phishing_protection: e.target.checked })
                }
              />
              <span>Enable Phishing Protection</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={policy.malware_scan}
                onChange={(e) => setPolicy({ ...policy, malware_scan: e.target.checked })}
              />
              <span>Enable ClamAV Malware &amp; Attachment Scanning</span>
            </label>
            <button
              type="button"
              onClick={() => void handleSavePolicy(policy)}
              className="rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
            >
              Save Policy
            </button>
          </div>
        ) : null}

        {/* QUARANTINE */}
        {subSection === "quarantine" ? (
          <div className="space-y-4 p-6 text-xs">
            <h3 className="text-base font-semibold">Quarantined Messages</h3>
            {quarantine.map((q) => (
              <div
                key={q.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <div>
                  <p className="font-semibold">{q.subject || "(No Subject)"}</p>
                  <p className="text-slate-500">
                    {q.sender_address} → {q.recipient_address} ({q.reason})
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await orgAdminApi.releaseQuarantine(q.id);
                      toast.success("Message released.");
                      await loadSecurityData();
                    }}
                    className="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50 dark:border-slate-700"
                  >
                    Release
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await orgAdminApi.deleteQuarantine(q.id);
                      toast.success("Quarantined message deleted.");
                      await loadSecurityData();
                    }}
                    className="rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {quarantine.length === 0 ? (
              <p className="text-slate-500">No quarantined messages.</p>
            ) : null}
          </div>
        ) : null}

        {/* DATA SUBJECT REQUESTS */}
        {subSection === "dsr" ? (
          <div className="space-y-4 p-6 text-xs">
            <h3 className="text-base font-semibold">Data Subject Requests</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await orgAdminApi.createDsr({ request_type: dsrType, requester_email: dsrEmail });
                toast.success("Data Subject Request logged.");
                setDsrEmail("");
                await loadSecurityData();
              }}
              className="flex flex-wrap gap-2"
            >
              <select
                value={dsrType}
                onChange={(e) =>
                  setDsrType(e.target.value as "export" | "erasure" | "rectification")
                }
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="export">Export</option>
                <option value="erasure">Erasure</option>
                <option value="rectification">Rectification</option>
              </select>
              <input
                required
                type="email"
                placeholder="requester@domain.com"
                value={dsrEmail}
                onChange={(e) => setDsrEmail(e.target.value)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white"
              >
                Create DSR
              </button>
            </form>
            {dsrList.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 dark:border-slate-800"
              >
                <span>
                  <strong className="uppercase">{d.request_type}</strong> · {d.requester_email}
                </span>
                <span className="uppercase text-slate-500">{d.status}</span>
              </div>
            ))}
          </div>
        ) : null}

        {/* BLOCKED ACCOUNTS */}
        {subSection === "blocked" ? (
          <div className="space-y-3 p-6 text-xs">
            <h3 className="text-base font-semibold">Blocked &amp; Suspended Accounts</h3>
            {blockedAccounts.map((m) => (
              <div
                key={m.membership_id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 dark:border-slate-800"
              >
                <span>
                  {m.full_name} ({m.email})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await orgAdminApi.updateMember(m.membership_id, { status: "active" });
                    toast.success("Account unblocked.", m.email);
                    await onRefreshOrg();
                  }}
                  className="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50 dark:border-slate-700"
                >
                  Unblock
                </button>
              </div>
            ))}
            {blockedAccounts.length === 0 ? (
              <p className="text-slate-500">No blocked or suspended accounts.</p>
            ) : null}
          </div>
        ) : null}

        {/* DELETED EMAIL RECOVERY & EMAIL RECALL */}
        {(subSection === "recovery" || subSection === "recall") ? (
          <div className="max-w-xl space-y-3 p-6 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600" />
              <h3 className="text-base font-semibold">
                {subSection === "recovery" ? "Deleted Email Recovery" : "Email Recall"}
              </h3>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              {subSection === "recovery"
                ? "Messages moved to Trash remain recoverable by mailbox owners until permanently purged. Retention backup recovery requires live maildir snapshots on your mail host."
                : `Internal recall status: ${mailOps?.health.queued_count ?? 0} queued messages can be halted before SMTP submission. Messages already transmitted to external servers cannot be guaranteed recalled.`}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
