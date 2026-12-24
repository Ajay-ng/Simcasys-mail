"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  KeyRound,
  Mail,
  MonitorSmartphone,
  Settings,
  ShieldCheck,
  Trash2,
  User,
  UserCog,
} from "lucide-react";
import { API_BASE, authApi, type MeResponse } from "@/lib/api/client";
import { useTheme } from "@/providers/ThemeProvider";
import { useToast } from "@/providers/ToastProvider";
import { TopNav } from "@/components/layout/TopNav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadingState, ErrorBanner } from "@/components/ui/StateViews";
import { profileApi } from "../services/profile-api";
import {
  changePasswordSchema,
  personalInfoSchema,
  signatureSchema,
  type ChangePasswordFormValues,
  type PersonalInfoFormValues,
  type SignatureFormValues,
} from "../schemas/profile.schema";
import type {
  ActiveSessionItem,
  ProfileSectionId,
  UserEmailSettings,
  UserPreferences,
  UserProfileOverview,
  UserSecurityOverview,
} from "../types/profile.types";

const NAV_ITEMS: {
  id: ProfileSectionId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", label: "Profile Overview", Icon: User },
  { id: "personal", label: "Personal Information", Icon: UserCog },
  { id: "account", label: "Account Information", Icon: ShieldCheck },
  { id: "preferences", label: "Personal Preferences", Icon: Settings },
  { id: "email", label: "Email Settings", Icon: Mail },
  { id: "security", label: "Security", Icon: KeyRound },
  { id: "sessions", label: "Active Sessions", Icon: MonitorSmartphone },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(1)} ${units[idx]}`;
}

function passwordStrength(pw: string): { label: string; color: string; pct: number } {
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: "Weak", color: "bg-red-500", pct: 25 };
  if (score === 2) return { label: "Fair", color: "bg-amber-500", pct: 50 };
  if (score === 3) return { label: "Good", color: "bg-blue-500", pct: 75 };
  return { label: "Strong", color: "bg-emerald-500", pct: 100 };
}

function parseDeviceLabel(ua: string | null): string {
  if (!ua) return "Unknown Device";
  const browser = ua.includes("Edg")
    ? "Edge"
    : ua.includes("Chrome")
      ? "Chrome"
      : ua.includes("Firefox")
        ? "Firefox"
        : ua.includes("Safari")
          ? "Safari"
          : "Browser";
  const os = ua.includes("Mac OS")
    ? "macOS"
    : ua.includes("Windows")
      ? "Windows"
      : ua.includes("Linux")
        ? "Linux"
        : ua.includes("iPhone") || ua.includes("iPad")
          ? "iOS"
          : ua.includes("Android")
            ? "Android"
            : "OS";
  return `${browser} on ${os}`;
}

export function ProfilePageView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { setMode } = useTheme();

  const initialSection = (searchParams.get("section") as ProfileSectionId) || "overview";
  const [section, setSection] = useState<ProfileSectionId>(
    NAV_ITEMS.some((i) => i.id === initialSection) ? initialSection : "overview",
  );

  const [me, setMe] = useState<MeResponse | null>(null);
  const [overview, setOverview] = useState<UserProfileOverview | null>(null);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [emailSettings, setEmailSettings] = useState<UserEmailSettings | null>(null);
  const [security, setSecurity] = useState<UserSecurityOverview | null>(null);
  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Photo upload state
  const [photoCacheBust, setPhotoCacheBust] = useState(0);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Session confirmation dialogs
  const [revokeTarget, setRevokeTarget] = useState<ActiveSessionItem | null>(null);
  const [revokeOthersOpen, setRevokeOthersOpen] = useState(false);

  const personalForm = useForm<PersonalInfoFormValues>({
    resolver: zodResolver(personalInfoSchema),
    defaultValues: { full_name: "", display_name: "", phone_number: "", location: "" },
  });

  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { current_password: "", new_password: "", confirm_password: "" },
  });

  const signatureForm = useForm<SignatureFormValues>({
    resolver: zodResolver(signatureSchema),
    defaultValues: { name: "", content_html: "", is_default: true },
  });

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [meRes, ovRes, prefRes, emailRes, secRes, sessRes] = await Promise.all([
        authApi.me(),
        profileApi.getOverview(),
        profileApi.getPreferences(),
        profileApi.getEmailSettings(),
        profileApi.getSecurity(),
        profileApi.listSessions(),
      ]);
      setMe(meRes);
      setOverview(ovRes);
      setPrefs(prefRes);
      setEmailSettings(emailRes);
      setSecurity(secRes);
      setSessions(sessRes);

      personalForm.reset({
        full_name: ovRes.full_name,
        display_name: ovRes.display_name,
        phone_number: ovRes.phone_number,
        location: ovRes.location,
      });
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes("401")) {
        router.push("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to load profile.");
    } finally {
      setLoading(false);
    }
  }, [personalForm, router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const sectionParam = searchParams.get("section") as ProfileSectionId | null;

  useEffect(() => {
    if (sectionParam && NAV_ITEMS.some((i) => i.id === sectionParam)) {
      setSection(sectionParam);
    }
  }, [sectionParam]);

  async function handleSavePersonal(values: PersonalInfoFormValues) {
    try {
      const updated = await profileApi.updateProfile(values);
      setOverview(updated);
      toast.success("Personal information saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save profile.");
    }
  }

  async function handleUploadPhoto() {
    if (!pendingPhotoFile) return;
    setUploadingPhoto(true);
    try {
      const updated = await profileApi.uploadPhoto(pendingPhotoFile);
      setOverview(updated);
      setPendingPhotoFile(null);
      setPhotoPreview(null);
      setPhotoCacheBust((n) => n + 1);
      toast.success("Profile photo updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleDeletePhoto() {
    setUploadingPhoto(true);
    try {
      await profileApi.deletePhoto();
      setPhotoPreview(null);
      setPendingPhotoFile(null);
      setOverview((prev) => (prev ? { ...prev, has_photo: false, photo_url: null } : prev));
      toast.success("Profile photo removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSavePreferences(next: Partial<UserPreferences>) {
    try {
      const updated = await profileApi.updatePreferences(next);
      setPrefs(updated);
      if (next.theme_mode) {
        setMode(next.theme_mode);
      }
      toast.success("Preferences updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save preferences.");
    }
  }

  async function handleCreateSignature(values: SignatureFormValues) {
    try {
      await profileApi.createSignature(values);
      signatureForm.reset({ name: "", content_html: "", is_default: true });
      setEmailSettings(await profileApi.getEmailSettings());
      toast.success("Signature saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save signature.");
    }
  }

  async function handleChangePassword(values: ChangePasswordFormValues) {
    try {
      await profileApi.changePassword({
        current_password: values.current_password,
        new_password: values.new_password,
      });
      passwordForm.reset();
      toast.success("Password updated successfully.");
      setSecurity(await profileApi.getSecurity());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Password change failed.");
    }
  }

  if (loading) return <LoadingState label="Loading your profile..." />;
  if (error || !me || !overview) {
    return <ErrorBanner message={error ?? "Profile unavailable."} onRetry={loadAll} />;
  }

  const avatarSrc =
    photoPreview ??
    (overview.has_photo ? `${API_BASE}/me/profile/photo?v=${photoCacheBust}` : undefined);
  const pwStrength = passwordStrength(passwordForm.watch("new_password") || "");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopNav
        me={me}
        onSwitchOrg={async (orgId) => {
          await authApi.switchOrganization(orgId, me.csrf_token);
          await loadAll();
        }}
        onLogout={async () => {
          await authApi.logout(me.csrf_token);
          router.push("/login");
        }}
      />

      <div className="mx-auto max-w-6xl px-4 py-6 lg:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="simca-page-title text-foreground">Account &amp; Profile</h1>
            <p className="mt-1 text-[14.5px] text-muted-foreground">
              Manage your personal details, mail preferences, security, and active sessions.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href={me.authorized_panels?.org_admin ? "/admin" : "/mail"}>
              <ArrowLeft className="h-[18px] w-[18px]" />
              Back to Workspace
            </Link>
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Navigation */}
          <aside className="lg:col-span-3">
            <Card className="p-2">
              <nav aria-label="Profile sections" className="space-y-1">
                {NAV_ITEMS.map(({ id, label, Icon }) => {
                  const active = section === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSection(id)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14.5px] font-medium transition-colors ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground/85 hover:bg-secondary"
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px] shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </Card>
          </aside>

          {/* Main Content Panel */}
          <main className="space-y-6 lg:col-span-9">
            {section === "overview" ? (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
                  <div className="flex items-center gap-4">
                    <Avatar className="h-16 w-16 rounded-full border border-border">
                      {avatarSrc ? <AvatarImage src={avatarSrc} alt={overview.full_name} /> : null}
                      <AvatarFallback className="rounded-full bg-primary text-lg font-bold text-primary-foreground">
                        {getInitials(overview.full_name)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <CardTitle className="text-[20px]">{overview.full_name}</CardTitle>
                      <CardDescription className="text-[14.5px]">
                        {overview.mailbox_address ?? overview.email}
                      </CardDescription>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {overview.organization_name ? (
                          <Badge variant="outline">{overview.organization_name}</Badge>
                        ) : null}
                        <Badge variant="secondary" className="capitalize">
                          {(overview.assigned_role ?? "member").replace("_", " ")}
                        </Badge>
                        <Badge variant="success" className="capitalize">
                          {overview.account_status}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <Button onClick={() => setSection("personal")}>Edit Profile</Button>
                </CardHeader>
                <CardContent className="grid gap-4 pt-5 sm:grid-cols-2">
                  <div>
                    <p className="text-[13px] text-muted-foreground">Display Name</p>
                    <p className="mt-0.5 text-[15px] font-medium">{overview.display_name}</p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Contact Number</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {overview.phone_number || "Not set"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Department &amp; Designation</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {[overview.department, overview.designation].filter(Boolean).join(" · ") ||
                        "Not assigned"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Employee ID &amp; Location</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {[overview.employee_id, overview.location].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Assigned RBAC Profiles</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {overview.rbac_roles.length > 0 ? overview.rbac_roles.join(", ") : "Standard"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Last Sign In</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {overview.last_login_at
                        ? new Date(overview.last_login_at).toLocaleString()
                        : "First session"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {section === "personal" ? (
              <Card>
                <CardHeader>
                  <CardTitle>Personal Information</CardTitle>
                  <CardDescription>
                    Update your profile photo and personal contact details. Organization-controlled
                    fields are managed by your administrator.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-secondary/30 p-4">
                    <Avatar className="h-16 w-16 rounded-full border border-border">
                      {avatarSrc ? <AvatarImage src={avatarSrc} alt={overview.full_name} /> : null}
                      <AvatarFallback className="rounded-full bg-primary text-lg font-bold text-primary-foreground">
                        {getInitials(overview.full_name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 space-y-2">
                      <p className="text-[14.5px] font-medium">Profile Photo</p>
                      <p className="text-[13px] text-muted-foreground">
                        PNG, JPEG, or WEBP up to 2 MB.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-input bg-card px-3 py-1.5 text-[13.5px] font-medium hover:bg-secondary">
                          <Camera className="h-4 w-4" />
                          <span>Choose Photo</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              if (file.size > 2 * 1024 * 1024) {
                                toast.warning("Photo too large.", "Select an image under 2 MB.");
                                return;
                              }
                              setPendingPhotoFile(file);
                              setPhotoPreview(URL.createObjectURL(file));
                            }}
                          />
                        </label>
                        {pendingPhotoFile ? (
                          <Button
                            size="sm"
                            disabled={uploadingPhoto}
                            onClick={() => void handleUploadPhoto()}
                          >
                            {uploadingPhoto ? "Uploading..." : "Save Photo"}
                          </Button>
                        ) : null}
                        {overview.has_photo ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={uploadingPhoto}
                            onClick={() => void handleDeletePhoto()}
                          >
                            Remove Photo
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <form
                    onSubmit={personalForm.handleSubmit(handleSavePersonal)}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="full_name">Full Name</Label>
                      <Input id="full_name" {...personalForm.register("full_name")} />
                      {personalForm.formState.errors.full_name ? (
                        <p className="text-[13px] text-red-600">
                          {personalForm.formState.errors.full_name.message}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="display_name">Display Name</Label>
                      <Input id="display_name" {...personalForm.register("display_name")} />
                      {personalForm.formState.errors.display_name ? (
                        <p className="text-[13px] text-red-600">
                          {personalForm.formState.errors.display_name.message}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="phone_number">Contact Number</Label>
                      <Input id="phone_number" {...personalForm.register("phone_number")} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="location">Location</Label>
                      <Input id="location" {...personalForm.register("location")} />
                    </div>
                    <div className="sm:col-span-2 flex justify-end pt-2">
                      <Button type="submit" disabled={personalForm.formState.isSubmitting}>
                        {personalForm.formState.isSubmitting ? "Saving..." : "Save Changes"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : null}

            {section === "account" ? (
              <Card>
                <CardHeader>
                  <CardTitle>Account Information</CardTitle>
                  <CardDescription>
                    Organization-managed account and mailbox details (read-only).
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[13px] text-muted-foreground">Primary Email</p>
                    <p className="mt-0.5 text-[15px] font-medium">{overview.email}</p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Organization &amp; Domain</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {overview.organization_name ?? "—"} (
                      {overview.organization_domain ?? "No domain"})
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Assigned Role</p>
                    <p className="mt-0.5 text-[15px] font-medium capitalize">
                      {(overview.assigned_role ?? "member").replace("_", " ")}
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Account Created</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {new Date(overview.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Primary Mailbox</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {overview.mailbox_address ?? "Not provisioned"} (
                      {overview.mailbox_status ?? "—"})
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] text-muted-foreground">Mailbox Storage Used</p>
                    <p className="mt-0.5 text-[15px] font-medium">
                      {formatBytes(overview.mailbox_used_bytes)}
                      {overview.mailbox_limit_bytes
                        ? ` / ${formatBytes(overview.mailbox_limit_bytes)}`
                        : " (Pooled Organization Quota)"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {section === "preferences" && prefs ? (
              <Card>
                <CardHeader>
                  <CardTitle>Personal Preferences</CardTitle>
                  <CardDescription>
                    Customize theme, time zone, date/time formatting, and notifications.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div>
                    <Label className="mb-2 block">Appearance</Label>
                    <div className="flex flex-wrap gap-2">
                      {(["light", "dark", "system"] as const).map((m) => (
                        <Button
                          key={m}
                          type="button"
                          variant={prefs.theme_mode === m ? "default" : "outline"}
                          onClick={() => void handleSavePreferences({ theme_mode: m })}
                          className="capitalize"
                        >
                          {m}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="timezone">Time Zone</Label>
                      <select
                        id="timezone"
                        value={prefs.timezone}
                        onChange={(e) => void handleSavePreferences({ timezone: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
                      >
                        <option value="UTC">UTC</option>
                        <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                        <option value="America/New_York">America/New_York (EST)</option>
                        <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                        <option value="Europe/London">Europe/London (GMT)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="time_format">Time Format</Label>
                      <select
                        id="time_format"
                        value={prefs.time_format}
                        onChange={(e) =>
                          void handleSavePreferences({
                            time_format: e.target.value as "12h" | "24h",
                          })
                        }
                        className="h-10 w-full rounded-lg border border-input bg-card px-3 text-[14.5px]"
                      >
                        <option value="24h">24-hour (14:30)</option>
                        <option value="12h">12-hour (2:30 PM)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border pt-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[14.5px] font-medium">Email Notifications</p>
                        <p className="text-[13px] text-muted-foreground">
                          Receive digests and important account updates by email.
                        </p>
                      </div>
                      <Switch
                        checked={prefs.email_notifications}
                        onCheckedChange={(v) =>
                          void handleSavePreferences({ email_notifications: v })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[14.5px] font-medium">In-App Notifications</p>
                        <p className="text-[13px] text-muted-foreground">
                          Show live workspace alerts and toast updates.
                        </p>
                      </div>
                      <Switch
                        checked={prefs.in_app_notifications}
                        onCheckedChange={(v) =>
                          void handleSavePreferences({ in_app_notifications: v })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[14.5px] font-medium">Security Alerts</p>
                        <p className="text-[13px] text-muted-foreground">
                          Notify on password changes and new sign-ins.
                        </p>
                      </div>
                      <Switch
                        checked={prefs.security_alerts}
                        onCheckedChange={(v) => void handleSavePreferences({ security_alerts: v })}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {section === "email" && emailSettings ? (
              <Card>
                <CardHeader>
                  <CardTitle>Email Settings &amp; Signatures</CardTitle>
                  <CardDescription>
                    Configure your sending identity, reply preferences, and default email
                    signatures used in Compose.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="grid gap-4 rounded-xl border border-border bg-secondary/30 p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-[13px] text-muted-foreground">Default Sending Address</p>
                      <p className="mt-0.5 text-[15px] font-medium">
                        {emailSettings.primary_address ?? "No mailbox assigned"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[13px] text-muted-foreground">Sender Aliases</p>
                      <p className="mt-0.5 text-[15px] font-medium">
                        {emailSettings.aliases.length > 0
                          ? emailSettings.aliases.join(", ")
                          : "None"}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label>Include signature on new messages</Label>
                      <Switch
                        checked={emailSettings.include_signature_new}
                        onCheckedChange={async (v) => {
                          setEmailSettings(
                            await profileApi.updateEmailSettings({ include_signature_new: v }),
                          );
                          toast.success("Email setting updated.");
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label>Include signature on replies &amp; forwards</Label>
                      <Switch
                        checked={emailSettings.include_signature_reply}
                        onCheckedChange={async (v) => {
                          setEmailSettings(
                            await profileApi.updateEmailSettings({ include_signature_reply: v }),
                          );
                          toast.success("Email setting updated.");
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border pt-4">
                    <h4 className="text-[15px] font-semibold">Saved Signatures</h4>
                    {emailSettings.signatures.length === 0 ? (
                      <p className="text-[13.5px] text-muted-foreground">
                        No signatures created yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {emailSettings.signatures.map((sig) => (
                          <div
                            key={sig.id}
                            className="flex items-start justify-between gap-3 rounded-lg border border-border p-3"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="text-[14.5px] font-semibold">{sig.name}</p>
                                {sig.is_default ? <Badge variant="success">Default</Badge> : null}
                              </div>
                              <p className="mt-1 text-[13px] text-muted-foreground">
                                {sig.content_html.replace(/<[^>]+>/g, " ").trim()}
                              </p>
                            </div>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`Delete signature ${sig.name}`}
                              onClick={async () => {
                                await profileApi.deleteSignature(sig.id);
                                setEmailSettings(await profileApi.getEmailSettings());
                                toast.success("Signature deleted.");
                              }}
                            >
                              <Trash2 className="h-4 w-4 text-red-600" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={signatureForm.handleSubmit(handleCreateSignature)}
                      className="space-y-3 pt-2"
                    >
                      <Input
                        placeholder="Signature name (e.g. Work Signature)"
                        {...signatureForm.register("name")}
                      />
                      <Textarea
                        placeholder="Regards, Your Name — Title"
                        {...signatureForm.register("content_html")}
                      />
                      <Button type="submit" disabled={!emailSettings.mailbox_id}>
                        Add Signature
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {section === "security" && security ? (
              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Change Password</CardTitle>
                    <CardDescription>
                      Update your password using Argon2id encryption. Minimum 10 characters.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={passwordForm.handleSubmit(handleChangePassword)}
                      className="max-w-md space-y-4"
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="current_password">Current Password</Label>
                        <Input
                          id="current_password"
                          type="password"
                          {...passwordForm.register("current_password")}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="new_password">New Password</Label>
                        <Input
                          id="new_password"
                          type="password"
                          {...passwordForm.register("new_password")}
                        />
                        {passwordForm.watch("new_password") ? (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                              <div
                                className={`h-full ${pwStrength.color}`}
                                style={{ width: `${pwStrength.pct}%` }}
                              />
                            </div>
                            <p className="text-[12.5px] text-muted-foreground">
                              Strength: {pwStrength.label}
                            </p>
                          </div>
                        ) : null}
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="confirm_password">Confirm New Password</Label>
                        <Input
                          id="confirm_password"
                          type="password"
                          {...passwordForm.register("confirm_password")}
                        />
                        {passwordForm.formState.errors.confirm_password ? (
                          <p className="text-[13px] text-red-600">
                            {passwordForm.formState.errors.confirm_password.message}
                          </p>
                        ) : null}
                      </div>
                      <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
                        Update Password
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Multi-Factor Authentication (MFA)</CardTitle>
                    <CardDescription>
                      Require two-factor verification when signing in.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className={`h-5 w-5 ${
                          security.mfa_enabled ? "text-emerald-600" : "text-muted-foreground"
                        }`}
                      />
                      <span className="text-[14.5px] font-medium">
                        {security.mfa_enabled ? "MFA is Enabled" : "MFA is Disabled"}
                      </span>
                    </div>
                    <Switch
                      checked={security.mfa_enabled}
                      onCheckedChange={async (enabled) => {
                        await profileApi.toggleMfa(enabled);
                        setSecurity(await profileApi.getSecurity());
                        toast.success(`MFA ${enabled ? "enabled" : "disabled"}.`);
                      }}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Recent Security Activity</CardTitle>
                  </CardHeader>
                  <CardContent className="divide-y divide-border">
                    {security.recent_activity.length === 0 ? (
                      <p className="text-[14px] text-muted-foreground">No recent activity.</p>
                    ) : (
                      security.recent_activity.map((act) => (
                        <div
                          key={act.id}
                          className="flex items-center justify-between py-2.5 text-[14px]"
                        >
                          <span className="font-medium">{act.action}</span>
                          <span className="text-[13px] text-muted-foreground">
                            {new Date(act.created_at).toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : null}

            {section === "sessions" ? (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle>Active Sessions</CardTitle>
                    <CardDescription>
                      Review devices currently signed in to your SIMCA MAIL account.
                    </CardDescription>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={sessions.filter((s) => !s.is_current).length === 0}
                    onClick={() => setRevokeOthersOpen(true)}
                  >
                    Sign Out Other Devices
                  </Button>
                </CardHeader>
                <CardContent className="divide-y divide-border">
                  {sessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-[14.5px] font-semibold">
                            {parseDeviceLabel(sess.user_agent)}
                          </p>
                          {sess.is_current ? <Badge variant="success">Current Session</Badge> : null}
                        </div>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                          IP: {sess.ip_address ?? "Unknown"} · Started{" "}
                          {new Date(sess.created_at).toLocaleString()}
                        </p>
                      </div>
                      {!sess.is_current ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRevokeTarget(sess)}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </main>
        </div>
      </div>

      {/* Confirm revoke single session */}
      <AlertDialog open={Boolean(revokeTarget)} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke Session</AlertDialogTitle>
            <AlertDialogDescription>
              This will immediately sign out {parseDeviceLabel(revokeTarget?.user_agent ?? null)}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!revokeTarget) return;
                await profileApi.revokeSession(revokeTarget.id);
                setRevokeTarget(null);
                setSessions(await profileApi.listSessions());
                toast.success("Session revoked.");
              }}
            >
              Revoke Session
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm revoke all other sessions */}
      <AlertDialog open={revokeOthersOpen} onOpenChange={setRevokeOthersOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign Out All Other Devices</AlertDialogTitle>
            <AlertDialogDescription>
              All other active sessions and refresh tokens will be invalidated immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const res = await profileApi.revokeOtherSessions();
                setRevokeOthersOpen(false);
                setSessions(await profileApi.listSessions());
                toast.success("Signed out other devices.", `${res.revoked} session(s) revoked.`);
              }}
            >
              Sign Out Others
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
