"use client";

import React from "react";

export function SimcasysLogo({
  variant = "dark",
  compact = false,
}: {
  variant?: "dark" | "light";
  compact?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 36 36"
        fill="none"
        className="h-8 w-8 shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="simcasysGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="9" fill="url(#simcasysGrad)" />
        <path
          d="M8.5 13C8.5 11.8954 9.39543 11 10.5 11H25.5C26.6046 11 27.5 11.8954 27.5 13V23C27.5 24.1046 26.6046 25 25.5 25H10.5C9.39543 25 8.5 24.1046 8.5 23V13Z"
          stroke="#FFFFFF"
          strokeWidth="2"
        />
        <path
          d="M9.5 12.5L18 19L26.5 12.5"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact ? (
        <div className="min-w-0 leading-tight">
          <p
            className={`text-sm font-bold tracking-wide ${
              variant === "dark" ? "text-white" : "text-slate-900 dark:text-white"
            }`}
          >
            SIMCASYS
          </p>
          <p
            className={`text-[10px] font-medium uppercase tracking-wider ${
              variant === "dark" ? "text-slate-400" : "text-slate-500 dark:text-slate-400"
            }`}
          >
            Admin Console
          </p>
        </div>
      ) : null}
    </div>
  );
}
