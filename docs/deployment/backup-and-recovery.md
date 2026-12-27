# MediNexa Database Backup & Disaster Recovery Runbook

**Target RPO (Recovery Point Objective):** ≤ 15 Minutes (≤ 5 Minutes with Neon PITR)  
**Target RTO (Recovery Time Objective):** ≤ 60 Minutes  
**See also:** [Infrastructure, DevSecOps & Reliability Runbook](../ops/PHASE9_INFRASTRUCTURE_AND_DEVSECOPS.md)

---

## 1. Backup Schedule & Encryption Policy

| Backup Tier | Frequency | Retention | Storage & Encryption |
|---|---|---|---|
| **Continuous WAL / PITR** | Continuous / 5–15 min | 7–30 Days | Managed Neon PostgreSQL PITR + TLS |
| **Daily Logical Snapshot** | Daily (`pg_dump -F c`) | 30 Days | AES-256 encrypted archive in isolated offsite R2/S3 bucket |
| **Weekly Historical Archive** | Weekly | 12 Months | Cold immutable archival storage |
| **Object Storage (`medinexa-vault`)** | Continuous | 3+ Years (Statutory) | Bucket versioning + cross-region replication + Object Lock |

> [!CAUTION]
> **Never commit database dumps (`.sql`, `.dump`, `.tar`, `.bak`) or log `DATABASE_URL` / passphrases.** Always verify `.gitignore` excludes backup files.

---

## 2. On-Demand Encrypted Backup Procedure

```bash
#!/bin/bash
set -euo pipefail

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/var/backups/medinexa"
BACKUP_FILE="${BACKUP_DIR}/medinexa_prod_${TIMESTAMP}.dump"
ENCRYPTED_FILE="${BACKUP_FILE}.enc"

mkdir -p "${BACKUP_DIR}"

# 1. Custom-format compressed dump (uses unpooled DIRECT_URL/DATABASE_URL)
pg_dump "${DATABASE_URL}" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="${BACKUP_FILE}"

# 2. Symmetric AES-256 encryption before offsite transfer
gpg --batch --yes --symmetric --cipher-algo AES256 \
  --passphrase "${BACKUP_ENCRYPTION_PASSPHRASE}" \
  --output "${ENCRYPTED_FILE}" \
  "${BACKUP_FILE}"

# 3. Upload encrypted archive to isolated disaster recovery bucket
aws s3 cp "${ENCRYPTED_FILE}" \
  "s3://${DISASTER_RECOVERY_BUCKET}/database/daily/medinexa_prod_${TIMESTAMP}.dump.enc" \
  --endpoint-url "https://${CLOUDFLARE_R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

# 4. Remove plaintext dump locally
rm -f "${BACKUP_FILE}"
```

---

## 3. Isolated Restoration Protocol

> [!CAUTION]
> **Restore Isolation Rule:** Never run `pg_restore --clean` against an active production database. Always restore into an isolated recovery database or Neon PITR branch (`RESTORE_TARGET_DATABASE_URL`) first.

```bash
# 1. Decrypt and stream directly to pg_restore without writing plaintext dump to disk
gpg --batch --yes --decrypt --passphrase "${BACKUP_ENCRYPTION_PASSPHRASE}" "${ENCRYPTED_FILE}" \
  | pg_restore --dbname="${RESTORE_TARGET_DATABASE_URL}" --clean --if-exists --no-owner --no-privileges

# 2. Verify Prisma migration alignment
npx prisma migrate status --schema=database/prisma/schema.prisma
```

### Post-Restore Integrity Verification Queries
```sql
SELECT 'organizations' AS table_name, count(*) AS total FROM organizations
UNION ALL SELECT 'facilities', count(*) FROM facilities
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'patients', count(*) FROM patients
UNION ALL SELECT 'appointments', count(*) FROM appointments
UNION ALL SELECT 'inpatient_admissions', count(*) FROM inpatient_admissions;

-- Foreign key integrity check (must return 0 rows)
SELECT a.id FROM appointments a LEFT JOIN patients p ON a.patient_id = p.id WHERE p.id IS NULL;
```

---

## 4. Historical Drill Evidence (2026-11-01 Isolated Staging Drill)
- **Target:** Isolated test instance (`medinexa_restore_test`), 145 MB encrypted archive.
- **Measured Timings:** Download `18s` -> GPG decrypt `4s` -> `pg_restore` `42s` -> verification queries `3s` (**Total RTO: 67s**; RPO ~7m).
- **Note:** Production Neon PITR + staging restore validation must still be re-executed whenever schema migrations advance (see [Final Production Audit](../release/FINAL_PRODUCTION_AUDIT.md)).
