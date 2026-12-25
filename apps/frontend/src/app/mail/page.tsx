"use client";

import { useEffect } from "react";

const MAIL_APP_URL =
  process.env.NEXT_PUBLIC_MAIL_APP_URL ?? "http://localhost:3002";

export default function MailRedirectPage() {
  useEffect(() => {
    window.location.replace(MAIL_APP_URL);
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--simca-bg)] px-4 text-center">
      <p className="text-sm font-medium text-[var(--simca-text)]">
        Opening dedicated Simca Mail Workspace...
      </p>
      <a
        href={MAIL_APP_URL}
        className="text-xs font-medium text-blue-600 hover:underline"
      >
        Click here if you are not redirected automatically
      </a>
    </div>
  );
}
