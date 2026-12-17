'use client';

import React from 'react';
import { MediNexaChatWidget } from '@/components/ai/MediNexaChatWidget';
import { PortalSidebar } from '@/components/portal/PortalSidebar';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute
      allowedRoles={['PATIENT']}
      loadingMessage="Loading Patient Portal Session..."
    >
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617] text-slate-900 dark:text-slate-100">
        <PortalSidebar />
        <div className="lg:pl-64 min-w-0 flex flex-col min-h-dvh">
          <main className="flex-1 pt-14 lg:pt-0 min-w-0">{children}</main>
        </div>
        <MediNexaChatWidget />
      </div>
    </ProtectedRoute>
  );
}
