import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-14 lg:px-8">
        <h1 className="text-3xl font-bold">Terms of Service</h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Organizations using Simca Mail must verify ownership of their custom domains, comply
          with anti-abuse and anti-spam policies, and maintain an active subscription. Failed
          subscriptions include a 7-day grace period followed by restricted service and 30-day
          retention, subject to legal holds and applicable law.
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}
