'use strict';
// 1.2.64 AIの入力タブの取り込み（架空のデータだけ。Googleへの通信はまね）
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),C=require('../hub-money-ledger.js'),A=require('../hub-money-ai-input.js');
const owner='synthetic@example.invalid',id='synthetic_private_sheet_1234567890',ledgerId='synthetic-ledger',device={id:'flip-synthetic',name:'Flip8'},at='2026-10-28T00:00:00Z',config={sheetId:id,owner,ledgerId,enabled:true};
const scope='https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
const value=()=>({kind:'income',title:'SYNTHETIC ONLY',subjectMonth:'2026-11',plannedDate:'2026-10-31',plannedAmount:123,actuals:[],done:false,source:{type:'hub'},businessKey:'synthetic:2026-11',note:''});
const event=(revisionId='r1',recordId='m1',parents=[],action='create',v=value())=>C.seal({format:C.FORMAT,version:1,recordId,revisionId,parents,action,at,device,value:v,reason:''});
function memory(){const raw={events:[],meta:{device},samples:[]};return {raw,async state(){return {...await C.audit(raw.events),meta:C.copy(raw.meta),samples:C.copy(raw.samples)};},async append(events){raw.events.push(...events.filter(r=>!raw.events.some(x=>C.canonical(x)===C.canonical(r))));return this.state();},async saveSample(sample){const old=raw.samples.find(s=>s.id===sample.id);if(old&&C.canonical(old)!==C.canonical(sample))throw Error('changed sample');if(!old)raw.samples.push(C.copy(sample));},async putMeta(key,val){raw.meta[key]=C.copy(val);},async configure(c){raw.meta.config=c;}};}
function fixture(source=fs.readFileSync(require.resolve('../hub-money-cloud.js'),'utf8')){const store=memory(),calls=[],tables={};let expired=false,shared=false,appendFailure=null,unknownCreate=false,findMade=false,created=0,mutator=null;const grant={access_token:'synthetic-token',scope,assertValid(){if(expired)throw Error('expired synthetic grant');}};const sandbox={HubMoneyAiInput:A,HubMoneyLedger:C,HubMoneyStore:store,crypto,TextEncoder,AbortController,URLSearchParams,setTimeout,clearTimeout,console};vm.runInNewContext(source,sandbox);const M=sandbox.HubMoneyCloud;tables['設定']=M.settingsRows({owner,ledgerId});for(const [tab,heads]of [['入出金履歴',C.HEADERS],['端末比較',C.SAMPLE_HEADERS],['照合表示',C.VIEW_HEADERS],['同期記録',C.SYNC_HEADERS]])tables[tab]=[C.copy(heads)];
 const fetchImpl=async(url,opt)=>{const u=new URL(url),method=opt.method||'GET',body=opt.body?JSON.parse(opt.body):null;calls.push({url,method,body});if(mutator)await mutator({url,method,body});if(u.hostname==='www.googleapis.com'){if(u.pathname==='/drive/v3/files')return response({files:findMade?[{id}]:[]});return response({id,mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,owners:[{emailAddress:owner}],shared,trashed:false,permissions:[{type:'user',role:'owner'}]});}assert.equal(u.hostname,'sheets.googleapis.com');if(u.pathname==='/v4/spreadsheets'&&method==='POST'){created++;const settings=body.sheets[0].data[0].rowData.map(r=>r.values.map(v=>v.userEnteredValue.stringValue));tables['設定']=settings;findMade=true;if(unknownCreate)throw Error('synthetic create transport lost');return response({spreadsheetId:id});}assert(u.pathname.includes('/'+id));if(u.pathname.endsWith(':batchUpdate')&&!u.pathname.includes('/values')){for(const q of body.requests)if(q.addSheet)tables[q.addSheet.properties.title]=[];return response({});}if(u.pathname.endsWith('/values:batchUpdate')){for(const d of body.data){const m=/^'([^']+)'!Q(\d+):S(\d+)$/.exec(d.range);assert(m,d.range);const row=tables[m[1]][Number(m[2])-1];while(row.length<16)row.push('');row.splice(16,3,...d.values[0]);}return response({});}if(!u.pathname.includes('/values/'))return response({sheets:[...M.TABS,...Object.keys(tables).filter(t=>!M.TABS.includes(t))].map(title=>({properties:{title}}))});const match=/^'([^']+)'!A(\d+)(?::([A-Z]+)(\d+))?/.exec(decodeURIComponent(u.pathname.split('/values/')[1]));assert(match,url);const tab=match[1];if(method==='PUT'){tables[tab]=C.copy(body.values);return response({});}if(method==='POST'){assert.equal(u.searchParams.get('valueInputOption'),'RAW');tables[tab].push(...C.copy(body.values));if(appendFailure===tab){appendFailure=null;throw Error('synthetic append response lost');}return response({updates:{updatedRows:body.values.length}});}return response({values:C.copy(tables[tab].slice(Number(match[2])-1,Number(match[4]||match[2])))});};
 return {store,calls,tables,M,grant,fetchImpl,transport:M.create({fetchImpl,store}),set shared(x){shared=x},set expired(x){expired=x},set appendFailure(x){appendFailure=x},set unknownCreate(x){unknownCreate=x},get created(){return created},set mutator(x){mutator=x}};
}
function response(value,status=200){return {ok:status>=200&&status<300,status,async json(){return value;}};}

const H=A.HEADERS,row=o=>H.map(h=>o[h]??'');
const settle=(o={})=>row({'入力ID':'in-1','種類':'消込','記録ID':'m1','実入出金日':'2026-11-02','実績額':'123','口座名':'架空の口座','口座の参照':'末尾0000','根拠':'銀行確認','根拠メモ':'架空の明細','書いた人':'ミュウ','書いた日時':'2026-11-02 09:30',...o});
const plan=(o={})=>row({'入力ID':'in-2','種類':'新規予定','件名':'架空の支払','入出金':'支払','対象月':'2026-12','予定日':'2026/12/3','予定額':'11,700','書いた人':'ナミ','書いた日時':'2026-12-03 10:00',...o});
test('plan：消込・新規予定（実績つき）を正式な改訂にする。同じ入力はもう取り込まない。おかしい行はその行だけ要確認',async()=>{
 const base=await C.audit([await event(),await event('r2','m2',[],'create',{...value(),businessKey:'synthetic:m2'})]);
 const rows=[H,settle(),plan({'実入出金日':'2026-12-03','実績額':'11700','口座名':'架空銀行','口座の参照':'末尾1111','根拠':'本人報告','根拠メモ':'本人の報告'}),settle({'入力ID':'bad-1','記録ID':'nope'}),settle({'入力ID':'bad-2','記録ID':'m2','根拠':'たぶん'}),settle({'入力ID':'bad-3','記録ID':'m2','口座の参照':''}),plan({'入力ID':'bad-4','予定日':'46000'}),row({'入力ID':'done-1','種類':'消込','取込状態':'取込済'})];
 const p=await A.plan(rows,base,{now:'2026-12-07T00:00:00.000Z'});
 assert.deepEqual(p.revisions.map(r=>[r.revisionId,r.action,r.recordId]),[['ai-input:in-1:settle','settle','m1'],['ai-input:in-2','create','ai:in-2'],['ai-input:in-2:settle','settle','ai:in-2']]);
 for(const r of p.revisions)await C.verify(r);
 assert.equal(p.revisions[0].value.actuals[0].account.reference,'末尾0000');assert.equal(p.revisions[0].at,'2026-11-02T00:30:00.000Z');assert.equal(p.revisions[1].value.plannedAmount,11700);assert.equal(p.revisions[1].value.plannedDate,'2026-12-03');assert.deepEqual(p.revisions[1].value.source,{type:'ai-input',inputId:'in-2',by:'ナミ',writtenAt:'2026-12-03T01:00:00.000Z'});
 assert.deepEqual(p.updates.map(u=>[u.row,u.values[0]]),[[2,'取込済'],[3,'取込済'],[4,'要確認'],[5,'要確認'],[6,'要確認'],[7,'要確認']]);
 assert.match(p.updates[2].values[2],/記録が台帳にありません/);assert.match(p.updates[3].values[2],/根拠は/);assert.match(p.updates[4].values[2],/口座の参照/);assert.match(p.updates[5].values[2],/予定日/);
 assert.deepEqual(p.count,{done:2,review:4,skip:1});
 const after=await C.audit([...base.revisions,...p.revisions]);assert.equal(after.quarantine.length,0);assert.equal(after.conflictCount,0);assert.equal(C.current(after,'m1').value.done,true);
 const again=await A.plan(rows,after,{now:'2026-12-07T00:00:00.000Z'});assert.equal(again.revisions.length,0,'same input is not imported twice');assert.deepEqual(again.updates.slice(0,2).map(u=>u.values),[['取込済','2026-12-07T00:00:00.000Z','台帳に取り込み済み'],['取込済','2026-12-07T00:00:00.000Z','台帳に取り込み済み']]);
 const twin=await A.plan(rows,base,{now:'2026-12-08T00:00:00.000Z'});assert.deepEqual(twin.revisions.map(C.toRow),p.revisions.map(C.toRow),'both devices make the identical rows');
 await assert.rejects(A.plan([['違う見出し'],settle()],base),/見出しが違います/);
 const dup=await A.plan([H,settle(),settle()],base);assert.equal(dup.revisions.length,0);assert.match(dup.updates[0].values[2],/同じ入力ID/);
});
test('同期：AIの入力タブがなければ見出しだけ作る。あれば取り込んで台帳へ入れ、読み戻しで確かめてから取込状態を書き返す。要確認の行があっても同期は止まらない',async()=>{
 const f=fixture();f.tables['入出金履歴'].push(C.toRow(await event()));
 let r=await f.transport.sync(f.grant,config);assert.equal(r.ok,true);assert.deepEqual(f.tables[A.TAB],[A.HEADERS],'tab created with headers only');
 f.tables[A.TAB].push(settle(),settle({'入力ID':'bad-1','記録ID':'nope'}));
 r=await f.transport.sync(f.grant,config);assert.equal(r.ok,true);assert.deepEqual(C.copy(r.receipt.ai),{done:1,review:1,error:null});
 assert.equal(f.tables['入出金履歴'].filter(x=>x[0]==='ai-input:in-1:settle').length,1);assert.equal(C.current(r.state,'m1').value.done,true);
 assert.equal(f.tables[A.TAB][1][16],'取込済');assert.equal(f.tables[A.TAB][2][16],'要確認');assert.match(f.tables[A.TAB][2][18],/記録が台帳にありません/);
 r=await f.transport.sync(f.grant,config);assert.equal(r.ok,true);assert.deepEqual(C.copy(r.receipt.ai),{done:0,review:0,error:null});assert.equal(f.tables['入出金履歴'].filter(x=>x[0]==='ai-input:in-1:settle').length,1,'no duplicate on re-sync');
});
test('同期：台帳に要復旧があるときは、AIの入力を取り込まない（今までどおり書き込みを止める）',async()=>{
 const f=fixture(),parent=await event(),bad=C.toRow(await event('bad','m1',['r1'],'settle',{...value(),done:true}));bad[7]='0'.repeat(64);f.tables['入出金履歴'].push(C.toRow(parent),bad);f.tables[A.TAB]=[A.HEADERS,settle()];
 const r=await f.transport.sync(f.grant,config);assert.equal(r.ok,false);assert.equal(r.receipt.ai,null);assert.equal(f.tables[A.TAB][1][16]??'','');assert.equal(f.tables['入出金履歴'].length,3);
});
