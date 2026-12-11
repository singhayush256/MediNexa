'use client';
import { RouteErrorFallback } from '@/components/ui/RouteBoundaries';
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteErrorFallback error={error} reset={reset} homeHref="/dashboard" homeLabel="Return to Dashboard" />;
}
