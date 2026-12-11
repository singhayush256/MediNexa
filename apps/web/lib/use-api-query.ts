'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { getApiBaseUrl, fetchWithTimeout } from './api-config';

export interface UseApiQueryState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  isStale: boolean;
  refetch: () => Promise<void>;
}

/**
 * Centralized typed API query hook with HttpOnly cookie support,
 * timeout protection, stale indication, and zero fake data fallback.
 */
export function useApiQuery<T>(
  path: string | null,
  options?: { timeoutMs?: number; enabled?: boolean },
): UseApiQueryState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path && options?.enabled !== false));
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState<boolean>(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refetch = useCallback(async () => {
    if (!path || options?.enabled === false) return;
    setLoading(true);
    setError(null);

    try {
      const apiUrl = getApiBaseUrl();
      const token =
        typeof window !== 'undefined'
          ? localStorage.getItem('medinexa_token') || localStorage.getItem('token')
          : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetchWithTimeout(
        `${apiUrl}${path}`,
        { credentials: 'include', headers },
        options?.timeoutMs ?? 6000,
      );

      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }

      const json = (await res.json()) as T;
      if (mountedRef.current) {
        setData(json);
        setIsStale(false);
      }
    } catch (err: any) {
      if (mountedRef.current) {
        setError(err?.message || 'Unable to load data from server.');
        setIsStale(true);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [path, options?.enabled, options?.timeoutMs]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { data, loading, error, isStale, refetch };
}
