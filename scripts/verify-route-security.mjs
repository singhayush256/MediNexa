import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validation = require('../packages/validation/dist/index.js');

const {
  ALL_PERMISSIONS,
  ROLE_PERMISSIONS_MAP,
  ROUTE_SECURITY_REGISTRY,
  resolveRoutePolicy,
  isKnownPermission,
} = validation;

const ROOT = process.cwd();
const WEB_APP_DIR = path.join(ROOT, 'apps', 'web', 'app');
const API_SRC_DIR = path.join(ROOT, 'apps', 'api', 'src');

const EXPLICIT_PUBLIC_CONTROLLERS = new Set([
  'apps/api/src/health/health.controller.ts',
  'apps/api/src/location/location.controller.ts',
  'apps/api/src/common/docs/openapi.controller.ts',
]);

function walk(dir, matchFn, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, matchFn, out);
    } else if (matchFn(full)) {
      out.push(full);
    }
  }
  return out;
}

let failures = 0;

// 1. Verify every Next.js page.tsx route is explicitly classified
const pageFiles = walk(WEB_APP_DIR, (f) => path.basename(f) === 'page.tsx');
for (const file of pageFiles) {
  let route = file
    .slice(WEB_APP_DIR.length)
    .replace(/\\/g, '/')
    .replace(/\/page\.tsx$/, '');
  if (!route) route = '/';
  // Replace dynamic route segments like [id] with sample token for prefix matching
  const sampleRoute = route.replace(/\[([^\]]+)\]/g, 'sample-$1');
  const policy = resolveRoutePolicy(sampleRoute);
  if (!policy) {
    console.error(`[SECURITY GATE FAIL] Unclassified frontend route: ${route} (${path.relative(ROOT, file)})`);
    failures++;
  }
}

// 2. Verify every permission in ROUTE_SECURITY_REGISTRY is defined in ALL_PERMISSIONS
for (const policy of ROUTE_SECURITY_REGISTRY) {
  for (const perm of policy.requiredPermissions) {
    if (!isKnownPermission(perm)) {
      console.error(`[SECURITY GATE FAIL] Unknown permission '${perm}' referenced in route '${policy.pattern}'`);
      failures++;
    }
  }
}

// 3. Verify every permission in ALL_PERMISSIONS is mapped to at least one role
const mappedPerms = new Set(Object.values(ROLE_PERMISSIONS_MAP).flat());
for (const perm of ALL_PERMISSIONS) {
  if (!mappedPerms.has(perm)) {
    console.error(`[SECURITY GATE FAIL] Permission '${perm}' is not mapped to any role in ROLE_PERMISSIONS_MAP`);
    failures++;
  }
}

// 4. Verify every NestJS controller has explicit authorization or public classification
const controllerFiles = walk(API_SRC_DIR, (f) => f.endsWith('.controller.ts'));
for (const file of controllerFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (EXPLICIT_PUBLIC_CONTROLLERS.has(rel)) continue;

  const content = fs.readFileSync(file, 'utf8');
  const hasRoles = /@Roles\(/.test(content);
  const hasPerms = /@RequirePermissions\(/.test(content);
  const hasPublic = /@Public\(/.test(content);

  if (!hasRoles && !hasPerms && !hasPublic) {
    console.error(`[SECURITY GATE FAIL] Controller missing @Roles/@RequirePermissions/@Public: ${rel}`);
    failures++;
  }
}

if (failures > 0) {
  console.error(`\nRoute & Permission Security Gate failed with ${failures} violation(s).`);
  process.exit(1);
}

console.log(
  `[SECURITY GATE PASS] Verified ${pageFiles.length} frontend routes, ${controllerFiles.length} API controllers, and ${ALL_PERMISSIONS.length} permissions.`,
);
