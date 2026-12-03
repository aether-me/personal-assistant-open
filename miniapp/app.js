const status = document.querySelector('#status');
const probeButton = document.querySelector('#probe');
const probeResult = document.querySelector('#probe-result');
const webapp = window.Telegram?.WebApp;
if (!webapp?.Serverless?.call) {
  status.textContent = 'Откройте приложение из Telegram после развёртывания тестового бота.';
} else {
  webapp.ready();
  webapp.Serverless.call('health', {}, (error, result) => {
    status.textContent = error ? 'Не удалось проверить подключение.' :
      result?.ok ? 'Подключение и авторизация проверены.' : 'Неожиданный ответ сервера.';
    probeButton.disabled = !!error || result?.ok !== true;
  });
}

probeButton.addEventListener('click', () => {
  if (!webapp?.Serverless?.call) return;
  probeButton.disabled = true;
  probeResult.textContent = 'Записываем…';
  webapp.Serverless.call('databaseProbe', {}, (error, result) => {
    probeResult.textContent = error ? 'Ошибка записи в базу. Повторите попытку.' :
      Number.isSafeInteger(result?.visits) ? `Запись сохранена. Проверок: ${result.visits}.` : 'Неожиданный ответ базы.';
    probeButton.disabled = false;
  });
});
