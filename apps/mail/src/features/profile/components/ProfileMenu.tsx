"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  HelpCircle,
  KeyRound,
  LogOut,
  MonitorSmartphone,
  Settings,
  ShieldCheck,
  User,
  UserCog,
} from "lucide-react";
import { API_BASE, FRONTEND_APP_URL, type MeResponse } from "@/lib/api/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { profileApi } from "../services/profile-api";
import type { UserProfileOverview } from "../types/profile.types";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfileMenu({
  me,
  onLogout,
}: {
  me: MeResponse;
  onLogout: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [overview, setOverview] = useState<UserProfileOverview | null>(null);

  useEffect(() => {
    let active = true;
    profileApi
      .getOverview()
      .then((res) => {
        if (active) setOverview(res);
      })
      .catch(() => {
        // Non-fatal; falls back to MeResponse
      });
    return () => {
      active = false;
    };
  }, [me.user.id, me.active_organization_id]);

  const activeOrg = me.organizations.find(
    (o) => o.organization_id === me.active_organization_id,
  );
  const displayName = overview?.full_name ?? me.user.full_name;
  const email = overview?.mailbox_address ?? overview?.email ?? me.user.email;
  const orgName = overview?.organization_name ?? activeOrg?.name ?? null;
  const roleLabel = (overview?.assigned_role ?? activeOrg?.role_type ?? "member").replace("_", " ");
  const photoSrc = overview?.has_photo ? `${API_BASE}/me/profile/photo` : undefined;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={() => setOpen((p) => !p)}
          aria-label={`Open profile menu for ${displayName}`}
          className="flex items-center gap-2 rounded-full p-0.5 transition-opacity hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <Avatar className="h-9 w-9 rounded-full border border-border">
            {photoSrc ? <AvatarImage src={photoSrc} alt={displayName} /> : null}
            <AvatarFallback className="rounded-full bg-primary text-[13px] font-semibold text-primary-foreground">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-76 p-2">
        <div className="flex items-start gap-3 rounded-lg bg-secondary/50 p-3">
          <Avatar className="h-11 w-11 shrink-0 rounded-full border border-border">
            {photoSrc ? <AvatarImage src={photoSrc} alt={displayName} /> : null}
            <AvatarFallback className="rounded-full bg-primary text-[14px] font-semibold text-primary-foreground">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-foreground">{displayName}</p>
            <p className="truncate text-[13px] text-muted-foreground">{email}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {orgName ? (
                <Badge variant="outline" className="max-w-[140px] truncate text-[11.5px]">
                  {orgName}
                </Badge>
              ) : null}
              <Badge variant="secondary" className="capitalize text-[11.5px]">
                {roleLabel}
              </Badge>
            </div>
          </div>
        </div>

        <DropdownMenuSeparator className="my-1.5" />

        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/profile?section=overview`} className="flex items-center gap-2.5">
            <User className="h-[18px] w-[18px] text-muted-foreground" />
            <span>View Profile</span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/profile?section=account`} className="flex items-center gap-2.5">
            <UserCog className="h-[18px] w-[18px] text-muted-foreground" />
            <span>My Account</span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/profile?section=preferences`} className="flex items-center gap-2.5">
            <Settings className="h-[18px] w-[18px] text-muted-foreground" />
            <span>Personal Preferences</span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/profile?section=security`} className="flex items-center gap-2.5">
            <ShieldCheck className="h-[18px] w-[18px] text-muted-foreground" />
            <span>Security</span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/profile?section=sessions`} className="flex items-center gap-2.5">
            <MonitorSmartphone className="h-[18px] w-[18px] text-muted-foreground" />
            <span>Manage Sessions</span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/profile?section=email`} className="flex items-center gap-2.5">
            <KeyRound className="h-[18px] w-[18px] text-muted-foreground" />
            <span>Email Settings</span>
          </a>
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1.5" />

        <DropdownMenuItem asChild>
          <a href={`${FRONTEND_APP_URL}/help`} className="flex items-center gap-2.5">
            <HelpCircle className="h-[18px] w-[18px] text-muted-foreground" />
            <span>Help &amp; Support</span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => void onLogout()}
          className="text-red-600 focus:text-red-600 dark:text-red-400"
        >
          <LogOut className="h-[18px] w-[18px]" />
          <span>Sign Out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
