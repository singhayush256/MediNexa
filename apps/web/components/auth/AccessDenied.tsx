'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { getAuthorizedDashboardForRole } from '@/lib/auth-session';

interface AccessDeniedProps {
  roleCode?: string | null;
  title?: string;
  message?: string;
}

export function AccessDenied({
  roleCode,
  title = 'Access Restricted',
  message = 'You do not have the required permissions to view this resource.',
}: AccessDeniedProps) {
  const homeHref = roleCode ? getAuthorizedDashboardForRole(roleCode) : '/login';

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 rounded-3xl p-8 text-center shadow-xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center mb-4">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">{title}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">{message}</p>
        <Link
          href={homeHref}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Authorized Portal
        </Link>
      </div>
    </div>
  );
}
