'use client';

import React from 'react';
import Link from 'next/link';
import { LoadingSkeleton, ErrorRetryState } from './StateFeedback';

export function RouteLoadingFallback({ label = 'Loading workspace...' }: { label?: string }) {
  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-4">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</p>
      <LoadingSkeleton rows={5} />
    </div>
  );
}

export function RouteErrorFallback({
  error,
  reset,
  homeHref = '/dashboard',
  homeLabel = 'Return to Workspace',
}: {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  return (
    <div className="p-4 sm:p-8 max-w-2xl mx-auto space-y-4">
      <ErrorRetryState
        title="Something went wrong loading this view"
        message={error?.message || 'An unexpected rendering or network error occurred.'}
        onRetry={reset}
      />
      <div>
        <Link
          href={homeHref}
          className="inline-flex items-center px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          {homeLabel}
        </Link>
      </div>
    </div>
  );
}
