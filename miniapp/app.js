const webapp = window.Telegram?.WebApp;
const $ = selector => document.querySelector(selector);
const status = $('#status');
const form = $('#stock-form');
let workspaceId = null;
let rows = [];
let editing = null;

function call(name, input = {}) {
  return new Promise((resolve, reject) => webapp.Serverless.call(name, input, (error, value) => {
    if (error) reject(error);
    else resolve(value);
  }));
}
function errorText(error) {
  return error?.type === 'ENDPOINT_ERROR' ? error.message : 'Не удалось связаться с сервером. Повторите попытку.';
}
function render() {
  const list = $('#stocks');
  list.replaceChildren();
  $('#empty').hidden = rows.length > 0;
  $('#empty').textContent = 'Пока нет запасов. Добавьте первый.';
  for (const stock of rows) {
    const item = document.createElement('li');
    const details = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = stock.name;
    const caption = document.createElement('small');
    caption.textContent = `${stock.category} · остаток ${stock.quantity} · ${stock.daysLeft === null ? 'прогноз неизвестен' : `хватит примерно на ${stock.daysLeft} дн.`}`;
    details.append(title, caption);
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'subtle'; edit.textContent = 'Изменить';
    edit.addEventListener('click', () => {
      editing = stock;
      form.elements.name.value = stock.name;
      form.elements.category.value = stock.category;
      form.elements.quantity.value = stock.quantity;
      form.elements.dailyUse.value = stock.dailyUse;
      $('#form-title').textContent = 'Изменить запас';
      $('#cancel').hidden = false;
      $('#remove').hidden = false;
      form.scrollIntoView({ behavior: 'smooth' });
    });
    item.append(details, edit);
    list.append(item);
  }
}
async function refresh() {
  const result = await call('inventory', { action: 'list', workspaceId });
  rows = result.stocks;
  render();
}
function resetForm() {
  editing = null; form.reset(); $('#form-title').textContent = 'Добавить запас'; $('#cancel').hidden = true; $('#remove').hidden = true;
}
if (!webapp?.Serverless?.call) {
  status.textContent = 'Откройте приложение через Telegram после развёртывания бота.';
} else {
  webapp.ready();
  try {
    const space = await call('workspace');
    workspaceId = space.workspaceId;
    $('#space').textContent = space.name;
    await refresh();
    status.textContent = 'Данные загружены.';
    $('#save').disabled = $('#refresh').disabled = $('#probe').disabled = false;
  } catch (error) { status.textContent = errorText(error); }
}
$('#refresh').addEventListener('click', async () => {
  try { await refresh(); status.textContent = 'Данные обновлены.'; }
  catch (error) { status.textContent = errorText(error); }
});
$('#cancel').addEventListener('click', resetForm);
$('#remove').addEventListener('click', async () => {
  if (!editing || !window.confirm(`Удалить «${editing.name}»?`)) return;
  $('#remove').disabled = true;
  try {
    await call('inventory', { action: 'delete', workspaceId, id: editing.id, version: editing.version });
    await refresh(); resetForm(); status.textContent = 'Запас удалён.';
  } catch (error) { status.textContent = errorText(error); }
  finally { $('#remove').disabled = false; }
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  const stock = { name: form.elements.name.value, category: form.elements.category.value,
    quantity: Number(form.elements.quantity.value), dailyUse: Number(form.elements.dailyUse.value) };
  $('#save').disabled = true;
  try {
    await call('inventory', { action: editing ? 'update' : 'create', workspaceId,
      ...(editing ? { id: editing.id, version: editing.version } : {}), stock });
    await refresh(); resetForm(); status.textContent = 'Запас сохранён.';
  } catch (error) { status.textContent = errorText(error); }
  finally { $('#save').disabled = false; }
});
$('#probe').addEventListener('click', async () => {
  $('#probe').disabled = true;
  try { const result = await call('databaseProbe'); $('#probe-result').textContent = `Запись сохранена. Проверок: ${result.visits}.`; }
  catch (error) { $('#probe-result').textContent = errorText(error); }
  finally { $('#probe').disabled = false; }
});
