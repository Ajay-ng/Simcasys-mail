"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  HelpCircle,
  KeyRound,
  Lock,
  MailCheck,
  RefreshCw,
  Server,
  Upload,
  Users,
} from "lucide-react";
import {
  apiRequest,
  authApi,
  orgAdminApi,
  type DistributionGroupRow,
  type DomainRow,
  type EmailAccessSettings,
  type MailboxRow,
  type MeResponse,
  type MigrationJobRow,
  type OnboardingState,
  type OnboardingStepStatus,
} from "@/lib/api/client";
import { ErrorBanner, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/providers/ToastProvider";

interface OrgMember {
  membership_id: string;
  email: string;
  full_name: string;
  role_type: string;
  status: string;
}

export type WizardStepId =
  | "HOSTING_ADD_DOMAIN"
  | "DOMAIN_VERIFICATION"
  | "DNS_CONFIGURATION"
  | "SETUP_USERS"
  | "SETUP_GROUPS"
  | "EMAIL_MIGRATION"
  | "EMAIL_ACCESS"
  | "FINAL_COMPLETION";

const WIZARD_STEPS: { id: WizardStepId; label: string; header: string }[] = [
  { id: "HOSTING_ADD_DOMAIN", label: "Add Domain", header: "Connect Your Business Domain" },
  { id: "DOMAIN_VERIFICATION", label: "Verify Domain", header: "Domain Ownership Verification" },
  { id: "DNS_CONFIGURATION", label: "Configure DNS", header: "DNS Configuration" },
  { id: "SETUP_USERS", label: "Setup Users", header: "Create Email Accounts" },
  { id: "SETUP_GROUPS", label: "Setup Groups", header: "Create Email Groups" },
  { id: "EMAIL_MIGRATION", label: "Email Migration", header: "Email Migration" },
  { id: "EMAIL_ACCESS", label: "Email Access", header: "Email Access" },
  { id: "FINAL_COMPLETION", label: "All Set", header: "Organization Setup Complete" },
];

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`${label} ${value}`}
      className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-slate-800"
    >
      <Copy className="h-3 w-3" aria-hidden="true" />
      <span>{copied ? "Copied!" : "Copy"}</span>
    </button>
  );
}

function StepSuccessCard({
  title,
  message,
  summary,
  nextStepNote,
  continueLabel,
  onContinue,
  secondaryAction,
}: {
  title: string;
  message: string;
  summary?: { label: string; value: string; copyValue?: string }[];
  nextStepNote?: string;
  continueLabel: string;
  onContinue: () => void;
  secondaryAction?: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
        <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
      </div>

      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {title}
      </h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{message}</p>

      {summary && summary.length > 0 ? (
        <div className="mt-6 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left text-xs dark:border-slate-800 dark:bg-slate-950/60">
          {summary.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-3">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                {item.label}
              </span>
              <span className="flex items-center gap-2 font-mono font-semibold text-slate-900 dark:text-white">
                <span className="max-w-56 truncate">{item.value}</span>
                {item.copyValue ? (
                  <CopyButton value={item.copyValue} label={`Copy ${item.label}`} />
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {nextStepNote ? (
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          {nextStepNote}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onContinue}
          className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {continueLabel}
        </button>
        {secondaryAction}
      </div>
    </section>
  );
}

export function OnboardingWizard() {
  const router = useRouter();
  const toast = useToast();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [activeStep, setActiveStep] = useState<WizardStepId>("HOSTING_ADD_DOMAIN");
  const [successScreenStep, setSuccessScreenStep] = useState<WizardStepId | null>(null);
  const initializedStepRef = useRef(false);

  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [mailboxes, setMailboxes] = useState<MailboxRow[]>([]);
  const [groups, setGroups] = useState<DistributionGroupRow[]>([]);
  const [migrations, setMigrations] = useState<MigrationJobRow[]>([]);
  const [emailAccess, setEmailAccess] = useState<EmailAccessSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Add Domain
  const [domainInput, setDomainInput] = useState("");
  const [orgNameInput, setOrgNameInput] = useState("");
  const [txtValue, setTxtValue] = useState<string | null>(null);

  // Step 4: Setup Users
  const [userTab, setUserTab] = useState<"single" | "bulk">("single");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [userRole, setUserRole] = useState<"employee" | "org_admin">("employee");
  const [lastCreatedEmail, setLastCreatedEmail] = useState<string | null>(null);
  const [activationToken, setActivationToken] = useState<string | null>(null);
  const [csvText, setCsvText] = useState(
    "email,full_name,role\njohn@company.com,John Doe,employee",
  );
  const [csvResults, setCsvResults] = useState<
    { row_number: number; email: string; status: string; error: string | null }[]
  >([]);

  // Step 5: Setup Groups
  const [groupLocal, setGroupLocal] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [groupsSkippedInSession, setGroupsSkippedInSession] = useState(false);

  // Step 6: Email Migration
  const [migProvider, setMigProvider] = useState("imap");
  const [migHost, setMigHost] = useState("");
  const [migEmail, setMigEmail] = useState("");
  const [migSecret, setMigSecret] = useState("");
  const [migrationSkippedInSession, setMigrationSkippedInSession] = useState(false);

  // Step 7: Email Access
  const [appPassLabel, setAppPassLabel] = useState("Outlook");
  const [generatedAppPass, setGeneratedAppPass] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [session, ob, doms] = await Promise.all([
        authApi.me(),
        orgAdminApi.onboarding(),
        orgAdminApi.listDomains(),
      ]);

      const isCompleted =
        session.onboarding_completed ||
        ob.progress.current_state === "COMPLETED" ||
        Boolean(ob.progress.completed_at);

      if (isCompleted) {
        router.replace("/admin");
        return;
      }

      setMe(session);
      setOnboarding(ob);
      setDomains(doms);

      if (!initializedStepRef.current) {
        const primary = doms[0];
        const s = ob.progress.step_statuses;
        if (!primary) {
          setActiveStep("HOSTING_ADD_DOMAIN");
        } else if (!primary.ownership_verified_at) {
          setActiveStep("DOMAIN_VERIFICATION");
        } else if (!primary.mail_enabled) {
          setActiveStep("DNS_CONFIGURATION");
        } else if (ob.progress.completed_at) {
          setActiveStep("FINAL_COMPLETION");
        } else if (s.SETUP_USERS !== "COMPLETED") {
          setActiveStep("SETUP_USERS");
        } else if (s.SETUP_GROUPS === "NOT_STARTED") {
          setActiveStep("SETUP_GROUPS");
        } else if (s.EMAIL_MIGRATION === "NOT_STARTED") {
          setActiveStep("EMAIL_MIGRATION");
        } else {
          setActiveStep("EMAIL_ACCESS");
        }
        initializedStepRef.current = true;
      }
      setLoading(false);

      // Hydrate secondary step data without blocking initial wizard paint
      void Promise.all([
        apiRequest<OrgMember[]>("/organization-admin/members").then(setMembers),
        orgAdminApi.listMailboxes().then(setMailboxes),
        orgAdminApi.listGroups().then(setGroups),
        orgAdminApi.listMigrations().then(setMigrations),
        orgAdminApi.emailAccess().then(setEmailAccess),
      ]).catch(() => {
        // Non-fatal background hydration; individual steps can retry on demand
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        router.push("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load setup wizard.");
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function getStepStatus(step: WizardStepId): OnboardingStepStatus {
    const primary = domains[0];
    const s = onboarding?.progress.step_statuses;
    switch (step) {
      case "HOSTING_ADD_DOMAIN":
        return primary ? "COMPLETED" : "IN_PROGRESS";
      case "DOMAIN_VERIFICATION":
        if (!primary) return "BLOCKED";
        return primary.ownership_verified_at ? "COMPLETED" : "IN_PROGRESS";
      case "DNS_CONFIGURATION":
        if (!primary?.ownership_verified_at) return "BLOCKED";
        return primary.mail_enabled ? "COMPLETED" : "IN_PROGRESS";
      case "SETUP_USERS":
        if (!primary?.ownership_verified_at) return "BLOCKED";
        return s?.SETUP_USERS ?? "NOT_STARTED";
      case "SETUP_GROUPS":
        if (!primary?.ownership_verified_at) return "BLOCKED";
        return s?.SETUP_GROUPS ?? "NOT_STARTED";
      case "EMAIL_MIGRATION":
        if (!primary?.ownership_verified_at) return "BLOCKED";
        return s?.EMAIL_MIGRATION ?? "NOT_STARTED";
      case "EMAIL_ACCESS":
        if (!primary?.mail_enabled) return "BLOCKED";
        return s?.EMAIL_ACCESS ?? "NOT_STARTED";
      case "FINAL_COMPLETION":
        if (!primary?.mail_enabled) return "BLOCKED";
        return s?.YOU_ARE_ALL_SET ?? "NOT_STARTED";
    }
  }

  function renderStatusIcon(step: WizardStepId) {
    const status = getStepStatus(step);
    if (status === "COMPLETED") {
      return <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />;
    }
    if (status === "BLOCKED") {
      return <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />;
    }
    if (status === "FAILED") {
      return <AlertTriangle className="h-4 w-4 text-red-400" aria-hidden="true" />;
    }
    if (status === "SKIPPED") {
      return <Circle className="h-4 w-4 text-slate-400" aria-hidden="true" />;
    }
    if (activeStep === step) {
      return <Circle className="h-4 w-4 fill-blue-500 text-blue-400" aria-hidden="true" />;
    }
    return <Circle className="h-4 w-4 text-slate-400" aria-hidden="true" />;
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await orgAdminApi.addDomain(domainInput.trim(), true);
      setTxtValue(res.txt_verification_value);
      setDomainInput("");
      await loadAll();
      toast.success("Domain added successfully.", "Add the TXT record to verify ownership.");
      setSuccessScreenStep("HOSTING_ADD_DOMAIN");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add domain.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyDomain(domainId: string) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await orgAdminApi.verifyDomainTxt(domainId);
      await loadAll();
      if (res.domain.ownership_verified_at) {
        toast.success("Domain verified successfully.", "Now configure your MX, SPF, and DKIM records.");
        setSuccessScreenStep("DOMAIN_VERIFICATION");
      } else {
        toast.warning(
          "Domain verification is pending.",
          "TXT record not detected yet. DNS changes can take a few minutes to propagate — please try again.",
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Domain verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckDns(domainId: string) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await orgAdminApi.checkDomainDns(domainId);
      await loadAll();
      if (res.domain.mail_enabled) {
        toast.success("DNS records verified.", "Your domain is ready for business email.");
        setSuccessScreenStep("DNS_CONFIGURATION");
      } else {
        const missing: string[] = [];
        if (!res.domain.mx_ready) missing.push("MX");
        if (!res.domain.spf_ready) missing.push("SPF");
        if (!res.domain.dkim_ready) missing.push("DKIM");
        toast.warning(
          "DNS records still pending.",
          `Missing or unverified: ${missing.join(", ") || "DNS records"}. Please add them and check again.`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "DNS verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const domain =
      domains.find((d) => d.ownership_verified_at)?.domain_name ?? domains[0]?.domain_name;
    if (!domain) {
      toast.warning("Domain required.", "Please add and verify your domain first.");
      return;
    }
    setSubmitting(true);
    try {
      const fullName = `${firstName} ${lastName}`.trim();
      const email = `${username.trim().toLowerCase()}@${domain}`;
      const res = await orgAdminApi.createEmployee({
        email,
        full_name: fullName,
        role: userRole,
      });
      setLastCreatedEmail(email);
      setActivationToken(res.activation_token);
      setFirstName("");
      setLastName("");
      setUsername("");
      setDepartment("");
      setDesignation("");
      await loadAll();
      toast.success("Employee created successfully.", "The employee account is ready.");
      setSuccessScreenStep("SETUP_USERS");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create employee.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBulkCsv(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await orgAdminApi.bulkCsvEmployees(csvText);
      setCsvResults(res);
      await loadAll();
      toast.success("Bulk import completed.");
      setSuccessScreenStep("SETUP_USERS");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk import failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const verifiedDom =
      domains.find((d) => d.ownership_verified_at) ?? domains[0];
    if (!verifiedDom) {
      toast.warning("Domain required.", "Please verify a domain first.");
      return;
    }
    setSubmitting(true);
    try {
      await orgAdminApi.createGroup({
        domain_id: verifiedDom.id,
        local_part: groupLocal.trim().toLowerCase(),
        name: groupName.trim(),
        description: groupDesc.trim() || undefined,
      });
      setGroupLocal("");
      setGroupName("");
      setGroupDesc("");
      setGroupsSkippedInSession(false);
      await loadAll();
      toast.success("Distribution group created.");
      setSuccessScreenStep("SETUP_GROUPS");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create group.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSkipGroups() {
    setError(null);
    setSubmitting(true);
    try {
      await orgAdminApi.skipStep("SETUP_GROUPS");
      setGroupsSkippedInSession(true);
      await loadAll();
      toast.info("Group setup skipped.", "You can create groups later in Organization Admin.");
      setSuccessScreenStep("SETUP_GROUPS");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to skip group setup.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateMigration(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await orgAdminApi.createMigration({
        provider: migProvider,
        source_host: migHost,
        source_port: 993,
        source_email: migEmail,
        source_secret: migSecret,
      });
      setMigEmail("");
      setMigSecret("");
      setMigrationSkippedInSession(false);
      await loadAll();
      toast.info("Background processing started.", "Your email migration job has been queued.");
      setSuccessScreenStep("EMAIL_MIGRATION");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to queue migration.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSkipMigration() {
    setError(null);
    setSubmitting(true);
    try {
      await orgAdminApi.skipStep("EMAIL_MIGRATION");
      setMigrationSkippedInSession(true);
      await loadAll();
      toast.info("Email migration skipped.");
      setSuccessScreenStep("EMAIL_MIGRATION");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to skip migration.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteEmailAccess() {
    setError(null);
    setSubmitting(true);
    try {
      await orgAdminApi.completeOnboarding();
      await loadAll();
      toast.success("Organization setup completed.", "Your business email workspace is ready.");
      setSuccessScreenStep("EMAIL_ACCESS");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Complete mandatory domain and DNS checks before finishing setup.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function downloadCsvTemplate() {
    const blob = new Blob(
      ["email,full_name,role\njohn@company.com,John Doe,employee\n"],
      { type: "text/csv" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "simca-employees-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <LoadingState label="Loading organization setup..." />;
  if (!me) return null;

  const primaryDomain = domains[0];
  const previewDomain = primaryDomain?.domain_name ?? "company.com";
  const activeOrgName =
    me.organizations.find((o) => o.organization_id === me.active_organization_id)?.name ??
    "Your Organization";
  const currentStepMeta = WIZARD_STEPS.find((s) => s.id === activeStep) ?? WIZARD_STEPS[0];
  const currentIdx = WIZARD_STEPS.findIndex((s) => s.id === activeStep);
  const completedCount = WIZARD_STEPS.filter(
    (s) => getStepStatus(s.id) === "COMPLETED" || getStepStatus(s.id) === "SKIPPED",
  ).length;

  function goToStep(step: WizardStepId) {
    setSuccessScreenStep(null);
    setError(null);
    setActiveStep(step);
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 lg:flex-row">
      {/* Persistent Left Sidebar */}
      <aside className="w-full shrink-0 bg-[#272F41] text-slate-300 lg:min-h-screen lg:w-64">
        <div className="flex items-center gap-2.5 border-b border-white/10 px-5 py-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600/20 text-blue-400">
            <Server className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">SIMCA MAIL</p>
            <p className="truncate text-[11px] text-slate-400">{activeOrgName}</p>
          </div>
        </div>

        <nav aria-label="Setup steps" className="relative px-4 py-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-9 bottom-9 left-[29px] hidden w-px border-l border-dashed border-slate-500/60 lg:block"
          />
          <div className="space-y-1.5">
            {WIZARD_STEPS.map((s) => {
              const st = getStepStatus(s.id);
              const isCurrent = activeStep === s.id;
              const isLocked = st === "BLOCKED";
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={isLocked}
                  title={isLocked ? "Complete previous mandatory steps first" : s.label}
                  onClick={() => goToStep(s.id)}
                  className={`relative flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    isCurrent
                      ? "bg-white/10 font-semibold text-white"
                      : isLocked
                        ? "cursor-not-allowed text-slate-500 opacity-60"
                        : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full bg-[#272F41]">
                      {renderStatusIcon(s.id)}
                    </span>
                    <span>{s.label}</span>
                  </span>
                  {st === "SKIPPED" ? (
                    <span className="text-[10px] font-semibold uppercase text-slate-400">
                      Skipped
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-white/10 px-5 py-4">
          <Link
            href="/admin"
            prefetch
            className="text-xs font-medium text-slate-300 hover:text-white"
          >
            Save &amp; Continue Later
          </Link>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {currentStepMeta.header}
            </h2>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              Step {currentIdx + 1} of {WIZARD_STEPS.length} ({completedCount} done)
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/help?category=domain-setup"
              aria-label="Help"
              className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <HelpCircle className="h-5 w-5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={async () => {
                await authApi.logout(me.csrf_token);
                router.push("/login");
              }}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {me.user.full_name} · Sign out
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
          {error ? <ErrorBanner message={error} onRetry={loadAll} /> : null}

          {/* STEP 1 — ADD DOMAIN */}
          {activeStep === "HOSTING_ADD_DOMAIN" ? (
            successScreenStep === "HOSTING_ADD_DOMAIN" && primaryDomain ? (
              <StepSuccessCard
                title="Domain Added Successfully!"
                message={`Your domain ${primaryDomain.domain_name} has been added to SIMCA MAIL.`}
                summary={[
                  { label: "Domain Name", value: primaryDomain.domain_name },
                  {
                    label: "Domain Status",
                    value: primaryDomain.ownership_verified_at
                      ? "Verified"
                      : "Ownership Pending",
                  },
                ]}
                nextStepNote="Next step: Verify ownership of your domain by adding a TXT record in your DNS settings."
                continueLabel="CONTINUE TO DOMAIN VERIFICATION"
                onContinue={() => goToStep("DOMAIN_VERIFICATION")}
              />
            ) : (
              <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Connect your business domain
                </h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Add the domain your organization wants to use for professional business email.
                </p>

                <form onSubmit={handleAddDomain} className="mt-6 space-y-4 text-left">
                  <div>
                    <label
                      htmlFor="domain-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Domain Name
                    </label>
                    <input
                      id="domain-name"
                      required
                      placeholder="company.com"
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="org-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Organization Name
                    </label>
                    <input
                      id="org-name"
                      required
                      value={orgNameInput || activeOrgName}
                      onChange={(e) => setOrgNameInput(e.target.value)}
                      className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-11 w-full rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                  >
                    {submitting ? "Adding Domain..." : "Add Domain"}
                  </button>
                </form>
              </section>
            )
          ) : null}

          {/* STEP 2 — DOMAIN OWNERSHIP VERIFICATION */}
          {activeStep === "DOMAIN_VERIFICATION" && primaryDomain ? (
            successScreenStep === "DOMAIN_VERIFICATION" || primaryDomain.ownership_verified_at ? (
              <StepSuccessCard
                title="Domain Verified Successfully!"
                message={`Your organization has successfully verified ownership of ${primaryDomain.domain_name}.`}
                summary={[
                  { label: "Verified Domain", value: primaryDomain.domain_name },
                  { label: "TXT Host", value: primaryDomain.txt_host },
                ]}
                nextStepNote="Next step: Configure MX, SPF, and DKIM DNS records to enable email delivery."
                continueLabel="CONTINUE TO DNS CONFIGURATION"
                onContinue={() => goToStep("DNS_CONFIGURATION")}
              />
            ) : (
              <section className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    Verify your domain ownership
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Add the TXT record below to your DNS settings for{" "}
                    <strong>{primaryDomain.domain_name}</strong>.
                  </p>
                </div>

                <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-5 text-xs text-slate-700 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-slate-200">
                  <ol className="space-y-2">
                    <li>1. Sign in to the DNS provider for {primaryDomain.domain_name}.</li>
                    <li>2. Add a new <strong>TXT</strong> record using the value below:</li>
                  </ol>

                  <div className="mt-4 overflow-hidden rounded-md border border-blue-600/30 bg-white dark:bg-slate-900">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-blue-600 text-white">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Record Type</th>
                          <th className="px-4 py-2.5 font-semibold">TXT Name / Host</th>
                          <th className="px-4 py-2.5 font-semibold">TXT Value / Content</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="px-4 py-3 font-semibold">TXT</td>
                          <td className="px-4 py-3 font-mono">{primaryDomain.txt_host}</td>
                          <td className="px-4 py-3 font-mono">
                            <div className="flex items-center justify-between gap-2">
                              <span className="break-all">
                                {txtValue ??
                                  primaryDomain.txt_verification_value ??
                                  primaryDomain.txt_token_hint}
                              </span>
                              <CopyButton
                                value={
                                  txtValue ??
                                  primaryDomain.txt_verification_value ??
                                  primaryDomain.txt_token_hint
                                }
                                label="Copy TXT value"
                              />
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => goToStep("HOSTING_ADD_DOMAIN")}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleVerifyDomain(primaryDomain.id)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    {submitting ? "Checking DNS..." : "VERIFY DOMAIN"}
                  </button>
                </div>
              </section>
            )
          ) : null}

          {/* STEP 3 — DNS CONFIGURATION */}
          {activeStep === "DNS_CONFIGURATION" && primaryDomain ? (
            successScreenStep === "DNS_CONFIGURATION" || primaryDomain.mail_enabled ? (
              <StepSuccessCard
                title="DNS Configuration Completed Successfully!"
                message={`All mandatory email DNS records for ${primaryDomain.domain_name} are verified.`}
                summary={[
                  { label: "MX Records", value: primaryDomain.mx_ready ? "Verified" : "Pending" },
                  { label: "SPF Record", value: primaryDomain.spf_ready ? "Verified" : "Pending" },
                  { label: "DKIM Record", value: primaryDomain.dkim_ready ? "Verified" : "Pending" },
                ]}
                nextStepNote="Next step: Create employee email accounts for your organization."
                continueLabel="CONTINUE TO USER SETUP"
                onContinue={() => goToStep("SETUP_USERS")}
              />
            ) : (
              <section className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    Configure your email DNS records
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Add these MX, SPF, and DKIM records at your DNS provider for{" "}
                    <strong>{primaryDomain.domain_name}</strong>.
                  </p>
                </div>

                <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <div className="overflow-x-auto rounded-md border border-blue-600/30 bg-white dark:bg-slate-900">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-blue-600 text-white">
                        <tr>
                          <th className="w-20 px-4 py-2.5 font-semibold" />
                          <th className="px-4 py-2.5 font-semibold">Record Type</th>
                          <th className="px-4 py-2.5 font-semibold">Host</th>
                          <th className="px-4 py-2.5 font-semibold">Value</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Priority</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {[
                          { value: `mx.${primaryDomain.domain_name}`, priority: "10" },
                          { value: `mx2.${primaryDomain.domain_name}`, priority: "20" },
                          { value: `mx3.${primaryDomain.domain_name}`, priority: "50" },
                        ].map((mx, idx) => (
                          <tr key={mx.priority}>
                            {idx === 0 ? (
                              <td
                                rowSpan={3}
                                className="border-t border-blue-500 bg-blue-600 px-4 py-3 text-center font-semibold text-white"
                              >
                                MX
                              </td>
                            ) : null}
                            <td className="px-4 py-3">MX</td>
                            <td className="px-4 py-3 font-mono">@</td>
                            <td className="px-4 py-3 font-mono">
                              <div className="flex items-center justify-between gap-2">
                                <span className="break-all">{mx.value}</span>
                                <CopyButton value={mx.value} label="Copy MX value" />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">{mx.priority}</td>
                            <td className="px-4 py-3 text-center">
                              {primaryDomain.mx_ready ? (
                                <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-500" />
                              ) : (
                                <AlertTriangle className="mx-auto h-4 w-4 text-red-500" />
                              )}
                            </td>
                          </tr>
                        ))}

                        <tr>
                          <td className="border-t border-blue-500 bg-blue-600 px-4 py-3 text-center font-semibold text-white">
                            SPF
                          </td>
                          <td className="px-4 py-3">TXT</td>
                          <td className="px-4 py-3 font-mono">@</td>
                          <td className="px-4 py-3 font-mono">
                            <div className="flex items-center justify-between gap-2">
                              <span className="break-all">v=spf1 mx ~all</span>
                              <CopyButton value="v=spf1 mx ~all" label="Copy SPF value" />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">-</td>
                          <td className="px-4 py-3 text-center">
                            {primaryDomain.spf_ready ? (
                              <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-500" />
                            ) : (
                              <AlertTriangle className="mx-auto h-4 w-4 text-red-500" />
                            )}
                          </td>
                        </tr>

                        <tr>
                          <td className="border-t border-blue-500 bg-blue-600 px-4 py-3 text-center font-semibold text-white">
                            DKIM
                          </td>
                          <td className="px-4 py-3">TXT</td>
                          <td className="px-4 py-3 font-mono">
                            {`${primaryDomain.dkim_selector ?? "simca"}._domainkey`}
                          </td>
                          <td className="px-4 py-3 font-mono">
                            <div className="flex items-center justify-between gap-2">
                              <span className="break-all">
                                {primaryDomain.dkim_public_key_txt ??
                                  "Pending DKIM key generation"}
                              </span>
                              {primaryDomain.dkim_public_key_txt ? (
                                <CopyButton
                                  value={primaryDomain.dkim_public_key_txt}
                                  label="Copy DKIM value"
                                />
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">-</td>
                          <td className="px-4 py-3 text-center">
                            {primaryDomain.dkim_ready ? (
                              <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-500" />
                            ) : (
                              <AlertTriangle className="mx-auto h-4 w-4 text-red-500" />
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => goToStep("DOMAIN_VERIFICATION")}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleCheckDns(primaryDomain.id)}
                    className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                  >
                    {submitting ? "Checking DNS Records..." : "CHECK DNS RECORDS"}
                  </button>
                </div>
              </section>
            )
          ) : null}

          {/* STEP 4 — SETUP USERS */}
          {activeStep === "SETUP_USERS" ? (
            successScreenStep === "SETUP_USERS" ? (
              <StepSuccessCard
                title="Employee Accounts Created Successfully!"
                message="Employee account(s) have been created and activation details are ready."
                summary={[
                  ...(lastCreatedEmail
                    ? [
                        {
                          label: "Email Address",
                          value: lastCreatedEmail,
                          copyValue: lastCreatedEmail,
                        },
                      ]
                    : []),
                  ...(activationToken
                    ? [
                        {
                          label: "Activation Link",
                          value: `/activate?token=${activationToken}`,
                          copyValue: `${typeof window !== "undefined" ? window.location.origin : ""}/activate?token=${activationToken}`,
                        },
                      ]
                    : []),
                  { label: "Total Organization Members", value: String(members.length) },
                  { label: "Active Mailboxes", value: String(mailboxes.length) },
                ]}
                nextStepNote="Next step: Create internal distribution groups like sales@ or support@ (optional)."
                continueLabel="CONTINUE TO GROUP SETUP"
                onContinue={() => goToStep("SETUP_GROUPS")}
                secondaryAction={
                  <button
                    type="button"
                    onClick={() => setSuccessScreenStep(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Add More Employees
                  </button>
                }
              />
            ) : (
              <section className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                      Create your organization email accounts
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      Create individual employees or bulk import via CSV.
                    </p>
                  </div>
                  <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setUserTab("single")}
                      className={`rounded-md px-3 py-1 font-medium ${
                        userTab === "single" ? "bg-blue-600 text-white" : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Add Employee
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserTab("bulk")}
                      className={`rounded-md px-3 py-1 font-medium ${
                        userTab === "bulk" ? "bg-blue-600 text-white" : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Bulk Import Employees
                    </button>
                  </div>
                </div>

                {userTab === "single" ? (
                  <form onSubmit={handleCreateEmployee} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        required
                        placeholder="First name"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                      <input
                        required
                        placeholder="Last name"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div className="flex h-10 items-center overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950">
                      <input
                        required
                        placeholder="Business email username (e.g. john)"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="h-full flex-1 bg-transparent px-3 text-sm focus:outline-none"
                      />
                      <span className="border-l border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        @{previewDomain}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        placeholder="Department"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                      <input
                        placeholder="Designation"
                        value={designation}
                        onChange={(e) => setDesignation(e.target.value)}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                      <div className="sm:col-span-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Role">
                        {(
                          [
                            {
                              id: "employee",
                              title: "Standard Employee",
                              desc: "Mailbox, calendar, contacts, tasks, notes, and bookmarks access.",
                            },
                            {
                              id: "org_admin",
                              title: "Organization Admin",
                              desc: "Manages users, groups, domains, mailboxes, and organization settings.",
                            },
                          ] as const
                        ).map((opt) => {
                          const selected = userRole === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => setUserRole(opt.id)}
                              className={`rounded-lg border p-3 text-left text-xs transition-all ${
                                selected
                                  ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-500 dark:bg-blue-950/30"
                                  : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950"
                              }`}
                            >
                              <p className="font-semibold text-slate-900 dark:text-white">{opt.title}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={() => goToStep("DNS_CONFIGURATION")}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Previous
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                      >
                        <Users className="h-4 w-4" aria-hidden="true" />
                        {submitting ? "Creating Employee..." : "Create Employee Account"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleBulkCsv} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold">CSV Bulk Import</p>
                      <button
                        type="button"
                        onClick={downloadCsvTemplate}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50 dark:border-slate-700"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download Template
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={csvText}
                      onChange={(e) => setCsvText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    {csvResults.length > 0 ? (
                      <ul className="space-y-1 text-xs">
                        {csvResults.map((r) => (
                          <li key={r.row_number}>
                            Row {r.row_number} ({r.email}): {r.status}{" "}
                            {r.error ? `— ${r.error}` : ""}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => goToStep("DNS_CONFIGURATION")}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Previous
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                      >
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        {submitting ? "Importing..." : "Upload CSV & Import"}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )
          ) : null}

          {/* STEP 5 — SETUP GROUPS */}
          {activeStep === "SETUP_GROUPS" ? (
            successScreenStep === "SETUP_GROUPS" ? (
              <StepSuccessCard
                title={
                  groupsSkippedInSession
                    ? "Group Setup Skipped"
                    : "Email Groups Created Successfully!"
                }
                message={
                  groupsSkippedInSession
                    ? "You can create distribution groups anytime from the Organization Admin panel."
                    : "Your organization email groups have been created."
                }
                summary={groups.map((g) => ({
                  label: g.name,
                  value: g.group_address,
                }))}
                nextStepNote="Next step: Migrate existing emails from Google Workspace, Microsoft 365, or IMAP (optional)."
                continueLabel="CONTINUE TO EMAIL MIGRATION"
                onContinue={() => goToStep("EMAIL_MIGRATION")}
              />
            ) : (
              <section className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    Create your organization email groups
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Distribution groups forward to team members (separate from personal/shared
                    mailboxes and aliases).
                  </p>
                </div>

                <form onSubmit={handleCreateGroup} className="space-y-4">
                  <input
                    required
                    placeholder="Group name (e.g. Sales Team)"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex h-10 items-center overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950">
                    <input
                      required
                      placeholder="Group username (sales, support, hr)"
                      value={groupLocal}
                      onChange={(e) => setGroupLocal(e.target.value)}
                      className="h-full flex-1 bg-transparent px-3 text-sm focus:outline-none"
                    />
                    <span className="border-l border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      @{previewDomain}
                    </span>
                  </div>
                  <input
                    placeholder="Description (optional)"
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => goToStep("SETUP_USERS")}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Previous
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSkipGroups}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        SKIP THIS STEP
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                      >
                        {submitting ? "Creating..." : "Create Group"}
                      </button>
                    </div>
                  </div>
                </form>
              </section>
            )
          ) : null}

          {/* STEP 6 — EMAIL MIGRATION */}
          {activeStep === "EMAIL_MIGRATION" ? (
            successScreenStep === "EMAIL_MIGRATION" ? (
              <StepSuccessCard
                title={
                  migrationSkippedInSession
                    ? "Email Migration Skipped"
                    : "Email Migration Queued Successfully!"
                }
                message={
                  migrationSkippedInSession
                    ? "You can start an email migration anytime later."
                    : "Your migration job has been queued through the SIMCA MAIL backend."
                }
                summary={migrations.map((m) => ({
                  label: m.provider,
                  value: `${m.source_email} (${m.status})`,
                }))}
                nextStepNote="Next step: Review IMAP/SMTP settings and webmail access."
                continueLabel="CONTINUE TO EMAIL ACCESS"
                onContinue={() => goToStep("EMAIL_ACCESS")}
              />
            ) : (
              <section className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    Migrate your existing business emails
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Connect Google Workspace, Microsoft 365, or any IMAP server without modifying
                    your MX records.
                  </p>
                </div>

                <form onSubmit={handleCreateMigration} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      value={migProvider}
                      onChange={(e) => setMigProvider(e.target.value)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="imap">Generic IMAP</option>
                      <option value="google_workspace">Google Workspace</option>
                      <option value="microsoft_365">Microsoft 365</option>
                    </select>
                    <input
                      required
                      placeholder="IMAP Host (e.g. imap.gmail.com)"
                      value={migHost}
                      onChange={(e) => setMigHost(e.target.value)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      required
                      type="email"
                      placeholder="Source email"
                      value={migEmail}
                      onChange={(e) => setMigEmail(e.target.value)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      required
                      type="password"
                      placeholder="App password / token"
                      value={migSecret}
                      onChange={(e) => setMigSecret(e.target.value)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => goToStep("SETUP_GROUPS")}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Previous
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSkipMigration}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        SKIP THIS STEP
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                      >
                        {submitting ? "Queueing..." : "Queue Migration Job"}
                      </button>
                    </div>
                  </div>
                </form>
              </section>
            )
          ) : null}

          {/* STEP 7 — EMAIL ACCESS */}
          {activeStep === "EMAIL_ACCESS" ? (
            successScreenStep === "EMAIL_ACCESS" ? (
              <StepSuccessCard
                title="Email Access Configured Successfully!"
                message="Your organization's webmail and IMAP/SMTP settings are ready."
                continueLabel="CONTINUE TO COMPLETION"
                onContinue={() => goToStep("FINAL_COMPLETION")}
              />
            ) : (
              <section className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    Your business email is ready to access
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Use SIMCA MAIL Webmail or configure Outlook, Apple Mail, or Thunderbird.
                  </p>
                </div>

                {emailAccess ? (
                  <div className="grid gap-3 rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800 sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-slate-500">Incoming IMAP ({emailAccess.imap.security})</p>
                        <p className="font-mono font-semibold">
                          {emailAccess.imap.host}:{emailAccess.imap.port}
                        </p>
                      </div>
                      <CopyButton
                        value={`${emailAccess.imap.host}:${emailAccess.imap.port}`}
                        label="Copy IMAP"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-slate-500">Outgoing SMTP ({emailAccess.smtp.security})</p>
                        <p className="font-mono font-semibold">
                          {emailAccess.smtp.host}:{emailAccess.smtp.port}
                        </p>
                      </div>
                      <CopyButton
                        value={`${emailAccess.smtp.host}:${emailAccess.smtp.port}`}
                        label="Copy SMTP"
                      />
                    </div>
                  </div>
                ) : null}

                {mailboxes.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={appPassLabel}
                        onChange={(e) => setAppPassLabel(e.target.value)}
                        placeholder="Client name"
                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await orgAdminApi.createAppPassword(
                            mailboxes[0].id,
                            appPassLabel,
                          );
                          setGeneratedAppPass(res.app_password);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Generate App Password ({mailboxes[0].email_address})
                      </button>
                    </div>
                    {generatedAppPass ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 font-mono text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        <span>App Password (shown once): {generatedAppPass}</span>
                        <CopyButton value={generatedAppPass} label="Copy App Password" />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => goToStep("EMAIL_MIGRATION")}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCompleteEmailAccess}
                    className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-55"
                  >
                    {submitting ? "Validating..." : "COMPLETE SETUP"}
                  </button>
                </div>
              </section>
            )
          ) : null}

          {/* STEP 8 — FINAL SUCCESS SCREEN */}
          {activeStep === "FINAL_COMPLETION" ? (
            <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
                <MailCheck className="h-9 w-9" aria-hidden="true" />
              </div>

              <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Congratulations! Your SIMCA MAIL organization is ready.
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Your business email setup has been successfully completed. Your organization can
                now use SIMCA MAIL.
              </p>

              <div className="mt-6 grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left text-xs dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Organization:</span>{" "}
                  <strong>{activeOrgName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Verified Domain:</span>{" "}
                  <strong>{primaryDomain?.domain_name ?? "None"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">DNS Readiness:</span>{" "}
                  <strong>{primaryDomain?.mail_enabled ? "Verified" : "Pending"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Employee Accounts:</span>{" "}
                  <strong>{members.length}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Active Mailboxes:</span>{" "}
                  <strong>{mailboxes.length}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Distribution Groups:</span>{" "}
                  <strong>
                    {groups.length > 0
                      ? `${groups.length} created`
                      : getStepStatus("SETUP_GROUPS") === "SKIPPED"
                        ? "Skipped"
                        : "0"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Email Migration:</span>{" "}
                  <strong>
                    {migrations.length > 0
                      ? `${migrations.length} job(s)`
                      : getStepStatus("EMAIL_MIGRATION") === "SKIPPED"
                        ? "Skipped"
                        : "Not started"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Email Access:</span>{" "}
                  <strong>Ready (/mail)</strong>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/mail"
                  prefetch
                  className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                >
                  OPEN SIMCA MAIL
                </Link>
                <Link
                  href="/admin"
                  prefetch
                  className="rounded-lg border border-slate-300 px-6 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  GO TO ADMIN DASHBOARD
                </Link>
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}
