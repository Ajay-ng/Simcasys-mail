"use client";

import React, { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { z } from "zod";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { useToast } from "@/providers/ToastProvider";

const contactSchema = z.object({
  name: z.string().min(2, "Please enter your name"),
  email: z.string().email("Please enter a valid email address"),
  topic: z.enum(["sales", "support", "onboarding"]),
  message: z.string().min(10, "Please provide a brief message (at least 10 characters)"),
});

export default function ContactPage() {
  const toast = useToast();
  const [form, setForm] = useState({
    name: "",
    email: "",
    topic: "sales" as "sales" | "support" | "onboarding",
    message: "",
  });
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = contactSchema.safeParse(form);
    if (!parsed.success) {
      toast.warning("Required information is missing.", parsed.error.issues[0]?.message ?? "Please check your inputs.");
      return;
    }
    toast.success("Inquiry recorded.", `Thank you, ${form.name}.`);
    setSubmitted(true);
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <PublicHeader />

      <main className="mx-auto max-w-3xl px-4 py-14 lg:px-8">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Contact Simca Mail</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Questions about plans, custom domain onboarding, or technical support? Send us a message.
        </p>

        {submitted ? (
          <div className="mt-8 rounded-2xl border border-blue-200 bg-blue-50/50 p-8 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Inquiry recorded
              </h2>
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Thank you, {form.name}. Your {form.topic} inquiry has been captured locally.
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="mt-8 space-y-5 rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <label
                htmlFor="contact-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Full Name
              </label>
              <input
                id="contact-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="contact-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Work Email
              </label>
              <input
                id="contact-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="contact-topic"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Topic
              </label>
              <select
                id="contact-topic"
                value={form.topic}
                onChange={(e) =>
                  setForm({
                    ...form,
                    topic: e.target.value as "sales" | "support" | "onboarding",
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="sales">Sales &amp; Pricing</option>
                <option value="onboarding">Domain &amp; Team Onboarding</option>
                <option value="support">Technical Support</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="contact-message"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Message
              </label>
              <textarea
                id="contact-message"
                rows={4}
                required
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Send Message
            </button>
          </form>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
