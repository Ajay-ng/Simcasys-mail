"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, Eye, EyeOff, User } from "lucide-react";
import { orgAdminApi, type DomainRow } from "@/lib/api/client";
import { useToast } from "@/providers/ToastProvider";

function generateStrongPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;
  let out =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)] +
    symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 10; i += 1) {
    out += all[Math.floor(Math.random() * all.length)];
  }
  return out;
}

export function AdminAddUserView({
  verifiedDomains,
  onBack,
  onCreated,
}: {
  verifiedDomains: DomainRow[];
  onBack: () => void;
  onCreated: () => Promise<void>;
}) {
  const toast = useToast();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [selectedDomainId, setSelectedDomainId] = useState(
    verifiedDomains[0]?.id ?? "",
  );
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [sendCredentials, setSendCredentials] = useState(false);
  const [forcePasswordChange, setForcePasswordChange] = useState(true);
  const [showAdditional, setShowAdditional] = useState(false);

  // Additional fields
  const [displayName, setDisplayName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const selectedDomain = useMemo(
    () =>
      verifiedDomains.find((d) => d.id === selectedDomainId) ?? verifiedDomains[0],
    [selectedDomainId, verifiedDomains],
  );

  const generatedEmail = useMemo(() => {
    const cleanUser = username.trim().toLowerCase() || "username";
    return `${cleanUser}@${selectedDomain?.domain_name ?? "simcasys.com"}`;
  }, [selectedDomain, username]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDomain) {
      toast.warning(
        "Verified domain required.",
        "Verify a custom domain before creating employee mailboxes.",
      );
      return;
    }
    if (!firstName.trim() || !username.trim()) {
      toast.warning("Required fields missing.", "Enter First Name and Username.");
      return;
    }
    if (password.length < 10) {
      toast.warning(
        "Password too short.",
        "Enter or auto-generate a password of at least 10 characters.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const fullName =
        displayName.trim() || `${firstName.trim()} ${lastName.trim()}`.trim();
      const email = `${username.trim().toLowerCase()}@${selectedDomain.domain_name}`;

      const created = await orgAdminApi.createEmployee({
        email,
        full_name: fullName,
        role: "employee",
        initial_password: password,
      });

      if (
        department.trim() ||
        designation.trim() ||
        employeeId.trim() ||
        location.trim() ||
        contactNumber.trim()
      ) {
        await orgAdminApi.updateMember(created.membership_id, {
          department: department.trim() || undefined,
          designation: designation.trim() || undefined,
          employee_id: employeeId.trim() || undefined,
          location: location.trim() || undefined,
          contact_number: contactNumber.trim() || undefined,
        });
      }

      await orgAdminApi.provisionMailbox({
        domain_id: selectedDomain.id,
        membership_id: created.membership_id,
        mailbox_type: "personal",
        local_part: username.trim().toLowerCase(),
        display_name: fullName,
      });

      toast.success(
        "Employee created successfully.",
        `${email} has been provisioned${sendCredentials ? " (activation instructions queued)." : "."}`,
      );
      await onCreated();
      onBack();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to create employee.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Users"
          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Add User
        </h2>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-400">
        Enter the basic user details. The Username and selected verified domain combine to
        create the employee&apos;s SIMCA MAIL mailbox address.
      </p>

      <form onSubmit={handleSubmit} className="max-w-3xl space-y-5">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="flex-1 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  First Name <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  value={firstName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFirstName(val);
                    if (!username) {
                      setUsername(val.toLowerCase().replace(/[^a-z0-9._-]/g, ""));
                    }
                  }}
                  placeholder="Ajay"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Last Name
                </label>
                <input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Kumar"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Username <span className="text-red-500">*</span>
              </label>
              <div className="mt-1 flex overflow-hidden rounded-md border border-slate-300 bg-white focus-within:border-blue-600 dark:border-slate-700 dark:bg-slate-950">
                <input
                  required
                  value={username}
                  onChange={(e) =>
                    setUsername(
                      e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""),
                    )
                  }
                  placeholder="ajay"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-xs focus:outline-none"
                />
                <span className="self-center px-2 text-xs text-slate-400">@</span>
                <select
                  aria-label="Email domain"
                  value={selectedDomain?.id ?? ""}
                  onChange={(e) => setSelectedDomainId(e.target.value)}
                  className="border-l border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                >
                  {verifiedDomains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.domain_name}
                    </option>
                  ))}
                </select>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Generated mailbox: <span className="font-mono font-medium">{generatedEmail}</span>
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  New Password <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setPassword(generateStrongPassword())}
                  className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Auto-generate
                </button>
              </div>
              <div className="relative mt-1">
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pr-9 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sendCredentials}
                  onChange={(e) => setSendCredentials(e.target.checked)}
                />
                <span>Send credentials via email</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={forcePasswordChange}
                  onChange={(e) => setForcePasswordChange(e.target.checked)}
                />
                <span>Force user to change password on first log in</span>
              </label>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdditional((p) => !p)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                <span>Show additional fields</span>
                {showAdditional ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showAdditional ? (
                <div className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
                  <input
                    placeholder="Display Name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    placeholder="Contact Number"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    placeholder="Department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    placeholder="Designation"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    placeholder="Employee ID"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    placeholder="Location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              ) : null}
            </div>
          </div>

          <div className="hidden h-28 w-28 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400 sm:flex dark:border-slate-800 dark:bg-slate-900">
            <User className="h-12 w-12" aria-hidden="true" />
          </div>
        </div>

        <div className="flex justify-center pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-blue-600 px-8 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "Adding..." : "Add"}
          </button>
        </div>
      </form>
    </div>
  );
}
