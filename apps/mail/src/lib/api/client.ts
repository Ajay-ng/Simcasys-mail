export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8081/api/v1";
export const API_BASE = API_BASE_URL;

export const FRONTEND_APP_URL =
  process.env.NEXT_PUBLIC_FRONTEND_APP_URL ?? "http://localhost:3000";

let refreshInFlight: Promise<boolean> | null = null;

async function attemptSessionRefresh(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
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
  options: RequestInit & {
    timeoutMs?: number;
    skipRefresh?: boolean;
    csrfToken?: string;
  } = {},
): Promise<T> {
  const { timeoutMs = 15000, skipRefresh = false, csrfToken, headers, signal, ...rest } = options;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new DOMException("Aborted", "AbortError");
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has("Content-Type") && rest.body) {
    reqHeaders.set("Content-Type", "application/json");
  }
  if (csrfToken) {
    reqHeaders.set("x-csrf-token", csrfToken);
  }

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: reqHeaders,
      credentials: "include",
      signal: controller.signal,
    });

    if (res.status === 401 && !skipRefresh && !path.startsWith("/auth/login")) {
      const refreshed = await attemptSessionRefresh();
      if (refreshed) {
        return apiRequest<T>(path, { ...options, skipRefresh: true });
      }
      throw new ApiClientError(401, "UNAUTHORIZED", "Session expired. Please sign in again.");
    }

    if (!res.ok) {
      let code = "REQUEST_FAILED";
      let message = `Request failed (${res.status})`;
      let requestId: string | undefined;
      try {
        const body = (await res.json()) as {
          error?: { code?: string; message?: string; request_id?: string };
        };
        if (body.error) {
          code = body.error.code ?? code;
          message = body.error.message ?? message;
          requestId = body.error.request_id;
        }
      } catch {
        // non-JSON error body
      }
      throw new ApiClientError(res.status, code, message, requestId);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      if (timedOut) {
        throw new ApiClientError(
          408,
          "REQUEST_TIMEOUT",
          "The request took too long. Please check your connection and try again.",
        );
      }
      throw err;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export interface UserOrgSummary {
  organization_id: string;
  name: string;
  organization_name?: string;
  role_type: string;
  membership_status: string;
}

export interface UserMailboxSummary {
  id: string;
  email_address: string;
  display_name: string;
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
  authorized_panels: {
    mail_workspace: boolean;
    org_admin: boolean;
  };
  onboarding_completed: boolean;
  default_route: string;
  requires_org_selection: boolean;
  mailboxes: UserMailboxSummary[];
  csrf_token: string;
}

export interface MailFolderItem {
  id: string;
  organization_id: string;
  mailbox_id: string;
  name: string;
  slug: string;
  folder_type: string;
  unread_count: number;
}

export interface EmailMessageSummary {
  id: string;
  organization_id: string;
  mailbox_id: string;
  folder_id: string;
  message_id_header: string;
  in_reply_to: string | null;
  thread_id: string;
  direction: string;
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
  is_pinned: boolean;
  delivery_status: string;
  smtp_code: number | null;
  smtp_response: string;
  sent_at: string | null;
  received_at: string | null;
  created_at: string;
}

export type EmailMessageRow = EmailMessageSummary;

export interface EmailAttachmentRow {
  id: string;
  organization_id: string;
  mailbox_id: string;
  message_id: string | null;
  filename: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface MailTagItem {
  id: string;
  organization_id: string;
  mailbox_id: string;
  name: string;
  color: string;
}

export interface EmailMessageDetail {
  message: EmailMessageSummary;
  attachments: EmailAttachmentRow[];
}

export interface PaginatedMessages {
  items: EmailMessageSummary[];
  total: number;
  page: number;
  limit: number;
}

export const authApi = {
  me: (signal?: AbortSignal) => apiRequest<MeResponse>("/auth/me", { signal }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<{
      user: { id: string; email: string; full_name: string };
      default_route: string;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: (csrfToken: string) =>
    apiRequest<void>("/auth/logout", {
      method: "POST",
      csrfToken,
    }),
  switchOrganization: (organizationId: string, csrfToken: string) =>
    apiRequest<void>("/auth/switch-organization", {
      method: "POST",
      csrfToken,
      body: JSON.stringify({ organization_id: organizationId }),
    }),
};

export const mailApi = {
  listFolders: (mailboxId: string, signal?: AbortSignal) =>
    apiRequest<MailFolderItem[]>(
      `/mail/folders?mailbox_id=${encodeURIComponent(mailboxId)}`,
      { signal },
    ),
  createFolder: (payload: { mailbox_id: string; name: string }) =>
    apiRequest<MailFolderItem>("/mail/folders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listTags: (mailboxId: string, signal?: AbortSignal) =>
    apiRequest<MailTagItem[]>(
      `/mail/tags?mailbox_id=${encodeURIComponent(mailboxId)}`,
      { signal },
    ),
  createTag: (payload: { mailbox_id: string; name: string; color?: string }) =>
    apiRequest<MailTagItem>("/mail/tags", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listMessages: (
    mailboxId: string,
    folder: string,
    search = "",
    page = 1,
    limit = 25,
    filter = "",
    signal?: AbortSignal,
  ) =>
    apiRequest<PaginatedMessages>(
      `/mail/messages?mailbox_id=${encodeURIComponent(mailboxId)}&folder=${encodeURIComponent(folder)}&search=${encodeURIComponent(search)}&filter=${encodeURIComponent(filter)}&page=${page}&limit=${limit}`,
      { signal },
    ),
  getMessage: (mailboxId: string, messageId: string, signal?: AbortSignal) =>
    apiRequest<EmailMessageDetail>(
      `/mail/messages/${messageId}?mailbox_id=${encodeURIComponent(mailboxId)}`,
      { signal },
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
    in_reply_to?: string;
  }) =>
    apiRequest<EmailMessageSummary>("/mail/drafts", {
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
    idempotency_key?: string;
  }) =>
    apiRequest<EmailMessageSummary>("/mail/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getSubmissionStatus: (mailboxId: string, idempotencyKey: string) =>
    apiRequest<EmailMessageSummary>(
      `/mail/submissions/${encodeURIComponent(idempotencyKey)}?mailbox_id=${encodeURIComponent(mailboxId)}`,
    ),
  updateMessage: (
    messageId: string,
    payload: {
      mailbox_id: string;
      is_read?: boolean;
      is_starred?: boolean;
      is_important?: boolean;
      is_pinned?: boolean;
      move_to_folder?: string;
    },
  ) =>
    apiRequest<EmailMessageSummary>(`/mail/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  bulkUpdateMessages: (payload: {
    mailbox_id: string;
    message_ids: string[];
    is_read?: boolean;
    is_starred?: boolean;
    is_important?: boolean;
    is_pinned?: boolean;
    move_to_folder?: string;
  }) =>
    apiRequest<{ updated: number }>("/mail/messages/bulk", {
      method: "POST",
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
    `${API_BASE_URL}/mail/attachments/${attachmentId}?mailbox_id=${encodeURIComponent(mailboxId)}`,
};
