# Визуальная приёмка PA Open 1.0

27.12.2026. Данные синтетические, Telegram SDK имитируется только в браузерном стенде. Снимки старой версии получены из `be491ea`, новой — из release candidate. Полный каталог создаётся скриптом `tests/visual-v1.cjs` (`visual-qa/`), не содержит пользовательских данных.

Первый полный успешный CI: [run 52132242909](https://github.com/aether-me/personal-assistant-open/actions/runs/52132242909).

- [Chromium — 164 PNG](https://github.com/aether-me/personal-assistant-open/actions/runs/52132242909/artifacts/17984689991)
- [WebKit — 164 PNG](https://github.com/aether-me/personal-assistant-open/actions/runs/52132242909/artifacts/17985560458)

Имена файлов: `движок-before/after-ширина-тема-экран.png`. Основные экраны `home`, `inventory`, `notes`, `reminders`, `spaces`, `settings` присутствуют до и после в 4 ширинах и двух темах; дополнительные — empty, form, onboarding, note-detail, invite и keyboard-viewport. Последние прогоны доступны в [Actions](https://github.com/aether-me/personal-assistant-open/actions/workflows/pa-open-v1-qa.yml). Артефакты CI имеют ограниченный срок хранения; скрипт позволяет повторить проверку.
