import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingWizard } from "../panels/organization-admin/OnboardingWizard";
import { authApi, orgAdminApi, type DomainRow, type OnboardingState } from "../lib/api/client";

const routerMock = { push: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

const baseMe = {
  user: {
    id: "u1",
    email: "owner@acme.com",
    full_name: "Alice Owner",
    is_super_admin: false,
  },
  active_organization_id: "org-1",
  organizations: [
    {
      organization_id: "org-1",
      name: "Acme Corp",
      slug: "acme",
      role_type: "owner" as const,
      membership_status: "active",
      organization_status: "active",
    },
  ],
  csrf_token: "csrf-1",
};

const baseOnboarding: OnboardingState = {
  progress: {
    organization_id: "org-1",
    current_state: "HOSTING",
    hosting_configured: false,
    users_step_completed: false,
    groups_step_completed: false,
    migration_skipped: false,
    step_statuses: {
      HOSTING: "NOT_STARTED",
      SETUP_USERS: "BLOCKED",
      SETUP_GROUPS: "NOT_STARTED",
      DNS_MAPPING: "BLOCKED",
      EMAIL_MIGRATION: "NOT_STARTED",
      EMAIL_ACCESS: "BLOCKED",
      YOU_ARE_ALL_SET: "BLOCKED",
    },
    completed_at: null,
  },
  eligibility: {
    provisioning_enabled: false,
    blocking_reasons: ["Add and verify a domain"],
    verified_domains_count: 0,
    mail_ready_domains_count: 0,
  },
};

const unverifiedDomain: DomainRow = {
  id: "dom-1",
  organization_id: "org-1",
  domain_name: "company.com",
  is_primary: true,
  txt_host: "_simca-verify.company.com",
  txt_token_hint: "simca-verify=abc...123",
  ownership_verified_at: null,
  verification_attempts: 0,
  token_expires_at: "2026-12-30T00:00:00Z",
  mx_ready: false,
  spf_ready: false,
  dkim_ready: false,
  dmarc_ready: false,
  mail_enabled: false,
  dns_status_details: {},
  last_dns_check_at: null,
  status: "pending_verification",
  created_at: "2026-12-19T00:00:00Z",
};

describe("OnboardingWizard sequential flow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "me").mockResolvedValue(baseMe);
    vi.spyOn(orgAdminApi, "listMailboxes").mockResolvedValue([]);
    vi.spyOn(orgAdminApi, "listGroups").mockResolvedValue([]);
    vi.spyOn(orgAdminApi, "listMigrations").mockResolvedValue([]);
    vi.spyOn(orgAdminApi, "emailAccess").mockResolvedValue({
      ready: false,
      webmail_url: "/mail",
      imap: { host: "imap.simcamail.local", port: 993, security: "TLS", auth: "PLAIN" },
      smtp: { host: "smtp.simcamail.local", port: 587, security: "STARTTLS", auth: "LOGIN" },
    });
    // Mock fetch for /organization-admin/members
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;
  });

  it("shows only Step 1 Add Domain initially, then shows Domain Added Successfully screen before moving to Step 2", async () => {
    const listDomainsSpy = vi
      .spyOn(orgAdminApi, "listDomains")
      .mockResolvedValueOnce([])
      .mockResolvedValue([unverifiedDomain]);
    vi.spyOn(orgAdminApi, "onboarding").mockResolvedValue(baseOnboarding);
    vi.spyOn(orgAdminApi, "addDomain").mockResolvedValueOnce({
      domain: unverifiedDomain,
      txt_verification_value: "simca-verify=fulltoken",
    });

    render(<OnboardingWizard />);

    expect(
      await screen.findByText("Connect your business domain"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Verify your domain ownership"),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Domain Name"), {
      target: { value: "company.com" },
    });
    const addButtons = screen.getAllByRole("button", { name: "Add Domain" });
    fireEvent.click(addButtons[addButtons.length - 1]);

    expect(
      await screen.findByText("Domain Added Successfully!"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "CONTINUE TO DOMAIN VERIFICATION" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Verify your domain ownership"),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "CONTINUE TO DOMAIN VERIFICATION" }),
    );
    expect(
      await screen.findByText("Verify your domain ownership"),
    ).toBeInTheDocument();
    expect(listDomainsSpy).toHaveBeenCalled();
  });

  it("shows Domain Verified Successfully screen after TXT verification succeeds", async () => {
    const verifiedDomain: DomainRow = {
      ...unverifiedDomain,
      ownership_verified_at: "2026-12-19T12:00:00Z",
    };

    vi.spyOn(orgAdminApi, "listDomains")
      .mockResolvedValueOnce([unverifiedDomain])
      .mockResolvedValue([verifiedDomain]);
    vi.spyOn(orgAdminApi, "onboarding").mockResolvedValue(baseOnboarding);
    const verifySpy = vi.spyOn(orgAdminApi, "verifyDomainTxt").mockResolvedValueOnce({
      domain: verifiedDomain,
      lookup: { matched: true },
    });

    render(<OnboardingWizard />);

    expect(
      await screen.findByText("Verify your domain ownership"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "VERIFY DOMAIN" }));

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith("dom-1");
    });

    expect(
      await screen.findByText("Domain Verified Successfully!"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "CONTINUE TO DNS CONFIGURATION" }),
    ).toBeInTheDocument();
  });
});
