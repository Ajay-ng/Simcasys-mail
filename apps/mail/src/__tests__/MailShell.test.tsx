import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MailWorkspace } from "@/panels/user/MailWorkspace";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { ToastProvider } from "@/providers/ToastProvider";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...mod,
    authApi: {
      ...mod.authApi,
      me: vi.fn().mockResolvedValue({
        user: {
          id: "u1",
          email: "darshan@simcasys.com",
          full_name: "Darshan",
          is_super_admin: false,
        },
        active_organization_id: "org1",
        organizations: [
          {
            organization_id: "org1",
            name: "Simcasys",
            organization_name: "Simcasys",
            role_type: "employee",
            membership_status: "active",
          },
        ],
        authorized_panels: { mail_workspace: true, org_admin: false },
        onboarding_completed: true,
        default_route: "/mail",
        requires_org_selection: false,
        mailboxes: [
          {
            id: "mbx1",
            email_address: "darshan@simcasys.com",
            display_name: "Darshan",
            mailbox_type: "personal",
            status: "active",
          },
        ],
        csrf_token: "csrf-123",
      }),
    },
    mailApi: {
      ...mod.mailApi,
      listFolders: vi.fn().mockResolvedValue([
        {
          id: "f1",
          organization_id: "org1",
          mailbox_id: "mbx1",
          name: "Inbox",
          slug: "inbox",
          folder_type: "system",
          unread_count: 1,
        },
      ]),
      listTags: vi.fn().mockResolvedValue([]),
      listMessages: vi.fn().mockResolvedValue({
        items: [
          {
            id: "m1",
            organization_id: "org1",
            mailbox_id: "mbx1",
            folder_id: "f1",
            message_id_header: "<m1@simcasys.com>",
            in_reply_to: null,
            thread_id: "t1",
            direction: "inbound",
            sender_address: "yuvaraja@simcasys.com",
            sender_name: "Yuvaraja",
            to_recipients: ["darshan@simcasys.com"],
            cc_recipients: [],
            bcc_recipients: [],
            subject: "Pinned Welcome Email",
            body_html: "",
            body_text: "Testing pinned section",
            is_read: false,
            is_starred: false,
            is_important: false,
            is_pinned: true,
            delivery_status: "delivered",
            smtp_code: null,
            smtp_response: "",
            sent_at: null,
            received_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
          },
          {
            id: "m2",
            organization_id: "org1",
            mailbox_id: "mbx1",
            folder_id: "f1",
            message_id_header: "<m2@simcasys.com>",
            in_reply_to: null,
            thread_id: "t2",
            direction: "inbound",
            sender_address: "azure@microsoft.com",
            sender_name: "Azure",
            to_recipients: ["darshan@simcasys.com"],
            cc_recipients: [],
            bcc_recipients: [],
            subject: "Today Regular Email",
            body_html: "",
            body_text: "Testing date group",
            is_read: true,
            is_starred: false,
            is_important: false,
            is_pinned: false,
            delivery_status: "delivered",
            smtp_code: null,
            smtp_response: "",
            sent_at: null,
            received_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
          },
        ],
        total: 2,
        page: 1,
        limit: 25,
      }),
    },
  };
});

describe("Reference MailWorkspace in apps/mail", () => {
  it("renders three-panel layout, pinned emails, date grouping, and right rail", async () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <MailWorkspace />
        </ToastProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Pinned emails")).toBeInTheDocument();
    });
    expect(screen.getByText("Pinned Welcome Email")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("Today Regular Email")).toBeInTheDocument();
    expect(screen.getByText("1 Unread emails")).toBeInTheDocument();
    expect(screen.getByText("New Mail")).toBeInTheDocument();
  });
});
