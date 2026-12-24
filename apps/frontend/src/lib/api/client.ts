export interface ApiErrorBody {
  code: string;
  message: string;
  request_id?: string;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export interface UserOrgSummary {
  organization_id: string;
  name: string;
  slug: string;
  role_type: "owner" | "org_admin" | "employee" | "custom";
  membership_status: string;
  organization_status: string;
}

export interface UserMailboxSummary {
  id: string;
  email_address: string;
  display_name: string | null;
  mailbox_type: string;
  status: string;
}

export interface MeResponse {
  user: {
    id: string;
    email: string;
    full_name: string;
    is_super_admin: boolean;
  };
  active_organization_id: string | null;
  organizations: UserOrgSummary[];
  authorized_panels?: {
    mail_workspace: boolean;
    org_admin: boolean;
  };
  onboarding_completed?: boolean;
  default_route?: string;
  requires_org_selection?: boolean;
  mailboxes?: UserMailboxSummary[];
  csrf_token: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  monthly_price_cents: number;
  yearly_price_cents: number;
  per_user_pricing: boolean;
  max_mailboxes: number;
  pooled_storage_bytes: number;
  per_mailbox_storage_bytes: number | null;
  max_aliases_per_mailbox: number;
  max_distribution_groups: number;
  max_employees: number;
  migration_enabled: boolean;
  support_tier: string;
  features: string[];
  is_active: boolean;
  is_public: boolean;
  trial_days: number;
  version: number;
  updated_at: string;
}

export interface DomainRow {
  id: string;
  organization_id: string;
  domain_name: string;
  is_primary: boolean;
  txt_host: string;
  txt_token_hint: string;
  txt_verification_value?: string | null;
  dkim_selector?: string | null;
  dkim_public_key_txt?: string | null;
  ownership_verified_at: string | null;
  verification_attempts: number;
  token_expires_at: string;
  mx_ready: boolean;
  spf_ready: boolean;
  dkim_ready: boolean;
  dmarc_ready: boolean;
  mail_enabled: boolean;
  dns_status_details: Record<string, { status?: string; detail?: string; records?: string[] }>;
  last_dns_check_at: string | null;
  status: string;
  created_at: string;
}

export interface ProvisioningEligibility {
  provisioning_enabled: boolean;
  blocking_reasons: string[];
  verified_domains_count: number;
  mail_ready_domains_count: number;
}

export type OnboardingStepKey =
  | "HOSTING"
  | "SETUP_USERS"
  | "SETUP_GROUPS"
  | "DNS_MAPPING"
  | "EMAIL_MIGRATION"
  | "EMAIL_ACCESS"
  | "YOU_ARE_ALL_SET";

export type OnboardingStepStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "SKIPPED"
  | "BLOCKED"
  | "FAILED";

export interface OnboardingState {
  progress: {
    organization_id: string;
    current_state: string;
    hosting_configured: boolean;
    users_step_completed: boolean;
    groups_step_completed: boolean;
    migration_skipped: boolean;
    step_statuses: Record<OnboardingStepKey, OnboardingStepStatus>;
    completed_at: string | null;
  };
  eligibility: ProvisioningEligibility;
}

export interface MigrationJobRow {
  id: string;
  provider: string;
  source_host: string;
  source_port: number;
  source_email: string;
  status: string;
  total_items: number;
  migrated_items: number;
  failed_items: number;
  last_error: string | null;
  created_at: string;
}

export interface EmailAccessSettings {
  ready: boolean;
  webmail_url: string;
  imap: { host: string; port: number; security: string; auth: string };
  smtp: { host: string; port: number; security: string; auth: string };
}

export interface MailboxRow {
  id: string;
  domain_id: string;
  membership_id: string | null;
  mailbox_type: "personal" | "shared";
  local_part: string;
  email_address: string;
  display_name: string;
  storage_used_bytes: number;
  storage_limit_bytes: number | null;
  status: string;
  created_at: string;
}

export interface AliasRow {
  id: string;
  target_mailbox_id: string;
  alias_address: string;
  status: string;
}

export interface DistributionGroupRow {
  id: string;
  group_address: string;
  name: string;
  description: string;
  delivery_policy: string;
  status: string;
}

export interface OrgSubscriptionSummary {
  organization_id: string;
  plan_id: string;
  plan_code: string;
  plan_name: string;
  billing_cycle: string;
  status: string;
  agreed_monthly_cents: number;
  agreed_yearly_cents: number;
  effective_pooled_storage_bytes: number;
  effective_per_mailbox_storage_bytes: number | null;
  pooled_storage_used_bytes: number;
  max_mailboxes: number;
  max_aliases_per_mailbox: number;
  max_distribution_groups: number;
  max_employees: number;
  migration_enabled: boolean;
  support_tier: string;
  plan_version: number;
  current_period_end: string;
}

export type PlatformPermission =
  | "platform_dashboard_view"
  | "organizations_manage"
  | "domains_monitor"
  | "mailboxes_monitor"
  | "plans_manage"
  | "storage_configure"
  | "subscriptions_manage"
  | "migrations_monitor"
  | "mail_delivery_monitor"
  | "infrastructure_monitor"
  | "abuse_manage"
  | "audit_logs_view"
  | "platform_roles_manage";

export interface PlatformContext {
  user_id: string;
  email: string;
  full_name: string;
  role_name: string;
  permissions: PlatformPermission[];
}

export interface PlatformRole {
  id: string;
  name: string;
  description: string;
  permissions: PlatformPermission[];
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface PlatformAdminAssignment {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  platform_role_id: string;
  role_name: string;
  permissions: PlatformPermission[];
  status: string;
  created_at: string;
}

export interface PlatformMonitoringOverview {
  total_organizations: number;
  active_organizations: number;
  suspended_organizations: number;
  total_users: number;
  active_plans: number;
  total_pooled_storage_quota_bytes: number;
  total_pooled_storage_used_bytes: number;
  total_audit_events: number;
}

export interface AdminOrganizationRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  pooled_storage_quota_bytes: number;
  pooled_storage_used_bytes: number;
  require_mfa: boolean;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  organization_id: string | null;
  actor_user_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8081/api/v1";

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 GB";
  const tb = 1024 ** 4;
  const gb = 1024 ** 3;
  const mb = 1024 ** 2;
  if (bytes >= tb) return `${(bytes / tb).toFixed(bytes % tb === 0 ? 0 : 1)} TB`;
  if (bytes >= gb) return `${(bytes / gb).toFixed(bytes % gb === 0 ? 0 : 1)} GB`;
  return `${Math.round(bytes / mb)} MB`;
}

export function formatCurrencyCents(cents: number): string {
  if (cents <= 0) return "Configurable";
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

let refreshInFlight: Promise<boolean> | null = null;

async function attemptTokenRefresh(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

const inflightGetRequests = new Map<string, Promise<unknown>>();

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  csrfToken?: string,
  timeoutMs = 35000,
  allowRefresh = true,
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  if (method === "GET" && !init.signal && allowRefresh) {
    const existing = inflightGetRequests.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
    const promise = executeApiRequest<T>(path, init, csrfToken, timeoutMs, allowRefresh).finally(
      () => {
        inflightGetRequests.delete(path);
      },
    );
    inflightGetRequests.set(path, promise);
    return promise;
  }
  return executeApiRequest<T>(path, init, csrfToken, timeoutMs, allowRefresh);
}

async function executeApiRequest<T>(
  path: string,
  init: RequestInit = {},
  csrfToken?: string,
  timeoutMs = 35000,
  allowRefresh = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (csrfToken) {
    headers.set("X-CSRF-Token", csrfToken);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: "include",
      signal: init.signal ?? controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiClientError(
        408,
        "REQUEST_TIMEOUT",
        "The request took too long. Please check your connection and try again.",
      );
    }
    throw new ApiClientError(
      503,
      "NETWORK_ERROR",
      "Unable to connect to the server. Please check that the service is running and try again.",
    );
  } finally {
    clearTimeout(timer);
  }

  if (
    res.status === 401 &&
    allowRefresh &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/auth/register-organization")
  ) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      return apiRequest<T>(path, init, csrfToken, timeoutMs, false);
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error as ApiErrorBody | undefined;
    throw new ApiClientError(
      res.status,
      err?.code ?? "HTTP_ERROR",
      err?.message ?? `Request failed with status ${res.status}`,
      err?.request_id,
    );
  }

  return data as T;
}

export const publicApi = {
  listPlans: () => apiRequest<SubscriptionPlan[]>("/public/plans"),
  planEventsUrl: `${API_BASE}/public/plans/events`,
};

let meCache: { data: MeResponse; expiresAt: number } | null = null;
let meInFlight: Promise<MeResponse> | null = null;

export function clearSessionCache() {
  meCache = null;
  meInFlight = null;
}

export const authApi = {
  me: async (forceRefresh = false): Promise<MeResponse> => {
    if (!forceRefresh && meCache && Date.now() < meCache.expiresAt) {
      return meCache.data;
    }
    if (!forceRefresh && meInFlight) {
      return meInFlight;
    }
    meInFlight = apiRequest<MeResponse>("/auth/me")
      .then((res) => {
        meCache = { data: res, expiresAt: Date.now() + 10_000 };
        return res;
      })
      .finally(() => {
        meInFlight = null;
      });
    return meInFlight;
  },
  login: async (email: string, password: string) => {
    clearSessionCache();
    const res = await apiRequest<MeResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    meCache = { data: res, expiresAt: Date.now() + 10_000 };
    return res;
  },
  registerOrganization: async (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
    organization_slug: string;
    phone_number?: string;
  }) => {
    clearSessionCache();
    return apiRequest<{ organization: { id: string; name: string; slug: string }; csrf_token: string }>(
      "/auth/register-organization",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },
  switchOrganization: async (organization_id: string, csrfToken: string) => {
    clearSessionCache();
    return apiRequest<{ active_organization_id: string; role: string }>(
      "/auth/switch-organization",
      {
        method: "POST",
        body: JSON.stringify({ organization_id }),
      },
      csrfToken,
    );
  },
  logout: async (csrfToken: string) => {
    clearSessionCache();
    return apiRequest<void>("/auth/logout", { method: "POST" }, csrfToken);
  },
  activateEmployee: (token: string, password: string) =>
    apiRequest<{ activated: boolean }>("/auth/activate", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    }),
  requestPasswordReset: (email: string) =>
    apiRequest<{ sent: boolean }>("/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmPasswordReset: (token: string, new_password: string) =>
    apiRequest<{ reset: boolean }>("/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),
};

export const orgAdminApi = {
  subscription: () => apiRequest<OrgSubscriptionSummary>("/organization-admin/subscription"),
  onboarding: () => apiRequest<OnboardingState>("/organization-admin/onboarding"),
  listDomains: () => apiRequest<DomainRow[]>("/organization-admin/domains"),
  addDomain: (domain_name: string, is_primary = true) =>
    apiRequest<{ domain: DomainRow; txt_verification_value: string }>(
      "/organization-admin/domains",
      {
        method: "POST",
        body: JSON.stringify({ domain_name, is_primary }),
      },
    ),
  verifyDomainTxt: (domainId: string, token?: string) =>
    apiRequest<{ domain: DomainRow; lookup: Record<string, unknown> }>(
      `/organization-admin/domains/${domainId}/verify-txt`,
      {
        method: "POST",
        body: JSON.stringify({ token }),
      },
    ),
  checkDomainDns: (domainId: string) =>
    apiRequest<{ domain: DomainRow; eligibility: ProvisioningEligibility }>(
      `/organization-admin/domains/${domainId}/check-dns`,
      { method: "POST" },
    ),
  createEmployee: (payload: {
    email: string;
    full_name: string;
    role?: "org_admin" | "employee";
    role_id?: string;
    initial_password?: string;
  }) =>
    apiRequest<{
      membership_id: string;
      user_id: string;
      email: string;
      full_name: string;
      activation_token: string | null;
    }>("/organization-admin/employees", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  bulkCsvEmployees: (csv: string) =>
    apiRequest<
      {
        row_number: number;
        email: string;
        status: string;
        error: string | null;
        activation_token: string | null;
      }[]
    >("/organization-admin/employees/bulk-csv", {
      method: "POST",
      body: JSON.stringify({ csv }),
    }),
  listMailboxes: () => apiRequest<MailboxRow[]>("/organization-admin/mailboxes"),
  provisionMailbox: (payload: {
    domain_id: string;
    membership_id?: string;
    mailbox_type: "personal" | "shared";
    local_part: string;
    display_name?: string;
  }) =>
    apiRequest<MailboxRow>("/organization-admin/mailboxes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createAppPassword: (mailboxId: string, label: string) =>
    apiRequest<{ credential: { id: string; label: string }; app_password: string }>(
      `/organization-admin/mailboxes/${mailboxId}/app-passwords`,
      {
        method: "POST",
        body: JSON.stringify({ label }),
      },
    ),
  listAliases: () => apiRequest<AliasRow[]>("/organization-admin/aliases"),
  createAlias: (payload: { domain_id: string; target_mailbox_id: string; local_part: string }) =>
    apiRequest<AliasRow>("/organization-admin/aliases", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listGroups: () => apiRequest<DistributionGroupRow[]>("/organization-admin/groups"),
  createGroup: (payload: {
    domain_id: string;
    local_part: string;
    name: string;
    description?: string;
  }) =>
    apiRequest<DistributionGroupRow>("/organization-admin/groups", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listMembersPaged: (params: {
    page: number;
    per_page: number;
    search?: string;
    filter?: string;
    sort_by?: string;
    sort_dir?: "asc" | "desc";
  }) => {
    const qs = new URLSearchParams({
      page: String(params.page),
      per_page: String(params.per_page),
    });
    if (params.search) qs.set("search", params.search);
    if (params.filter) qs.set("filter", params.filter);
    if (params.sort_by) qs.set("sort_by", params.sort_by);
    if (params.sort_dir) qs.set("sort_dir", params.sort_dir);
    return apiRequest<PagedMembersResponse>(`/organization-admin/members/paged?${qs.toString()}`);
  },
  bulkAssignRole: (roleId: string, membershipIds: string[]) =>
    apiRequest<{ updated: number }>("/organization-admin/members/bulk-role", {
      method: "POST",
      body: JSON.stringify({ role_id: roleId, membership_ids: membershipIds }),
    }),
  updateGroup: (
    groupId: string,
    payload: { name: string; description?: string; delivery_policy?: string; status?: string },
  ) =>
    apiRequest<void>(`/organization-admin/groups/${groupId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listGroupMembers: (groupId: string) =>
    apiRequest<GroupMemberRow[]>(`/organization-admin/groups/${groupId}/members`),
  addGroupMember: (groupId: string, membershipId: string) =>
    apiRequest<void>(`/organization-admin/groups/${groupId}/members`, {
      method: "POST",
      body: JSON.stringify({ membership_id: membershipId }),
    }),
  removeGroupMember: (groupId: string, membershipId: string) =>
    apiRequest<void>(`/organization-admin/groups/${groupId}/members/${membershipId}`, {
      method: "DELETE",
    }),
  deleteGroup: (groupId: string) =>
    apiRequest<void>(`/organization-admin/groups/${groupId}`, { method: "DELETE" }),
  skipStep: (step: "SETUP_GROUPS" | "EMAIL_MIGRATION") =>
    apiRequest<OnboardingState>("/organization-admin/onboarding/skip", {
      method: "POST",
      body: JSON.stringify({ step }),
    }),
  completeOnboarding: () =>
    apiRequest<OnboardingState>("/organization-admin/onboarding/complete", {
      method: "POST",
    }),
  emailAccess: () => apiRequest<EmailAccessSettings>("/organization-admin/email-access"),
  listMigrations: () => apiRequest<MigrationJobRow[]>("/organization-admin/migrations"),
  createMigration: (payload: {
    provider: string;
    source_host: string;
    source_port?: number;
    source_email: string;
    source_secret: string;
  }) =>
    apiRequest<MigrationJobRow>("/organization-admin/migrations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  mailOperations: (limit = 50) =>
    apiRequest<OrgMailOperations>(`/organization-admin/mail-operations?limit=${limit}`),
  updateMember: (
    membershipId: string,
    payload: {
      role_type?: string;
      status?: string;
      full_name?: string;
      department?: string;
      designation?: string;
      employee_id?: string;
      location?: string;
      contact_number?: string;
    },
  ) =>
    apiRequest<{ updated: boolean }>(`/organization-admin/members/${membershipId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  resetMemberPassword: (
    membershipId: string,
    newPassword: string,
    forcePasswordChange = true,
  ) =>
    apiRequest<{ updated: boolean }>(
      `/organization-admin/members/${membershipId}/reset-password`,
      {
        method: "POST",
        body: JSON.stringify({
          new_password: newPassword,
          force_password_change: forcePasswordChange,
        }),
      },
    ),
  setMemberTfa: (membershipId: string, enabled: boolean) =>
    apiRequest<{ updated: boolean; mfa_enabled: boolean }>(
      `/organization-admin/members/${membershipId}/tfa`,
      {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      },
    ),
  listMailboxSignatures: (mailboxId: string) =>
    apiRequest<EmailSignatureRow[]>(`/organization-admin/mailboxes/${mailboxId}/signatures`),
  createMailboxSignature: (
    mailboxId: string,
    payload: { name: string; content_html: string; is_default?: boolean },
  ) =>
    apiRequest<EmailSignatureRow>(`/organization-admin/mailboxes/${mailboxId}/signatures`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listInvitations: () => apiRequest<InvitationRow[]>("/organization-admin/invitations"),
  createInvitation: (payload: { email: string; role_type?: "employee" | "org_admin" }) =>
    apiRequest<InvitationRow>("/organization-admin/invitations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resendInvitation: (id: string) =>
    apiRequest<InvitationRow>(`/organization-admin/invitations/${id}/resend`, { method: "POST" }),
  revokeInvitation: (id: string) =>
    apiRequest<void>(`/organization-admin/invitations/${id}/revoke`, { method: "POST" }),
  securityOverview: () =>
    apiRequest<SecurityOverview>("/organization-admin/security/overview"),
  listSecurityRoles: () =>
    apiRequest<{ roles: OrgRbacRoleRow[]; assignments: OrgRoleAssignmentRow[] }>(
      "/organization-admin/security/roles",
    ),
  createSecurityRole: (payload: { name: string; description: string; permissions: string[] }) =>
    apiRequest<OrgRbacRoleRow>("/organization-admin/security/roles", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateSecurityRole: (
    roleId: string,
    payload: { name: string; description: string; permissions: string[] },
  ) =>
    apiRequest<OrgRbacRoleRow>(`/organization-admin/security/roles/${roleId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  assignSecurityRole: (roleId: string, membershipId: string) =>
    apiRequest<OrgRoleAssignmentRow>("/organization-admin/security/roles/assign", {
      method: "POST",
      body: JSON.stringify({ role_id: roleId, membership_id: membershipId }),
    }),
  removeSecurityRoleAssignment: (assignmentId: string) =>
    apiRequest<void>(`/organization-admin/security/roles/assignments/${assignmentId}`, {
      method: "DELETE",
    }),
  getSecurityPolicies: () =>
    apiRequest<OrgSecurityPolicyRow>("/organization-admin/security/policies"),
  updateSecurityPolicies: (payload: Omit<OrgSecurityPolicyRow, "organization_id" | "updated_at">) =>
    apiRequest<OrgSecurityPolicyRow>("/organization-admin/security/policies", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listQuarantine: () =>
    apiRequest<QuarantinedMessageRow[]>("/organization-admin/security/quarantine"),
  releaseQuarantine: (id: string) =>
    apiRequest<void>(`/organization-admin/security/quarantine/${id}/release`, {
      method: "POST",
    }),
  deleteQuarantine: (id: string) =>
    apiRequest<void>(`/organization-admin/security/quarantine/${id}`, {
      method: "DELETE",
    }),
  listDsr: () => apiRequest<DataSubjectRequestRow[]>("/organization-admin/security/dsr"),
  createDsr: (payload: { request_type: string; requester_email: string; notes?: string }) =>
    apiRequest<DataSubjectRequestRow>("/organization-admin/security/dsr", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export interface EmailSignatureRow {
  id: string;
  mailbox_id: string;
  name: string;
  content_html: string;
  is_default: boolean;
}

export interface InvitationRow {
  id: string;
  email: string;
  role_type: string;
  status: string;
  expires_at: string;
  created_at: string;
}

export interface SecurityOverview {
  total_members: number;
  active_admins: number;
  mfa_enabled_count: number;
  suspended_accounts_count: number;
  quarantined_count: number;
  open_dsr_count: number;
}

export interface OrgRbacRoleRow {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  is_builtin: boolean;
  assigned_count: number;
}

export interface OrgRoleAssignmentRow {
  id: string;
  role_id: string;
  membership_id: string;
  user_id: string;
  full_name: string;
  email: string;
  created_at: string;
}

export interface OrgSecurityPolicyRow {
  organization_id: string;
  spam_action: "quarantine" | "tag_subject" | "reject";
  allowed_senders: string[];
  blocked_senders: string[];
  phishing_protection: boolean;
  malware_scan: boolean;
  attachment_scan: boolean;
  updated_at: string;
}

export interface QuarantinedMessageRow {
  id: string;
  sender_address: string;
  recipient_address: string;
  subject: string;
  reason: string;
  status: string;
  created_at: string;
}

export interface DataSubjectRequestRow {
  id: string;
  request_type: string;
  requester_email: string;
  status: string;
  notes: string;
  created_at: string;
}

export interface GroupMemberRow {
  membership_id: string;
  full_name: string;
  email: string;
  role_type: string;
}

export interface PagedMembersResponse {
  items: {
    membership_id: string;
    user_id: string;
    email: string;
    full_name: string;
    role_type: string;
    status: string;
    joined_at: string | null;
    last_login_at: string | null;
    mfa_enabled: boolean;
    department: string;
    designation: string;
    employee_id: string;
    location: string;
    contact_number: string;
    force_password_change: boolean;
  }[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface MailFolderRow {
  id: string;
  organization_id: string;
  mailbox_id: string;
  name: string;
  slug: string;
  folder_type: string;
}

export interface EmailAttachmentRow {
  id: string;
  organization_id: string;
  mailbox_id: string;
  message_id: string | null;
  filename: string;
  content_type: string;
  size_bytes: number;
  sha256_hex: string;
  created_at: string;
}

export interface EmailMessageRow {
  id: string;
  organization_id: string;
  mailbox_id: string;
  folder_id: string;
  message_id_header: string;
  in_reply_to: string | null;
  thread_id: string;
  direction: "inbound" | "outbound";
  sender_address: string;
  sender_name: string;
  to_recipients: string[];
  cc_recipients: string[];
  bcc_recipients: string[];
  subject: string;
  body_html: string;
  body_text: string;
  is_read: boolean;
  is_starred: boolean;
  is_important: boolean;
  delivery_status: "draft" | "queued" | "sending" | "sent" | "delivered" | "failed" | "bounced";
  smtp_code: number | null;
  smtp_response: string;
  retry_count: number;
  sent_at: string | null;
  received_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmailMessageDetail {
  message: EmailMessageRow;
  attachments: EmailAttachmentRow[];
}

export interface PaginatedMessages {
  items: EmailMessageRow[];
  total: number;
  page: number;
  limit: number;
}

export interface OrgMailOperations {
  health: {
    queued_count: number;
    sending_count: number;
    sent_count: number;
    delivered_count: number;
    failed_count: number;
    bounced_count: number;
    inbound_count: number;
  };
  logs: {
    id: string;
    mailbox_id: string;
    message_id: string | null;
    direction: string;
    status: string;
    smtp_code: number | null;
    detail: string;
    created_at: string;
  }[];
}

export const mailApi = {
  listFolders: (mailboxId: string) =>
    apiRequest<MailFolderRow[]>(`/mail/folders?mailbox_id=${encodeURIComponent(mailboxId)}`),
  listMessages: (
    mailboxId: string,
    folder = "inbox",
    search = "",
    page = 1,
    limit = 25,
  ) =>
    apiRequest<PaginatedMessages>(
      `/mail/messages?mailbox_id=${encodeURIComponent(mailboxId)}&folder=${encodeURIComponent(folder)}&search=${encodeURIComponent(search)}&page=${page}&limit=${limit}`,
    ),
  getMessage: (mailboxId: string, messageId: string) =>
    apiRequest<EmailMessageDetail>(
      `/mail/messages/${messageId}?mailbox_id=${encodeURIComponent(mailboxId)}`,
    ),
  saveDraft: (payload: {
    mailbox_id: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    body_html?: string;
    body_text?: string;
    attachment_ids?: string[];
  }) =>
    apiRequest<EmailMessageRow>("/mail/drafts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  sendMessage: (payload: {
    mailbox_id: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    body_html?: string;
    body_text?: string;
    attachment_ids?: string[];
    in_reply_to?: string;
  }) =>
    apiRequest<EmailMessageRow>("/mail/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateMessage: (
    messageId: string,
    payload: {
      mailbox_id: string;
      is_read?: boolean;
      is_starred?: boolean;
      is_important?: boolean;
      move_to_folder?: string;
    },
  ) =>
    apiRequest<EmailMessageRow>(`/mail/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  uploadAttachment: (payload: {
    mailbox_id: string;
    filename: string;
    content_type: string;
    data_base64: string;
  }) =>
    apiRequest<EmailAttachmentRow>("/mail/attachments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  attachmentDownloadUrl: (mailboxId: string, attachmentId: string) =>
    `${API_BASE}/mail/attachments/${attachmentId}?mailbox_id=${encodeURIComponent(mailboxId)}`,
};

export const superAdminApi = {
  me: () => apiRequest<PlatformContext>("/admin/me"),
  overview: () => apiRequest<PlatformMonitoringOverview>("/admin/overview"),
  listOrganizations: () => apiRequest<AdminOrganizationRow[]>("/admin/organizations"),
  updateOrganizationStatus: (orgId: string, status: string) =>
    apiRequest<{ updated: boolean; status: string }>(`/admin/organizations/${orgId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  listPlans: () => apiRequest<SubscriptionPlan[]>("/admin/plans"),
  createPlan: (payload: Omit<SubscriptionPlan, "id" | "version" | "updated_at">) =>
    apiRequest<SubscriptionPlan>("/admin/plans", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updatePlan: (planId: string, payload: Partial<SubscriptionPlan>) =>
    apiRequest<SubscriptionPlan>(`/admin/plans/${planId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listRoles: () => apiRequest<PlatformRole[]>("/admin/roles"),
  createRole: (payload: { name: string; description: string; permissions: PlatformPermission[] }) =>
    apiRequest<PlatformRole>("/admin/roles", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteRole: (roleId: string) =>
    apiRequest<void>(`/admin/roles/${roleId}`, { method: "DELETE" }),
  listRoleAssignments: () => apiRequest<PlatformAdminAssignment[]>("/admin/role-assignments"),
  assignRole: (email: string, platform_role_id: string) =>
    apiRequest<PlatformAdminAssignment>("/admin/role-assignments", {
      method: "POST",
      body: JSON.stringify({ email, platform_role_id }),
    }),
  revokeRoleAssignment: (assignmentId: string) =>
    apiRequest<void>(`/admin/role-assignments/${assignmentId}`, { method: "DELETE" }),
  listAuditLogs: () => apiRequest<AuditLogEntry[]>("/admin/audit-logs"),
};
