import { api } from 'sdk';
import { register,accept } from '../lib/workspaces.js';
export default async function(query){
 if(!query?.from||query.message?.chat?.type!=='private'||query.message.chat.id!==query.from.id||typeof query.data!=='string'||!/^i_[a-f0-9]{48}$/.test(query.data))return;
 let text='Вы вступили в пространство. Откройте помощник.';
 try{await register(query.from);await accept(query.from.id,query.data.slice(2));}catch{text='Приглашение недоступно. Запросите новую ссылку.';}
 await api.answerCallbackQuery({callback_query_id:query.id,text,show_alert:true});
}
