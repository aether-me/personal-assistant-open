import { api } from 'sdk';
import { register,preview } from '../lib/workspaces.js';
const url='https://app9224565110.tgcloud.ai/';
export default async function(message){
 if(message.chat?.type!=='private'||!message.from||typeof message.text!=='string')return;
 const [command,payload]=message.text.trim().split(/\s+/,2);if(!['/start','/help'].includes(command.split('@')[0]))return;
 let text='Personal Assistant Open — запасы, заметки и напоминания. Откройте приложение, чтобы начать.';
 try{
  await register(message.from);
  if(payload?.startsWith('i_')){
   const info=await preview(message.from.id,payload.slice(2));
   await api.sendMessage({chat_id:message.chat.id,text:'Приглашение в пространство «'+info.name+'». Вы вступите как участник. Подтвердите вступление.',reply_markup:{inline_keyboard:[[{text:'Вступить',callback_data:payload}],[{text:'Открыть помощник',web_app:{url}}]]}});
   return;
  }
 }catch{text='Приглашение недоступно или уже использовано. Попросите новую ссылку.';}
 await api.sendMessage({chat_id:message.chat.id,text,reply_markup:{inline_keyboard:[[{text:'Открыть помощник',web_app:{url}}]]}});
}
