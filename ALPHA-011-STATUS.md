# Alpha 0.1.1 stabilization
Base: deployed auth hotfix 99f73b1, revision 5, merged to main after owner confirmed actual Mini App login. Original type-only diagnostic did not observe a real request during its polling window. Removed temporary diagnostic logging; strict auth remains.

- Inventory: creation replay payload conflict, archived history access, no schema changes.
- Workspace: expired active selection fallback, fresh invite with member role and legacy token retirement, private bot confirmation callback. Bearer invite means whoever has the link may use it first; no predesignated recipient. A claim interrupted before membership write intentionally burns the invite; request a new one.
- Reminders: per-recipient delivery status, documented BotApiError 4xx classified as failed; ambiguous outcomes and stale claims require verification. No automatic resend. A cancellation racing the irreversible send cannot recall a message.
- Notes: stable sorting; visibility immutable.
- UI: archive history, notification result, fewer bootstrap requests, persistent workspace switch. Device timezone remains device-local.
- Backup: see BACKUP.md. No schema changes and no external infrastructure.
- Real account invitations, mobile Telegram UI and message delivery remain acceptance gates; browser SDK mock and synthetic actors are not real accounts.
