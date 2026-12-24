import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { ToastProvider } from "@/providers/ToastProvider";
import { ProfileMenu } from "@/features/profile/components/ProfileMenu";
import { ProfilePageView } from "@/features/profile/components/ProfilePageView";
import { profileApi } from "@/features/profile/services/profile-api";
import { authApi, type MeResponse } from "@/lib/api/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("section=overview"),
}));

const mockMe: MeResponse = {
  user: {
    id: "u1",
    email: "ajay@simcasys.com",
    full_name: "Ajay N",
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

const mockOverview = {
  email: "ajay@simcasys.com",
  full_name: "Ajay N",
  display_name: "Ajay N",
  phone_number: "+1-555-0199",
  has_photo: false,
  photo_url: null,
  account_status: "active",
  mfa_enabled: true,
  created_at: "2026-12-01T00:00:00Z",
  last_login_at: "2026-12-24T09:00:00Z",
  organization_name: "Simca Systems",
  organization_domain: "simcasys.com",
  assigned_role: "owner",
  rbac_roles: ["Super Administrator"],
  department: "Engineering",
  designation: "Principal Architect",
  employee_id: "EMP-001",
  location: "Bengaluru",
  mailbox_address: "ajay@simcasys.com",
  mailbox_status: "active",
  mailbox_used_bytes: 1024 * 1024,
  mailbox_limit_bytes: null,
};

describe("Zoho-style User Profile Feature", () => {
  it("opens ProfileMenu dropdown with user details, links, and Sign Out", async () => {
    vi.spyOn(profileApi, "getOverview").mockResolvedValue(mockOverview);
    const onLogout = vi.fn();

    render(
      <ThemeProvider>
        <ToastProvider>
          <ProfileMenu me={mockMe} onLogout={onLogout} />
        </ToastProvider>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Open profile menu for Ajay N/i }));

    await waitFor(() => {
      expect(screen.getByText("View Profile")).toBeInTheDocument();
    });
    expect(screen.getByText("My Account")).toBeInTheDocument();
    expect(screen.getByText("Personal Preferences")).toBeInTheDocument();
    expect(screen.getByText("Security")).toBeInTheDocument();
    expect(screen.getByText("Manage Sessions")).toBeInTheDocument();
    expect(screen.getByText("Sign Out")).toBeInTheDocument();
  });

  it("renders ProfilePageView sections and supports switching to Sessions", async () => {
    vi.spyOn(authApi, "me").mockResolvedValue(mockMe);
    vi.spyOn(profileApi, "getOverview").mockResolvedValue(mockOverview);
    vi.spyOn(profileApi, "getPreferences").mockResolvedValue({
      user_id: "u1",
      theme_mode: "system",
      timezone: "UTC",
      date_format: "YYYY-MM-DD",
      time_format: "24h",
      first_day_of_week: "monday",
      email_notifications: true,
      in_app_notifications: true,
      security_alerts: true,
      default_reply_mode: "reply",
      include_signature_new: true,
      include_signature_reply: true,
      reply_to_address: "",
      updated_at: "2026-12-24T00:00:00Z",
    });
    vi.spyOn(profileApi, "getEmailSettings").mockResolvedValue({
      mailbox_id: "mbx1",
      primary_address: "ajay@simcasys.com",
      display_name: "Ajay N",
      aliases: [],
      signatures: [],
      default_reply_mode: "reply",
      include_signature_new: true,
      include_signature_reply: true,
      reply_to_address: "",
    });
    vi.spyOn(profileApi, "getSecurity").mockResolvedValue({
      mfa_enabled: true,
      recent_activity: [],
    });
    vi.spyOn(profileApi, "listSessions").mockResolvedValue([
      {
        id: "s1",
        ip_address: "127.0.0.1",
        user_agent: "Chrome on Mac OS",
        mfa_verified: true,
        created_at: "2026-12-24T08:00:00Z",
        expires_at: "2026-12-31T08:00:00Z",
        is_current: true,
      },
      {
        id: "s2",
        ip_address: "10.0.0.5",
        user_agent: "Firefox on Linux",
        mfa_verified: false,
        created_at: "2026-12-23T08:00:00Z",
        expires_at: "2026-12-30T08:00:00Z",
        is_current: false,
      },
    ]);

    render(
      <ThemeProvider>
        <ToastProvider>
          <ProfilePageView />
        </ToastProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Account & Profile")).toBeInTheDocument();
    });
    expect(screen.getByText("Super Administrator")).toBeInTheDocument();
    expect(screen.getByText("Engineering · Principal Architect")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Active Sessions" }));
    expect(screen.getByText("Current Session")).toBeInTheDocument();
    expect(screen.getByText("Chrome on macOS")).toBeInTheDocument();
    expect(screen.getByText("Firefox on Linux")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke" })).toBeInTheDocument();
  });
});
