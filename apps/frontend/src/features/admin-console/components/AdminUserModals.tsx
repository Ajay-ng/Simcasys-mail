"use client";

import React, { useState } from "react";
import {
  orgAdminApi,
  type DomainRow,
  type MailboxRow,
  type OrgRbacRoleRow,
  type OrgRoleAssignmentRow,
} from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { VisualRoleSelector } from "@/panels/organization-admin/VisualRoleSelector";
import type { OrgMember } from "../types/admin.types";
import { formatBytes } from "../utils/admin-format";

export type UserModalState = {
  kind: "profile" | "signature" | "alias" | "storage" | "password" | "tfa" | "role";
  member: OrgMember;
} | null;

export function AdminUserModals({
  activeUserModal,
  onCloseUserModal,
  mailboxByMembership,
  verifiedDomain,
  rbacRoles,
  rbacAssignments,
  selectedUserRoleId,
  onSelectUserRoleId,
  bulkConfirmOpen,
  onCloseBulkConfirm,
  onConfirmBulkDelete,
  bulkRoleModalOpen,
  onCloseBulkRoleModal,
  bulkRoleId,
  onSelectBulkRoleId,
  selectedUserIds,
  onClearSelectedUsers,
  onRefresh,
}: {
  activeUserModal: UserModalState;
  onCloseUserModal: () => void;
  mailboxByMembership: Map<string, MailboxRow>;
  verifiedDomain?: DomainRow;
  rbacRoles: OrgRbacRoleRow[];
  rbacAssignments: OrgRoleAssignmentRow[];
  selectedUserRoleId: string;
  onSelectUserRoleId: (id: string) => void;
  bulkConfirmOpen: boolean;
  onCloseBulkConfirm: () => void;
  onConfirmBulkDelete: () => Promise<void>;
  bulkRoleModalOpen: boolean;
  onCloseBulkRoleModal: () => void;
  bulkRoleId: string;
  onSelectBulkRoleId: (id: string) => void;
  selectedUserIds: string[];
  onClearSelectedUsers: () => void;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);

  const [modalName, setModalName] = useState("");
  const [modalDept, setModalDept] = useState("");
  const [modalLocation, setModalLocation] = useState("");
  const [modalPhone, setModalPhone] = useState("");
  const [modalSigName, setModalSigName] = useState("Default Signature");
  const [modalSigHtml, setModalSigHtml] = useState("");
  const [modalAliasLocal, setModalAliasLocal] = useState("");
  const [modalPassword, setModalPassword] = useState("");
  const [modalForcePw, setModalForcePw] = useState(true);

  React.useEffect(() => {
    if (!activeUserModal) return;
    const m = activeUserModal.member;
    if (activeUserModal.kind === "profile") {
      setModalName(m.full_name);
      setModalDept(m.department ?? "");
      setModalLocation(m.location ?? "");
      setModalPhone(m.contact_number ?? "");
    } else if (activeUserModal.kind === "signature") {
      setModalSigName("Default Signature");
      setModalSigHtml(`<p>Regards,<br/><strong>${m.full_name}</strong></p>`);
    } else if (activeUserModal.kind === "alias") {
      setModalAliasLocal("");
    } else if (activeUserModal.kind === "password") {
      setModalPassword("");
      setModalForcePw(true);
    }
  }, [activeUserModal]);

  return (
    <>
      <AlertDialog open={bulkConfirmOpen} onOpenChange={(o) => !o && onCloseBulkConfirm()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Bulk Delete</AlertDialogTitle>
            <AlertDialogDescription>
              You are about to remove {selectedUserIds.length} selected user(s) from this
              organization. Owner accounts are skipped automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                onCloseBulkConfirm();
                await onConfirmBulkDelete();
              }}
            >
              Confirm Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={bulkRoleModalOpen} onOpenChange={(o) => !o && onCloseBulkRoleModal()}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              Bulk Assign Role Profile ({selectedUserIds.length} user(s) selected)
            </DialogTitle>
          </DialogHeader>
          <VisualRoleSelector
            roles={rbacRoles}
            selectedRoleId={bulkRoleId}
            onSelectRole={(role) => onSelectBulkRoleId(role.id)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onCloseBulkRoleModal}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submitting || !bulkRoleId}
              onClick={async () => {
                setSubmitting(true);
                try {
                  const res = await orgAdminApi.bulkAssignRole(bulkRoleId, selectedUserIds);
                  toast.success("Role assigned to selected users.", `${res.updated} user(s) updated.`);
                  onCloseBulkRoleModal();
                  onClearSelectedUsers();
                  await onRefresh();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Bulk role assignment failed.");
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              Confirm Bulk Role Assignment
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(activeUserModal)} onOpenChange={(o) => !o && onCloseUserModal()}>
        <DialogContent className={activeUserModal?.kind === "role" ? "max-w-4xl" : "max-w-md"}>
          <DialogHeader>
            <DialogTitle>
              {activeUserModal?.kind === "role" &&
                `Change Role Profile — ${activeUserModal.member.full_name}`}
              {activeUserModal?.kind === "profile" &&
                `Edit Profile — ${activeUserModal.member.full_name}`}
              {activeUserModal?.kind === "signature" &&
                `Add Signature — ${activeUserModal.member.full_name}`}
              {activeUserModal?.kind === "alias" &&
                `Add Email Alias — ${activeUserModal.member.full_name}`}
              {activeUserModal?.kind === "storage" &&
                `Storage Details — ${activeUserModal.member.full_name}`}
              {activeUserModal?.kind === "password" &&
                `Change Password — ${activeUserModal.member.full_name}`}
              {activeUserModal?.kind === "tfa" &&
                `Two-Factor Authentication — ${activeUserModal.member.full_name}`}
            </DialogTitle>
          </DialogHeader>

          {activeUserModal?.kind === "role" ? (
            <div className="space-y-4">
              {(() => {
                const curAssign = rbacAssignments.find(
                  (a) => a.membership_id === activeUserModal.member.membership_id,
                );
                const currentRole = rbacRoles.find((r) => r.id === curAssign?.role_id) ?? null;
                return (
                  <VisualRoleSelector
                    roles={rbacRoles}
                    selectedRoleId={selectedUserRoleId}
                    onSelectRole={(r) => onSelectUserRoleId(r.id)}
                    currentRole={currentRole}
                    title="Reassign Role Profile"
                    subtitle="Compare current and proposed permissions before confirming."
                  />
                );
              })()}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={submitting || !selectedUserRoleId}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      await orgAdminApi.assignSecurityRole(
                        selectedUserRoleId,
                        activeUserModal.member.membership_id,
                      );
                      toast.success("Role profile updated.", activeUserModal.member.email);
                      onCloseUserModal();
                      await onRefresh();
                    } catch (err) {
                      toast.error(
                        err instanceof Error ? err.message : "Unable to assign role profile.",
                      );
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                >
                  Confirm Role Change
                </Button>
              </div>
            </div>
          ) : null}

          {activeUserModal?.kind === "profile" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmitting(true);
                try {
                  await orgAdminApi.updateMember(activeUserModal.member.membership_id, {
                    full_name: modalName,
                    department: modalDept || undefined,
                    location: modalLocation || undefined,
                    contact_number: modalPhone || undefined,
                  });
                  toast.success("User profile updated.");
                  onCloseUserModal();
                  await onRefresh();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to update profile.");
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <input
                value={modalName}
                onChange={(e) => setModalName(e.target.value)}
                placeholder="Full Name"
                required
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <input
                value={modalDept}
                onChange={(e) => setModalDept(e.target.value)}
                placeholder="Department"
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <input
                value={modalLocation}
                onChange={(e) => setModalLocation(e.target.value)}
                placeholder="Location"
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <input
                value={modalPhone}
                onChange={(e) => setModalPhone(e.target.value)}
                placeholder="Contact Number"
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  Save
                </Button>
              </div>
            </form>
          ) : null}

          {activeUserModal?.kind === "signature" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const mbx = mailboxByMembership.get(activeUserModal.member.membership_id);
                if (!mbx) {
                  toast.warning("No mailbox assigned to this user yet.");
                  return;
                }
                setSubmitting(true);
                try {
                  await orgAdminApi.createMailboxSignature(mbx.id, {
                    name: modalSigName,
                    content_html: modalSigHtml,
                    is_default: true,
                  });
                  toast.success("Signature saved.");
                  onCloseUserModal();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to save signature.");
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <input
                value={modalSigName}
                onChange={(e) => setModalSigName(e.target.value)}
                placeholder="Signature Name"
                required
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <textarea
                rows={4}
                value={modalSigHtml}
                onChange={(e) => setModalSigHtml(e.target.value)}
                placeholder="HTML signature"
                required
                className="w-full rounded-lg border border-input bg-card p-3 text-[14px]"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  Save Signature
                </Button>
              </div>
            </form>
          ) : null}

          {activeUserModal?.kind === "alias" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const mbx = mailboxByMembership.get(activeUserModal.member.membership_id);
                if (!mbx || !verifiedDomain) {
                  toast.warning("Assign a mailbox and verify a domain first.");
                  return;
                }
                setSubmitting(true);
                try {
                  await orgAdminApi.createAlias({
                    target_mailbox_id: mbx.id,
                    domain_id: verifiedDomain.id,
                    local_part: modalAliasLocal.trim().toLowerCase(),
                  });
                  toast.success("Email alias added.");
                  onCloseUserModal();
                  await onRefresh();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to create alias.");
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <div className="flex h-10 items-center rounded-lg border border-input px-3">
                <input
                  value={modalAliasLocal}
                  onChange={(e) => setModalAliasLocal(e.target.value)}
                  placeholder="alias-name"
                  required
                  className="min-w-0 flex-1 bg-transparent text-[14.5px] outline-none"
                />
                <span className="text-[14px] text-muted-foreground">
                  @{verifiedDomain?.domain_name ?? "domain"}
                </span>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  Add Alias
                </Button>
              </div>
            </form>
          ) : null}

          {activeUserModal?.kind === "storage" ? (
            <div className="space-y-3 text-[14px]">
              {(() => {
                const mbx = mailboxByMembership.get(activeUserModal.member.membership_id);
                if (!mbx) {
                  return <p className="text-muted-foreground">No mailbox is assigned to this user.</p>;
                }
                return (
                  <div className="space-y-2 rounded-lg bg-secondary/40 p-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Mailbox</span>
                      <span className="font-semibold">{mbx.email_address}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Used Storage</span>
                      <span className="font-semibold">{formatBytes(mbx.storage_used_bytes)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Mailbox Quota</span>
                      <span className="font-semibold">
                        {mbx.storage_limit_bytes !== null
                          ? formatBytes(mbx.storage_limit_bytes)
                          : "Pooled Org Quota"}
                      </span>
                    </div>
                  </div>
                );
              })()}
              <div className="flex justify-end">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Close
                </Button>
              </div>
            </div>
          ) : null}

          {activeUserModal?.kind === "password" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmitting(true);
                try {
                  await orgAdminApi.resetMemberPassword(
                    activeUserModal.member.membership_id,
                    modalPassword,
                    modalForcePw,
                  );
                  toast.success("Password updated.");
                  onCloseUserModal();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to change password.");
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <input
                type="password"
                minLength={8}
                value={modalPassword}
                onChange={(e) => setModalPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                required
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
              />
              <label className="flex items-center gap-2 text-[14px]">
                <input
                  type="checkbox"
                  checked={modalForcePw}
                  onChange={(e) => setModalForcePw(e.target.checked)}
                />
                <span>Force user to change password on next sign in</span>
              </label>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  Update Password
                </Button>
              </div>
            </form>
          ) : null}

          {activeUserModal?.kind === "tfa" ? (
            <div className="space-y-3 text-[14px]">
              <p className="text-muted-foreground">
                Current Two-Factor Authentication status:{" "}
                <strong className="font-semibold text-foreground">
                  {activeUserModal.member.mfa_enabled ? "Enabled" : "Disabled"}
                </strong>
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseUserModal}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      const next = !activeUserModal.member.mfa_enabled;
                      await orgAdminApi.setMemberTfa(activeUserModal.member.membership_id, next);
                      toast.success(`TFA ${next ? "enabled" : "disabled"}.`);
                      onCloseUserModal();
                      await onRefresh();
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Failed to update TFA status.");
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                >
                  {activeUserModal.member.mfa_enabled ? "Disable TFA" : "Enable TFA"}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
