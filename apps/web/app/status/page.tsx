'use client';

import React, { useEffect, useState } from 'react';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';
import { Badge } from '@/components/ui/Badge';
import { getApiBaseUrl, fetchWithTimeout } from '@/lib/api-config';

export default function ServiceStatusPage() {
  const [status, setStatus] = useState<'CHECKING' | 'OPERATIONAL' | 'DEGRADED'>('CHECKING');

  useEffect(() => {
    let active = true;
    fetchWithTimeout(`${getApiBaseUrl()}/health`, {}, 5000)
      .then((r) => {
        if (active) setStatus(r.ok ? 'OPERATIONAL' : 'DEGRADED');
      })
      .catch(() => {
        if (active) setStatus('DEGRADED');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-14 space-y-6">
        <h1 className="text-3xl font-extrabold tracking-tight">Service Status</h1>
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-sm font-bold">Core API Health Endpoint</div>
            <div className="text-xs text-slate-500 mt-0.5">Live check against backend `/health`</div>
          </div>
          <Badge tone={status === 'OPERATIONAL' ? 'success' : status === 'CHECKING' ? 'neutral' : 'warning'} dot>
            {status}
          </Badge>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
