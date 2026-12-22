# Alpha 0.1.1 stabilization
Base: deployed auth hotfix 99f73b1, revision 5, merged to main after owner confirmed actual Mini App login. Original type-only diagnostic did not observe a real request during its polling window. Removed temporary diagnostic logging; strict auth remains.

- Inventory: creation replay payload conflict, archived history access, no schema changes.
- Workspace: expired active selection fallback, fresh invite with member role and legacy token retirement, private bot confirmation callback. Bearer invite means whoever has the link may use it first; no predesignated recipient. A claim interrupted before membership write intentionally burns the invite; request a new one.
- Reminders: per-recipient delivery status, documented BotApiError 4xx classified as failed; ambiguous outcomes and stale claims require verification. No automatic resend. A cancellation racing the irreversible send cannot recall a message.
- Notes: stable sorting; visibility immutable.
- UI: archive history, notification result, fewer bootstrap requests, persistent workspace switch. Device timezone remains device-local.
- Backup: see BACKUP.md. No schema changes and no external infrastructure.
- Real account invitations, mobile Telegram UI and message delivery remain acceptance gates; browser SDK mock and synthetic actors are not real accounts.

## Deployment evidence
22 Dec 2026: [release run](https://github.com/aether-me/personal-assistant-open/actions/runs/51084921621) passed all jobs. Verified deployed Alpha baseline revision 5, no schema differences, 17/17 tests, mobile mock SDK QA, logical KV backup (11 tables, exact readback), 3 synthetic actors against actual Telegram SQLite (including rejoin/archive), published revision 6 with 19 modules; webhook in sync. Source commit `c904370d54e8fa071f644fe227c304cd28dffb87`. The [live delivery workflow](https://github.com/aether-me/personal-assistant-open/actions/runs/51085329250) uses only the sole active real registered account, if unique, creates one explicitly labeled personal test reminder and observes real cron; it does not deploy code or log identifiers.
