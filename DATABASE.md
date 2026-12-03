# База данных

В прототипе `workspace` создаёт личное пространство по уникальному `personal_key`, а `inventory` читает членство по проверенному Telegram ID при каждом запросе. Изменения запасов ограничены `workspace_id`, `id` и `version`; повторная запись с устаревшей версией отклоняется. Удаление пока мягкое. Схема должна быть применена через `tgcloud migrate` после `push`; проверка живой SQLite ожидается.

Первый кандидат — встроенная постоянная SQLite Telegram Serverless. `schema.js` описывает таблицы, `tgcloud migrate` применяет изменения отдельно от публикации кода. FK в runtime отключены: приложение обязано проверять существование родителей и удалять дочерние записи согласованно. Документация: https://core.telegram.org/bots/serverless/ .

| Сущность | Ключевые поля и ограничения |
| --- | --- |
| users | id, telegram_id UNIQUE, timezone, deleted_at |
| workspaces | id, owner_id, kind personal/shared, name, deleted_at |
| members | workspace_id, user_id UNIQUE, role owner/admin/member, status |
| permissions | workspace_id, user_id, section UNIQUE, can_read/can_write |
| invitations | token_hash UNIQUE, workspace_id, expires_at, uses/max_uses, revoked_at |
| categories | workspace_id, name, unit, archived_at |
| stocks | workspace_id, category_id, quantity_minor, daily_use_minor, cycle, version, deleted_at |
| movements | stock_id, actor_id, delta_minor, type, idempotency_key UNIQUE |
| thresholds | stock_id, days_before UNIQUE, enabled |
| reminders / notes | workspace_id, author_id, due/notify time or body, version, deleted_at |
| notification_events | subject, cycle/occurrence, recipient_id, due_at, status, dedupe_key UNIQUE |
| deliveries | event_id, recipient_id, attempt, status, message_id, error_code |

Начальная схема в коде содержит users, workspaces, members, stocks и отдельную `probes` для проверки персональной записи. Она ещё не покрывает полную таблицу. Количества — целые минимальные единицы, время — UTC. Для каждого чтения и записи нужны actor, членство и ограничение workspace. Уникальные индексы блокируют дубли, но не заменяют транзакцию нескольких операций.

До полноценных общих пространств проверить на тестовом боте: конкурентный update одного запаса, атомарность нескольких запросов SDK, CAS по `version`, восстановление после ошибки между операциями, экспорт/восстановление. Если платформа не обеспечивает целостность составных операций, сначала искать дизайн с одним атомарным SQL statement и компенсирующими шагами. Если этого недостаточно для публичных данных, обосновать минимальную управляемую внешнюю БД без постоянного сервера. Не объявлять тест успешным до реального прогона.

Миграции: `push`, просмотр плана `migrate --dry-run`, резервная копия, `migrate`, проверка чтения и восстановления на тестовой установке. Деструктивные изменения — отдельный выпуск.
