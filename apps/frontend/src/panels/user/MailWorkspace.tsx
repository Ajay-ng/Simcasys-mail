"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  AlignLeft,
  Archive,
  Bold,
  Bookmark,
  Building2,
  Calendar,
  CheckSquare,
  ChevronDown,
  Clock,
  Contact,
  FileEdit,
  FileText,
  Flag,
  Inbox,
  Italic,
  Link2,
  List,
  ListOrdered,
  LogOut,
  Mail,
  Newspaper,
  Paperclip,
  Plus,
  Redo2,
  Search,
  Send,
  Settings,
  Star,
  Strikethrough,
  Tag,
  Trash2,
  Underline,
  Undo2,
  Users,
  X,
} from "lucide-react";
import {
  ApiClientError,
  authApi,
  mailApi,
  type EmailAttachmentRow,
  type EmailMessageDetail,
  type EmailMessageRow,
  type MeResponse,
} from "@/lib/api/client";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/providers/ToastProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ProfileMenu } from "@/features/profile/components/ProfileMenu";
import { buildSandboxedEmailDocument } from "@/lib/sanitize-email-html";

type MailFolder =
  | "Inbox"
  | "Drafts"
  | "Templates"
  | "Snoozed"
  | "Sent"
  | "Spam"
  | "Trash"
  | "Archive"
  | "Outbox"
  | "Newsletter"
  | "Notification";

type MailViewFilter = "Unread" | "All messages" | "Flagged";

type ProductivityTab =
  | "Mail"
  | "Calendar"
  | "ToDo"
  | "Notes"
  | "Contacts"
  | "Bookmarks"
  | "Collaboration"
  | "Settings";

const APP_RAIL: {
  id: ProductivityTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "Mail", label: "Mail", icon: Mail },
  { id: "Calendar", label: "Calendar", icon: Calendar },
  { id: "ToDo", label: "ToDo", icon: CheckSquare },
  { id: "Notes", label: "Notes", icon: FileText },
  { id: "Contacts", label: "Contacts", icon: Contact },
  { id: "Bookmarks", label: "Bookmarks", icon: Bookmark },
  { id: "Collaboration", label: "Team", icon: Users },
];

const MAIL_FOLDERS: {
  id: MailFolder;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "Inbox", label: "Inbox", icon: Inbox },
  { id: "Drafts", label: "Drafts", icon: FileEdit },
  { id: "Templates", label: "Templates", icon: FileText },
  { id: "Snoozed", label: "Snoozed", icon: Clock },
  { id: "Sent", label: "Sent", icon: Send },
  { id: "Spam", label: "Spam", icon: AlertOctagon },
  { id: "Trash", label: "Trash", icon: Trash2 },
  { id: "Archive", label: "Archive", icon: Archive },
  { id: "Outbox", label: "Outbox", icon: Mail },
  { id: "Newsletter", label: "Newsletter", icon: Newspaper },
  { id: "Notification", label: "Notification", icon: Star },
];

export function MailWorkspace() {
  const router = useRouter();
  const toast = useToast();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ProductivityTab>("Mail");
  const [activeFolder, setActiveFolder] = useState<MailFolder>("Inbox");
  const [activeView, setActiveView] = useState<MailViewFilter | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Compose state matching reference screenshot
  const [composeOpen, setComposeOpen] = useState(true);
  const [toInput, setToInput] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [bccInput, setBccInput] = useState("");
  const [showBcc, setShowBcc] = useState(false);
  const [subjectInput, setSubjectInput] = useState("");
  const [fontFamily, setFontFamily] = useState("Verdana");
  const [fontSize, setFontSize] = useState("3");
  const [attachments, setAttachments] = useState<EmailAttachmentRow[]>([]);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<EmailMessageRow[]>([]);
  const [messagesTotal, setMessagesTotal] = useState(0);
  const [messagePage, setMessagePage] = useState(1);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<EmailMessageDetail | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadSession = useCallback(async () => {
    setError(null);
    try {
      const data = await authApi.me();
      setMe(data);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        router.push("/login");
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your workspace. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  async function handleSwitchOrg(orgId: string) {
    if (!me) return;
    try {
      await authApi.switchOrganization(orgId, me.csrf_token);
      toast.info("Organization switched.", "Reloading your workspace.");
      await loadSession();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to switch organization");
    }
  }

  async function handleLogout() {
    if (!me) return;
    await authApi.logout(me.csrf_token);
    router.push("/login");
  }

  function applyFormat(command: string, value?: string) {
    editorRef.current?.focus();
    try {
      document.execCommand(command, false, value);
    } catch {
      // execCommand fallback
    }
  }

  async function handleSaveDraft() {
    if (!primaryMailbox) {
      toast.warning("Mailbox required.", "Provision a mailbox in Organization Admin before saving drafts.");
      return;
    }
    try {
      const to = toInput.split(",").map((s) => s.trim()).filter(Boolean);
      const cc = ccInput.split(",").map((s) => s.trim()).filter(Boolean);
      const bcc = bccInput.split(",").map((s) => s.trim()).filter(Boolean);
      await mailApi.saveDraft({
        mailbox_id: primaryMailbox.id,
        to,
        cc,
        bcc,
        subject: subjectInput,
        body_html: editorRef.current?.innerHTML ?? "",
        body_text: editorRef.current?.innerText ?? "",
        attachment_ids: attachments.map((a) => a.id),
      });
      toast.success("Draft saved.", "Your draft is stored in Drafts.");
      void loadFolderMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save draft.");
    }
  }

  function handleDiscard() {
    setToInput("");
    setCcInput("");
    setBccInput("");
    setSubjectInput("");
    setAttachments([]);
    if (editorRef.current) editorRef.current.innerHTML = "";
    setComposeOpen(false);
    toast.info("Draft discarded.");
  }

  async function handleSend() {
    if (!primaryMailbox) {
      toast.warning("Mailbox required.", "Provision a mailbox in Organization Admin before sending emails.");
      return;
    }
    const to = toInput.split(",").map((s) => s.trim()).filter(Boolean);
    const cc = ccInput.split(",").map((s) => s.trim()).filter(Boolean);
    const bcc = bccInput.split(",").map((s) => s.trim()).filter(Boolean);
    if (to.length === 0 && cc.length === 0 && bcc.length === 0) {
      toast.warning("Required information is missing.", "Please enter at least one recipient in the To field.");
      return;
    }

    setSending(true);
    try {
      const res = await mailApi.sendMessage({
        mailbox_id: primaryMailbox.id,
        to,
        cc,
        bcc,
        subject: subjectInput,
        body_html: editorRef.current?.innerHTML ?? "",
        body_text: editorRef.current?.innerText ?? "",
        attachment_ids: attachments.map((a) => a.id),
      });
      if (res.delivery_status === "sent" || res.delivery_status === "delivered") {
        toast.success("Email sent successfully.", `Delivered to ${to.join(", ")}.`);
        setToInput("");
        setCcInput("");
        setBccInput("");
        setSubjectInput("");
        setAttachments([]);
        if (editorRef.current) editorRef.current.innerHTML = "";
        setComposeOpen(false);
        void loadFolderMessages();
      } else {
        toast.error(
          res.delivery_status === "bounced" ? "Email bounced." : "Email sending failed.",
          res.smtp_response || "Check your SMTP/Postfix configuration.",
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Email sending failed.");
    } finally {
      setSending(false);
    }
  }

  const primaryMailbox = me?.mailboxes?.[0] ?? null;
  const senderAddress = primaryMailbox?.email_address ?? me?.user.email ?? "";

  const loadFolderMessages = useCallback(async () => {
    if (!primaryMailbox) return;
    setLoadingMessages(true);
    try {
      const slug = activeFolder.toLowerCase();
      const res = await mailApi.listMessages(primaryMailbox.id, slug, searchQuery, messagePage, 25);
      setMessages(res.items);
      setMessagesTotal(res.total);
    } catch {
      // Non-fatal background sync failure
    } finally {
      setLoadingMessages(false);
    }
  }, [activeFolder, messagePage, primaryMailbox, searchQuery]);

  useEffect(() => {
    if (!primaryMailbox || activeTab !== "Mail") return;
    void loadFolderMessages();
    const timer = setInterval(() => {
      void loadFolderMessages();
    }, 15000);
    return () => clearInterval(timer);
  }, [activeTab, loadFolderMessages, primaryMailbox]);

  async function handleFileUpload(files: FileList | null) {
    if (!files || files.length === 0 || !primaryMailbox) return;
    for (const file of Array.from(files)) {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const data_base64 = btoa(binary);
        const att = await mailApi.uploadAttachment({
          mailbox_id: primaryMailbox.id,
          filename: file.name,
          content_type: file.type || "application/octet-stream",
          data_base64,
        });
        setAttachments((prev) => [...prev, att]);
        toast.success("Attachment uploaded.", file.name);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : `Failed to upload ${file.name}`);
      }
    }
  }

  async function openMessage(msg: EmailMessageRow) {
    if (!primaryMailbox) return;
    try {
      const detail = await mailApi.getMessage(primaryMailbox.id, msg.id);
      setSelectedDetail(detail);
      if (!msg.is_read) {
        await mailApi.updateMessage(msg.id, { mailbox_id: primaryMailbox.id, is_read: true });
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_read: true } : m)));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load message.");
    }
  }

  if (loading && !me) return <LoadingState label="Loading SIMCA MAIL..." />;
  if (!me) return null;

  const activeOrg = me.organizations.find(
    (o) => o.organization_id === me.active_organization_id,
  );
  const canManageOrg =
    Boolean(me.authorized_panels?.org_admin) ||
    activeOrg?.role_type === "owner" ||
    activeOrg?.role_type === "org_admin";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Link
            href="/mail"
            className="flex items-center gap-2 px-1.5 font-semibold text-slate-900 dark:text-white"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Mail className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold">Mail</span>
          </Link>

          {/* Browser-style workspace tabs matching reference */}
          <div className="ml-4 hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => {
                setActiveTab("Mail");
                setComposeOpen(false);
              }}
              className={`flex items-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-1.5 text-xs font-medium ${
                !composeOpen && activeTab === "Mail"
                  ? "border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  : "border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Mail className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              <span>Mail</span>
            </button>

            {composeOpen ? (
              <div className="flex items-center gap-2 rounded-t-lg border border-b-0 border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <FileEdit className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span className="max-w-32 truncate">
                  {subjectInput.trim() || "No Subject"}
                </span>
                <button
                  type="button"
                  aria-label="Close compose tab"
                  onClick={() => setComposeOpen(false)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* Search + Switchers + Account */}
        <div className="flex items-center gap-2.5">
          <div className="relative hidden md:block">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search mail"
              placeholder="Search (/)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 w-52 rounded-md border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {canManageOrg ? (
            <Link
              href="/admin"
              prefetch
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Users className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              <span className="hidden sm:inline">Organization Admin</span>
            </Link>
          ) : null}

          {me.organizations.length > 0 ? (
            <label className="hidden items-center gap-1 text-xs text-slate-700 lg:flex">
              <Building2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <select
                aria-label="Active Organization"
                value={me.active_organization_id ?? ""}
                onChange={(e) => handleSwitchOrg(e.target.value)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {me.organizations.map((org) => (
                  <option key={org.organization_id} value={org.organization_id}>
                    {org.name} ({org.role_type})
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <ThemeToggle />

          <ProfileMenu me={me} onLogout={handleLogout} />
        </div>
      </header>

      {/* Main 3-Pane Body */}
      <div className="flex min-h-0 flex-1">
        {/* Far-Left App Icon Rail */}
        <aside
          aria-label="Workspace apps"
          className="flex w-14 shrink-0 flex-col items-center justify-between border-r border-slate-200 bg-slate-50 py-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-col items-center gap-2">
            {APP_RAIL.map((app) => {
              const Icon = app.icon;
              const isSelected = activeTab === app.id;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setActiveTab(app.id)}
                  className={`flex w-12 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition-colors ${
                    isSelected
                      ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{app.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("Settings")}
            aria-label="Settings"
            className="flex w-12 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </aside>

        {/* Folder Sidebar */}
        <aside
          aria-label="Mail folders"
          className="hidden w-52 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-950 md:flex"
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab("Mail");
              setComposeOpen(true);
            }}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <span>New Mail</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          </button>

          {canManageOrg ? (
            <Link
              href="/admin"
              className="mt-2.5 px-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Create a group
            </Link>
          ) : null}

          <div className="mt-4">
            <div className="flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Folders</span>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <nav className="mt-1.5 space-y-0.5">
              {MAIL_FOLDERS.map((folder) => {
                const Icon = folder.icon;
                const isSelected =
                  activeTab === "Mail" && !composeOpen && activeFolder === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => {
                      setActiveTab("Mail");
                      setActiveFolder(folder.id);
                      setActiveView(null);
                      setComposeOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? "bg-slate-200/70 font-semibold text-slate-900 dark:bg-slate-800 dark:text-white"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>{folder.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Tags</span>
              <Tag className="h-3 w-3" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-5">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Views
            </p>
            <div className="mt-1.5 space-y-0.5">
              {(["Unread", "All messages", "Flagged"] as MailViewFilter[]).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => {
                    setActiveTab("Mail");
                    setActiveView(view);
                    setComposeOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs ${
                    activeView === view
                      ? "bg-slate-200/70 font-semibold text-slate-900 dark:bg-slate-800 dark:text-white"
                      : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"
                  }`}
                >
                  {view === "Flagged" ? (
                    <Flag className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  ) : null}
                  <span>{view}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Content Area: Compose Editor or Folder/App View */}
        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-white dark:bg-slate-950">
          {error ? (
            <div className="p-4 pb-0">
              <ErrorBanner message={error} onRetry={loadSession} />
            </div>
          ) : null}

          {activeTab === "Mail" && composeOpen ? (
            <section aria-label="Compose message" className="flex flex-1 flex-col">
              {/* Compose Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSend}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Send Later
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Save draft
                  </button>
                  <button
                    type="button"
                    aria-label="Discard draft"
                    onClick={handleDiscard}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* From / To / Cc / Bcc / Subject Rows */}
              <div className="divide-y divide-slate-200 border-b border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                <div className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-12 text-slate-500">From</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {me.user.full_name} &lt;{senderAddress}&gt;
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 px-4 py-2">
                  <div className="flex flex-1 items-center gap-3">
                    <label htmlFor="compose-to" className="w-12 text-slate-500">
                      To
                    </label>
                    <input
                      id="compose-to"
                      type="email"
                      value={toInput}
                      onChange={(e) => setToInput(e.target.value)}
                      placeholder="recipient@company.com"
                      className="flex-1 bg-transparent py-1 text-xs text-slate-900 focus:outline-none dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBcc((prev) => !prev)}
                    className="text-xs font-medium text-slate-500 hover:text-blue-600"
                  >
                    Bcc
                  </button>
                </div>

                <div className="flex items-center gap-3 px-4 py-2">
                  <label htmlFor="compose-cc" className="w-12 text-slate-500">
                    Cc
                  </label>
                  <input
                    id="compose-cc"
                    type="email"
                    value={ccInput}
                    onChange={(e) => setCcInput(e.target.value)}
                    placeholder="cc@company.com"
                    className="flex-1 bg-transparent py-1 text-xs text-slate-900 focus:outline-none dark:text-white"
                  />
                </div>

                {showBcc ? (
                  <div className="flex items-center gap-3 px-4 py-2">
                    <label htmlFor="compose-bcc" className="w-12 text-slate-500">
                      Bcc
                    </label>
                    <input
                      id="compose-bcc"
                      type="email"
                      value={bccInput}
                      onChange={(e) => setBccInput(e.target.value)}
                      placeholder="bcc@company.com"
                      className="flex-1 bg-transparent py-1 text-xs text-slate-900 focus:outline-none dark:text-white"
                    />
                  </div>
                ) : null}

                <div className="flex items-center gap-3 px-4 py-2">
                  <label htmlFor="compose-subject" className="w-12 text-slate-500">
                    Subject
                  </label>
                  <input
                    id="compose-subject"
                    type="text"
                    value={subjectInput}
                    onChange={(e) => setSubjectInput(e.target.value)}
                    placeholder="Subject"
                    className="flex-1 bg-transparent py-1 text-xs font-medium text-slate-900 focus:outline-none dark:text-white"
                  />
                </div>
              </div>

              {/* Rich-Text Formatting Toolbar */}
              <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFileUpload(e.target.files);
                  }}
                />
                <button
                  type="button"
                  aria-label="Attach file"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  aria-label="Undo"
                  onClick={() => applyFormat("undo")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Redo"
                  onClick={() => applyFormat("redo")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  aria-label="Bold"
                  onClick={() => applyFormat("bold")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Bold className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Italic"
                  onClick={() => applyFormat("italic")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Italic className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Underline"
                  onClick={() => applyFormat("underline")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Underline className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Strikethrough"
                  onClick={() => applyFormat("strikeThrough")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Strikethrough className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                <select
                  aria-label="Font family"
                  value={fontFamily}
                  onChange={(e) => {
                    setFontFamily(e.target.value);
                    applyFormat("fontName", e.target.value);
                  }}
                  className="h-7 rounded border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="Verdana">Verdana</option>
                  <option value="Inter">Inter</option>
                  <option value="Arial">Arial</option>
                  <option value="Georgia">Georgia</option>
                </select>
                <select
                  aria-label="Font size"
                  value={fontSize}
                  onChange={(e) => {
                    setFontSize(e.target.value);
                    applyFormat("fontSize", e.target.value);
                  }}
                  className="h-7 rounded border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="2">10</option>
                  <option value="3">12</option>
                  <option value="4">14</option>
                  <option value="5">18</option>
                </select>
                <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  aria-label="Align left"
                  onClick={() => applyFormat("justifyLeft")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <AlignLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Bulleted list"
                  onClick={() => applyFormat("insertUnorderedList")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Numbered list"
                  onClick={() => applyFormat("insertOrderedList")}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Insert link"
                  onClick={() => {
                    const url = window.prompt("Enter URL:");
                    if (url) applyFormat("createLink", url);
                  }}
                  className="rounded p-1.5 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {attachments.length > 0 ? (
                <div className="flex flex-wrap gap-2 border-b border-slate-200 px-4 py-2 text-xs dark:border-slate-800">
                  {attachments.map((file) => (
                    <span
                      key={file.id}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 dark:bg-slate-800"
                    >
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      {file.filename}
                    </span>
                  ))}
                </div>
              ) : null}

              {/* Rich-Text Body */}
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                aria-label="Email message body"
                className="min-h-[320px] flex-1 p-5 text-sm leading-relaxed text-slate-900 focus:outline-none dark:text-slate-100"
              />
            </section>
          ) : (
            <div className="p-6">
              {activeTab === "Mail" ? (
                selectedDetail ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setSelectedDetail(null)}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        ← Back to {activeFolder}
                      </button>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {selectedDetail.message.delivery_status}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!primaryMailbox) return;
                            await mailApi.updateMessage(selectedDetail.message.id, {
                              mailbox_id: primaryMailbox.id,
                              move_to_folder: "trash",
                            });
                            setSelectedDetail(null);
                            toast.success("Moved to Trash.");
                            void loadFolderMessages();
                          }}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 dark:border-slate-700"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedDetail.message.subject || "(No Subject)"}
                    </h2>
                    <div className="text-xs text-slate-500">
                      From: <strong className="text-slate-800 dark:text-slate-200">{selectedDetail.message.sender_address}</strong> · To: {(selectedDetail.message.to_recipients ?? []).join(", ")}
                    </div>
                    {selectedDetail.attachments.length > 0 && primaryMailbox ? (
                      <div className="flex flex-wrap gap-2">
                        {selectedDetail.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={mailApi.attachmentDownloadUrl(primaryMailbox.id, att.id)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                          >
                            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                            {att.filename} ({Math.max(1, Math.round(att.size_bytes / 1024))} KB)
                          </a>
                        ))}
                      </div>
                    ) : null}
                    {selectedDetail.message.body_html ? (
                      <iframe
                        title={selectedDetail.message.subject || "Email message content"}
                        sandbox="allow-popups allow-popups-to-escape-sandbox"
                        srcDoc={buildSandboxedEmailDocument(selectedDetail.message.body_html)}
                        className="min-h-[380px] w-full rounded-lg border border-slate-200 bg-white dark:border-slate-800"
                      />
                    ) : (
                      <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-5 font-sans text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
                        {selectedDetail.message.body_text}
                      </pre>
                    )}
                  </div>
                ) : messages.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {activeFolder} ({messagesTotal})
                      </span>
                      <button
                        type="button"
                        onClick={() => void loadFolderMessages()}
                        className="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50 dark:border-slate-700"
                      >
                        {loadingMessages ? "Syncing..." : "Refresh"}
                      </button>
                    </div>
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {messages.map((msg) => (
                        <button
                          key={msg.id}
                          type="button"
                          onClick={() => void openMessage(msg)}
                          className={`flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-900 ${
                            msg.is_read ? "text-slate-600 dark:text-slate-400" : "font-semibold text-slate-900 dark:text-white"
                          }`}
                        >
                          <span className="w-44 truncate">{msg.sender_address}</span>
                          <span className="flex-1 truncate">{msg.subject || "(No Subject)"}</span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] uppercase dark:bg-slate-800">
                            {msg.delivery_status}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    title={`${activeView ?? activeFolder} is empty`}
                    description={
                      primaryMailbox
                        ? `Connected to ${primaryMailbox.email_address}. New messages synchronize automatically.`
                        : "Provision your business email mailbox in Organization Admin to start sending and receiving mail."
                    }
                  />
                )
              ) : (
                <EmptyState
                  title={`${activeTab} workspace`}
                  description={`Your ${activeTab.toLowerCase()} workspace is scoped to ${activeOrg?.name ?? "your organization"}.`}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
