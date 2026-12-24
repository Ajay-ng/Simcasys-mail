import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-14 lg:px-8">
        <h1 className="text-3xl font-bold">Privacy Policy</h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Simca Mail processes organization, account, and email hosting data strictly to provide
          contracted business email and productivity services. Customer mailbox contents remain
          private by default and are isolated per organization.
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}
