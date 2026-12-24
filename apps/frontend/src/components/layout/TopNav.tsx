"use client";

import Link from "next/link";
import { Building2, LogOut, Users } from "lucide-react";
import type { MeResponse } from "@/lib/api/client";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/button";
import { SimcasysLogo } from "@/components/ui/SimcasysLogo";

export function TopNav({
  me,
  onSwitchOrg,
  onLogout,
}: {
  me: MeResponse;
  onSwitchOrg: (orgId: string) => void;
  onLogout: () => void;
}) {
  const activeOrg = me.organizations.find(
    (o) => o.organization_id === me.active_organization_id,
  );
  const canManageOrg =
    Boolean(me.authorized_panels?.org_admin) ||
    activeOrg?.role_type === "owner" ||
    activeOrg?.role_type === "org_admin";

  return (
    <header className="flex h-15 items-center justify-between border-b border-border bg-card px-4 lg:px-6">
      <div className="flex items-center gap-6">
        <Link
          href="/mail"
          prefetch
          className="flex items-center gap-2.5 text-[16px] font-semibold text-foreground"
        >
          <SimcasysLogo variant="light" compact />
          <span>SIMCA MAIL</span>
        </Link>

        <nav aria-label="Panel navigation" className="hidden items-center gap-2 md:flex">
          <Link
            href="/mail"
            prefetch
            className="rounded-lg px-3.5 py-2 text-[15px] font-medium text-foreground/85 transition-colors hover:bg-secondary hover:text-foreground"
          >
            SIMCA MAIL
          </Link>
          {canManageOrg ? (
            <Link
              href="/admin"
              prefetch
              className="flex items-center gap-2 rounded-lg px-3.5 py-2 text-[15px] font-medium text-foreground/85 transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Users className="h-[18px] w-[18px]" aria-hidden="true" />
              Organization Admin
            </Link>
          ) : null}
        </nav>
      </div>

      <div className="flex items-center gap-3">
        <ThemeToggle />
        {me.organizations.length > 0 ? (
          <label className="flex items-center gap-2 text-[14px] text-foreground">
            <Building2 className="h-[18px] w-[18px] text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Active Organization</span>
            <select
              aria-label="Active Organization"
              value={me.active_organization_id ?? ""}
              onChange={(e) => onSwitchOrg(e.target.value)}
              className="h-9 rounded-lg border border-input bg-card px-3 py-1 text-[14px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {me.organizations.map((org) => (
                <option key={org.organization_id} value={org.organization_id}>
                  {org.name} ({org.role_type})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <span className="hidden text-[14px] font-medium text-muted-foreground sm:inline">
          {me.user.full_name}
        </span>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLogout}
          aria-label="Sign out"
        >
          <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
          Sign out
        </Button>
      </div>
    </header>
  );
}
