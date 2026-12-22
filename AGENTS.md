# PA Open development rules
- Telegram Serverless only; use official @tgcloud/cli 0.3.0, documented SDK, never upload credentials.
- Trusted identity: verified ctx.initData.user from platform and auth_date; never use IDs from client for actor. Bot updates must come through platform.
- All resource reads/writes require active users, scoped workspace permissions, visibility and version checks. Never expose raw invitation tokens in logs.
- SQLite FK enforcement and multi-statement transactions are not exposed by platform. Preserve integrity with SQL predicates, unique constraints, append-only movement ledger and soft deletion. Never change schema destructively.
- Keep test/alpha bot separate from family PA. CI secret only in telegram-test job, never in pull request jobs.
- Before deployment run tests, build, fetch cloud snapshot, dry-run migration, apply only safe additive schema changes, verify schema and smoke tests, then push without force.
