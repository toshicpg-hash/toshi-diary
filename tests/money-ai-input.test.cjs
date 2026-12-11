'use strict';
// 1.2.64 AIの入力タブの取り込み（架空のデータだけ。Googleへの通信はまね）
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),C=require('../hub-money-ledger.js'),A=require('../hub-money-ai-input.js');
const owner='synthetic@example.invalid',id='synthetic_private_sheet_1234567890',ledgerId='synthetic-ledger',device={id:'flip-synthetic',name:'Flip8'},at='2026-10-28T00:00:00Z',config={sheetId:id,owner,ledgerId,enabled:true};
const scope='https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
const value=()=>({kind:'income',title:'SYNTHETIC ONLY',subjectMonth:'2026-11',plannedDate:'2026-10-31',plannedAmount:123,actuals:[],done:false,source:{type:'hub'},businessKey:'synthetic:2026-11',note:''});
const event=(revisionId='r1',recordId='m1',parents=[],action='create',v=value())=>C.seal({format:C.FORMAT,version:1,recordId,revisionId,parents,action,at,device,value:v,reason:''});
function memory(){const raw={events:[],meta:{device},samples:[]};return {raw,async state(){return {...await C.audit(raw.events),meta:C.copy(raw.meta),samples:C.copy(raw.samples)};},async append(events,{remote=false,expectedHeads={}}={}){if(!remote)for(const e of events)if(e.action==='batch')for(const op of e.value.operations)assert.deepEqual(expectedHeads[op.recordId],op.parents);raw.events.push(...events.filter(r=>!raw.events.some(x=>C.canonical(x)===C.canonical(r))));return this.state();},async saveSample(sample){const old=raw.samples.find(s=>s.id===sample.id);if(old&&C.canonical(old)!==C.canonical(sample))throw Error('changed sample');if(!old)raw.samples.push(C.copy(sample));},async putMeta(key,val){raw.meta[key]=C.copy(val);},async configure(c){raw.meta.config=c;}};}
function fixture(source=fs.readFileSync(require.resolve('../hub-money-cloud.js'),'utf8')){const store=memory(),calls=[],tables={};let expired=false,shared=false,appendFailure=null,unknownCreate=false,findMade=false,created=0,mutator=null;const grant={access_token:'synthetic-token',scope,assertValid(){if(expired)throw Error('expired synthetic grant');}};const sandbox={HubMoneyAiInput:A,HubMoneyLedger:C,HubMoneyStore:store,crypto,TextEncoder,AbortController,URLSearchParams,setTimeout,clearTimeout,console};vm.runInNewContext(source,sandbox);const M=sandbox.HubMoneyCloud;tables['設定']=M.settingsRows({owner,ledgerId});for(const [tab,heads]of [['入出金履歴',C.HEADERS],['端末比較',C.SAMPLE_HEADERS],['照合表示',C.VIEW_HEADERS],['同期記録',C.SYNC_HEADERS]])tables[tab]=[C.copy(heads)];
 const fetchImpl=async(url,opt)=>{const u=new URL(url),method=opt.method||'GET',body=opt.body?JSON.parse(opt.body):null;calls.push({url,method,body});if(mutator)await mutator({url,method,body});if(u.hostname==='www.googleapis.com'){if(u.pathname==='/drive/v3/files')return response({files:findMade?[{id}]:[]});return response({id,mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,owners:[{emailAddress:owner}],shared,trashed:false,permissions:[{type:'user',role:'owner'}]});}assert.equal(u.hostname,'sheets.googleapis.com');if(u.pathname==='/v4/spreadsheets'&&method==='POST'){created++;const settings=body.sheets[0].data[0].rowData.map(r=>r.values.map(v=>v.userEnteredValue.stringValue));tables['設定']=settings;findMade=true;if(unknownCreate)throw Error('synthetic create transport lost');return response({spreadsheetId:id});}assert(u.pathname.includes('/'+id));if(u.pathname.endsWith(':batchUpdate')&&!u.pathname.includes('/values')){for(const q of body.requests)if(q.addSheet)tables[q.addSheet.properties.title]=[];return response({});}if(u.pathname.endsWith('/values:batchUpdate')){for(const d of body.data){const m=/^'([^']+)'!Q(\d+):S(\d+)$/.exec(d.range);assert(m,d.range);const row=tables[m[1]][Number(m[2])-1];while(row.length<16)row.push('');row.splice(16,3,...d.values[0]);}return response({});}if(!u.pathname.includes('/values/'))return response({sheets:[...M.TABS,...Object.keys(tables).filter(t=>!M.TABS.includes(t))].map(title=>({properties:{title}}))});if(method==='PUT'&&decodeURIComponent(u.pathname).endsWith("!T1:U1")){tables[A.TAB][0].splice(19,2,...body.values[0]);return response({});}const match=/^'([^']+)'!A(\d+)(?::([A-Z]+)(\d+))?/.exec(decodeURIComponent(u.pathname.split('/values/')[1]));assert(match,url);const tab=match[1];if(method==='PUT'){tables[tab]=C.copy(body.values);return response({});}if(method==='POST'){assert.equal(u.searchParams.get('valueInputOption'),'RAW');tables[tab].push(...C.copy(body.values));if(appendFailure===tab){appendFailure=null;throw Error('synthetic append response lost');}return response({updates:{updatedRows:body.values.length}});}return response({values:C.copy(tables[tab].slice(Number(match[2])-1,Number(match[4]||match[2])))});};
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

const transfer=(o={})=>row({'入力ID':'transfer-synthetic-1','種類':'口座間振替','件名':'架空の振替','実入出金日':'2026-11-02','実績額':'120','口座名':'架空A','口座の参照':'synthetic-A','入金先口座名':'架空B','入金先口座の参照':'synthetic-B','根拠':'本人報告','根拠メモ':'合成試験','書いた人':'合成担当','書いた日時':'2026-11-02 09:30',...o});
test('振替：正式封筒、端末間一致、再実行、変更ID、口座別重複判定、通常収支不変',async()=>{
 const base=await C.audit([await event()]),input=[H,transfer()];
 const p=await A.plan(input,base),q=await A.plan(input,base);assert.equal(p.revisions.length,1);assert.deepEqual(p.revisions,q.revisions);await C.verify(p.revisions[0]);
 const next=await C.audit([...base.revisions,...p.revisions]);assert.equal(next.quarantine.length,0);assert.equal(next.conflictCount,0);
 const t=C.current(next,'ai-transfer:transfer-synthetic-1').value;assert.equal(t.kind,'transfer');assert.equal(t.done,true);assert.deepEqual(t.actuals,[]);assert.equal(t.transfer.from.reference,'synthetic-A');assert.equal(t.transfer.to.reference,'synthetic-B');assert.deepEqual(C.current(next,'m1'),C.current(base,'m1'));
 assert.equal((await A.plan(input,next)).revisions.length,0);
 for(const o of [{'実績額':'121'},{'入力ID':'different-id'}]){const r=await A.plan([H,transfer(o)],next);assert.equal(r.revisions.length,0);assert.equal(r.count.review,1);}
 for(const o of [{'入力ID':'other-source','口座の参照':'synthetic-C'},{'入力ID':'reverse','口座の参照':'synthetic-B','入金先口座の参照':'synthetic-A'}])assert.equal((await A.plan([H,transfer(o)],next)).revisions.length,1);
 for(const o of [{'実績額':'0'},{'入金先口座の参照':''},{'入金先口座の参照':'synthetic-A'},{'根拠':'推測'},{'予定額':'120'},{'実入出金日':'2026-02-30'},{'種類':'新規予定'}]){const r=await A.plan([H,transfer(o)],base);assert.equal(r.revisions.length,0);assert.equal(r.count.review,1);}
 const reused=await A.plan([H,plan({'入力ID':'transfer-synthetic-1'})],next);assert.equal(reused.revisions.length,0);assert.equal(reused.count.review,1);
});
test('振替同期：保存後応答不明は再送せず、次の読取り後は追記0、全体と対象外保持',async()=>{
 const f=fixture(),original=C.toRow(await event());f.tables['入出金履歴'].push(original);f.tables[A.TAB]=[H,transfer()];f.appendFailure='入出金履歴';
 await assert.rejects(f.transport.sync(f.grant,config),/response lost/);assert.equal(f.tables['入出金履歴'].length,3);assert.equal(f.tables[A.TAB][1][16],'');
 const before=f.calls.filter(c=>c.method==='POST'&&c.url.includes(encodeURIComponent('入出金履歴'))).length;
 const r=await f.transport.sync(f.grant,config);assert.equal(r.ok,true);assert.equal(f.tables[A.TAB][1][16],'取込済');assert.equal(f.tables['入出金履歴'].length,3);assert.deepEqual(f.tables['入出金履歴'][1],original);
 assert.equal(f.calls.filter(c=>c.method==='POST'&&c.url.includes(encodeURIComponent('入出金履歴'))).length,before);
});
test('振替同期：旧19列の安全拡張、追加列の既存データを上書きしない',async()=>{
 const f=fixture();f.tables[A.TAB]=[H.slice(0,19),plan().slice(0,19)];await f.transport.sync(f.grant,config);assert.deepEqual(f.tables[A.TAB][0],H);assert.equal(f.tables[A.TAB][1][16],'取込済');
 const g=fixture();g.tables[A.TAB]=[H.slice(0,19),transfer()];const r=await g.transport.sync(g.grant,config);assert.match(r.receipt.ai.error,/上書きせず/);assert.equal(g.tables['入出金履歴'].length,1);assert.deepEqual(g.tables[A.TAB][0],H.slice(0,19));
});
test('振替同期：計画中に入力が変われば保存停止、保存後の変更は取込済にしない',async()=>{
 const f=fixture();f.tables[A.TAB]=[H,transfer()];let reads=0;f.mutator=({url,method})=>{if(method==='GET'&&decodeURIComponent(url).includes("'AIの入力'!A1:U5000")&&++reads===2)f.tables[A.TAB][1][9]='121';};
 await assert.rejects(f.transport.sync(f.grant,config),/変わりました/);assert.equal(f.tables['入出金履歴'].length,1);
 const g=fixture();g.tables[A.TAB]=[H,transfer()];g.mutator=({url,method})=>{if(method==='POST'&&decodeURIComponent(url).includes("'同期記録'!"))g.tables[A.TAB][1][9]='121';};
 const r=await g.transport.sync(g.grant,config);assert.match(r.receipt.ai.error,/確かめられません/);assert.equal(g.tables[A.TAB][1][16],'');assert.equal(g.tables['入出金履歴'].length,2);
 const again=await g.transport.sync(g.grant,config);assert.equal(again.receipt.ai.review,1);assert.equal(g.tables['入出金履歴'].length,2);
});
test('旧1.2.64は新振替を要確認にするが正式履歴は読める。異なるIDの同時振替は競合・取込済にしない',async()=>{
 const {execFileSync}=require('node:child_process'),base='01c416c4b4ffd28460289fdf3ae6263e629ba0b4',old={module:{exports:{}},require:()=>C};
 vm.runInNewContext(execFileSync('git',['show',base+':hub-money-ai-input.js'],{encoding:'utf8'}),old);
 const empty=await C.audit([]),input=[H,transfer()],legacy=await old.module.exports.plan(input,empty);assert.equal(legacy.revisions.length,0);assert.equal(legacy.count.review,1);
 const oldCore={module:{exports:{}},require,crypto,TextEncoder};vm.runInNewContext(execFileSync('git',['show',base+':hub-money-ledger.js'],{encoding:'utf8'}),oldCore);
 const p=await A.plan(input,empty);oldCore.inputJSON=JSON.stringify(p.revisions);const read=await vm.runInNewContext('module.exports.audit(JSON.parse(inputJSON))',oldCore);assert.equal(read.quarantine.length,0);assert.equal(read.rows[0].value.kind,'transfer');
 const f=fixture();f.tables[A.TAB]=input;const other=await A.plan([H,transfer({'入力ID':'parallel-other'})],empty);let inserted=false;
 f.mutator=({url,method})=>{if(!inserted&&method==='POST'&&decodeURIComponent(url).includes("'入出金履歴'!")){inserted=true;f.tables['入出金履歴'].push(C.toRow(other.revisions[0]));}};
 const r=await f.transport.sync(f.grant,config);assert.equal(r.ok,false);assert.equal(r.state.conflictCount,2);assert.equal(f.tables[A.TAB][1][16],'');assert.match(r.receipt.ai.error,/確かめられません/);
});
