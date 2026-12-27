# Personal Assistant Open — 1.0.0

Личный и семейный помощник в Telegram. Ведите запасы, заметки и одноразовые напоминания в личном или совместном пространстве. Выбирайте нужные разделы и собственные категории.

**Production: PA Open 1.0.0, ревизия 7.** Опубликован 27.12.2026; автоматическая проверка успешна. Реальная пользовательская приёмка отдельно. [Бот](https://t.me/Open_PersonalAssistant_Bot) · [Релиз](https://github.com/aether-me/personal-assistant-open/actions/runs/52136088728)

## Разработка
Node.js 22+ (включает SQLite для тестов). Из корня репозитория:

```sh
npm test
npm run build
npm install --prefix .qa-tools --no-audit --no-fund playwright@1.58.2 axe-core@4.10.3
npx --prefix .qa-tools playwright install chromium webkit
```

Для визуального стенда сохраните три файла miniapp из коммита be491ea в .qa-tools/before, затем запустите `node tests/visual-v1.cjs`. По умолчанию используется Chromium; QA_ENGINES=chromium,webkit проверяет оба движка; QA_SKIP_BASELINE=1 позволяет проверить только новую версию. Стенд локальный, использует исключительно синтетические данные и mock Telegram SDK. Скриншоты находятся в visual-qa/. CI делает это автоматически без секретов.

## Архитектура
Telegram Serverless, JavaScript, встроенная SQLite, статическая Mini App. Идентификация из проверенного платформой контекста, scoped SQL, append-only журнал запасов, уникальные ключи операций, версии записей, одноразовые приглашения, claim-before-send для напоминаний. Модули можно скрывать без удаления данных. Категории принадлежат пространству; личные записи и их счётчики доступны только автору. Прогноз по заданному расходу.

См. PRODUCT_SPEC.md, SECURITY.md, DEPLOYMENT.md, BACKUP.md, DECISIONS.md, PA-OPEN-1.0-RELEASE-REPORT.md. История реального запуска альфы: ALPHA-011-STATUS.md. Установка отдельного бота требует собственного конфигурационного URL в tgcloud/lib/appConfig.js и согласования с владельцем.

Тесты SQLite и браузерный mock не являются доказательством работы настоящего Telegram-клиента. Реальная приёмка и деплой — отдельно после разрешения.
