import { apiRequest, API_BASE } from "@/lib/api/client";
import type {
  ActiveSessionItem,
  UserEmailSettings,
  UserPreferences,
  UserProfileOverview,
  UserSecurityOverview,
  UserSignatureItem,
} from "../types/profile.types";

export const profileApi = {
  getOverview: () => apiRequest<UserProfileOverview>("/me"),

  updateProfile: (payload: {
    full_name: string;
    display_name?: string;
    phone_number?: string;
    location?: string;
  }) =>
    apiRequest<UserProfileOverview>("/me/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  uploadPhoto: async (file: File): Promise<UserProfileOverview> => {
    const res = await fetch(`${API_BASE}/me/profile/photo`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
      body: await file.arrayBuffer(),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(err?.error?.message ?? "Failed to upload profile photo.");
    }
    return (await res.json()) as UserProfileOverview;
  },

  deletePhoto: () =>
    apiRequest<void>("/me/profile/photo", {
      method: "DELETE",
    }),

  getPreferences: () => apiRequest<UserPreferences>("/me/preferences"),

  updatePreferences: (payload: Partial<UserPreferences>) =>
    apiRequest<UserPreferences>("/me/preferences", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getEmailSettings: () => apiRequest<UserEmailSettings>("/me/email-settings"),

  updateEmailSettings: (payload: {
    default_reply_mode?: "reply" | "reply_all";
    include_signature_new?: boolean;
    include_signature_reply?: boolean;
    reply_to_address?: string;
  }) =>
    apiRequest<UserEmailSettings>("/me/email-settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  createSignature: (payload: {
    name: string;
    content_html: string;
    is_default?: boolean;
  }) =>
    apiRequest<UserSignatureItem>("/me/email-settings/signatures", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteSignature: (signatureId: string) =>
    apiRequest<void>(`/me/email-settings/signatures/${signatureId}`, {
      method: "DELETE",
    }),

  changePassword: (payload: {
    current_password: string;
    new_password: string;
  }) =>
    apiRequest<{ updated: boolean }>("/me/password/change", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getSecurity: () => apiRequest<UserSecurityOverview>("/me/security"),

  toggleMfa: (enabled: boolean) =>
    apiRequest<{ mfa_enabled: boolean }>("/me/mfa/toggle", {
      method: "POST",
      body: JSON.stringify({ enabled }),
    }),

  listSessions: () => apiRequest<ActiveSessionItem[]>("/me/sessions"),

  revokeSession: (sessionId: string) =>
    apiRequest<void>(`/me/sessions/${sessionId}`, {
      method: "DELETE",
    }),

  revokeOtherSessions: () =>
    apiRequest<{ revoked: number }>("/me/sessions/revoke-others", {
      method: "POST",
    }),
};
