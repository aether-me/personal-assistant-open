# База данных PA Open 1.0

Встроенная SQLite; schema.js — источник схемы (12 таблиц). Все количества в целых минимальных единицах, timestamps Unix epoch. FK не предполагаются: права и ссылки проверяются SQL-предикатами.

| Таблица | Назначение |
| --- | --- |
| users | уникальный Telegram ID, профиль, статус |
| user_settings | активное пространство, legacy timezone, enabled_modules JSON, onboarded_at |
| workspaces / members | owner, personal_key, kind, revoked_at, роли и флаги прав |
| workspace_invitations | уникальный digest, срок, отзыв |
| categories | workspace_id, kind stock/note, normalized_name, уникальность с архивом, archive |
| stocks | legacy category, category_id, начальное количество, единица, daily_use, минимум, версия, архив, creation_key |
| inventory_transactions | неизменяемые дельты, actor и уникальный operation_key |
| notes | workspace, author, visibility, category_id, creation_key, текст, версия, мягкое удаление |
| reminders | workspace, author, visibility, due_at, status, creation_key, version |
| notification_deliveries | уникальная пара (reminder, recipient, version), статус/message_id |
| probes | историческая диагностика |

Баланс запаса = исходное количество + сумма ledger; отрицательные остатки блокируются одним условным INSERT. Для изменений метаданных используется версия. Создание заметок/напоминаний поддерживает необязательный ключ операции (новый клиент всегда отправляет). Старый клиент сохраняет прежний контракт.

Миграция 0.1.1 -> 1.0 только аддитивна: categories; enabled_modules и onboarded_at (sentinel -1 для существующих, NULL для новых), category_id, creation_key и индексы. backfillV1 обрабатывает ограниченные батчи, уникальное нормализованное имя и условное обновление, повторный запуск безопасен. Архивные запасы тоже переносятся; legacy category сохраняется. Для старого кода, который не знает category_id, сохраняется fallback; повторный релиз после rollback требует сверки legacy. Содержимое и история не удаляются. См. DEPLOYMENT.md.
