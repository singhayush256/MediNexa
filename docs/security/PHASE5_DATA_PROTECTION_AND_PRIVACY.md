# MediNexa — Phase 5 Privacy Threat Model & Data Protection Architecture

> **Date:** 2026-12-11  
> **Branch:** `startup/production-hardening`  
> **Migration:** `database/prisma/migrations/20261211170000_phase5_data_protection_and_quarantine/migration.sql`  
> **Note:** Encryption at rest/in transit and access controls reduce technical risk, but do **not** by themselves constitute legal/regulatory certification (HIPAA/DPDP/DISHA) without organizational governance, BAAs, and staging/production operational audits.

## 1. Private Medical Storage Lifecycle

```text
UPLOAD
  │  (Size <= 25MB, MIME + magic-byte check, filename sanitization, encounter/admission ownership check)
  ▼
QUARANTINED (default DB state; publicUrl = null)
  │
  ├──► SCANNING (ClamAV zINSTREAM or HTTP AV scanner)
  │       ├── Infected / invalid ──► REJECTED (HTTP 400, not stored)
  │       └── Scanner unreachable & REQUIRE_MALWARE_SCAN=false ──► QUARANTINED (downloads blocked)
  │
  ▼
CLEAN (scannedAt + scanEngine recorded)
  │
  ▼
AUTHORIZED ACCESS
  ├── Direct stream: Cache-Control: no-store, no-cache, must-revalidate, private + X-Content-Type-Options: nosniff
  └── Signed URL: bounded TTL (30s–900s) + AttachmentAudit log
```

## 2. Privacy Threat Model

| Threat | Mitigation Implemented | Residual / Operational Requirement |
|---|---|---|
| **IDOR on Attachment Association** | `uploadAttachment()` verifies `patientId`, `facilityId`, `encounterId`, and `admissionId` ownership before storage upload. | Enforce PostgreSQL RLS / staging negative integration tests. |
| **Unscanned / Infected File Download** | `getFileStream()` and `getSignedDownloadUrl()` enforce `scanStatus === 'CLEAN'`. | Enable `REQUIRE_MALWARE_SCAN=true` with live ClamAV in staging/prod. |
| **Orphan Storage Objects** | `storageProvider.deleteFile()` runs if `fileAttachment.create()` fails. | Schedule periodic bucket reconciliation sweep in ops. |
| **Destruction of Medico-Legal Records** | `legalHold` flag blocks `deleteAttachment()`; default `retentionUntil` set on upload. | Configure org-specific legal retention policy schedules. |
| **PHI Leakage in Logs & Caches** | Masked ABHA numbers (`****9012`), removed patient names/allergens/emails from standard logs; `Cache-Control: no-store, private` on downloads. | Audit third-party APM/error trackers in staging so request bodies are scrubbed. |
| **Emergency Unassigned Chart Access** | `breakGlassAccess()` requires clinician/admin role + >=10-char clinical justification and writes immutable `AuditEvent`. | Periodic compliance review of `BREAK_GLASS_PHI_ACCESS` events. |
