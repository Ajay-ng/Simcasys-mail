import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { SuperAdminRoleManager } from "@/panels/super-admin/SuperAdminRoleManager";
import { SuperAdminPlanManager } from "@/panels/super-admin/SuperAdminPlanManager";
import type { PlatformRole, SubscriptionPlan } from "@/lib/api/client";

const sampleRoles: PlatformRole[] = [
  {
    id: "role-1",
    name: "Platform Owner",
    description: "Full system role",
    permissions: ["platform_dashboard_view", "platform_roles_manage"],
    is_system: true,
    created_at: "2026-12-18T00:00:00Z",
    updated_at: "2026-12-18T00:00:00Z",
  },
];

const samplePlans: SubscriptionPlan[] = [
  {
    id: "plan-1",
    code: "mail-starter",
    name: "Mail Starter",
    description: "Starter plan",
    monthly_price_cents: 500,
    yearly_price_cents: 5000,
    per_user_pricing: true,
    max_mailboxes: 10,
    pooled_storage_bytes: 100 * 1024 ** 3,
    per_mailbox_storage_bytes: 5 * 1024 ** 3,
    max_aliases_per_mailbox: 5,
    max_distribution_groups: 5,
    max_employees: 10,
    migration_enabled: false,
    support_tier: "standard",
    features: [],
    is_active: true,
    is_public: true,
    trial_days: 14,
    version: 1,
    updated_at: "2026-12-18T00:00:00Z",
  },
];

describe("SuperAdminRoleManager", () => {
  it("renders custom role creation form and permission checkboxes", () => {
    render(
      <SuperAdminRoleManager roles={sampleRoles} assignments={[]} onRefresh={vi.fn()} />,
    );
    expect(screen.getByText("Create Custom Super Admin Role")).toBeInTheDocument();
    expect(screen.getByText("Mail Delivery Monitoring")).toBeInTheDocument();
    expect(screen.getByText("Assign Monitoring Role to User")).toBeInTheDocument();
  });
});

describe("SuperAdminPlanManager", () => {
  it("displays centralized storage and opens plan configuration editor", () => {
    render(<SuperAdminPlanManager plans={samplePlans} onRefresh={vi.fn()} />);
    expect(screen.getByText("Mail Starter")).toBeInTheDocument();
    expect(screen.getByText("100 GB")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Configure" }));
    expect(screen.getByText(/Edit Plan: Mail Starter/i)).toBeInTheDocument();
  });
});
