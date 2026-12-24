"use client";

import React, { useState } from "react";
import { HardDrive, Save } from "lucide-react";
import {
  formatCurrencyCents,
  formatStorageBytes,
  superAdminApi,
  type SubscriptionPlan,
} from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";

const GB = 1024 ** 3;

export function SuperAdminPlanManager({
  plans,
  onRefresh,
}: {
  plans: SubscriptionPlan[];
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState<SubscriptionPlan | null>(null);
  const [pooledGb, setPooledGb] = useState("100");
  const [perMailboxGb, setPerMailboxGb] = useState("5");
  const [monthlyDollars, setMonthlyDollars] = useState("0");
  const [yearlyDollars, setYearlyDollars] = useState("0");
  const [maxMailboxes, setMaxMailboxes] = useState("10");
  const [migrationEnabled, setMigrationEnabled] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  function startEdit(plan: SubscriptionPlan) {
    setEditing(plan);
    setPooledGb(String(Math.round(plan.pooled_storage_bytes / GB)));
    setPerMailboxGb(
      plan.per_mailbox_storage_bytes ? String(Math.round(plan.per_mailbox_storage_bytes / GB)) : "",
    );
    setMonthlyDollars(String(plan.monthly_price_cents / 100));
    setYearlyDollars(String(plan.yearly_price_cents / 100));
    setMaxMailboxes(String(plan.max_mailboxes));
    setMigrationEnabled(plan.migration_enabled);
    setIsActive(plan.is_active);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);

    try {
      const pooledBytes = Math.max(1, Number(pooledGb)) * GB;
      const mailboxBytes = perMailboxGb.trim() ? Math.max(1, Number(perMailboxGb)) * GB : null;
      await superAdminApi.updatePlan(editing.id, {
        pooled_storage_bytes: pooledBytes,
        per_mailbox_storage_bytes: mailboxBytes,
        monthly_price_cents: Math.round(Number(monthlyDollars) * 100),
        yearly_price_cents: Math.round(Number(yearlyDollars) * 100),
        max_mailboxes: Number(maxMailboxes),
        migration_enabled: migrationEnabled,
        is_active: isActive,
      });
      toast.success(
        "Plan updated successfully.",
        `Updated "${editing.name}" across public pricing and active organizations.`,
      );
      setEditing(null);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update plan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">

      {editing ? (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border-2 border-blue-600 bg-white p-6 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Edit Plan: {editing.name} (v{editing.version})
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-medium text-slate-500 hover:underline"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pooled Org Storage (GB)
              </label>
              <input
                type="number"
                min={1}
                value={pooledGb}
                onChange={(e) => setPooledGb(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Per-Mailbox Cap (GB, optional)
              </label>
              <input
                type="number"
                min={1}
                value={perMailboxGb}
                onChange={(e) => setPerMailboxGb(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Max Mailboxes
              </label>
              <input
                type="number"
                min={1}
                value={maxMailboxes}
                onChange={(e) => setMaxMailboxes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Monthly Price ($)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={monthlyDollars}
                onChange={(e) => setMonthlyDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Yearly Price ($)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={yearlyDollars}
                onChange={(e) => setYearlyDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={migrationEnabled}
                  onChange={(e) => setMigrationEnabled(e.target.checked)}
                />
                Migration Enabled
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Active Plan
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving & Syncing..." : "Save Plan Configuration"}
          </button>
        </form>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <HardDrive className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Centralized Plans &amp; Storage Catalog
          </h3>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Monthly / Yearly</th>
              <th className="px-4 py-3">Org Storage</th>
              <th className="px-4 py-3">Per Mailbox</th>
              <th className="px-4 py-3">Mailboxes</th>
              <th className="px-4 py-3">Migration</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {plans.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.code} · v{p.version}
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                  {formatCurrencyCents(p.monthly_price_cents)} /{" "}
                  {formatCurrencyCents(p.yearly_price_cents)}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                  {formatStorageBytes(p.pooled_storage_bytes)}
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                  {p.per_mailbox_storage_bytes
                    ? formatStorageBytes(p.per_mailbox_storage_bytes)
                    : "Pooled only"}
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.max_mailboxes}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                  {p.migration_enabled ? "Included" : "—"}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Configure
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
