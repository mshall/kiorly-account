# Huawei Egypt production overlay (gated)

- Provider: Huawei Cloud
- Region code claimed: `af-north-1` (AF-Cairo) — **validate against the live tenant** before any apply
- Issuer candidate: `https://account.eg.kiorly.com/realms/kiorly-consumer`
- AWS fallback: forbidden
- Huawei TEST site: forbidden
- `enabled: false` in `config/placement.json` until founderApprovalRef + capacity evidence

This directory is packaging only. `identity plan --env production --market EG` is read-only. `identity promote` refuses until `enabled: true` and `--approval-ref`.

Legal review (NEEDS_HUMAN): data at rest, support access, logs, backups, SMS/WhatsApp processing residency.

Quotas, AZ count, CCE vs VM, RDS-for-PostgreSQL version: **UNVERIFIED** without Huawei tenant read.
