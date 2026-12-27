# Backup and recovery — 1.0

Alpha 0.1.1 backup format 1: 11 tables. Candidate 1.0 format 2: 12 tables including categories, plus user_settings fields, category_id and content creation keys. Verify backup before migration using old code. After additive schema change use format 2. A format 1 archive must be restored against the old schema on an isolated copy then upgraded, not passed to format 2 validator.

The official Telegram Serverless documentation exposes raw SQL and KV, but no confirmed physical SQLite export, point-in-time restore or separate database instance. One SELECT produces a consistent logical statement snapshot, including soft deleted records, consumed invites and delivery deduplication. KV chunks are checked by exact readback and manifest committed last; TTL 7 days; bounded at 240,000 UTF-16 code units. This is not external disaster recovery. No payload in logs. No automatic backup schedule or public export.

Tests reconstruct independent SQLite schema/indexes, restore all rows and compare values, run integrity_check; another test upgrades a real v0.1.1 schema copy with additive DDL. Actual Telegram CLI schema diff / physical restore not established; separate authorized bot is required for cloud rehearsal. Never test restore on the only live database. Reconcile notification deliveries before reactivation, never automatically resend ambiguous deliveries.
