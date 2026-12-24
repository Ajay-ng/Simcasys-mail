import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { TopNav } from "@/components/layout/TopNav";
import { ThemeProvider } from "@/providers/ThemeProvider";
import type { MeResponse } from "@/lib/api/client";

const sampleMe: MeResponse = {
  user: {
    id: "u1",
    email: "alice@acme.com",
    full_name: "Alice Owner",
    is_super_admin: false,
  },
  active_organization_id: "org-1",
  organizations: [
    {
      organization_id: "org-1",
      name: "Acme Corp",
      slug: "acme",
      role_type: "owner",
      membership_status: "active",
      organization_status: "active",
    },
    {
      organization_id: "org-2",
      name: "Beta Labs",
      slug: "beta",
      role_type: "employee",
      membership_status: "active",
      organization_status: "active",
    },
  ],
  csrf_token: "csrf-123",
};

describe("TopNav", () => {
  it("shows Organization Admin link for Owner and hides Super Admin for non-super-admin", () => {
    render(
      <ThemeProvider>
        <TopNav me={sampleMe} onSwitchOrg={vi.fn()} onLogout={vi.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByText("Organization Admin")).toBeInTheDocument();
    expect(screen.queryByText("Super Admin")).not.toBeInTheDocument();
  });

  it("hides Organization Admin link for employee-only user", () => {
    const employeeMe: MeResponse = {
      ...sampleMe,
      active_organization_id: "org-2",
      authorized_panels: { mail_workspace: true, org_admin: false },
    };
    render(
      <ThemeProvider>
        <TopNav me={employeeMe} onSwitchOrg={vi.fn()} onLogout={vi.fn()} />
      </ThemeProvider>,
    );
    expect(screen.queryByText("Organization Admin")).not.toBeInTheDocument();
    expect(screen.getAllByText("SIMCA MAIL").length).toBeGreaterThan(0);
  });

  it("calls onSwitchOrg when user selects another organization", () => {
    const onSwitchOrg = vi.fn();
    render(
      <ThemeProvider>
        <TopNav me={sampleMe} onSwitchOrg={onSwitchOrg} onLogout={vi.fn()} />
      </ThemeProvider>,
    );
    fireEvent.change(screen.getByLabelText("Active Organization"), {
      target: { value: "org-2" },
    });
    expect(onSwitchOrg).toHaveBeenCalledWith("org-2");
  });
});
