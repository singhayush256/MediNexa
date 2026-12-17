## Summary
<!-- Describe the change and link any related issue -->

## Security & Data-Integrity Checklist
- [ ] No hardcoded secrets, credentials, patient IDs, or doctor IDs introduced
- [ ] No `localStorage` persistent auth tokens added
- [ ] `FieldEncryptionService` fails closed and uses dedicated `ENCRYPTION_KEY`
- [ ] No request bodies or PHI logged in audit events or application logs
- [ ] Authorization, tenant isolation (`facilityId`), and patient ownership verified on the backend
- [ ] File uploads enforce request-level size limits and `private, no-store` caching
- [ ] No fabricated clinical/doctor/prescription fallback content added
- [ ] Automated unit/regression tests added and passing (`npm test --workspace=@medinexa/api`)
- [ ] Lint and typecheck passing (`npm run lint --workspace=@medinexa/web`, `npx tsc --noEmit`)
