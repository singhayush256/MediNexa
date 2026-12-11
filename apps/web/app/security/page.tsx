import type { Metadata } from 'next';
import { ShieldCheck, Lock, FileCheck2, KeyRound } from 'lucide-react';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';

export const metadata: Metadata = {
  title: 'Security & Trust Center | MediNexa',
  description:
    'Learn how MediNexa protects healthcare data with tenant isolation, private quarantine-gated storage, audit trails, and role-based access control.',
  alternates: { canonical: '/security' },
};

const CONTROLS = [
  {
    icon: ShieldCheck,
    title: 'Multi-Tenant Facility Isolation',
    desc: 'Every clinical, financial, and operational query is scoped by authenticated organization and hospital facility context with deny-by-default RBAC.',
  },
  {
    icon: Lock,
    title: 'Private Medical Storage & Quarantine',
    desc: 'Uploaded clinical documents enter a quarantine lifecycle (UPLOAD → QUARANTINED → SCANNING → CLEAN) and are served only via authorized streams or short-lived signed URLs.',
  },
  {
    icon: KeyRound,
    title: 'Session Security & MFA',
    desc: 'HttpOnly cookie session support, refresh token rotation with reuse detection, TOTP MFA for privileged roles, and explicit break-glass access auditing.',
  },
  {
    icon: FileCheck2,
    title: 'Clinical Record Integrity',
    desc: 'Clinician-signed notes are immutable once finalized; subsequent updates create versioned amendments with author and timestamp attribution.',
  },
];

export default function SecurityCenterPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-3 max-w-3xl">
          <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
            Security &amp; Trust Center
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight">Security built for healthcare workflows</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            MediNexa enforces technical access controls, audit logging, and private storage isolation. Formal regulatory or third-party compliance certifications are never claimed without independent external audit evidence.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {CONTROLS.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <Icon className="w-5 h-5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <h2 className="text-base font-bold">{c.title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{c.desc}</p>
              </div>
            );
          })}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
