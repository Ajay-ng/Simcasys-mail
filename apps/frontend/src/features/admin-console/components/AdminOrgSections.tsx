"use client";

import React from "react";
import type {
  AliasRow,
  DistributionGroupRow,
  MailboxRow,
  MeResponse,
  OrgMailOperations,
  OrgSubscriptionSummary,
} from "@/lib/api/client";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminStatCard } from "./AdminStatCard";
import { formatBytes } from "../utils/admin-format";

export function AdminMailSettingsSection({ mailOps }: { mailOps: OrgMailOperations | null }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-5">
        <AdminStatCard label="Queued" value={mailOps?.health.queued_count ?? 0} />
        <AdminStatCard
          label="Sent"
          value={mailOps?.health.sent_count ?? 0}
          accentClassName="text-emerald-600"
        />
        <AdminStatCard label="Inbound Delivered" value={mailOps?.health.inbound_count ?? 0} />
        <AdminStatCard
          label="Failed"
          value={mailOps?.health.failed_count ?? 0}
          accentClassName="text-amber-600"
        />
        <AdminStatCard
          label="Bounced"
          value={mailOps?.health.bounced_count ?? 0}
          accentClassName="text-red-600"
        />
      </div>

      <div>
        <h3 className="mb-2 text-[16px] font-semibold">Operational Mail Logs</h3>
        <div className="border-t border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Direction</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>SMTP Code</TableHead>
                <TableHead>Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(mailOps?.logs ?? []).map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="uppercase">{l.direction}</TableCell>
                  <TableCell className="font-semibold uppercase">{l.status}</TableCell>
                  <TableCell>{l.smtp_code ?? "-"}</TableCell>
                  <TableCell className="text-muted-foreground">{l.detail}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

export function AdminOrganizationProfileSection({
  me,
  activeOrgName,
  aliases,
  groups,
}: {
  me: MeResponse;
  activeOrgName: string;
  aliases: AliasRow[];
  groups: DistributionGroupRow[];
}) {
  return (
    <Card className="max-w-xl space-y-4 p-6 text-[14px]">
      <h2 className="text-[17px] font-semibold">Organization Profile</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-muted-foreground">Organization Name</p>
          <p className="mt-1 font-semibold">{activeOrgName}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Administrator</p>
          <p className="mt-1 font-semibold">{me.user.email}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Email Aliases</p>
          <p className="mt-1 font-semibold">{aliases.length}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Distribution Groups</p>
          <p className="mt-1 font-semibold">{groups.length}</p>
        </div>
      </div>
    </Card>
  );
}

export function AdminReportsSection({ mailOps }: { mailOps: OrgMailOperations | null }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <AdminStatCard label="Sending Activity" value={mailOps?.health.sent_count ?? 0} />
      <AdminStatCard label="Receiving Activity" value={mailOps?.health.inbound_count ?? 0} />
      <AdminStatCard
        label="Delivery Failures & Bounces"
        value={(mailOps?.health.failed_count ?? 0) + (mailOps?.health.bounced_count ?? 0)}
        accentClassName="text-red-600"
      />
    </div>
  );
}

export function AdminEdiscoverySection({
  mailOps,
  searchQuery,
}: {
  mailOps: OrgMailOperations | null;
  searchQuery: string;
}) {
  const rows = (mailOps?.logs ?? []).filter(
    (l) =>
      !searchQuery.trim() ||
      l.detail.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.status.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <h2 className="text-[17px] font-semibold">eDiscovery — Mail Search &amp; Compliance</h2>
      <p className="text-[14px] text-muted-foreground">
        Use the top Search bar to filter organization mail delivery logs by status or detail.
      </p>
      <div className="border-t border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Direction</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Detail</TableHead>
              <TableHead>Timestamp</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="uppercase">{l.direction}</TableCell>
                <TableCell className="font-semibold uppercase">{l.status}</TableCell>
                <TableCell>{l.detail}</TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(l.created_at).toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function AdminOtherAppsSection() {
  return (
    <Card className="max-w-xl space-y-4 p-6 text-[14px]">
      <h2 className="text-[17px] font-semibold">Other App Settings</h2>
      <p className="text-muted-foreground">
        Manage organization productivity modules (Calendar, Contacts, Tasks, Notes, Bookmarks) and
        IMAP/SMTP client access.
      </p>
      <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
        <span>Employee Productivity Suite</span>
        <span className="font-semibold text-emerald-600">Enabled</span>
      </div>
    </Card>
  );
}

export function AdminSubscriptionSection({
  subscription,
  mailboxesCount,
  storagePct,
}: {
  subscription: OrgSubscriptionSummary | null;
  mailboxesCount: number;
  storagePct: number;
}) {
  return (
    <Card className="max-w-xl space-y-4 p-6 text-[14px]">
      <h2 className="text-[17px] font-semibold">Subscription &amp; Pooled Storage</h2>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Plan</span>
        <span className="font-semibold">{subscription?.plan_name ?? "Standard"}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Mailboxes Used</span>
        <span className="font-semibold">
          {mailboxesCount} / {subscription?.max_mailboxes ?? 10}
        </span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Storage Used</span>
        <span className="font-semibold">
          {formatBytes(subscription?.pooled_storage_used_bytes ?? 0)} /{" "}
          {formatBytes(subscription?.effective_pooled_storage_bytes ?? 0)} ({storagePct}%)
        </span>
      </div>
    </Card>
  );
}
