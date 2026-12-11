'use client';
import { RouteErrorFallback } from '@/components/ui/RouteBoundaries';
export default function SuperAdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteErrorFallback error={error} reset={reset} homeHref="/super-admin" homeLabel="Return to Platform Admin" />;
}
