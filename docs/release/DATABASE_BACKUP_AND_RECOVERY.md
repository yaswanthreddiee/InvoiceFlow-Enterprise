# Database Backup & Recovery Guide

## 1. Backup Architecture
Finalized invoices, immutable snapshots (`invoice_snapshots`), payment ledger records (`payments`, `payment_allocations`), dynamic template versions, and audit logs reside in PostgreSQL 16+. Generated PDFs and uploaded files reside in private Object Storage (S3 / MinIO) or `LOCAL_PRIVATE` storage volume. **Both** databases and object storage buckets must be backed up on matching schedules.

---

## 2. Implemented Backup & Restore Scripts

### PostgreSQL Backup (`infrastructure/scripts/backup-postgres.sh`)
- Uses `pg_dump --format=custom --no-owner --no-privileges` into compressed custom archive format (`invoice_app_YYYYMMDD_HHMMSS.dump`).
- Computes SHA-256 integrity checksum (`*.dump.sha256`).
- Prunes archives older than `BACKUP_RETENTION_DAYS` (default `30` days).

Example automated daily cron (run on secure backup host / admin bastion):
```cron
0 2 * * * DATABASE_URL="postgresql://backup_ro:SECRET@db-host:5432/invoice_app?sslmode=require" BACKUP_RETENTION_DAYS=30 /opt/invoiceApp/infrastructure/scripts/backup-postgres.sh /var/backups/invoiceapp >> /var/log/invoiceapp-backup.log 2>&1
```

### PostgreSQL Restore (`infrastructure/scripts/restore-postgres.sh`)
- Verifies `.sha256` checksum if present before touching target DB.
- Runs `pg_restore --clean --if-exists --no-owner --no-privileges` into `TARGET_DATABASE_URL` (restore to a separate staging DB first before swapping production!).

### File Storage Backup
- **Amazon S3 / GCS:** Enable bucket versioning + Cross-Region Replication (CRR) or scheduled `aws s3 sync s3://invoice-app-private s3://invoice-app-backups/files` to an immutable backup bucket.
- **MinIO:** Mirror bucket continuously via `mc mirror --watch` to secondary storage.

---

## 3. Recovery Verification Results

- **Embedded PostgreSQL (`PGlite`) Dump/Restore Automated Test:** Verified in `backend/src/test/workflowsAndBackup.test.ts` (`Database Backup & Restore Verification` — PASS, `2285ms`):
  - Populated source database with full schema + invoice/payment test records, dumped data archive via `pg.dumpDataDir('gzip')`, initialized a completely fresh target database from that archive, and queried identical invoice counts and finalized invoice numbers across both databases.
- **External `pg_dump` / `pg_restore` Shell Script Verification:** **BLOCKED on verification host** (`pg_dump` / `pg_restore` / `psql` binaries are not installed locally). Scripts were statically reviewed and must be verified against a separate staging PostgreSQL database prior to production go-live.
