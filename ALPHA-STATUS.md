# Alpha v0.1.0 — deployment evidence

2026-12-22. Separate public bot: [@Open_PersonalAssistant_Bot](https://t.me/Open_PersonalAssistant_Bot), [Mini App](https://app9224565110.tgcloud.ai/). GitHub environment `telegram-test` points to this bot, not the family application. No other environment or external runtime used.

- [Preflight](https://github.com/aether-me/personal-assistant-open/actions/runs/51063154770): bot identity and empty database, revision 0.
- [Release](https://github.com/aether-me/personal-assistant-open/actions/runs/51063801167): 11 schema migrations, repeat migration no-op, real SQLite smoke (three synthetic actors, shared workspace, role checks, invitation replay, ledger concurrency, notes, reminders, isolation), published 17 modules, verified bot commands/menu and public HTML/JS HTTP responses.
- [Scheduler/security follow-up](https://github.com/aether-me/personal-assistant-open/actions/runs/51064561388): nine tests pass, three modules updated, real scheduled task execution confirmed by KV heartbeat. Deployed source commit `87c22b69c740c66aaf395cbc57837df8f630b9e3`.

## Remaining acceptance and constraints

- Synthetic IDs are not Telegram accounts; fixtures were soft-disabled. Real /start, verified Mini App initData via actual Telegram client, invitation between three real accounts and delivery of a notification to a real chat remain to be accepted. Scheduler execution is confirmed, delivery is not. The platform handles initData validation; no client-supplied identity is trusted.
- Telegram SQLite does not provide enabled foreign keys or documented multi-statement transactions; access and consistency are enforced by guarded statements, unique constraints and version checks. Ledger operations are single atomic SQL statements. No backup/restore procedure was demonstrated (initial DB was empty); do not run destructive migrations.
- Notifications claim a unique delivery first; ambiguous send outcomes are not auto-retried to prevent duplicates. No exactly-once Telegram delivery guarantee. One-off reminders only. Device timezone drives Mini App datetime input; UTC epoch stored. Revoked members cannot currently rejoin via a new invite without a restoration feature. Lists are capped at 500.
- Bot menu button is live; optional Telegram profile Main Mini App entry was not separately configured. No claim of full production acceptance until real account tests are done.

This status supplements older architecture and roadmap notes; deployed code, schema and current AGENTS.md take precedence over prototype-era notes.
