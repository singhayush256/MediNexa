import { getApiBaseUrl, fetchWithTimeout } from './api-config';

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: ApiFetchOptions = {},
): Promise<{ ok: boolean; status: number; data?: T; message?: string }> {
  const maxRetries = options.retries ?? 1;
  const timeoutMs = options.timeoutMs ?? 45000;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const baseUrl = getApiBaseUrl();

      let url = endpoint;
      if (!endpoint.startsWith('http')) {
        if (endpoint.startsWith('/api/v1')) {
          url = baseUrl.endsWith('/api/v1')
            ? `${baseUrl}${endpoint.replace('/api/v1', '')}`
            : `${baseUrl}${endpoint}`;
        } else if (endpoint.startsWith('/')) {
          url = `${baseUrl}${endpoint}`;
        } else {
          url = `${baseUrl}/${endpoint}`;
        }
      }

      let token: string | null = null;
      let csrfToken: string | null = null;
      if (typeof window !== 'undefined') {
        token =
          localStorage.getItem('medinexa_token') ||
          localStorage.getItem('token') ||
          (typeof document !== 'undefined'
            ? document.cookie.match(/medinexa_token=([^;]+)/)?.[1] || null
            : null);
        if (typeof document !== 'undefined') {
          csrfToken = document.cookie.match(/medinexa_csrf=([^;]+)/)?.[1] || null;
        }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      };

      if (token && !headers['Authorization']) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const method = (options.method || 'GET').toUpperCase();
      if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method) && !headers['X-CSRF-Token']) {
        headers['X-CSRF-Token'] = decodeURIComponent(csrfToken);
      }

      const { timeoutMs: _, retries: __, ...fetchInit } = options;

      const response = await fetchWithTimeout(
        url,
        {
          credentials: 'include',
          ...fetchInit,
          headers,
        },
        timeoutMs,
      );

      const contentType = response.headers.get('content-type') || '';
      let responseData: any = null;

      if (contentType.includes('application/json')) {
        responseData = await response.json();
      } else {
        const textContent = await response.text();
        if (!response.ok) {
          // If server is 503 or 502 (e.g. Render waking up), retry if attempts remain
          if ((response.status === 502 || response.status === 503) && attempt < maxRetries) {
            await new Promise((res) => setTimeout(res, 2000));
            continue;
          }
          return {
            ok: false,
            status: response.status,
            message: 'Unable to connect to MediNexa API.',
          };
        }
        responseData = textContent;
      }

      if (!response.ok) {
        if ((response.status === 502 || response.status === 503) && attempt < maxRetries) {
          await new Promise((res) => setTimeout(res, 2000));
          continue;
        }
        const errMsg =
          responseData?.message || responseData?.error || 'Unable to connect to MediNexa API.';
        return {
          ok: false,
          status: response.status,
          message: Array.isArray(errMsg) ? errMsg.join(', ') : errMsg,
        };
      }

      return {
        ok: true,
        status: response.status,
        data: responseData as T,
      };
    } catch (err: any) {
      if (attempt < maxRetries && (err.name === 'AbortError' || err.message?.includes('timed out'))) {
        await new Promise((res) => setTimeout(res, 2000));
        continue;
      }
      return {
        ok: false,
        status: 500,
        message: err.message || 'Unable to connect to MediNexa API.',
      };
    }
  }

  return {
    ok: false,
    status: 504,
    message: 'Server connection timed out after multiple attempts.',
  };
}

export async function refreshAuthToken(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const refreshToken = localStorage.getItem('medinexa_refresh_token');
  const token = localStorage.getItem('medinexa_token') || localStorage.getItem('token');
  if (!refreshToken && !token) return false;

  try {
    const res = await apiFetch<{ accessToken: string; refreshToken?: string; user: any }>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
      retries: 0,
    });
    if (res.ok && res.data?.accessToken) {
      localStorage.setItem('medinexa_token', res.data.accessToken);
      localStorage.setItem('token', res.data.accessToken);
      if (res.data.refreshToken) {
        localStorage.setItem('medinexa_refresh_token', res.data.refreshToken);
      }
      if (res.data.user) {
        localStorage.setItem('medinexa_user', JSON.stringify(res.data.user));
      }
      return true;
    }
  } catch {}
  return false;
}

export async function performLogout(allSessions = false): Promise<void> {
  if (typeof window === 'undefined') return;
  const refreshToken = localStorage.getItem('medinexa_refresh_token');
  try {
    await apiFetch('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken, allSessions }),
      retries: 0,
    });
  } catch {}
  localStorage.removeItem('medinexa_token');
  localStorage.removeItem('token');
  localStorage.removeItem('medinexa_refresh_token');
  localStorage.removeItem('medinexa_user');
  if (typeof document !== 'undefined') {
    document.cookie = 'medinexa_token=; Max-Age=0; path=/;';
    document.cookie = 'refreshToken=; Max-Age=0; path=/;';
  }
}

