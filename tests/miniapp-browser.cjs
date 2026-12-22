const { createServer }=require('node:http');
const { readFile }=require('node:fs/promises');
const { join }=require('node:path');
const assert=require('node:assert/strict');
const { chromium }=require(join(process.env.PW_DIR,'node_modules/playwright'));
const SDK=`
const spaces=[{id:1,name:'Личное',kind:'personal',role:'owner'}],stocks=[],notes=[],reminders=[];const settings={active_workspace:1,timezone:'UTC'};const user={telegram_id:1,name:'Test user',username:'alpha_test'};
window.Telegram={WebApp:{ready(){},expand(){},Serverless:{call(name,input,cb){queueMicrotask(()=>{try{let r={ok:true};if(name==='workspace'){if(!input.action)r={user,workspaceId:1,spaces,settings};else if(input.action==='list')r={spaces,settings};else if(input.action==='create'){const id=spaces.length+1;spaces.push({id,name:input.name,kind:'shared',role:'owner'});r={id};}else if(input.action==='switch')settings.active_workspace=input.workspaceId;else if(input.action==='members')r={members:[{id:1,name:'Test user',role:'owner'}]};else if(input.action==='invites')r={invites:[]};else if(input.action==='settings')settings.timezone=input.timezone;}else if(name==='inventory'){if(input.action==='list')r={stocks:stocks.filter(x=>x.workspace_id===input.workspaceId)};else if(input.action==='create'){stocks.push({...input.stock,id:stocks.length+1,workspace_id:input.workspaceId,version:1,daily_use:input.stock.dailyUse,daysLeft:5,low:false});}else if(input.action==='move'){stocks.find(x=>x.id===input.id).quantity+=input.amount;}else if(input.action==='history')r={transactions:[]};}else if(name==='notes'||name==='reminders'){const list=name==='notes'?notes:reminders;if(input.action==='list')r={items:list.filter(x=>x.workspace_id===input.workspaceId)};else if(input.action==='create')list.push({id:list.length+1,workspace_id:input.workspaceId,author_id:1,title:input.title,body:input.body,visibility:input.visibility,updated_at:Date.now()/1000,due_at:input.dueAt,status:'pending',version:1});}cb(null,r);}catch(e){cb({message:e.message});}});}}}};
`;
(async()=>{
 const server=createServer(async(req,res)=>{try{const p=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','app.js','app.css'].includes(p)){res.writeHead(404).end();return;}const content=await readFile(join('dist',p));res.setHeader('content-type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html');res.end(content);}catch{res.writeHead(500).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,colorScheme:'light'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://telegram.org/js/telegram-web-app.js',route=>route.fulfill({contentType:'text/javascript',body:SDK}));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#space:not([disabled])').waitFor();
  await page.locator('nav [data-tab=inventory]').click();await page.getByRole('button',{name:'Добавить запас'}).click();
  await page.locator('[name=name]').fill('Рис');await page.locator('[name=category]').fill('Еда');await page.locator('[name=unit]').selectOption('g');await page.locator('[name=quantity]').fill('100');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText('Рис',{exact:true}).waitFor();
  await page.getByRole('button',{name:'+ Пополнить',exact:true}).click();await page.locator('[name=amount]').fill('20');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText('120 г',{exact:true}).waitFor();
  await page.screenshot({path:'alpha-inventory-light.png',fullPage:true});
  await page.locator('nav [data-tab=notes]').click();await page.getByRole('button',{name:'Создать заметку'}).click();await page.locator('[name=title]').fill('Тест заметки');await page.locator('[name=body]').fill('Текст');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText('Тест заметки',{exact:true}).waitFor();
  await page.locator('nav [data-tab=reminders]').click();await page.getByRole('button',{name:'Создать напоминание'}).click();await page.locator('[name=title]').fill('Тест напоминания');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText('Тест напоминания',{exact:true}).waitFor();
  await page.locator('nav [data-tab=spaces]').click();await page.getByRole('button',{name:'Создать совместное пространство'}).click();await page.locator('[name=name]').fill('Дом');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText('Участники',{exact:true}).waitFor();
  await page.locator('nav [data-tab=settings]').click();await page.getByText('Test user',{exact:true}).waitFor();
  await page.emulateMedia({colorScheme:'dark'});await page.locator('nav [data-tab=home]').click();await page.getByText('Ближайшие напоминания',{exact:true}).waitFor();
  await page.screenshot({path:'alpha-home-dark.png',fullPage:true});
  const dimensions=await page.evaluate(()=>({w:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(dimensions.w<=dimensions.viewport+1,'No horizontal overflow');
  assert.deepEqual(errors,[]);console.log('MOBILE_UI_SIMULATED_PASS: viewport 390x844, inventory, notes, reminders, spaces, settings, light/dark, no page errors');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
