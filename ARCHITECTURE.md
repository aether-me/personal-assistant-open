# Архитектура PA Open 1.0

Telegram Serverless остаётся единственной прикладной инфраструктурой: JavaScript ES modules, sdk, встроенная SQLite, Bot API, endpoints и статика Mini App. Node и Playwright используются только для разработки/QA. Внешних серверов либо баз не добавлено.

- tgcloud/endpoints: workspace (bootstrap, membership, preferences), inventory, notes, reminders, categories. Актор проверяется из платформенного ctx.initData, не из тела запроса.
- tgcloud/lib: access, workspaces (права, приглашения), categories (нормализация, scoped CRUD, категорийные счётчики), stockService (журнал и прогноз), content (видимость и версии), storage (SQL/коды ошибок), backup, migrateV1 (операторские процедуры). category_id сохраняется вместе с legacy category для совместимости; authoritative имя — категория.
- tgcloud/handlers: Telegram-команды и подтверждение приглашений. Конфигурация публичного URL в appConfig.js.
- tgcloud/tasks/dueReminders: встроенный cron каждую минуту, до 25 пар за запуск; claim-before-send и проверка прав. Нет автоматического retry неоднозначной отправки.
- miniapp: индекс, чистый JS с централизованным рендером, локализацией, нативным dialog, токены CSS и Telegram theme/safe-area. Модули скрываются настройкой; workspace ID фиксируется в форме, результаты устаревших загрузок отбрасываются.
- tests: реальные серверные модули с SQLite in-memory и эмуляцией sdk, mock UI, 4 viewport/2 темы; миграция старой схемы, snapshot/restore; никаких реальных аккаунтов.

Справка: https://core.telegram.org/bots/serverless/ и https://core.telegram.org/bots/webapps. Не предполагаем недокументированные транзакции/FK, ограничения физического бэкапа или SLA. Новый релиз требует отдельного cloud dry-run, тестовой базы и разрешения.
