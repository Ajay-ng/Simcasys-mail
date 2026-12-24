import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminConsole } from "@/panels/organization-admin/AdminConsole";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { ToastProvider } from "@/providers/ToastProvider";
import { orgAdminApi, type MeResponse } from "@/lib/api/client";

vi.spyOn(orgAdminApi, "securityOverview").mockResolvedValue({
  total_members: 1,
  active_admins: 1,
  mfa_enabled_count: 1,
  suspended_accounts_count: 0,
  quarantined_count: 0,
  open_dsr_count: 0,
});
vi.spyOn(orgAdminApi, "listSecurityRoles").mockResolvedValue({
  roles: [
    {
      id: "r1",
      name: "Super Administrator",
      description: "Full organization control",
      permissions: ["users.manage", "domains.manage", "security.manage"],
      is_builtin: true,
      assigned_count: 1,
    },
    {
      id: "r2",
      name: "Organization Admin",
      description: "Manage users, groups, and mail settings",
      permissions: ["users.manage", "groups.manage"],
      is_builtin: true,
      assigned_count: 0,
    },
  ],
  assignments: [],
});
vi.spyOn(orgAdminApi, "getSecurityPolicies").mockResolvedValue({
  organization_id: "org1",
  spam_action: "quarantine",
  allowed_senders: [],
  blocked_senders: [],
  phishing_protection: true,
  malware_scan: true,
  attachment_scan: true,
  updated_at: "2026-12-23T00:00:00Z",
});
vi.spyOn(orgAdminApi, "listQuarantine").mockResolvedValue([]);
vi.spyOn(orgAdminApi, "listDsr").mockResolvedValue([]);
vi.spyOn(orgAdminApi, "listMembersPaged").mockRejectedValue(new Error("use fallback"));

const mockMe: MeResponse = {
  user: {
    id: "u1",
    email: "owner@simcasys.com",
    full_name: "Ajay Kumar",
    is_super_admin: false,
  },
  active_organization_id: "org1",
  organizations: [
    {
      organization_id: "org1",
      name: "Simca Systems",
      slug: "simca-systems",
      role_type: "owner",
      membership_status: "active",
      organization_status: "active",
    },
  ],
  authorized_panels: { mail_workspace: true, org_admin: true },
  onboarding_completed: true,
  csrf_token: "csrf-1",
};

describe("Redesigned AdminConsole (activated organization)", () => {
  it("renders operational admin navigation without any setup wizard or setup nav items", () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <AdminConsole
          me={mockMe}
          members={[
            {
              membership_id: "m1",
              user_id: "u1",
              email: "owner@simcasys.com",
              full_name: "Ajay Kumar",
              role_type: "owner",
              status: "active",
            },
          ]}
          subscription={null}
          onboarding={{
            progress: {
              organization_id: "org1",
              current_state: "COMPLETED",
              hosting_configured: true,
              users_step_completed: true,
              groups_step_completed: true,
              migration_skipped: false,
              completed_at: "2026-12-23T00:00:00Z",
              step_statuses: {
                HOSTING: "COMPLETED",
                SETUP_USERS: "COMPLETED",
                SETUP_GROUPS: "COMPLETED",
                DNS_MAPPING: "COMPLETED",
                EMAIL_MIGRATION: "SKIPPED",
                EMAIL_ACCESS: "COMPLETED",
                YOU_ARE_ALL_SET: "COMPLETED",
              },
            },
            eligibility: {
              provisioning_enabled: true,
              blocking_reasons: [],
              verified_domains_count: 1,
              mail_ready_domains_count: 1,
            },
          }}
          domains={[
            {
              id: "d1",
              organization_id: "org1",
              domain_name: "simcasys.com",
              is_primary: true,
              txt_host: "_simca-verify.simcasys.com",
              txt_token_hint: "simca-verify=7f709...ca4caa",
              ownership_verified_at: "2026-12-23T00:00:00Z",
              verification_attempts: 1,
              token_expires_at: "2026-12-30T00:00:00Z",
              mx_ready: true,
              spf_ready: true,
              dkim_ready: true,
              dmarc_ready: true,
              mail_enabled: true,
              dns_status_details: {},
              last_dns_check_at: null,
              status: "active",
              created_at: "2026-12-23T00:00:00Z",
            },
          ]}
          mailboxes={[]}
          aliases={[]}
          groups={[
            {
              id: "g1",
              group_address: "support@simcasys.com",
              name: "Support Team",
              description: "",
              delivery_policy: "Everyone",
              status: "active",
            },
          ]}
          migrations={[]}
          mailOps={null}
          auditLogs={[]}
          refreshing={false}
          onRefresh={vi.fn()}
          onSwitchOrg={vi.fn()}
          onLogout={vi.fn()}
        />
        </ToastProvider>
      </ThemeProvider>,
    );

    expect(screen.getByRole("navigation", { name: "Admin Console Navigation" })).toBeInTheDocument();
    expect(screen.queryByText("Email Setup")).not.toBeInTheDocument();
    expect(screen.queryByText("Complete Setup")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Users" }));
    expect(screen.getByText("Ajay Kumar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Groups" }));
    expect(screen.getByText("Support Team")).toBeInTheDocument();
    expect(screen.getByText("Shared Mailbox")).toBeInTheDocument();
  });

  it("shows operational warning when a verified org develops a DNS issue without restoring setup wizard", () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <AdminConsole
          me={mockMe}
          members={[]}
          subscription={null}
          onboarding={{
            progress: {
              organization_id: "org1",
              current_state: "COMPLETED",
              hosting_configured: true,
              users_step_completed: true,
              groups_step_completed: true,
              migration_skipped: false,
              completed_at: "2026-12-23T00:00:00Z",
              step_statuses: {
                HOSTING: "COMPLETED",
                SETUP_USERS: "COMPLETED",
                SETUP_GROUPS: "COMPLETED",
                DNS_MAPPING: "COMPLETED",
                EMAIL_MIGRATION: "SKIPPED",
                EMAIL_ACCESS: "COMPLETED",
                YOU_ARE_ALL_SET: "COMPLETED",
              },
            },
            eligibility: {
              provisioning_enabled: false,
              blocking_reasons: ["MX, SPF, DKIM, and DMARC readiness checks have not passed yet."],
              verified_domains_count: 1,
              mail_ready_domains_count: 0,
            },
          }}
          domains={[]}
          mailboxes={[]}
          aliases={[]}
          groups={[]}
          migrations={[]}
          mailOps={null}
          auditLogs={[]}
          refreshing={false}
          onRefresh={vi.fn()}
          onSwitchOrg={vi.fn()}
          onLogout={vi.fn()}
        />
        </ToastProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText(/Mail configuration attention needed/i)).toBeInTheDocument();
    expect(screen.queryByText("Email Setup")).not.toBeInTheDocument();
  });

  it("supports Add User view, 6-item user action menu, and 3-column Security & Compliance panel", async () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <AdminConsole
            me={mockMe}
            members={[
              {
                membership_id: "m1",
                user_id: "u1",
                email: "owner@simcasys.com",
                full_name: "Ajay Kumar",
                role_type: "owner",
                status: "active",
                last_login_at: "2026-12-23T10:00:00Z",
                mfa_enabled: true,
                contact_number: "+1-555-0100",
                location: "San Francisco",
              },
            ]}
            subscription={null}
            onboarding={{
              progress: {
                organization_id: "org1",
                current_state: "COMPLETED",
                hosting_configured: true,
                users_step_completed: true,
                groups_step_completed: true,
                migration_skipped: false,
                completed_at: "2026-12-23T00:00:00Z",
                step_statuses: {
                  HOSTING: "COMPLETED",
                  SETUP_USERS: "COMPLETED",
                  SETUP_GROUPS: "COMPLETED",
                  DNS_MAPPING: "COMPLETED",
                  EMAIL_MIGRATION: "SKIPPED",
                  EMAIL_ACCESS: "COMPLETED",
                  YOU_ARE_ALL_SET: "COMPLETED",
                },
              },
              eligibility: {
                provisioning_enabled: true,
                blocking_reasons: [],
                verified_domains_count: 1,
                mail_ready_domains_count: 1,
              },
            }}
            domains={[
              {
                id: "d1",
                organization_id: "org1",
                domain_name: "simcasys.com",
                is_primary: true,
                txt_host: "_simca-verify.simcasys.com",
                txt_token_hint: "simca-verify=7f709...ca4caa",
                ownership_verified_at: "2026-12-23T00:00:00Z",
                verification_attempts: 1,
                token_expires_at: "2026-12-30T00:00:00Z",
                mx_ready: true,
                spf_ready: true,
                dkim_ready: true,
                dmarc_ready: true,
                mail_enabled: true,
                dns_status_details: {},
                last_dns_check_at: null,
                status: "active",
                created_at: "2026-12-23T00:00:00Z",
              },
            ]}
            mailboxes={[]}
            aliases={[]}
            groups={[]}
            migrations={[]}
            mailOps={null}
            auditLogs={[]}
            refreshing={false}
            onRefresh={vi.fn()}
            onSwitchOrg={vi.fn()}
            onLogout={vi.fn()}
          />
        </ToastProvider>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Users" }));
    expect(screen.getByText("+1-555-0100")).toBeInTheDocument();
    expect(screen.getByText("San Francisco")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "More actions for Ajay Kumar" }));
    expect(screen.getByRole("menuitem", { name: "Change Role" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Edit Profile" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Add Signature" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Add Email Alias" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "View Storage Details" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Change Password" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Change TFA Status" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("Add user")).toBeInTheDocument();
    expect(screen.getByText("Auto-generate")).toBeInTheDocument();
    expect(screen.getByText("Force user to change password on first log in")).toBeInTheDocument();
    expect(screen.queryByText("Assign Role Profile")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("User Role")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Security & Compliance" }));
    await waitFor(() => {
      expect(screen.getByText("Roles and Privileges")).toBeInTheDocument();
    });
    expect(screen.getByText("Spam Control")).toBeInTheDocument();
    expect(screen.getByText("Data Subject Requests")).toBeInTheDocument();
  });
});
