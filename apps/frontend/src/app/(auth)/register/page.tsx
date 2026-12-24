"use client";

import React from "react";
import {
  RegistrationCard,
  RegistrationPromoPanel,
} from "@/components/auth/RegistrationCard";

export default function RegisterPage() {
  return (
    <main className="relative min-h-screen overflow-x-hidden bg-gradient-to-br from-[#F4F8FF] via-[#FFFFFF] to-[#EEF0FF] px-4 py-8 text-slate-900 dark:from-[#0B1220] dark:via-[#0F172A] dark:to-[#171A33] dark:text-slate-100 sm:px-6 lg:px-12 lg:py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-indigo-200/40 blur-3xl dark:bg-indigo-900/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-80 w-80 rounded-full bg-blue-200/40 blur-3xl dark:bg-blue-900/20"
      />

      <div className="relative mx-auto flex max-w-6xl flex-col gap-10 lg:flex-row lg:items-center lg:gap-12">
        <RegistrationPromoPanel showBrandLink headingAs="h1" />
        <RegistrationCard />
      </div>
    </main>
  );
}
