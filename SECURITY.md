# Security Policy (`SECURITY.md`)

## Reporting a Vulnerability
If you discover a security vulnerability or potential PHI exposure in MediNexa, please report it privately to the MediNexa Security Team rather than opening a public GitHub issue.

- **Do not** include real patient data (PHI/PII), production credentials, or exploit payloads in public issues or pull requests.
- Include steps to reproduce, affected files/endpoints, and potential impact.

## Security Architecture Highlights
- **Session Security:** HttpOnly cookie sessions, CSRF protection, and atomic refresh-token rotation with replay family revocation.
- **Data Protection:** Dedicated AES-256-GCM `ENCRYPTION_KEY` (fail-closed) and PHI-free structured security audit logging.
- **Tenant & Patient Isolation:** Server-side `HospitalTenantGuard`, RBAC permissions, and patient ownership verification.
- **Document Security:** Request-level upload size limits, signature/MIME validation, malware scanning lifecycle, and `private, no-store` cache headers.
