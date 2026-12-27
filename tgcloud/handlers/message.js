import { api } from 'sdk';
import { register,preview } from '../lib/workspaces.js';
import {miniAppUrl as url,openAppMarkup} from '../lib/appConfig.js';
export default async function(message){
 if(message.chat?.type!=='private'||!message.from||typeof message.text!=='string')return;
 const [command,payload]=message.text.trim().split(/\s+/,2);
 let text=command.split('@')[0]==='/help'?'В приложении можно вести запасы, сохранять заметки и создавать одноразовые напоминания. Чтобы пригласить близких, откройте Пространства и выберите совместное пространство.':command.split('@')[0]==='/start'?'Помощник — ваши запасы, заметки и напоминания в Telegram. Ведите личные дела или создайте общее пространство для семьи. Откройте приложение, чтобы начать.':'Для записи запасов, заметок и напоминаний откройте приложение. Команда /help подскажет, как начать.';
 try{
  await register(message.from);
  if(payload?.startsWith('i_')){
   const info=await preview(message.from.id,payload.slice(2));
   await api.sendMessage({chat_id:message.chat.id,text:'Приглашение в пространство «'+info.name+'». '+(info.inviterName?'Пригласил: '+info.inviterName+'. ':'')+'Вы вступите как участник. Ссылка одноразовая, действует до 24 часов. Подтвердите вступление.',reply_markup:{inline_keyboard:[[{text:'Вступить',callback_data:payload}],[{text:'Открыть помощник',web_app:{url}}]]}});
   return;
  }
 }catch{text='Приглашение недоступно или уже использовано. Попросите новую ссылку.';}
 await api.sendMessage({chat_id:message.chat.id,text,reply_markup:openAppMarkup});
}
