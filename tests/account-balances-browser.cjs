/* Synthetic data only; real app entry, Google intercepted, no remote writes. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const B=require('../hub-account-balances.js'),C=require('../hub-money-ledger.js');global.HubMoneyLedger=C;require('../hub-money-cloud.js');
const root=path.resolve(__dirname,'..'),owner='synthetic@example.invalid',config={owner,sheetId:'synthetic_private_balance_sheet',ledgerId:'synthetic-ledger',enabled:true};
const rows=[B.EXTENDED_HEADERS,...B.SLOTS.slice(0,5).map((s,i)=>['synthetic-'+i,s.id,s.bank,'synthetic-ref-'+i,'000'+i,String(10000+i),'2026-01-01T09:00:00+09:00','架空の残高確認','架空中央支店','000000'+i])];
let server,browser,mode='ok',calls=[],errors=[];
(async()=>{
 server=http.createServer((req,res)=>{const name=new URL(req.url,'http://local').pathname;if(name==='/seed.html')return res.end('<!doctype html>');const f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+'/'))return res.writeHead(403).end();fs.readFile(f,(e,b)=>{if(e)return res.writeHead(404).end();res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(b);});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 for(const width of [320,822]){
 const context=await browser.newContext({viewport:{width,height:1100},timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin===origin)return route.continue();calls.push(req.method());let result;
 if(u.hostname==='accounts.google.com')return route.fulfill({contentType:'text/javascript',body:''});
 if(u.pathname.includes('/calendarList/primary'))result={id:owner,primary:true,accessRole:'owner'};
 else if(u.pathname.includes('/drive/v3/files/'))result={id:config.sheetId,mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,shared:false,owners:[{emailAddress:owner}],permissions:[{type:'user',role:'owner'}]};
 else if(decodeURIComponent(u.pathname).includes("'設定'"))result={values:global.HubMoneyCloud.settingsRows(config)};
 else if(decodeURIComponent(u.pathname).includes("'口座残高'")){if(mode==='offline')return route.abort();const response=JSON.parse(JSON.stringify(rows));if(mode==='available'||mode==='partial'){response[0]=B.AVAILABLE_HEADERS;response[5].push('25000',...(mode==='available'?['2026-01-03T09:00:00+09:00','架空の引出可能額確認']:[]));}result={values:response};}
 else if(u.hostname==='sheets.googleapis.com')result={sheets:mode==='missing'?[]:[{properties:{title:B.TAB}}]};else return route.abort();
 return route.fulfill({contentType:'application/json',body:JSON.stringify(result)});
 });
 await context.addInitScript(()=>{window.google={accounts:{oauth2:{initTokenClient(options){return{requestAccessToken(){queueMicrotask(()=>options.callback({access_token:'synthetic-only',expires_in:3600,scope:options.scope}));}};}}}};});
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/seed.html');
 await p.evaluate(({owner})=>{localStorage.setItem('toshi_v5',JSON.stringify({items:[],money:[]}));localStorage.setItem('toshi_hub_complete_gate_v1','1');localStorage.setItem('toshi_google_sync_account_v1',JSON.stringify({version:1,email:owner,confirmed:true,revision:'synthetic'}));},{owner});
 await p.goto(origin);await p.waitForFunction(()=>globalThis.HubMoneySync?.state().ready);await p.locator('.hub-nav [data-panel="money"]').click();
 assert.equal(await p.locator('.account-balance').count(),6);assert.equal(await p.locator('.account-balance strong').first().textContent(),'未確認');
 await p.locator('#accountBalances').screenshot({path:'/workspace/account-balances-compact-unknown-'+width+'.png',style:'.hub-nav { visibility:hidden !important; }'});
 await p.evaluate(async config=>HubMoneyStore.configure(config),config);
 const before=await p.evaluate(async()=>JSON.stringify(await HubMoneyStore.raw()));
 mode='ok';await p.locator('#accountBalancesRead').click();await p.waitForFunction(()=>document.getElementById('accountBalancesStatus').textContent.includes('5/6口座'));
 assert.match(await p.locator('.account-balance').first().textContent(),/架空中央支店｜口座 0000000/);assert.match(await p.locator('.account-balance strong').first().textContent(),/10,000 円/);
 assert.equal(await p.locator('.account-available').count(),1);assert.equal(await p.locator('.account-available strong').textContent(),'引出可能額 未確認');assert.match(await p.locator('.account-balance').nth(4).textContent(),/預金残高 10,004 円/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.locator('#accountBalances').screenshot({path:'/workspace/mizuho-available-legacy-'+width+'.png',style:'.hub-nav { visibility: hidden !important; }'});
 assert.equal(await p.evaluate(async()=>JSON.stringify(await HubMoneyStore.raw())),before,'balance reads do not change financial storage');
 mode='available';await p.locator('#accountBalancesRead').click();await p.waitForFunction(()=>document.querySelector('.account-available strong').textContent==='引出可能額 25,000 円');assert.match(await p.locator('.account-balance').nth(4).textContent(),/預金残高 10,004 円/);assert.match(await p.locator('.account-available').textContent(),/預金残高とは確認時点が異なります/);assert.match(await p.locator('.account-available').textContent(),/2026\/1\/3/);await p.locator('#accountBalances').screenshot({path:'/workspace/mizuho-available-'+width+'.png',style:'.hub-nav { visibility:hidden !important; }'});
 mode='partial';await p.locator('#accountBalancesRead').click();await p.waitForFunction(()=>document.querySelector('.account-available').textContent.includes('根拠を確認'));assert.equal(await p.locator('.account-available strong').textContent(),'引出可能額 未確認');assert.match(await p.locator('.account-balance').nth(4).textContent(),/預金残高 10,004 円/);
 mode='offline';await p.locator('#accountBalancesRead').click();await p.waitForFunction(()=>document.getElementById('accountBalancesStatus').textContent.startsWith('残高は未確認：'));assert.equal(await p.locator('.account-balance strong').first().textContent(),'未確認');
 mode='missing';await p.locator('#accountBalancesRead').click();await p.waitForFunction(()=>document.getElementById('accountBalancesStatus').textContent.includes('まだありません'));assert.equal(await p.locator('.account-balance strong').first().textContent(),'未確認');
 assert.equal(await p.evaluate(async()=>JSON.stringify(await HubMoneyStore.raw())),before);await context.close();console.log('PASS '+width+'px: five legacy snapshots, independent Mizuho available amount, zero writes, failure/absent tab, storage unchanged');
 }
 assert(calls.every(m=>m==='GET'));assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();await new Promise(r=>server?.close(r));});
