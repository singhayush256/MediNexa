'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

export default function HospitalLegacyLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute loadingMessage="Verifying Hospital Management Clearance...">
      {children}
    </ProtectedRoute>
  );
}
