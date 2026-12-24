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

export interface MeResponse {
  user: {
    id: string;
    email: string;
    full_name: string;
    is_super_admin: boolean;
  };
  active_organization_id: string | null;
  organizations: UserOrgSummary[];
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

export async function apiRequest<T>(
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

  if (res.status === 401 && allowRefresh && !path.startsWith("/auth/login") && !path.startsWith("/auth/refresh")) {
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

export const authApi = {
  me: () => apiRequest<MeResponse>("/auth/me"),
  login: (email: string, password: string) =>
    apiRequest<MeResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  registerOrganization: (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
    organization_slug: string;
  }) =>
    apiRequest<{ organization: { id: string; name: string; slug: string }; csrf_token: string }>(
      "/auth/register-organization",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  switchOrganization: (organization_id: string, csrfToken: string) =>
    apiRequest<{ active_organization_id: string; role: string }>(
      "/auth/switch-organization",
      {
        method: "POST",
        body: JSON.stringify({ organization_id }),
      },
      csrfToken,
    ),
  logout: (csrfToken: string) =>
    apiRequest<void>("/auth/logout", { method: "POST" }, csrfToken),
};

export const orgAdminApi = {
  subscription: () => apiRequest<OrgSubscriptionSummary>("/organization-admin/subscription"),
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
