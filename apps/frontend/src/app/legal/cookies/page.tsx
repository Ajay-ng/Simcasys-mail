import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";

export default function CookiePolicyPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-14 lg:px-8">
        <h1 className="text-3xl font-bold">Cookie Policy</h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Simca Mail uses strictly necessary HttpOnly session cookies for authentication and CSRF
          protection, and local browser storage for your selected theme preference (light, dark, or
          system).
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}
