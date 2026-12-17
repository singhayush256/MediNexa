'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

export default function PatientLegacyLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute
      allowedRoles={['PATIENT']}
      loadingMessage="Verifying Patient Portal Session..."
    >
      {children}
    </ProtectedRoute>
  );
}
