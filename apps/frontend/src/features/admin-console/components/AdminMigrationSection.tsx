"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, Filter, Plus } from "lucide-react";
import { orgAdminApi, type MigrationJobRow } from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";
import { Button } from "@/components/ui/button";

export function AdminMigrationSection({
  migSubTab,
  migrations,
  searchQuery,
  onRefresh,
}: {
  migSubTab: "migrations" | "servers" | "settings" | "apps";
  migrations: MigrationJobRow[];
  searchQuery: string;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [migFilter, setMigFilter] = useState<"all" | "completed" | "queued" | "running" | "failed">(
    "all",
  );
  const [migFilterOpen, setMigFilterOpen] = useState(false);
  const [createMigOpen, setCreateMigOpen] = useState(false);
  const [migProvider, setMigProvider] = useState("imap");
  const [migHost, setMigHost] = useState("imap.gmail.com");
  const [migEmail, setMigEmail] = useState("");
  const [migSecret, setMigSecret] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const filteredMigrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return migrations.filter((m) => {
      if (q && !m.source_email.toLowerCase().includes(q) && !m.provider.toLowerCase().includes(q)) {
        return false;
      }
      if (migFilter === "all") return true;
      return m.status.toLowerCase() === migFilter;
    });
  }, [migFilter, migrations, searchQuery]);

  async function handleCreateMigrationJob(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await orgAdminApi.createMigration({
        provider: migProvider,
        source_host: migHost.trim(),
        source_port: 993,
        source_email: migEmail.trim(),
        source_secret: migSecret,
      });
      toast.success("Migration job created.", `Queued ${migEmail.trim()}.`);
      setMigEmail("");
      setMigSecret("");
      setCreateMigOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create migration.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-[18px] font-semibold">
        {migSubTab === "migrations"
          ? "Migrations"
          : migSubTab === "servers"
            ? "Saved Server Details"
            : migSubTab === "settings"
              ? "Saved Settings"
              : "Applications"}
      </h2>
      <p className="text-[14.5px] text-muted-foreground">
        Data migration helps you migrate your existing emails, contacts and other data via POP and
        IMAP protocols.
      </p>

      {migSubTab === "migrations" ? (
        <>
          <div className="flex flex-wrap items-center gap-3 text-[14px] font-medium">
            <button
              type="button"
              onClick={() => setCreateMigOpen((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-secondary"
            >
              <Plus className="h-[18px] w-[18px]" /> Create
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMigFilterOpen((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 hover:bg-secondary"
              >
                <Filter className="h-[18px] w-[18px]" />
                Filter
                <ChevronDown className="h-4 w-4" />
              </button>
              {migFilterOpen ? (
                <div className="absolute left-0 top-10 z-20 w-44 rounded-lg border border-border bg-popover py-1 shadow-lg">
                  {(
                    [
                      { id: "all", label: "All Migrations" },
                      { id: "completed", label: "Completed" },
                      { id: "queued", label: "Yet to Start" },
                      { id: "running", label: "Running" },
                      { id: "failed", label: "Failed" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setMigFilter(opt.id);
                        setMigFilterOpen(false);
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

          {createMigOpen ? (
            <form
              onSubmit={handleCreateMigrationJob}
              className="grid gap-3 rounded-xl border border-border bg-secondary/40 p-4 sm:grid-cols-5"
            >
              <select
                value={migProvider}
                onChange={(e) => setMigProvider(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14px]"
              >
                <option value="imap">IMAP</option>
                <option value="google_workspace">Google Workspace</option>
                <option value="microsoft_365">Microsoft 365</option>
              </select>
              <input
                required
                placeholder="imap.gmail.com"
                value={migHost}
                onChange={(e) => setMigHost(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14px]"
              />
              <input
                required
                type="email"
                placeholder="source@gmail.com"
                value={migEmail}
                onChange={(e) => setMigEmail(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14px]"
              />
              <input
                required
                type="password"
                placeholder="App password"
                value={migSecret}
                onChange={(e) => setMigSecret(e.target.value)}
                className="h-10 rounded-lg border border-input bg-card px-3 text-[14px]"
              />
              <Button type="submit" disabled={submitting}>
                {submitting ? "Queuing..." : "Start Migration"}
              </Button>
            </form>
          ) : null}

          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                <tr>
                  <th className="py-3.5 pr-4 font-semibold">Migration Name / Source</th>
                  <th className="py-3.5 pr-4 font-semibold">Provider</th>
                  <th className="py-3.5 pr-4 font-semibold">Status</th>
                  <th className="py-3.5 font-semibold">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredMigrations.map((job) => (
                  <tr key={job.id}>
                    <td className="py-3.5 pr-4 font-semibold">{job.source_email}</td>
                    <td className="py-3.5 pr-4 uppercase text-muted-foreground">{job.provider}</td>
                    <td className="py-3.5 pr-4 capitalize">{job.status}</td>
                    <td className="py-3.5 text-muted-foreground">{job.migrated_items} items</td>
                  </tr>
                ))}
                {filteredMigrations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground">
                      No migration jobs match the current filter.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-border p-6 text-[14px] text-muted-foreground">
          {migrations.length} configured source server(s). Use Migrations to launch or monitor IMAP
          imports.
        </div>
      )}
    </div>
  );
}
