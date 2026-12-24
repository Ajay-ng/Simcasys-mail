"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Crown,
  Headphones,
  Inbox,
  Info,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { OrgRbacRoleRow } from "@/lib/api/client";

export interface PermissionCategoryGroup {
  category: string;
  items: { key: string; label: string }[];
}

export const PERMISSION_CATEGORIES: PermissionCategoryGroup[] = [
  {
    category: "Users",
    items: [
      { key: "users.view", label: "View organization users" },
      { key: "users.create", label: "Create & invite users" },
      { key: "users.edit", label: "Edit user profiles & aliases" },
      { key: "users.deactivate", label: "Suspend / activate users" },
      { key: "users.delete", label: "Delete organization users" },
    ],
  },
  {
    category: "Mailboxes & Groups",
    items: [
      { key: "mailboxes.manage", label: "Provision & configure mailboxes" },
      { key: "mail.use", label: "Access employee mailbox & workspace" },
    ],
  },
  {
    category: "Domains & Mail Operations",
    items: [
      { key: "domains.manage", label: "Manage domains & DNS verification" },
      { key: "mail_logs.view", label: "View delivery logs & diagnostics" },
    ],
  },
  {
    category: "Security & Compliance",
    items: [
      { key: "spam.manage", label: "Manage spam & phishing policies" },
      { key: "quarantine.manage", label: "Review & release quarantined mail" },
      { key: "security.reports", label: "View security & compliance reports" },
      { key: "roles.manage", label: "Manage RBAC roles & privileges" },
    ],
  },
  {
    category: "Productivity & Integrations",
    items: [
      { key: "calendar.use", label: "Use Calendar" },
      { key: "contacts.use", label: "Use Contacts" },
      { key: "tasks.use", label: "Use Tasks" },
      { key: "notes.use", label: "Use Notes" },
      { key: "integrations.manage", label: "Manage marketplace integrations" },
    ],
  },
];

function roleMeta(name: string) {
  switch (name) {
    case "Super Administrator":
      return {
        icon: Crown,
        scope: "Full Organization Control",
        accent: "text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300",
      };
    case "Administrator":
      return {
        icon: ShieldCheck,
        scope: "Organization Operations",
        accent: "text-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300",
      };
    case "User Management Admin":
      return {
        icon: Users,
        scope: "Users, Groups & Mailboxes",
        accent: "text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300",
      };
    case "Spam Control Admin":
      return {
        icon: ShieldAlert,
        scope: "Anti-Spam & Filtering",
        accent: "text-rose-600 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-300",
      };
    case "Helpdesk Admin":
      return {
        icon: Headphones,
        scope: "Diagnostics & Support",
        accent: "text-cyan-600 bg-cyan-50 dark:bg-cyan-950/50 dark:text-cyan-300",
      };
    case "Quarantine Admin":
      return {
        icon: Inbox,
        scope: "Quarantine Review",
        accent: "text-orange-600 bg-orange-50 dark:bg-orange-950/50 dark:text-orange-300",
      };
    case "Marketplace Developers":
      return {
        icon: Code2,
        scope: "Integrations & APIs",
        accent: "text-violet-600 bg-violet-50 dark:bg-violet-950/50 dark:text-violet-300",
      };
    default:
      return {
        icon: UserCheck,
        scope: "Workspace Access",
        accent: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300",
      };
  }
}

export function VisualRoleSelector({
  roles,
  selectedRoleId,
  onSelectRole,
  currentRole,
  title = "Select Role Profile",
  subtitle = "Review the role's responsibilities and permissions before assigning.",
  compact = false,
}: {
  roles: OrgRbacRoleRow[];
  selectedRoleId: string;
  onSelectRole: (role: OrgRbacRoleRow) => void;
  currentRole?: OrgRbacRoleRow | null;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const [detailRole, setDetailRole] = useState<OrgRbacRoleRow | null>(null);
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    Users: true,
    "Security & Compliance": true,
  });

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  const permissionDiff = useMemo(() => {
    if (!currentRole || !selectedRole || currentRole.id === selectedRole.id) {
      return null;
    }
    const curSet = new Set(currentRole.permissions);
    const nextSet = new Set(selectedRole.permissions);
    const added = selectedRole.permissions.filter((p) => !curSet.has(p));
    const removed = currentRole.permissions.filter((p) => !nextSet.has(p));
    return { added, removed };
  }, [currentRole, selectedRole]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>

      <div
        className={`grid gap-3 ${
          compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
        }`}
        role="radiogroup"
        aria-label={title}
      >
        {roles.map((role) => {
          const isSelected = role.id === selectedRoleId;
          const meta = roleMeta(role.name);
          const Icon = meta.icon;
          return (
            <div
              key={role.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              onClick={() => onSelectRole(role)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectRole(role);
                }
              }}
              className={`group flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                isSelected
                  ? "border-blue-600 bg-blue-50/60 ring-1 ring-blue-600 dark:border-blue-500 dark:bg-blue-950/30"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.accent}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {role.name}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {meta.scope}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      isSelected
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950"
                    }`}
                  >
                    {isSelected ? <Check className="h-3 w-3" /> : null}
                  </span>
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {role.description}
                </p>

                <div className="flex flex-wrap gap-1 pt-1">
                  {role.permissions.slice(0, 3).map((perm) => (
                    <span
                      key={perm}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {perm}
                    </span>
                  ))}
                  {role.permissions.length > 3 ? (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800">
                      +{role.permissions.length - 3} more
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  {role.assigned_count} assigned · {role.is_builtin ? "Built-in" : "Custom"}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDetailRole(role);
                  }}
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  <Info className="h-3 w-3" /> View Details
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Role Permission Preview */}
      {selectedRole ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">
                Selected Profile: {selectedRole.name}
              </p>
              <p className="text-slate-600 dark:text-slate-400">{selectedRole.description}</p>
            </div>
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              {selectedRole.permissions.length} permissions granted
            </span>
          </div>

          {permissionDiff ? (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Role Reassignment Preview ({currentRole?.name} → {selectedRole.name})
                </span>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="font-medium text-emerald-700 dark:text-emerald-300">
                    Added Privileges ({permissionDiff.added.length})
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {permissionDiff.added.length > 0 ? permissionDiff.added.join(", ") : "None"}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-rose-700 dark:text-rose-300">
                    Removed Privileges ({permissionDiff.removed.length})
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {permissionDiff.removed.length > 0 ? permissionDiff.removed.join(", ") : "None"}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-3 space-y-1.5">
            {PERMISSION_CATEGORIES.map((group) => {
              const isOpen = Boolean(expandedCats[group.category]);
              const grantedCount = group.items.filter((i) =>
                selectedRole.permissions.includes(i.key),
              ).length;
              return (
                <div
                  key={group.category}
                  className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCats((p) => ({ ...p, [group.category]: !p[group.category] }))
                    }
                    className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-slate-800 dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      {group.category}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {grantedCount}/{group.items.length} allowed
                    </span>
                  </button>
                  {isOpen ? (
                    <div className="grid gap-1.5 border-t border-slate-100 px-3 py-2 sm:grid-cols-2 dark:border-slate-800">
                      {group.items.map((item) => {
                        const allowed = selectedRole.permissions.includes(item.key);
                        return (
                          <div key={item.key} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                            {allowed ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Allowed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                <Lock className="h-3 w-3" /> Restricted
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Role Profile Details Modal */}
      {detailRole ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                  {detailRole.name}
                </h4>
                <p className="mt-0.5 text-slate-500">
                  {detailRole.is_builtin ? "Built-in Role" : "Custom Role"} ·{" "}
                  {detailRole.assigned_count} assigned user(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRole(null)}
                aria-label="Close role details"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-slate-700 dark:text-slate-300">{detailRole.description}</p>
            <div className="mt-4 space-y-2">
              <p className="font-semibold text-slate-900 dark:text-white">
                All Granted Permissions ({detailRole.permissions.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detailRole.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailRole(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 dark:border-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectRole(detailRole);
                  setDetailRole(null);
                }}
                className="rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
              >
                Select This Role
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
