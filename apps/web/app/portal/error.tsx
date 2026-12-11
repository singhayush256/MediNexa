'use client';
import { RouteErrorFallback } from '@/components/ui/RouteBoundaries';
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteErrorFallback error={error} reset={reset} homeHref="/portal" homeLabel="Return to Patient Portal" />;
}
