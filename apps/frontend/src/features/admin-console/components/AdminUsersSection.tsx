"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Filter,
  Mail,
  MoreVertical,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import {
  apiRequest,
  orgAdminApi,
  type DomainRow,
  type InvitationRow,
  type MailboxRow,
  type OrgRbacRoleRow,
  type OrgRoleAssignmentRow,
} from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AdminAddUserView } from "@/panels/organization-admin/AdminAddUserView";
import type { OrgMember } from "../types/admin.types";
import { AVATAR_COLORS, downloadCsv, initials } from "../utils/admin-format";
import { AdminUserModals, type UserModalState } from "./AdminUserModals";

export function AdminUsersSection({
  members,
  domains,
  verifiedDomain,
  mailboxByMembership,
  searchQuery,
  onNavigateToSecurity,
  onRefresh,
}: {
  members: OrgMember[];
  domains: DomainRow[];
  verifiedDomain?: DomainRow;
  mailboxByMembership: Map<string, MailboxRow>;
  searchQuery: string;
  onNavigateToSecurity: () => void;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [addUserMode, setAddUserMode] = useState(false);
  const [userFilter, setUserFilter] = useState<
    "all" | "super_admin" | "admins" | "invitees" | "active" | "suspended" | "no_mailbox"
  >("all");
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [inviteesOpen, setInviteesOpen] = useState(false);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [importUsersOpen, setImportUsersOpen] = useState(false);
  const [importUsersCsv, setImportUsersCsv] = useState(
    "email,full_name,role\nnew.user@company.com,New User,employee\n",
  );
  const [createMbxOpen, setCreateMbxOpen] = useState(false);
  const [mbxLocal, setMbxLocal] = useState("");
  const [mbxType, setMbxType] = useState<"personal" | "shared">("personal");
  const [mbxMemberId, setMbxMemberId] = useState(members[0]?.membership_id ?? "");
  const [submitting, setSubmitting] = useState(false);

  // Server-side pagination + sorting
  const [userPage, setUserPage] = useState(1);
  const [userPerPage, setUserPerPage] = useState<10 | 25 | 50 | 100>(25);
  const [userSortBy, setUserSortBy] = useState<
    "created_at" | "name" | "last_login" | "location" | "status"
  >("created_at");
  const [userSortDir, setUserSortDir] = useState<"asc" | "desc">("asc");
  const [pagedMembers, setPagedMembers] = useState<OrgMember[] | null>(null);
  const [pagedTotal, setPagedTotal] = useState<number | null>(null);
  const [pagedTotalPages, setPagedTotalPages] = useState(1);

  // Modals + RBAC
  const [openActionMemberId, setOpenActionMemberId] = useState<string | null>(null);
  const [activeUserModal, setActiveUserModal] = useState<UserModalState>(null);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkRoleModalOpen, setBulkRoleModalOpen] = useState(false);
  const [bulkRoleId, setBulkRoleId] = useState("");
  const [rbacRoles, setRbacRoles] = useState<OrgRbacRoleRow[]>([]);
  const [rbacAssignments, setRbacAssignments] = useState<OrgRoleAssignmentRow[]>([]);
  const [selectedUserRoleId, setSelectedUserRoleId] = useState("");

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (q && !m.full_name.toLowerCase().includes(q) && !m.email.toLowerCase().includes(q)) {
        return false;
      }
      if (userFilter === "super_admin") return m.role_type === "owner";
      if (userFilter === "admins") return m.role_type === "owner" || m.role_type === "org_admin";
      if (userFilter === "invitees") return m.status === "invited" || m.status === "pending";
      if (userFilter === "active") return m.status === "active";
      if (userFilter === "suspended") return m.status !== "active";
      if (userFilter === "no_mailbox") return !mailboxByMembership.has(m.membership_id);
      return true;
    });
  }, [mailboxByMembership, members, searchQuery, userFilter]);

  useEffect(() => {
    setUserPage(1);
  }, [searchQuery, userFilter]);

  useEffect(() => {
    let active = true;
    orgAdminApi
      .listMembersPaged({
        page: userPage,
        per_page: userPerPage,
        search: searchQuery || undefined,
        filter: userFilter,
        sort_by: userSortBy,
        sort_dir: userSortDir,
      })
      .then((res) => {
        if (!active) return;
        setPagedMembers(res.items);
        setPagedTotal(res.total);
        setPagedTotalPages(res.total_pages);
      })
      .catch(() => {
        if (!active) return;
        setPagedMembers(null);
        setPagedTotal(null);
      });
    return () => {
      active = false;
    };
  }, [userPage, userPerPage, userSortBy, userSortDir, searchQuery, userFilter, members.length]);

  const displayedMembers = pagedMembers ?? filteredMembers;

  async function handleToggleMemberStatus(member: OrgMember) {
    const next = member.status === "active" ? "suspended" : "active";
    try {
      await apiRequest(`/organization-admin/members/${member.membership_id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      toast.success(`User ${next === "active" ? "activated" : "suspended"}.`, member.email);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update user status.");
    }
  }

  async function handleBulkDeleteUsers() {
    if (selectedUserIds.length === 0) return;
    setSubmitting(true);
    try {
      const targetIds = selectedUserIds.filter((id) => {
        const member = members.find((m) => m.membership_id === id);
        return member && member.role_type !== "owner";
      });
      if (targetIds.length === 0) {
        toast.warning("Organization owners cannot be suspended in bulk.");
        return;
      }
      await Promise.all(
        targetIds.map((id) =>
          apiRequest(`/organization-admin/members/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ status: "suspended" }),
          }),
        ),
      );
      toast.success("Selected users suspended.", `${targetIds.length} account(s) updated.`);
      setSelectedUserIds([]);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk operation failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleImportUsers(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const results = await orgAdminApi.bulkCsvEmployees(importUsersCsv);
      const ok = results.filter((r) => r.status === "created").length;
      toast.success("User import completed.", `${ok} of ${results.length} row(s) created.`);
      setImportUsersOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportUsers() {
    const header = "Full Name,Email,Role,Status,Mailbox";
    const rows = filteredMembers.map((m) => {
      const mbx = mailboxByMembership.get(m.membership_id)?.email_address ?? "";
      return `"${m.full_name.replace(/"/g, '""')}","${m.email}","${m.role_type}","${m.status}","${mbx}"`;
    });
    downloadCsv("simca-users.csv", [header, ...rows].join("\n"));
    toast.success("Users exported.", `${filteredMembers.length} record(s) downloaded.`);
  }

  async function handleCreateMailbox(e: React.FormEvent) {
    e.preventDefault();
    if (!verifiedDomain) {
      toast.warning("Verified domain required.");
      return;
    }
    setSubmitting(true);
    try {
      await orgAdminApi.provisionMailbox({
        domain_id: verifiedDomain.id,
        membership_id: mbxType === "personal" ? mbxMemberId : undefined,
        mailbox_type: mbxType,
        local_part: mbxLocal.trim().toLowerCase(),
      });
      toast.success("Mailbox provisioned.");
      setMbxLocal("");
      setCreateMbxOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to provision mailbox.");
    } finally {
      setSubmitting(false);
    }
  }

  if (addUserMode) {
    return (
      <AdminAddUserView
        verifiedDomains={domains.filter((d) => d.ownership_verified_at)}
        onBack={() => setAddUserMode(false)}
        onCreated={async () => {
          setAddUserMode(false);
          await onRefresh();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[14.5px] text-muted-foreground">
        This section lists the users that have been added to your organization account. Click on a
        user&apos;s row or action menu to manage their profile, mailbox, or security.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-foreground">
          <button
            type="button"
            onClick={() => setAddUserMode(true)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
          >
            <Plus className="h-[18px] w-[18px]" /> Add
          </button>
          <button
            type="button"
            onClick={async () => {
              const next = !inviteesOpen;
              setInviteesOpen(next);
              if (next) {
                try {
                  setInvitations(await orgAdminApi.listInvitations());
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to load invitees.");
                }
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary ${
              inviteesOpen ? "bg-accent text-accent-foreground" : ""
            }`}
          >
            <UserCheck className="h-[18px] w-[18px]" /> Invitees
          </button>
          <button
            type="button"
            onClick={() => setImportUsersOpen((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
          >
            <Upload className="h-[18px] w-[18px]" /> Import
          </button>
          <button
            type="button"
            onClick={handleExportUsers}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
          >
            <Download className="h-[18px] w-[18px]" /> Export
          </button>
          <button
            type="button"
            onClick={onNavigateToSecurity}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
          >
            <ShieldCheck className="h-[18px] w-[18px]" /> Roles
          </button>
          <button
            type="button"
            onClick={async () => {
              if (rbacRoles.length === 0) {
                try {
                  const res = await orgAdminApi.listSecurityRoles();
                  setRbacRoles(res.roles);
                  setRbacAssignments(res.assignments);
                  if (res.roles[0]) setBulkRoleId(res.roles[0].id);
                } catch {
                  /* handled on submit */
                }
              }
              setBulkRoleModalOpen(true);
            }}
            disabled={selectedUserIds.length === 0 || submitting}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-accent hover:text-accent-foreground disabled:opacity-40"
          >
            <ShieldCheck className="h-[18px] w-[18px]" /> Assign Role
          </button>
          <button
            type="button"
            onClick={() => setBulkConfirmOpen(true)}
            disabled={selectedUserIds.length === 0 || submitting}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-[18px] w-[18px]" /> Bulk Delete
          </button>
          <button
            type="button"
            onClick={() => setCreateMbxOpen((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
          >
            <Mail className="h-[18px] w-[18px]" /> Assign Mailbox
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterMenuOpen((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 hover:bg-secondary"
            >
              <Filter className="h-[18px] w-[18px]" />
              Filter
              <ChevronDown className="h-4 w-4" />
            </button>
            {filterMenuOpen ? (
              <div className="absolute left-0 top-10 z-20 w-52 rounded-lg border border-border bg-popover py-1 shadow-lg">
                {(
                  [
                    { id: "all", label: "All Users" },
                    { id: "super_admin", label: "Super Administrator" },
                    { id: "admins", label: "Administrators" },
                    { id: "no_mailbox", label: "Users without mail account" },
                    { id: "active", label: "Active users" },
                    { id: "suspended", label: "Suspended users" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setUserFilter(opt.id);
                      setFilterMenuOpen(false);
                    }}
                    className="block w-full px-3 py-2 text-left text-[14px] hover:bg-secondary"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {userFilter !== "all" ? (
            <button
              type="button"
              onClick={() => setUserFilter("all")}
              className="rounded-full bg-accent px-2.5 py-1 text-[12.5px] font-medium text-accent-foreground"
            >
              {userFilter} ×
            </button>
          ) : null}
        </div>
        <span className="text-[13.5px] font-medium text-muted-foreground">
          Showing {displayedMembers.length} of {pagedTotal ?? members.length}
        </span>
      </div>

      {createMbxOpen ? (
        <form
          onSubmit={handleCreateMailbox}
          className="grid gap-3 rounded-xl border border-border bg-secondary/40 p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Mailbox local part (e.g. sales)"
            value={mbxLocal}
            onChange={(e) => setMbxLocal(e.target.value)}
            className="h-10 rounded-lg border border-input bg-card px-3 text-[14.5px]"
          />
          <select
            value={mbxType}
            onChange={(e) => setMbxType(e.target.value as "personal" | "shared")}
            className="h-10 rounded-lg border border-input bg-card px-3 text-[14.5px]"
          >
            <option value="personal">Personal Mailbox</option>
            <option value="shared">Shared Mailbox</option>
          </select>
          {mbxType === "personal" ? (
            <select
              value={mbxMemberId}
              onChange={(e) => setMbxMemberId(e.target.value)}
              className="h-10 rounded-lg border border-input bg-card px-3 text-[14.5px]"
            >
              {members.map((m) => (
                <option key={m.membership_id} value={m.membership_id}>
                  {m.full_name} ({m.email})
                </option>
              ))}
            </select>
          ) : (
            <span className="self-center text-[13.5px] text-muted-foreground">
              Shared across team
            </span>
          )}
          <Button type="submit" disabled={submitting}>
            {submitting ? "Creating..." : "Create Mailbox"}
          </Button>
        </form>
      ) : null}

      {importUsersOpen ? (
        <form
          onSubmit={handleImportUsers}
          className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4"
        >
          <div className="flex items-center justify-between text-[13.5px]">
            <span className="font-semibold">Import Users (CSV)</span>
            <span className="text-muted-foreground">Columns: email,full_name,role</span>
          </div>
          <textarea
            rows={4}
            value={importUsersCsv}
            onChange={(e) => setImportUsersCsv(e.target.value)}
            className="w-full rounded-lg border border-input bg-card p-2.5 text-[13.5px]"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setImportUsersOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? "Importing..." : "Run Import"}
            </Button>
          </div>
        </form>
      ) : null}

      {inviteesOpen ? (
        <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4 text-[14px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Pending &amp; Recent Invitations ({invitations.length})</h3>
            <Button type="button" variant="outline" size="sm" onClick={() => setInviteesOpen(false)}>
              Close
            </Button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!inviteEmail.trim()) return;
              setSubmitting(true);
              try {
                await orgAdminApi.createInvitation({
                  email: inviteEmail.trim(),
                  role_type: "employee",
                });
                toast.success("Invitation sent.", inviteEmail.trim());
                setInviteEmail("");
                setInvitations(await orgAdminApi.listInvitations());
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed to invite user.");
              } finally {
                setSubmitting(false);
              }
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Invite employee by email (e.g. alex@company.com)"
              className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-[14.5px]"
            />
            <Button type="submit" disabled={submitting}>
              Send Invite
            </Button>
          </form>
          {invitations.length === 0 ? (
            <p className="text-muted-foreground">No invitations found for this organization.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Email</th>
                    <th className="py-2 pr-4 font-semibold">Role</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 pr-4 font-semibold">Expires</th>
                    <th className="py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2.5 pr-4 font-medium">{inv.email}</td>
                      <td className="py-2.5 pr-4 capitalize">{inv.role_type.replace("_", " ")}</td>
                      <td className="py-2.5 pr-4 capitalize">{inv.status}</td>
                      <td className="py-2.5 pr-4 text-muted-foreground">
                        {new Date(inv.expires_at).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              try {
                                await orgAdminApi.resendInvitation(inv.id);
                                toast.success("Invitation resent.");
                                setInvitations(await orgAdminApi.listInvitations());
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Resend failed.");
                              }
                            }}
                          >
                            Resend
                          </Button>
                          {inv.status === "pending" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                try {
                                  await orgAdminApi.revokeInvitation(inv.id);
                                  toast.success("Invitation revoked.");
                                  setInvitations(await orgAdminApi.listInvitations());
                                } catch (err) {
                                  toast.error(err instanceof Error ? err.message : "Revoke failed.");
                                }
                              }}
                            >
                              Revoke
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      <div className="overflow-x-auto md:overflow-visible border-t border-border">
        <table className="w-full text-left text-[14px]">
          <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
            <tr>
              <th className="w-10 py-3.5 pl-2 pr-2">
                <input
                  type="checkbox"
                  aria-label="Select all users"
                  checked={
                    displayedMembers.length > 0 &&
                    selectedUserIds.length === displayedMembers.length
                  }
                  onChange={(e) =>
                    setSelectedUserIds(
                      e.target.checked ? displayedMembers.map((m) => m.membership_id) : [],
                    )
                  }
                />
              </th>
              <th className="py-3.5 pr-4 font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setUserSortDir((d) => (userSortBy === "name" && d === "asc" ? "desc" : "asc"));
                    setUserSortBy("name");
                    setUserPage(1);
                  }}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  Name &amp; Email
                </button>
              </th>
              <th className="py-3.5 pr-4 font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setUserSortDir((d) =>
                      userSortBy === "last_login" && d === "asc" ? "desc" : "asc",
                    );
                    setUserSortBy("last_login");
                    setUserPage(1);
                  }}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  Last Sign In
                </button>
              </th>
              <th className="py-3.5 pr-4 font-semibold">Contact Number</th>
              <th className="py-3.5 pr-4 font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setUserSortDir((d) =>
                      userSortBy === "location" && d === "asc" ? "desc" : "asc",
                    );
                    setUserSortBy("location");
                    setUserPage(1);
                  }}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  Location
                </button>
              </th>
              <th className="py-3.5 pr-4 font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setUserSortDir((d) => (userSortBy === "status" && d === "asc" ? "desc" : "asc"));
                    setUserSortBy("status");
                    setUserPage(1);
                  }}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  Status
                </button>
              </th>
              <th className="py-3.5 pr-2 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {displayedMembers.map((m, idx) => {
              const mbx = mailboxByMembership.get(m.membership_id);
              const checked = selectedUserIds.includes(m.membership_id);
              const menuOpen = openActionMemberId === m.membership_id;
              return (
                <tr key={m.membership_id} className="hover:bg-secondary/40">
                  <td className="py-3.5 pl-2 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${m.full_name}`}
                      checked={checked}
                      onChange={(e) =>
                        setSelectedUserIds((prev) =>
                          e.target.checked
                            ? [...prev, m.membership_id]
                            : prev.filter((id) => id !== m.membership_id),
                        )
                      }
                    />
                  </td>
                  <td className="py-3.5 pr-4">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[13px] font-semibold ${
                          AVATAR_COLORS[idx % AVATAR_COLORS.length]
                        }`}
                      >
                        {initials(m.full_name)}
                      </span>
                      <div>
                        <p className="text-[14.5px] font-semibold text-foreground">{m.full_name}</p>
                        <p className="text-[13.5px] text-muted-foreground">
                          {mbx ? mbx.email_address : m.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 text-muted-foreground">
                    {m.last_login_at ? new Date(m.last_login_at).toLocaleString() : "Never"}
                  </td>
                  <td className="py-3.5 pr-4 text-muted-foreground">{m.contact_number || "—"}</td>
                  <td className="py-3.5 pr-4 text-muted-foreground">{m.location || "—"}</td>
                  <td className="py-3.5 pr-4">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2
                        className={`h-4 w-4 ${
                          m.status === "active" ? "text-emerald-500" : "text-muted-foreground"
                        }`}
                      />
                      <span className="capitalize">{m.status}</span>
                    </span>
                  </td>
                  <td className="py-3.5 pr-2 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      {m.role_type !== "owner" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleToggleMemberStatus(m)}
                        >
                          {m.status === "active" ? "Suspend" : "Activate"}
                        </Button>
                      ) : null}
                      <DropdownMenu
                        open={menuOpen}
                        onOpenChange={(open) =>
                          setOpenActionMemberId(open ? m.membership_id : null)
                        }
                      >
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`More actions for ${m.full_name}`}
                            onClick={() =>
                              setOpenActionMemberId(menuOpen ? null : m.membership_id)
                            }
                            className="rounded-md border border-border p-1.5 hover:bg-secondary"
                          >
                            <MoreVertical className="h-[18px] w-[18px]" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem
                            onSelect={async () => {
                              setOpenActionMemberId(null);
                              try {
                                const res = await orgAdminApi.listSecurityRoles();
                                setRbacRoles(res.roles);
                                setRbacAssignments(res.assignments);
                                const curAssign = res.assignments.find(
                                  (a) => a.membership_id === m.membership_id,
                                );
                                setSelectedUserRoleId(
                                  curAssign?.role_id ?? res.roles[0]?.id ?? "",
                                );
                              } catch {
                                /* fallback */
                              }
                              setActiveUserModal({ kind: "role", member: m });
                            }}
                          >
                            Change Role
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setActiveUserModal({ kind: "profile", member: m });
                              setOpenActionMemberId(null);
                            }}
                          >
                            Edit Profile
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setActiveUserModal({ kind: "signature", member: m });
                              setOpenActionMemberId(null);
                            }}
                          >
                            Add Signature
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setActiveUserModal({ kind: "alias", member: m });
                              setOpenActionMemberId(null);
                            }}
                          >
                            Add Email Alias
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setActiveUserModal({ kind: "storage", member: m });
                              setOpenActionMemberId(null);
                            }}
                          >
                            View Storage Details
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setActiveUserModal({ kind: "password", member: m });
                              setOpenActionMemberId(null);
                            }}
                          >
                            Change Password
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setActiveUserModal({ kind: "tfa", member: m });
                              setOpenActionMemberId(null);
                            }}
                          >
                            Change TFA Status
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(pagedTotal ?? members.length) > 10 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-[13.5px]">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span>Rows per page:</span>
            {([10, 25, 50, 100] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setUserPerPage(sz);
                  setUserPage(1);
                }}
                className={`rounded px-2.5 py-1 ${
                  userPerPage === sz
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "border border-border hover:bg-secondary"
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">
              Page {userPage} of {pagedTotalPages} ({pagedTotal ?? members.length} total)
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={userPage <= 1}
              onClick={() => setUserPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={userPage >= pagedTotalPages}
              onClick={() => setUserPage((p) => Math.min(pagedTotalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <AdminUserModals
        activeUserModal={activeUserModal}
        onCloseUserModal={() => setActiveUserModal(null)}
        mailboxByMembership={mailboxByMembership}
        verifiedDomain={verifiedDomain}
        rbacRoles={rbacRoles}
        rbacAssignments={rbacAssignments}
        selectedUserRoleId={selectedUserRoleId}
        onSelectUserRoleId={setSelectedUserRoleId}
        bulkConfirmOpen={bulkConfirmOpen}
        onCloseBulkConfirm={() => setBulkConfirmOpen(false)}
        onConfirmBulkDelete={handleBulkDeleteUsers}
        bulkRoleModalOpen={bulkRoleModalOpen}
        onCloseBulkRoleModal={() => setBulkRoleModalOpen(false)}
        bulkRoleId={bulkRoleId}
        onSelectBulkRoleId={setBulkRoleId}
        selectedUserIds={selectedUserIds}
        onClearSelectedUsers={() => setSelectedUserIds([])}
        onRefresh={onRefresh}
      />
    </div>
  );
}
