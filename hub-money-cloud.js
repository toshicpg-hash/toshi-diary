/* Non-public personal ledger transport. Only the configured file is read/appended; no bank or rent-master writes. */
(function(root){
 'use strict';
 const C=root.HubMoneyLedger,TABS=['設定','入出金履歴','端末比較','照合表示','同期記録'],SCOPE='https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
 const settingsRows=({owner,ledgerId})=>[['項目','値'],['format',C.FORMAT],['version',String(C.VERSION)],['owner',owner],['ledgerId',ledgerId],['migration','端末比較・未統合'],['rentMaster','未設定・既存表を変更しません'],['notice','ナミは読取・照合のみ。過去の履歴セルを直接変更しないでください。']];
 const fail=message=>{throw Error(message);},same=(a,b)=>C.canonical(a)===C.canonical(b);
 function create({fetchImpl=(...args)=>fetch(...args),store=root.HubMoneyStore}={}){
  let active=false;
  async function request(grant,url,options={}){grant.assertValid();if(!String(grant.scope).split(/\s+/).includes('https://www.googleapis.com/auth/spreadsheets')||!String(grant.scope).split(/\s+/).includes('https://www.googleapis.com/auth/drive.file'))return fail('お金台帳の既存Sheets・drive.file権限を確認できません');const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),45000);try{const r=await fetchImpl(url,{method:options.method||'GET',cache:'no-store',credentials:'omit',signal:ctl.signal,headers:{Authorization:'Bearer '+grant.access_token,...(options.body?{'Content-Type':'application/json'}:{})},...(options.body?{body:JSON.stringify(options.body)}:{})});grant.assertValid();if(!r.ok){const e=Error('お金台帳の通信結果を確認できません（HTTP '+r.status+'）。端末の記録は保持しています');e.status=r.status;throw e;}return r.status===204?{}:await r.json();}finally{clearTimeout(timer);}}
  const sheet=(id,path='')=>'https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+path;
  async function privacy(grant,id,owner){if(!/^[A-Za-z0-9_-]{20,}$/.test(id)||typeof owner!=='string'||!owner.includes('@'))return fail('本人専用のお金台帳ID・Googleアカウントを確認してください');const m=await request(grant,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?fields=id,mimeType,ownedByMe,owners(emailAddress),shared,trashed,permissions(type,role)');if(m.id!==id||m.mimeType!=='application/vnd.google-apps.spreadsheet'||m.ownedByMe!==true||m.shared!==false||m.trashed===true||!Array.isArray(m.permissions)||m.permissions.length!==1||m.permissions[0].type!=='user'||m.permissions[0].role!=='owner'||!m.owners?.some(x=>String(x.emailAddress).toLowerCase()===owner.toLowerCase()))return fail('本人だけが所有する非公開台帳だと確認できません。共有権限は変更していません');return m;}
  async function values(grant,id,tab,range){const r=await request(grant,sheet(id,'/values/'+encodeURIComponent("'"+tab+"'!"+range))+'?valueRenderOption=UNFORMATTED_VALUE');return r.values||[];}
  const PAGE_ROWS=1000,APPEND_ROWS=500,APPEND_BYTES=1000000,MAX_ROWS=100000;
  // Drain every read before releasing the sync guard, including a failed sibling request.
  async function together(tasks){const results=await Promise.allSettled(tasks);const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;return results.map(r=>r.value);}
  async function append(grant,id,tab,rows){if(!rows.length)return;const batches=[],encoder=new TextEncoder(),overhead=encoder.encode(JSON.stringify({majorDimension:'ROWS',values:[]})).length;let batch=[],bytes=overhead;
   for(const row of rows){const size=encoder.encode(JSON.stringify(row)).length;if(size+overhead>APPEND_BYTES)return fail('追記1行の容量上限を超えました。分割せず元の記録を保持します');if(batch.length&&(batch.length>=APPEND_ROWS||bytes+1+size>APPEND_BYTES)){batches.push(batch);batch=[];bytes=overhead;}bytes+=size+(batch.length?1:0);batch.push(row);}if(batch.length)batches.push(batch);
   for(const values of batches)await request(grant,sheet(id,'/values/'+encodeURIComponent("'"+tab+"'!A1"))+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',body:{majorDimension:'ROWS',values}});
  }
  async function paged(grant,id,tab,headers){const result=[];for(let from=1;from<=MAX_ROWS;from+=PAGE_ROWS){const end=String.fromCharCode(64+headers.length),rows=await values(grant,id,tab,'A'+from+':'+end+(from+PAGE_ROWS-1));if(!Array.isArray(rows)||rows.length>PAGE_ROWS)return fail('台帳の応答行数を確認できません');const received=rows.length;if(from===1){if(!same(rows[0],headers))return fail(tab+'の列が違います。既存の記録を保持して停止しました');rows.shift();}for(const row of rows)if(row.some(v=>v!==''&&v!==null))result.push(row);if(received<PAGE_ROWS)return result;}return fail('台帳の取得上限を超えました。全件照合済みとは表示しません');}
  async function projection(grant,config,state,{write=false}={}){const expected=C.viewRows(state),rows=await paged(grant,config.sheetId,'照合表示',C.VIEW_HEADERS),known=new Map();for(const row of rows.filter(r=>r[0]===state.checkpoint)){const old=known.get(row[1]);if(old&&!same(old,row))return fail('同じ照合版の表示に違う内容があります。履歴は保持して停止しました');known.set(row[1],row);}for(const row of expected)if(known.has(row[1])&&!same(known.get(row[1]),row))return fail('照合表示と履歴が一致しません。元の履歴は変更していません');const missing=expected.filter(row=>!known.has(row[1]));if(missing.length&&!write)return fail('照合表示の保存・読み戻しが未確認です。履歴は保持しています');if(write)await append(grant,config.sheetId,'照合表示',missing);return {count:expected.length,appended:missing.length};}
  async function read(grant,config){if(!/^[A-Za-z0-9_-]{20,}$/.test(config.sheetId)||typeof config.owner!=='string'||!config.owner.includes('@'))return fail('本人専用のお金台帳ID・Googleアカウントを確認してください');const [,properties,rawSettings]=await together([privacy(grant,config.sheetId,config.owner),request(grant,sheet(config.sheetId)+'?fields=sheets.properties.title'),values(grant,config.sheetId,'設定','A1:B12')]);if(!TABS.every(t=>properties.sheets?.some(s=>s.properties.title===t)))return fail('専用のお金台帳のタブを確認できません');const settings=Object.fromEntries(rawSettings.slice(1));if(settings.format!==C.FORMAT||String(settings.version)!==String(C.VERSION)||settings.owner!==config.owner||settings.ledgerId!==config.ledgerId)return fail('お金台帳の形式・本人・台帳識別子が一致しません');
   const [rows,sampleRows]=await together([paged(grant,config.sheetId,'入出金履歴',C.HEADERS),paged(grant,config.sheetId,'端末比較',C.SAMPLE_HEADERS)]),events=[];for(const row of rows){try{const event=C.fromRow(row);await C.verify(event);events.push(event);}catch(error){events.push(C.copy({recordId:C.safeId(String(row[1]))?String(row[1]):null,revisionId:C.safeId(String(row[0]))?String(row[0]):null,invalidRow:C.copy(row),problem:error.message}));}}
   const samples=await C.unpackSamples(sampleRows);samples.issues.push(...C.sampleHeads(samples.samples).issues);const state=await (root.HubMoneyRecovery?root.HubMoneyRecovery.auditEvents(events):C.audit(events)),migration=await C.migrations(state,samples.samples);for(const plan of migration.plans.filter(p=>p.status!=='ready'))for(const row of state.rows)if(row.history.some(r=>r.value?._migration?.planId===plan.id))row.status='migration-pending';state.conflictCount=state.rows.filter(r=>r.status!=='ready').length;return {state,events,sampleRows,samples,migration,settings,readAt:new Date().toISOString()};
  }
  // Explicit read-only balance retrieval. Never creates a tab or sends money history.
  async function readBalances(grant,config){
   const B=root.HubAccountBalances;
   await privacy(grant,config.sheetId,config.owner);
   const settings=Object.fromEntries((await values(grant,config.sheetId,'設定','A1:B12')).slice(1));
   if(settings.format!==C.FORMAT||String(settings.version)!==String(C.VERSION)||settings.owner!==config.owner||settings.ledgerId!==config.ledgerId)fail('お金台帳の本人・識別子が一致しません');
   const props=await request(grant,sheet(config.sheetId)+'?fields=sheets.properties.title');
   if(!props.sheets?.some(s=>s.properties.title===B.TAB))return {missing:true,rows:[B.HEADERS],accounts:B.parse([B.HEADERS]),readAt:new Date().toISOString()};
   // FORMATTED_VALUE preserves zero-prefixed suffixes. Amounts must be plain integers.
   const get=async()=>{const response=await request(grant,sheet(config.sheetId,'/values/'+encodeURIComponent("'"+B.TAB+"'!A1:J5000"))+'?valueRenderOption=FORMATTED_VALUE');const rows=response.values||[];if(rows.length>=5000)fail('残高の取得上限です。全件を確認できません');return rows;};
   const first=await get(),second=await get();if(!same(first,second))fail('残高の読取り中に内容が変わりました。確認済みにはしていません');
   return {missing:false,rows:second,accounts:B.parse(second),readAt:new Date().toISOString()};
  }
  async function bootstrap(grant,owner){
   let attempt=(await store.state()).meta.createAttempt;if(!attempt){attempt={operationId:crypto.randomUUID(),ledgerId:crypto.randomUUID(),owner,started:false,sheetId:null};await store.putMeta('createAttempt',attempt,null);}if(attempt.owner!==owner)return fail('台帳作成を始めた本人と現在の接続先が違います');
   const name='PAPA HUB 個人入出金 '+attempt.operationId;
   if(!attempt.sheetId){const q="trashed = false and mimeType = 'application/vnd.google-apps.spreadsheet' and name = '"+name+"'",found=await request(grant,'https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({q,fields:'files(id)',pageSize:'100'}));if((found.files||[]).length>1)return fail('同じ台帳の候補が複数あります。自動で選んだり再作成したりしません');if(found.files?.length){attempt={...attempt,sheetId:found.files[0].id};await store.putMeta('createAttempt',attempt);}else if(attempt.started)return fail('前回の台帳作成結果は未確認です。少し待って同じボタンで再検索してください。別の台帳は作っていません');else{
     attempt={...attempt,started:true};await store.putMeta('createAttempt',attempt);
     const headerLists=[settingsRows({owner,ledgerId:attempt.ledgerId}),[C.HEADERS],[C.SAMPLE_HEADERS],[C.VIEW_HEADERS],[C.SYNC_HEADERS]],body={properties:{title:name},sheets:TABS.map((title,i)=>({properties:{sheetId:i,title,gridProperties:{rowCount:1000,columnCount:20,frozenRowCount:1}},data:[{startRow:0,startColumn:0,rowData:headerLists[i].map((row,index)=>({values:row.map(value=>({userEnteredValue:{stringValue:String(value)},...(index===0?{userEnteredFormat:{backgroundColor:{red:.94,green:.95,blue:.96},textFormat:{bold:true}}}:{})}))}))}]}))};
     const made=await request(grant,'https://sheets.googleapis.com/v4/spreadsheets',{method:'POST',body});if(!made.spreadsheetId)return fail('作成した台帳IDを確認できません');attempt={...attempt,sheetId:made.spreadsheetId};await store.putMeta('createAttempt',attempt);
    }}
   const config={sheetId:attempt.sheetId,owner,ledgerId:attempt.ledgerId,enabled:true};await read(grant,config);await store.configure(config);return config;
  }
  async function connect(grant,owner,sheetId){await privacy(grant,sheetId,owner);const rows=await values(grant,sheetId,'設定','A1:B12'),settings=Object.fromEntries(rows.slice(1)),config={sheetId,owner,ledgerId:settings.ledgerId,enabled:true};await read(grant,config);await store.configure(config);return config;}
  // 1.2.64 AIの入力タブ：本人の端末が同期のときだけ読む。見出しがなければ作る。書き返すのは取込状態の3列だけ
  async function aiRows(grant,config,range='A1:U5000'){const r=await request(grant,sheet(config.sheetId,'/values/'+encodeURIComponent("'"+root.HubMoneyAiInput.TAB+"'!"+range))+'?valueRenderOption=FORMATTED_VALUE');return r.values||[];}
  async function aiPlan(grant,config,state){const A=root.HubMoneyAiInput,props=await request(grant,sheet(config.sheetId)+'?fields=sheets.properties(title,sheetId,gridProperties.columnCount)');
   if(!props.sheets?.some(x=>x.properties.title===A.TAB)){await request(grant,sheet(config.sheetId,':batchUpdate'),{method:'POST',body:{requests:[{addSheet:{properties:{title:A.TAB,gridProperties:{rowCount:1000,columnCount:A.HEADERS.length,frozenRowCount:1}}}}]}});await request(grant,sheet(config.sheetId,'/values/'+encodeURIComponent("'"+A.TAB+"'!A1"))+'?valueInputOption=RAW',{method:'PUT',body:{majorDimension:'ROWS',values:[A.HEADERS]}});return {revisions:[],updates:[],count:{done:0,review:0,skip:0},created:true};}
   const tab=props.sheets.find(x=>x.properties.title===A.TAB).properties;
   // Keep the existing A:S cells and result columns unchanged. Only add empty T:U headers.
   const legacy=await aiRows(grant,config,'A1:S5000');
   A.headerKind(legacy[0]);
   if(Number.isInteger(tab.gridProperties?.columnCount)&&tab.gridProperties.columnCount<21){
    await request(grant,sheet(config.sheetId,':batchUpdate'),{method:'POST',body:{requests:[{appendDimension:{sheetId:tab.sheetId,dimension:'COLUMNS',length:21-tab.gridProperties.columnCount}}]}});
   }
   let rows=await aiRows(grant,config);
   if(A.headerKind(rows[0])==='legacy'){
    if(rows.some(r=>r.slice(19).some(v=>v!==''&&v!==null&&v!==undefined)))fail('入金先の見出しがなく追加列にデータがあります。上書きせず確認してください');
    await request(grant,sheet(config.sheetId,'/values/'+encodeURIComponent("'"+A.TAB+"'!T1:U1"))+'?valueInputOption=RAW',{method:'PUT',body:{majorDimension:'ROWS',values:[A.HEADERS.slice(19)]}});
    rows=await aiRows(grant,config);
   }
   if(rows.length>=5000)fail('AIの入力の取得上限です。全行を確認できないため取り込みません');
   const planned=await A.plan(rows,state);planned.inputRows=C.copy(rows);return planned;}

  async function aiWriteBack(grant,config,updates){const A=root.HubMoneyAiInput;for(let i=0;i<updates.length;i+=200)await request(grant,sheet(config.sheetId,'/values:batchUpdate'),{method:'POST',body:{valueInputOption:'RAW',data:A.updateRanges(updates.slice(i,i+200))}});}
  function assertLocalQuarantine(local,remote){const known=new Set(remote.quarantine.map(q=>C.canonical(q.raw))),extra=local.quarantine.filter(q=>!known.has(C.canonical(q.raw)));if(extra.length)fail('端末にGoogleと未照合の隔離履歴 '+extra.length+'件があります。同期完了にはしていません。原本を保持し、修復内容の確認まで編集・再送を止めてください');}
  async function sync(grant,config,{write=true}={}){if(active)return fail('お金の同期中です。完了を待ってください');active=true;const requestedWrite=write;let recoveryRequired=false;try{
    const before=await read(grant,config);await store.append(before.events,{remote:true});for(const sample of before.samples.samples)await store.saveSample(await C.packSample(sample));let local=await store.state();
    assertLocalQuarantine(local,before.state);
    if(before.state.quarantine.length){recoveryRequired=true;write=false;}
    let ai=null;if(write&&root.HubMoneyAiInput){try{ai=await aiPlan(grant,config,local);}catch(e){ai={revisions:[],updates:[],count:{done:0,review:0,skip:0},error:String(e.message||e)};}if(ai.revisions.length){
     const recheck=await read(grant,config),inputs=await aiRows(grant,config);
     if(recheck.state.checkpoint!==before.state.checkpoint||!same(inputs,ai.inputRows))fail('取り込み前に台帳またはAIの入力が変わりました。保存せず再確認してください');
     const expectedHeads={};for(const r of ai.revisions)if(r.action==='batch')for(const op of r.value.operations)expectedHeads[op.recordId]=op.parents;
     await store.append(ai.revisions,{expectedHeads});local=await store.state();
    }}
    if(write){const known=new Set(before.state.revisions.map(r=>r.revisionId+':'+r.fingerprint)),pending=local.revisions.filter(r=>!known.has(r.revisionId+':'+r.fingerprint));await append(grant,config.sheetId,'入出金履歴',pending.map(C.toRow));
     const device=local.meta.device;for(const sample of local.samples.filter(s=>s.device.id===device?.id)){const found=before.samples.samples.find(s=>s.id===sample.id);if(found){if(found.fingerprint!==sample.fingerprint||!same(found.device,sample.device))return fail('同じ端末比較IDの内容が異なります');continue;}const existing=new Map(before.sampleRows.filter(r=>r[0]===sample.id).map(r=>[Number(r[1]),r]));for(const row of sample.rows){const old=existing.get(Number(row[1]));if(old&&!same(old,row))return fail('端末比較の途中データが違います。元の記録を保持しました');}await append(grant,config.sheetId,'端末比較',sample.rows.filter(r=>!existing.has(Number(r[1]))));}
    }
    const verified=await read(grant,config),again=await read(grant,config);if(verified.state.checkpoint!==again.state.checkpoint||!same(verified.samples,again.samples))return fail('照合中に別の端末から更新されました。データは保持し、最新版の確認は再試行してください');
    await store.append(again.events,{remote:true});for(const sample of again.samples.samples)await store.saveSample(await C.packSample(sample));local=await store.state();assertLocalQuarantine(local,again.state);if(again.state.quarantine.length){recoveryRequired=true;write=false;}if(write){const all=new Set(again.state.revisions.map(r=>r.revisionId+':'+r.fingerprint));if(local.revisions.some(r=>!all.has(r.revisionId+':'+r.fingerprint)))return fail('端末の履歴がGoogleへ届いたことを確認できません');for(const sample of local.samples.filter(s=>s.device.id===local.meta.device?.id))if(!again.samples.samples.some(s=>s.id===sample.id&&s.fingerprint===sample.fingerprint))return fail('端末比較のGoogle読戻しが一致しません');
     const projected=await projection(grant,config,again.state,{write:true});if(projected.appended)await projection(grant,config,again.state);const at=new Date().toISOString(),sample=local.samples.filter(s=>s.device.id===local.meta.device?.id).at(-1),notice=(again.migration.active?'指定された端末比較から移行済み。':'端末比較・未統合。')+'未送信端末の現在内容と銀行実績は未確認。照合表示は履歴の照合IDと一致する版だけ参照';await append(grant,config.sheetId,'同期記録',[[crypto.randomUUID(),local.meta.device?.id||'',local.meta.device?.name||'未設定',at,again.state.checkpoint,again.state.revisionCount,again.state.rows.length,again.state.conflictCount,sample?.id||'',notice]]);
     const final=await read(grant,config);if(final.state.checkpoint!==again.state.checkpoint||!same(final.samples,again.samples))return fail('保存確認中に台帳が更新されました。再同期してください。履歴は保持しています');
     if(ai?.updates?.length){const have=new Set(final.state.revisions.map(r=>r.revisionId+':'+r.fingerprint));const unchanged=same(await aiRows(grant,config),ai.inputRows);if(unchanged&&!final.state.conflictCount&&!final.state.quarantine.length&&ai.revisions.every(r=>have.has(r.revisionId+':'+r.fingerprint)))await aiWriteBack(grant,config,ai.updates);else ai.error='AIの入力の取り込みを台帳で確かめられません。取込状態は書いていません';}
    }
    const receipt={recoveryRequired,requestedWrite,at:new Date().toISOString(),checkpoint:again.state.checkpoint,revisionCount:again.state.revisionCount,recordCount:again.state.rows.length,conflicts:again.state.conflictCount,quarantine:again.state.quarantine.length,samples:again.samples.samples.map(s=>({id:s.id,device:s.device,at:s.at,fingerprint:s.fingerprint})),sampleIssues:again.samples.issues,migration:again.migration.sourceDrift.length?'移行後の端末変更は未照合':again.migration.active?'指定比較から移行済み':'未統合',write,ai:ai?{done:ai.count.done,review:ai.count.review,error:ai.error||null}:null};await store.putMeta('remote:'+config.ledgerId,receipt);return {ok:!recoveryRequired&&again.state.quarantine.length===0&&again.state.conflictCount===0&&again.samples.issues.length===0&&again.migration.sourceDrift.length===0&&!again.migration.plans.some(p=>p.status!=='ready'),state:again.state,receipt,samples:again.samples};
   }finally{active=false;}}
  return {read,readBalances,sync,bootstrap,connect,privacy,active:()=>active};
 }
 root.HubMoneyCloud={create,SCOPE,TABS,settingsRows};
})(globalThis);
