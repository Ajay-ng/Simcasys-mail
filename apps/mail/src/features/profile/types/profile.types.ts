export type ProfileSectionId =
  | "overview"
  | "personal"
  | "account"
  | "preferences"
  | "email"
  | "security"
  | "sessions";

export interface UserProfileOverview {
  email: string;
  full_name: string;
  display_name: string;
  phone_number: string;
  has_photo: boolean;
  photo_url: string | null;
  account_status: string;
  mfa_enabled: boolean;
  created_at: string;
  last_login_at: string | null;
  organization_name: string | null;
  organization_domain: string | null;
  assigned_role: string | null;
  rbac_roles: string[];
  department: string;
  designation: string;
  employee_id: string;
  location: string;
  mailbox_address: string | null;
  mailbox_status: string | null;
  mailbox_used_bytes: number;
  mailbox_limit_bytes: number | null;
}

export interface UserPreferences {
  user_id: string;
  theme_mode: "light" | "dark" | "system";
  timezone: string;
  date_format: string;
  time_format: "12h" | "24h";
  first_day_of_week: "sunday" | "monday";
  email_notifications: boolean;
  in_app_notifications: boolean;
  security_alerts: boolean;
  default_reply_mode: "reply" | "reply_all";
  include_signature_new: boolean;
  include_signature_reply: boolean;
  reply_to_address: string;
  updated_at: string;
}

export interface UserSignatureItem {
  id: string;
  mailbox_id: string;
  name: string;
  content_html: string;
  is_default: boolean;
}

export interface UserEmailSettings {
  mailbox_id: string | null;
  primary_address: string | null;
  display_name: string;
  aliases: string[];
  signatures: UserSignatureItem[];
  default_reply_mode: "reply" | "reply_all";
  include_signature_new: boolean;
  include_signature_reply: boolean;
  reply_to_address: string;
}

export interface SecurityActivityItem {
  id: string;
  action: string;
  ip_address: string | null;
  created_at: string;
}

export interface UserSecurityOverview {
  mfa_enabled: boolean;
  recent_activity: SecurityActivityItem[];
}

export interface ActiveSessionItem {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  mfa_verified: boolean;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}
