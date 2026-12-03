import { api } from 'sdk';

export default async function (message) {
  if (message.text !== '/start') return;
  await api.sendMessage({ chat_id: message.chat.id, text: 'Personal Assistant Open: тестовый бот. Откройте Mini App через меню бота.' });
}
