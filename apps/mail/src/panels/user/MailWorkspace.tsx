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
  FolderPlus,
  Forward,
  Inbox,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  LogOut,
  Mail,
  MailOpen,
  Newspaper,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Redo2,
  RefreshCw,
  Reply,
  ReplyAll,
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
  FRONTEND_APP_URL,
  mailApi,
  type EmailAttachmentRow,
  type EmailMessageDetail,
  type EmailMessageRow,
  type MailFolderItem,
  type MailTagItem,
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

function groupMessagesByDate(items: EmailMessageRow[]): { label: string; items: EmailMessageRow[] }[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfLast7Days = startOfToday - 7 * 86_400_000;

  const groups: Record<"Today" | "Yesterday" | "Last 7 days" | "Older", EmailMessageRow[]> = {
    Today: [],
    Yesterday: [],
    "Last 7 days": [],
    Older: [],
  };

  for (const msg of items) {
    const ts = new Date(msg.created_at).getTime();
    if (ts >= startOfToday) groups.Today.push(msg);
    else if (ts >= startOfYesterday) groups.Yesterday.push(msg);
    else if (ts >= startOfLast7Days) groups["Last 7 days"].push(msg);
    else groups.Older.push(msg);
  }

  return (["Today", "Yesterday", "Last 7 days", "Older"] as const)
    .filter((label) => groups[label].length > 0)
    .map((label) => ({ label, items: groups[label] }));
}

export function MailWorkspace() {
  const router = useRouter();
  const toast = useToast();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ProductivityTab>("Mail");
  const [activeFolder, setActiveFolder] = useState<string>("Inbox");
  const [activeView, setActiveView] = useState<MailViewFilter | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Compose state matching reference screenshot
  const [composeOpen, setComposeOpen] = useState(false);
  const [toInput, setToInput] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [bccInput, setBccInput] = useState("");
  const [showBcc, setShowBcc] = useState(false);
  const [subjectInput, setSubjectInput] = useState("");
  const [inReplyTo, setInReplyTo] = useState<string | undefined>(undefined);
  const [fontFamily, setFontFamily] = useState("Verdana");
  const [fontSize, setFontSize] = useState("3");
  const [attachments, setAttachments] = useState<EmailAttachmentRow[]>([]);
  const [sending, setSending] = useState(false);
  const [composeIdempotencyKey, setComposeIdempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-0000-4000-8000-000000000000`,
  );
  const sendingRef = useRef(false);
  const [foldersData, setFoldersData] = useState<MailFolderItem[]>([]);
  const [tagsData, setTagsData] = useState<MailTagItem[]>([]);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newTagOpen, setNewTagOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [messages, setMessages] = useState<EmailMessageRow[]>([]);
  const [messagesTotal, setMessagesTotal] = useState(0);
  const [messagePage, setMessagePage] = useState(1);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<EmailMessageDetail | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listAbortRef = useRef<AbortController | null>(null);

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

  function resetComposeState() {
    setToInput("");
    setCcInput("");
    setBccInput("");
    setSubjectInput("");
    setInReplyTo(undefined);
    setAttachments([]);
    if (editorRef.current) editorRef.current.innerHTML = "";
    setComposeOpen(false);
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      setComposeIdempotencyKey(crypto.randomUUID());
    }
  }

  function handleDiscard() {
    resetComposeState();
    toast.info("Draft discarded.");
  }

  async function handleSend() {
    if (sendingRef.current) return;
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
    const invalidAddr = [...to, ...cc, ...bcc].find(
      (addr) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr),
    );
    if (invalidAddr) {
      toast.warning("Invalid recipient.", `Check email address: ${invalidAddr}`);
      return;
    }

    sendingRef.current = true;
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
        in_reply_to: inReplyTo,
        idempotency_key: composeIdempotencyKey,
      });
      if (
        res.delivery_status === "queued" ||
        res.delivery_status === "sending" ||
        res.delivery_status === "sent" ||
        res.delivery_status === "delivered"
      ) {
        toast.success("Email queued successfully.", `Delivering to ${to.join(", ")}.`);
        resetComposeState();
        void loadFoldersAndTags();
        void loadFolderMessages();
      } else {
        toast.error(
          "Unable to send email",
          res.smtp_response || "Your message could not be queued.",
        );
      }
    } catch (err) {
      const isUncertainNetwork =
        (err instanceof ApiClientError && err.status === 408) ||
        (err instanceof TypeError && err.message.toLowerCase().includes("fetch"));
      if (isUncertainNetwork) {
        toast.info("Checking email submission status");
        try {
          const confirmed = await mailApi.getSubmissionStatus(
            primaryMailbox.id,
            composeIdempotencyKey,
          );
          if (confirmed && confirmed.id) {
            toast.success("Email queued successfully.", `Delivering to ${to.join(", ")}.`);
            resetComposeState();
            void loadFoldersAndTags();
            void loadFolderMessages();
            return;
          }
        } catch {
          // Not yet confirmed in queue; preserve compose content so user can safely retry
        }
      }
      toast.error(
        "Unable to send email",
        err instanceof Error ? err.message : "Please check your connection and retry.",
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const primaryMailbox = me?.mailboxes?.[0] ?? null;
  const senderAddress = primaryMailbox?.email_address ?? me?.user.email ?? "";

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setMessagePage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement | null)?.isContentEditable;
      if (e.key === "/" && !isEditable) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const loadFoldersAndTags = useCallback(async () => {
    if (!primaryMailbox) return;
    try {
      const [fRes, tRes] = await Promise.all([
        mailApi.listFolders(primaryMailbox.id),
        mailApi.listTags(primaryMailbox.id),
      ]);
      setFoldersData(fRes);
      setTagsData(tRes);
    } catch {
      // Non-fatal sidebar metadata sync
    }
  }, [primaryMailbox]);

  const loadFolderMessages = useCallback(async () => {
    if (!primaryMailbox) return;
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    setLoadingMessages(true);
    try {
      const slug = activeFolder.toLowerCase();
      const filterParam =
        activeView === "Unread" ? "unread" : activeView === "Flagged" ? "flagged" : "";
      const res = await mailApi.listMessages(
        primaryMailbox.id,
        slug,
        debouncedSearch,
        messagePage,
        25,
        filterParam,
        controller.signal,
      );
      setMessages(res.items);
      setMessagesTotal(res.total);
      setSelectedIds(new Set());
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      // Non-fatal background sync failure
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMessages(false);
      }
    }
  }, [activeFolder, activeView, debouncedSearch, messagePage, primaryMailbox]);

  useEffect(() => {
    if (!primaryMailbox || activeTab !== "Mail") return;
    void loadFoldersAndTags();
    void loadFolderMessages();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadFoldersAndTags();
      void loadFolderMessages();
    }, 15000);
    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void loadFoldersAndTags();
        void loadFolderMessages();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      listAbortRef.current?.abort();
    };
  }, [activeTab, loadFolderMessages, loadFoldersAndTags, primaryMailbox]);

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryMailbox || !newFolderName.trim()) return;
    try {
      await mailApi.createFolder({ mailbox_id: primaryMailbox.id, name: newFolderName.trim() });
      setNewFolderName("");
      setNewFolderOpen(false);
      toast.success("Folder created.");
      void loadFoldersAndTags();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create folder.");
    }
  }

  async function handleCreateTag(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryMailbox || !newTagName.trim()) return;
    try {
      await mailApi.createTag({ mailbox_id: primaryMailbox.id, name: newTagName.trim() });
      setNewTagName("");
      setNewTagOpen(false);
      toast.success("Tag created.");
      void loadFoldersAndTags();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create tag.");
    }
  }

  async function handleTogglePin(msg: EmailMessageRow) {
    if (!primaryMailbox) return;
    const next = !msg.is_pinned;
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_pinned: next } : m)));
    if (selectedDetail?.message.id === msg.id) {
      setSelectedDetail({
        ...selectedDetail,
        message: { ...selectedDetail.message, is_pinned: next },
      });
    }
    try {
      await mailApi.updateMessage(msg.id, { mailbox_id: primaryMailbox.id, is_pinned: next });
      void loadFolderMessages();
    } catch {
      toast.error("Failed to update pin status.");
    }
  }

  async function handleToggleStar(msg: EmailMessageRow) {
    if (!primaryMailbox) return;
    const next = !msg.is_starred;
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_starred: next } : m)));
    if (selectedDetail?.message.id === msg.id) {
      setSelectedDetail({
        ...selectedDetail,
        message: { ...selectedDetail.message, is_starred: next },
      });
    }
    try {
      await mailApi.updateMessage(msg.id, { mailbox_id: primaryMailbox.id, is_starred: next });
    } catch {
      toast.error("Failed to update flag status.");
    }
  }

  async function handleBulkAction(action: {
    is_read?: boolean;
    is_starred?: boolean;
    is_pinned?: boolean;
    move_to_folder?: string;
  }) {
    if (!primaryMailbox || selectedIds.size === 0) return;
    try {
      await mailApi.bulkUpdateMessages({
        mailbox_id: primaryMailbox.id,
        message_ids: Array.from(selectedIds),
        ...action,
      });
      toast.success("Updated selected messages.");
      void loadFoldersAndTags();
      void loadFolderMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk action failed.");
    }
  }

  function handleReply(mode: "reply" | "replyAll" | "forward", detail: EmailMessageDetail) {
    const m = detail.message;
    const myAddr = senderAddress.toLowerCase();
    const replySubj = m.subject.toLowerCase().startsWith("re:") ? m.subject : `Re: ${m.subject}`;
    const fwdSubj = m.subject.toLowerCase().startsWith("fwd:") ? m.subject : `Fwd: ${m.subject}`;
    if (mode === "forward") {
      setToInput("");
      setCcInput("");
      setSubjectInput(fwdSubj);
      setInReplyTo(undefined);
    } else if (mode === "replyAll") {
      const toList = [m.sender_address, ...(m.to_recipients ?? [])].filter(
        (a) => a.toLowerCase() !== myAddr,
      );
      const ccList = (m.cc_recipients ?? []).filter((a) => a.toLowerCase() !== myAddr);
      setToInput(Array.from(new Set(toList)).join(", "));
      setCcInput(Array.from(new Set(ccList)).join(", "));
      setSubjectInput(replySubj);
      setInReplyTo(m.message_id_header);
    } else {
      setToInput(m.sender_address);
      setCcInput("");
      setSubjectInput(replySubj);
      setInReplyTo(m.message_id_header);
    }
    setActiveTab("Mail");
    setComposeOpen(true);
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = `<br/><br/><blockquote><strong>On ${new Date(m.created_at).toLocaleString()}, ${m.sender_address} wrote:</strong><br/>${m.body_text || ""}</blockquote>`;
      }
    }, 50);
  }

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
            href="/"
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
              ref={searchInputRef}
              type="search"
              aria-label="Search mail"
              placeholder="Search ( / )"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 w-56 rounded-md border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {canManageOrg ? (
            <Link
              href={`${FRONTEND_APP_URL}/admin`}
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
          className="flex w-16 shrink-0 flex-col items-center justify-between border-r border-slate-200 bg-slate-50 py-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-col items-center gap-2">
            {APP_RAIL.map((app) => {
              const Icon = app.icon;
              const isSelected = activeTab === app.id;
              return (
                <button
                  key={app.id}
                  type="button"
                  title={app.label}
                  onClick={() => setActiveTab(app.id)}
                  className={`flex w-13 flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{app.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            title="Settings"
            onClick={() => setActiveTab("Settings")}
            aria-label="Settings"
            className={`flex w-13 flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
              activeTab === "Settings"
                ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </aside>

        {/* Folder Sidebar */}
        <aside
          aria-label="Mail folders"
          className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-950 md:flex"
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab("Mail");
              setComposeOpen(true);
            }}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
          >
            <span>New Mail</span>
            <ChevronDown className="h-4 w-4 opacity-80" aria-hidden="true" />
          </button>

          {canManageOrg ? (
            <Link
              href={`${FRONTEND_APP_URL}/admin`}
              className="mt-2.5 px-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Create a group
            </Link>
          ) : null}

          <div className="mt-4">
            <div className="flex items-center justify-between px-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Folders</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  title="Settings"
                  onClick={() => setActiveTab("Settings")}
                  className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Create folder"
                  aria-label="Create folder"
                  onClick={() => setNewFolderOpen((prev) => !prev)}
                  className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {newFolderOpen ? (
              <form onSubmit={handleCreateFolder} className="mt-2 flex gap-1.5 px-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder name"
                  className="h-7 min-w-0 flex-1 rounded border border-slate-200 bg-transparent px-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700"
                />
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Add
                </button>
              </form>
            ) : null}

            <nav className="mt-1.5 space-y-0.5">
              {MAIL_FOLDERS.map((folder) => {
                const Icon = folder.icon;
                const liveFolder = foldersData.find(
                  (f) => f.slug.toLowerCase() === folder.id.toLowerCase(),
                );
                const unread = liveFolder?.unread_count ?? 0;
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
                      setSelectedDetail(null);
                      setComposeOpen(false);
                      setMessagePage(1);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                      isSelected
                        ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                      <span className="truncate">{folder.label}</span>
                    </span>
                    {unread > 0 ? (
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {unread}
                      </span>
                    ) : null}
                  </button>
                );
              })}

              {foldersData
                .filter((f) => f.folder_type === "custom")
                .map((custom) => {
                  const isSelected =
                    activeTab === "Mail" &&
                    !composeOpen &&
                    activeFolder.toLowerCase() === custom.slug.toLowerCase();
                  return (
                    <button
                      key={custom.id}
                      type="button"
                      onClick={() => {
                        setActiveTab("Mail");
                        setActiveFolder(custom.name);
                        setActiveView(null);
                        setSelectedDetail(null);
                        setComposeOpen(false);
                        setMessagePage(1);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                        isSelected
                          ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <FolderPlus className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                        <span className="truncate">{custom.name}</span>
                      </span>
                      {custom.unread_count > 0 ? (
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {custom.unread_count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
            </nav>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between px-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Tags</span>
              <button
                type="button"
                title="Create tag"
                aria-label="Create tag"
                onClick={() => setNewTagOpen((prev) => !prev)}
                className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            {newTagOpen ? (
              <form onSubmit={handleCreateTag} className="mt-2 flex gap-1.5 px-1">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="Tag name"
                  className="h-7 min-w-0 flex-1 rounded border border-slate-200 bg-transparent px-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700"
                />
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Add
                </button>
              </form>
            ) : null}
            {tagsData.length > 0 ? (
              <div className="mt-1.5 space-y-0.5">
                {tagsData.map((tag) => (
                  <div
                    key={tag.id}
                    className="flex items-center gap-2 rounded-md px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: tag.color }}
                    />
                    <span className="truncate">{tag.name}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="mt-5">
            <p className="px-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Views
            </p>
            <div className="mt-1.5 space-y-0.5">
              {(["Unread", "All messages", "Flagged"] as MailViewFilter[]).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => {
                    setActiveTab("Mail");
                    setActiveView((prev) => (prev === view ? null : view));
                    setSelectedDetail(null);
                    setComposeOpen(false);
                    setMessagePage(1);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] ${
                    activeView === view
                      ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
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
                    disabled={sending}
                    onClick={handleSend}
                    className="inline-flex min-w-[104px] items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {sending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Send</span>
                      </>
                    )}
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
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setSelectedDetail(null)}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        ← Back to {activeFolder}
                      </button>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReply("reply", selectedDetail)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"
                        >
                          <Reply className="h-3.5 w-3.5" aria-hidden="true" />
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReply("replyAll", selectedDetail)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"
                        >
                          <ReplyAll className="h-3.5 w-3.5" aria-hidden="true" />
                          Reply All
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReply("forward", selectedDetail)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"
                        >
                          <Forward className="h-3.5 w-3.5" aria-hidden="true" />
                          Forward
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(selectedDetail.message)}
                          aria-label={selectedDetail.message.is_pinned ? "Unpin email" : "Pin email"}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"
                        >
                          {selectedDetail.message.is_pinned ? (
                            <PinOff className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                          ) : (
                            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStar(selectedDetail.message)}
                          aria-label={selectedDetail.message.is_starred ? "Unstar email" : "Star email"}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${selectedDetail.message.is_starred ? "fill-amber-400 text-amber-400" : ""}`}
                            aria-hidden="true"
                          />
                        </button>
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
                            void loadFoldersAndTags();
                            void loadFolderMessages();
                          }}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 dark:border-slate-700 dark:hover:bg-red-950/30"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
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
                ) : (
                  (() => {
                    const liveFolder = foldersData.find(
                      (f) => f.slug.toLowerCase() === activeFolder.toLowerCase(),
                    );
                    const unreadCount = liveFolder?.unread_count ?? 0;
                    const pinnedMessages = messages.filter((m) => m.is_pinned);
                    const unpinnedMessages = messages.filter((m) => !m.is_pinned);
                    const dateGroups = groupMessagesByDate(unpinnedMessages);
                    const allSelected =
                      messages.length > 0 && messages.every((m) => selectedIds.has(m.id));
                    const totalPages = Math.max(1, Math.ceil(messagesTotal / 25));

                    const renderRow = (msg: EmailMessageRow) => (
                      <div
                        key={msg.id}
                        className={`group flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-[13px] transition-colors hover:bg-slate-50 dark:border-slate-800/80 dark:hover:bg-slate-900/60 ${
                          msg.is_read
                            ? "text-slate-600 dark:text-slate-400"
                            : "bg-blue-50/20 font-semibold text-slate-900 dark:bg-blue-950/10 dark:text-white"
                        }`}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${msg.subject || "message"}`}
                          checked={selectedIds.has(msg.id)}
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(msg.id)) next.delete(msg.id);
                              else next.add(msg.id);
                              return next;
                            })
                          }
                          className="h-4 w-4 shrink-0 rounded border-slate-300"
                        />
                        <button
                          type="button"
                          onClick={() => void openMessage(msg)}
                          aria-label={msg.is_read ? "Read email" : "Unread email"}
                          className="shrink-0 text-blue-600 dark:text-blue-400"
                        >
                          {msg.is_read ? (
                            <MailOpen className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          ) : (
                            <Mail className="h-4 w-4 text-blue-600" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStar(msg)}
                          aria-label={msg.is_starred ? "Unstar email" : "Star email"}
                          className="shrink-0 text-slate-400 hover:text-amber-500"
                        >
                          <Star
                            className={`h-4 w-4 ${msg.is_starred ? "fill-amber-400 text-amber-400" : ""}`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void openMessage(msg)}
                          className="flex min-w-0 flex-1 items-center gap-4 text-left"
                        >
                          <span className="w-48 shrink-0 truncate">
                            {msg.sender_name || msg.sender_address}
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            <span>{msg.subject || "(No Subject)"}</span>
                            {msg.body_text ? (
                              <span className="ml-2 font-normal text-slate-400">
                                — {msg.body_text}
                              </span>
                            ) : null}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-xs font-normal text-slate-400">
                            {new Date(msg.created_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(msg)}
                            aria-label={msg.is_pinned ? "Unpin" : "Pin"}
                            className={`rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 ${
                              msg.is_pinned
                                ? "text-amber-600"
                                : "opacity-0 text-slate-400 group-hover:opacity-100"
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!primaryMailbox) return;
                              await mailApi.updateMessage(msg.id, {
                                mailbox_id: primaryMailbox.id,
                                move_to_folder: "trash",
                              });
                              toast.success("Moved to Trash.");
                              void loadFoldersAndTags();
                              void loadFolderMessages();
                            }}
                            aria-label="Delete"
                            className="rounded p-1 opacity-0 text-slate-400 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );

                    return (
                      <div className="-m-6 flex flex-col">
                        {/* Folder Title & Unread Count */}
                        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {activeFolder}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-medium text-blue-600 dark:text-blue-400">
                              {unreadCount} Unread emails
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadFolderMessages()}
                            className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${loadingMessages ? "animate-spin" : ""}`}
                              aria-hidden="true"
                            />
                            {loadingMessages ? "Syncing..." : "Refresh"}
                          </button>
                        </div>

                        {/* Mail Workspace Toolbar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2 dark:border-slate-800 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center gap-3">
                            <input
                              type="checkbox"
                              aria-label="Select all messages"
                              checked={allSelected}
                              onChange={() =>
                                setSelectedIds(
                                  allSelected ? new Set() : new Set(messages.map((m) => m.id)),
                                )
                              }
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            {selectedIds.size > 0 ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleBulkAction({ is_read: true })}
                                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                                >
                                  Mark Read
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleBulkAction({ is_read: false })}
                                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                                >
                                  Mark Unread
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleBulkAction({ move_to_folder: "archive" })}
                                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                                >
                                  Archive
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleBulkAction({ move_to_folder: "trash" })}
                                  className="rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-900"
                                >
                                  Delete ({selectedIds.size})
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                                {(["Unread", "All messages", "Flagged"] as MailViewFilter[]).map(
                                  (v) => (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() => {
                                        setActiveView((prev) => (prev === v ? null : v));
                                        setMessagePage(1);
                                      }}
                                      className={`rounded px-2 py-1 text-xs font-medium ${
                                        activeView === v
                                          ? "bg-blue-600 text-white"
                                          : "hover:bg-slate-200/70 dark:hover:bg-slate-800"
                                      }`}
                                    >
                                      {v}
                                    </button>
                                  ),
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span>
                              Page {messagePage} of {totalPages} ({messagesTotal})
                            </span>
                            <button
                              type="button"
                              disabled={messagePage <= 1}
                              onClick={() => setMessagePage((p) => Math.max(1, p - 1))}
                              className="rounded border border-slate-200 px-2 py-0.5 disabled:opacity-40 dark:border-slate-700"
                            >
                              Prev
                            </button>
                            <button
                              type="button"
                              disabled={messagePage >= totalPages}
                              onClick={() => setMessagePage((p) => p + 1)}
                              className="rounded border border-slate-200 px-2 py-0.5 disabled:opacity-40 dark:border-slate-700"
                            >
                              Next
                            </button>
                          </div>
                        </div>

                        {messages.length === 0 ? (
                          <div className="p-6">
                            <EmptyState
                              title={`${activeView ?? activeFolder} is empty`}
                              description={
                                primaryMailbox
                                  ? `Connected to ${primaryMailbox.email_address}. New messages synchronize automatically.`
                                  : "Provision your business email mailbox in Organization Admin to start sending and receiving mail."
                              }
                            />
                          </div>
                        ) : (
                          <div>
                            {pinnedMessages.length > 0 ? (
                              <div>
                                <div className="flex items-center gap-1.5 border-b border-amber-200/70 bg-amber-50/70 px-4 py-1.5 text-xs font-semibold text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">
                                  <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Pinned emails</span>
                                </div>
                                {pinnedMessages.map(renderRow)}
                              </div>
                            ) : null}

                            {dateGroups.map((group) => (
                              <div key={group.label}>
                                <div className="border-b border-slate-200 bg-slate-100/70 px-4 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                                  {group.label}
                                </div>
                                {group.items.map(renderRow)}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()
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

        {/* Right-Side Application Shortcut Rail */}
        <aside
          aria-label="Quick utilities"
          className="hidden w-12 shrink-0 flex-col items-center gap-2 border-l border-slate-200 bg-slate-50 py-3 dark:border-slate-800 dark:bg-slate-900 lg:flex"
        >
          {(
            [
              { id: "Settings", label: "Settings", icon: Settings },
              { id: "Calendar", label: "Calendar", icon: Calendar },
              { id: "Contacts", label: "Contacts", icon: Contact },
              { id: "ToDo", label: "ToDo", icon: CheckSquare },
              { id: "Notes", label: "Notes", icon: FileText },
              { id: "Bookmarks", label: "Bookmarks", icon: Bookmark },
            ] as { id: ProductivityTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => setActiveTab(item.id)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  isActive
                    ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                    : "text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
              </button>
            );
          })}
        </aside>
      </div>
    </div>
  );
}
