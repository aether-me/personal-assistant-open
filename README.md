# Personal Assistant Open — Alpha 0.1.1
Мобильный персональный помощник в Telegram: личные и совместные пространства, запасы, заметки и одноразовые напоминания. Backend, SQLite, Mini App и cron работают на Telegram Serverless.

## Development
Node.js 22+ (SQLite test runner), `npm test`, `npm run build`. CLI: official `@tgcloud/cli@0.3.0`. Use the separate PA Open bot and an environment secret named TGCLOUD_TOKEN; never commit credentials.

## Architecture
`tgcloud/endpoints` accepts only platform-verified Telegram Mini App initData. `lib/workspaces.js` validates actor, membership and permissions. Owner is authoritative on workspace, member rows encode shared access. The inventory ledger applies one conditional INSERT per operation; stock balance is initial quantity plus the sum of ledger changes. Unique operation keys prevent duplicate movements. Notes and reminders scope personal visibility to their author. SQLite FK enforcement and multi-statement transactions are not available in the documented platform; use SQL constraints, single-statement writes and soft deletion. Cron checks due reminders each minute; delivery is claimed before send and ambiguous sends are not automatically retried to avoid duplicates.

## Alpha limitations
- One-time bearer invitations expire after 24 hours; used/revoked tokens cannot be reused. A revoked member can rejoin with a fresh one-time invitation as MEMBER. Interrupted acceptance burns the invite safely.
- Shared workspace deletion is soft; no automatic purge of existing data.
- Reminders use device-local time converted to UTC; settings store timezone. Telegram does not guarantee precise or exactly-once delivery; ambiguous attempts require a new reminder or reschedule.
- No AI, devices, payments or external runtime. Real Telegram-client authentication and live notification delivery must be validated before declaring all acceptance criteria passed.

See SECURITY.md, DEPLOYMENT.md, BACKUP.md and ALPHA-011-STATUS.md. The test suite uses real local SQLite and synthetic users; it is not proof of actual Telegram accounts or delivery.

## Release evidence
[Alpha 0.1.1 CI and deployment](https://github.com/aether-me/personal-assistant-open/actions/runs/51084921621): 17/17 tests, mobile mock SDK browser QA, real SQLite synthetic smoke, verified logical backup of 11 tables, revision 6. [Real delivery acceptance](https://github.com/aether-me/personal-assistant-open/actions/runs/51085329250) is separate from simulated tests.
