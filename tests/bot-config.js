import { api } from 'sdk';
export default async function(){
 const bot=await api.getMe();if(bot.id!==9224565110||bot.username!=='Open_PersonalAssistant_Bot')throw Error('Wrong bot');
 const commands=[{command:'start',description:'Открыть Personal Assistant Open'},{command:'help',description:'Помощь'}];
 await api.setMyCommands({commands});await api.setChatMenuButton({menu_button:{type:'web_app',text:'Открыть помощник',web_app:{url:'https://app9224565110.tgcloud.ai/'}}});
 const menu=await api.getChatMenuButton({});const actual=await api.getMyCommands({});if(menu.type!=='web_app'||menu.web_app?.url!=='https://app9224565110.tgcloud.ai/'||!actual.some(x=>x.command==='start'))throw Error('Bot settings mismatch');
 console.log('BOT_SETTINGS_VERIFIED: @'+bot.username);
}
