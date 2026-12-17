import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { resolveRoutePolicy, isRouteAuthorizedForUser } from '@medinexa/validation';

function decodeJwtPayloadEdge(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow Next.js internals, API routes, and static files
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/icon.svg' ||
    pathname === '/apple-icon.png' ||
    /\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|woff2?)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  const policy = resolveRoutePolicy(pathname);

  // Deny-by-default: unclassified routes are blocked
  if (!policy) {
    return NextResponse.redirect(new URL('/unauthorized', request.url));
  }

  if (policy.mode === 'PUBLIC' || policy.mode === 'AUTH_ONLY') {
    return NextResponse.next();
  }

  // Protected route: require session token cookie
  const token =
    request.cookies.get('medinexa_token')?.value ||
    request.cookies.get('medinexa_access_token')?.value;

  if (!token) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  const payload = decodeJwtPayloadEdge(token);
  if (!payload) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Reject expired JWTs at the edge
  if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    loginUrl.searchParams.set('reason', 'expired');
    return NextResponse.redirect(loginUrl);
  }

  const roleCode = payload.roleCode || payload.role?.code || payload.role;
  const authorized = isRouteAuthorizedForUser(pathname, {
    roleCode,
    permissions: Array.isArray(payload.permissions) ? payload.permissions : undefined,
  });

  if (!authorized) {
    return NextResponse.redirect(new URL('/unauthorized', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
