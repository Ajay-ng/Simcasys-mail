import type {
  AliasRow,
  DistributionGroupRow,
  DomainRow,
  MailboxRow,
  MeResponse,
  MigrationJobRow,
  OnboardingState,
  OrgMailOperations,
  OrgSubscriptionSummary,
} from "@/lib/api/client";

export interface OrgMember {
  membership_id: string;
  user_id: string;
  email: string;
  full_name: string;
  role_type: string;
  status: string;
  last_login_at?: string | null;
  mfa_enabled?: boolean;
  department?: string;
  designation?: string;
  employee_id?: string;
  location?: string;
  contact_number?: string;
}

export interface AuditLogRow {
  id: string;
  action: string;
  target_type: string;
  created_at: string;
}

export type AdminSection =
  | "dashboard"
  | "organization"
  | "domains"
  | "users"
  | "groups"
  | "migration"
  | "mail-settings"
  | "security"
  | "ediscovery"
  | "subscription"
  | "other-apps"
  | "reports";

export interface AdminConsoleProps {
  me: MeResponse;
  members: OrgMember[];
  subscription: OrgSubscriptionSummary | null;
  onboarding: OnboardingState | null;
  domains: DomainRow[];
  mailboxes: MailboxRow[];
  aliases: AliasRow[];
  groups: DistributionGroupRow[];
  migrations: MigrationJobRow[];
  mailOps: OrgMailOperations | null;
  auditLogs: AuditLogRow[];
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onSwitchOrg: (orgId: string) => Promise<void>;
  onLogout: () => Promise<void>;
}
