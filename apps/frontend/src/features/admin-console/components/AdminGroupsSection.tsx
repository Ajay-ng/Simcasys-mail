"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, Download, Filter, Plus, Trash2, Upload, X } from "lucide-react";
import {
  orgAdminApi,
  type DistributionGroupRow,
  type DomainRow,
  type GroupMemberRow,
  type MailboxRow,
} from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { OrgMember } from "../types/admin.types";
import { AVATAR_COLORS, downloadCsv, initials } from "../utils/admin-format";

export function AdminGroupsSection({
  groupSubTab,
  groups,
  sharedMailboxes,
  members,
  verifiedDomain,
  searchQuery,
  onRefresh,
}: {
  groupSubTab: "distribution" | "shared";
  groups: DistributionGroupRow[];
  sharedMailboxes: MailboxRow[];
  members: OrgMember[];
  verifiedDomain?: DomainRow;
  searchQuery: string;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [groupFilter, setGroupFilter] = useState<"all" | "everyone" | "moderators">("all");
  const [groupFilterOpen, setGroupFilterOpen] = useState(false);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [grpName, setGrpName] = useState("");
  const [grpLocal, setGrpLocal] = useState("");
  const [grpDesc, setGrpDesc] = useState("");
  const [importGroupsOpen, setImportGroupsOpen] = useState(false);
  const [importGroupsCsv, setImportGroupsCsv] = useState(
    "local_part,name,description\nsupport,Support Team,Customer support alias\n",
  );
  const [submitting, setSubmitting] = useState(false);

  const [editingGroup, setEditingGroup] = useState<DistributionGroupRow | null>(null);
  const [editGrpName, setEditGrpName] = useState("");
  const [editGrpDesc, setEditGrpDesc] = useState("");
  const [editGrpPolicy, setEditGrpPolicy] = useState("anyone");
  const [editGrpStatus, setEditGrpStatus] = useState("active");

  const [membersGroup, setMembersGroup] = useState<DistributionGroupRow | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMemberRow[]>([]);
  const [addGrpMemberId, setAddGrpMemberId] = useState("");

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (q && !g.name.toLowerCase().includes(q) && !g.group_address.toLowerCase().includes(q)) {
        return false;
      }
      if (groupFilter === "everyone") return !g.delivery_policy.toLowerCase().includes("moderator");
      if (groupFilter === "moderators") return g.delivery_policy.toLowerCase().includes("moderator");
      return true;
    });
  }, [groupFilter, groups, searchQuery]);

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!verifiedDomain) {
      toast.warning("Verified domain required.");
      return;
    }
    setSubmitting(true);
    try {
      await orgAdminApi.createGroup({
        domain_id: verifiedDomain.id,
        local_part: grpLocal.trim().toLowerCase(),
        name: grpName.trim(),
        description: grpDesc.trim(),
      });
      toast.success("Distribution group created.");
      setGrpName("");
      setGrpLocal("");
      setGrpDesc("");
      setCreateGroupOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to create group.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleImportGroups(e: React.FormEvent) {
    e.preventDefault();
    if (!verifiedDomain) {
      toast.warning("Verified domain required.");
      return;
    }
    setSubmitting(true);
    try {
      const lines = importGroupsCsv
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const dataLines = lines[0]?.toLowerCase().startsWith("local_part") ? lines.slice(1) : lines;
      let created = 0;
      for (const line of dataLines) {
        const [local_part, name, description] = line.split(",").map((s) => s.trim());
        if (!local_part || !name) continue;
        await orgAdminApi.createGroup({
          domain_id: verifiedDomain.id,
          local_part: local_part.toLowerCase(),
          name,
          description: description ?? "",
        });
        created += 1;
      }
      toast.success("Group import completed.", `${created} group(s) created.`);
      setImportGroupsOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Group import failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportGroups() {
    const header = "Name,Email Address,Access Level,Status";
    const rows = filteredGroups.map(
      (g) =>
        `"${g.name.replace(/"/g, '""')}","${g.group_address}","${g.delivery_policy}","${g.status}"`,
    );
    downloadCsv("simca-groups.csv", [header, ...rows].join("\n"));
    toast.success("Groups exported.", `${filteredGroups.length} group(s) downloaded.`);
  }

  return (
    <div className="space-y-4">
      <p className="text-[14.5px] text-muted-foreground">
        Groups are common email addresses, shared by a set of users for a common purpose.
      </p>

      {groupSubTab === "distribution" ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
              <button
                type="button"
                onClick={() => setCreateGroupOpen((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
              >
                <Plus className="h-[18px] w-[18px]" /> Create
              </button>
              <button
                type="button"
                onClick={() => setImportGroupsOpen((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
              >
                <Upload className="h-[18px] w-[18px]" /> Import
              </button>
              <button
                type="button"
                onClick={handleExportGroups}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
              >
                <Download className="h-[18px] w-[18px]" /> Export
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setGroupFilterOpen((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 hover:bg-secondary"
                >
                  <Filter className="h-[18px] w-[18px]" />
                  Filter
                  <ChevronDown className="h-4 w-4" />
                </button>
                {groupFilterOpen ? (
                  <div className="absolute left-0 top-10 z-20 w-44 rounded-lg border border-border bg-popover py-1 shadow-lg">
                    {(
                      [
                        { id: "all", label: "All Groups" },
                        { id: "everyone", label: "Everyone" },
                        { id: "moderators", label: "Only Moderators" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setGroupFilter(opt.id);
                          setGroupFilterOpen(false);
                        }}
                        className="block w-full px-3 py-2 text-left text-[14px] hover:bg-secondary"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            <span className="text-[13.5px] text-muted-foreground">
              Showing {filteredGroups.length} of {groups.length}
            </span>
          </div>

          {importGroupsOpen ? (
            <form
              onSubmit={handleImportGroups}
              className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4"
            >
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="font-semibold">Import Distribution Groups (CSV)</span>
                <span className="text-muted-foreground">local_part,name,description</span>
              </div>
              <textarea
                rows={3}
                value={importGroupsCsv}
                onChange={(e) => setImportGroupsCsv(e.target.value)}
                className="w-full rounded-lg border border-input bg-card p-2.5 text-[13.5px]"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setImportGroupsOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? "Importing..." : "Import Groups"}
                </Button>
              </div>
            </form>
          ) : null}

          {createGroupOpen ? (
            <form
              onSubmit={handleCreateGroup}
              className="grid gap-3 rounded-xl border border-border bg-secondary/40 p-4 sm:grid-cols-4"
            >
              <input
                required
                placeholder="Group Name (e.g. Support)"
                value={grpName}
                onChange={(e) => setGrpName(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <input
                required
                placeholder="support"
                value={grpLocal}
                onChange={(e) => setGrpLocal(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <input
                placeholder="Description (optional)"
                value={grpDesc}
                onChange={(e) => setGrpDesc(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <Button type="submit" disabled={submitting}>
                Create Group
              </Button>
            </form>
          ) : null}

          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                <tr>
                  <th className="w-10 py-3.5 pl-2 pr-2">
                    <input
                      type="checkbox"
                      aria-label="Select all groups"
                      checked={
                        filteredGroups.length > 0 &&
                        selectedGroupIds.length === filteredGroups.length
                      }
                      onChange={(e) =>
                        setSelectedGroupIds(
                          e.target.checked ? filteredGroups.map((g) => g.id) : [],
                        )
                      }
                    />
                  </th>
                  <th className="py-3.5 pr-4 font-semibold">Name / Email Address</th>
                  <th className="py-3.5 pr-4 font-semibold">Access Level</th>
                  <th className="py-3.5 pr-4 font-semibold">Status</th>
                  <th className="py-3.5 pr-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredGroups.map((g, idx) => (
                  <tr key={g.id} className="hover:bg-secondary/40">
                    <td className="py-3.5 pl-2 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${g.name}`}
                        checked={selectedGroupIds.includes(g.id)}
                        onChange={(e) =>
                          setSelectedGroupIds((prev) =>
                            e.target.checked ? [...prev, g.id] : prev.filter((id) => id !== g.id),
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
                          {initials(g.name)}
                        </span>
                        <div>
                          <p className="font-semibold text-foreground">{g.name}</p>
                          <p className="text-[13px] text-muted-foreground">{g.group_address}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 pr-4 text-muted-foreground">
                      {g.delivery_policy || "Everyone"}
                    </td>
                    <td className="py-3.5 pr-4 capitalize">{g.status}</td>
                    <td className="py-3.5 pr-2 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={async () => {
                            setMembersGroup(g);
                            setAddGrpMemberId(members[0]?.membership_id ?? "");
                            try {
                              setGroupMembers(await orgAdminApi.listGroupMembers(g.id));
                            } catch {
                              setGroupMembers([]);
                            }
                          }}
                        >
                          Members
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingGroup(g);
                            setEditGrpName(g.name);
                            setEditGrpDesc(g.description ?? "");
                            setEditGrpPolicy(
                              g.delivery_policy === "Everyone" ? "anyone" : "internal_only",
                            );
                            setEditGrpStatus(g.status);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${g.name}`}
                          onClick={async () => {
                            try {
                              await orgAdminApi.deleteGroup(g.id);
                              toast.success("Group deleted.");
                              await onRefresh();
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Failed to delete group.");
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="space-y-3">
          {sharedMailboxes.map((mbx) => (
            <div
              key={mbx.id}
              className="flex items-center justify-between rounded-lg border border-border px-4 py-3 text-[14px]"
            >
              <div>
                <p className="font-semibold">{mbx.display_name}</p>
                <p className="text-muted-foreground">{mbx.email_address}</p>
              </div>
              <span className="capitalize text-emerald-600">{mbx.status}</span>
            </div>
          ))}
        </div>
      )}

      {/* Edit Group Dialog */}
      <Dialog open={Boolean(editingGroup)} onOpenChange={(o) => !o && setEditingGroup(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Group — {editingGroup?.group_address}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingGroup) return;
              setSubmitting(true);
              try {
                await orgAdminApi.updateGroup(editingGroup.id, {
                  name: editGrpName,
                  description: editGrpDesc,
                  delivery_policy: editGrpPolicy,
                  status: editGrpStatus,
                });
                toast.success("Group updated.");
                setEditingGroup(null);
                await onRefresh();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Group update failed.");
              } finally {
                setSubmitting(false);
              }
            }}
            className="space-y-3"
          >
            <input
              required
              value={editGrpName}
              onChange={(e) => setEditGrpName(e.target.value)}
              placeholder="Group Name"
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
            />
            <input
              value={editGrpDesc}
              onChange={(e) => setEditGrpDesc(e.target.value)}
              placeholder="Description"
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
            />
            <select
              value={editGrpPolicy}
              onChange={(e) => setEditGrpPolicy(e.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
            >
              <option value="anyone">Everyone (Internal &amp; External)</option>
              <option value="internal_only">Organization Members Only</option>
            </select>
            <select
              value={editGrpStatus}
              onChange={(e) => setEditGrpStatus(e.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingGroup(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                Save Group
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Group Members Dialog */}
      <Dialog open={Boolean(membersGroup)} onOpenChange={(o) => !o && setMembersGroup(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Members — {membersGroup?.group_address}</DialogTitle>
          </DialogHeader>
          <div className="flex gap-2">
            <select
              value={addGrpMemberId}
              onChange={(e) => setAddGrpMemberId(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-[14px]"
            >
              {members.map((m) => (
                <option key={m.membership_id} value={m.membership_id}>
                  {m.full_name} ({m.email})
                </option>
              ))}
            </select>
            <Button
              type="button"
              onClick={async () => {
                if (!membersGroup || !addGrpMemberId) return;
                try {
                  await orgAdminApi.addGroupMember(membersGroup.id, addGrpMemberId);
                  setGroupMembers(await orgAdminApi.listGroupMembers(membersGroup.id));
                  toast.success("Member added to group.");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to add member.");
                }
              }}
            >
              Add Member
            </Button>
          </div>
          <div className="mt-2 max-h-60 divide-y divide-border overflow-y-auto">
            {groupMembers.length === 0 ? (
              <p className="py-4 text-center text-[14px] text-muted-foreground">
                No members in this group yet.
              </p>
            ) : (
              groupMembers.map((gm) => (
                <div key={gm.membership_id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-[14.5px] font-semibold">{gm.full_name}</p>
                    <p className="text-[13px] text-muted-foreground">{gm.email}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      if (!membersGroup) return;
                      await orgAdminApi.removeGroupMember(membersGroup.id, gm.membership_id);
                      setGroupMembers(await orgAdminApi.listGroupMembers(membersGroup.id));
                      toast.success("Member removed.");
                    }}
                  >
                    <X className="h-3.5 w-3.5" /> Remove
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
