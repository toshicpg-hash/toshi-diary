/* 1.2.64 AIの入力：ナミ・ミュウは台帳の「AIの入力」タブに簡単な表で書くだけ。本人の端末が同期のときに読み、
   端末と同じ検証で正式な改訂（照合番号つき）にして台帳へ入れる。台帳の厳しい形の行をAIが手で書くことはない。
   ・同じ入力IDは1回だけ。改訂IDと中身は入力から決まる（どちらの端末が取り込んでも同じ行になる）。
   ・おかしい行はその行だけ「要確認」にして理由を書き返す。ほかの行の取り込みや同期は止めない。
   ・銀行・家賃正本・資金繰表には触れない。 */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./hub-money-ledger.js'):root.HubMoneyLedger);if(typeof module==='object'&&module.exports)module.exports=api;else root.HubMoneyAiInput=api;})(globalThis,function(C){
'use strict';
const TAB='AIの入力';
const HEADERS=['入力ID','種類','記録ID','件名','入出金','対象月','予定日','予定額','実入出金日','実績額','口座名','口座の参照','根拠','根拠メモ','書いた人','書いた日時','取込状態','取込日時','取込メモ'];
const COL=Object.fromEntries(HEADERS.map((h,i)=>[h,i])),STATE_COL=COL['取込状態'];
const DEVICE={id:'ai-input',name:'AIの入力'};
const KINDS={'入金':'income','支払':'payment'},EVIDENCE={'銀行確認':'bank-verified','台帳確認':'ledger-verified','本人報告':'reported'},TYPES=['新規予定','消込'];
const fail=m=>{throw Error(m);};
const cell=(r,name)=>{const v=r[COL[name]];return v===null||v===undefined?'':String(v).trim();};
const amount=(s,name)=>{const t=s.replace(/[,，円\s]/g,'');if(!/^\d{1,12}$/.test(t))fail(name+'は円の整数で書いてください');const n=Number(t);if(!Number.isSafeInteger(n))fail(name+'が大きすぎます');return n;};
// 日付：2026-12-03 か 2026/12/3。表計算の日付の数（シリアル値）は読み違えやすいので受け付けない
function day(s,name){const m=/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);if(!m)fail(name+'は 2026-12-03 の形で書いてください');const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');if(!C.date(d))fail(name+'の日付がありません');return d;}
function monthOf(s){if(!s)return null;const m=/^(\d{4})[-/](\d{1,2})$/.exec(s);if(!m)fail('対象月は 2026-12 の形で書いてください（分からなければ空）');const v=m[1]+'-'+m[2].padStart(2,'0');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(v))fail('対象月がありません');return v;}
function writtenAt(s){const t=Date.parse(s.includes('T')||s.includes('Z')?s:s.replace(' ','T')+'+09:00');if(!s||!Number.isFinite(t))fail('書いた日時は 2026-12-07 09:30 の形で書いてください（日本時間）');return new Date(t).toISOString();}
function actual(r,id){
 const date=day(cell(r,'実入出金日'),'実入出金日'),value=amount(cell(r,'実績額'),'実績額'),label=cell(r,'口座名'),reference=cell(r,'口座の参照'),status=EVIDENCE[cell(r,'根拠')],note=cell(r,'根拠メモ');
 if(!label)fail('口座名を書いてください');if(!reference)fail('口座の参照（例：末尾1234、社長室金庫）を書いてください');if(!status)fail('根拠は「銀行確認」「台帳確認」「本人報告」のどれかにしてください');if(!note)fail('根拠メモを書いてください（どの明細・だれの報告か）');
 if(label.length>160||reference.length>160||note.length>2000)fail('口座名・参照・根拠メモが長すぎます');
 return {id:'actual:ai-'+id,date,amount:value,account:{label,reference},evidence:{status,note}};
}
const hasActual=r=>['実入出金日','実績額','口座名','口座の参照','根拠','根拠メモ'].some(n=>cell(r,n));
// rows：タブの全行（1行目は見出し）。state：Googleから読んだ台帳の状態。返すのは、足す改訂と、書き返す取込状態。
async function plan(rows,state,{now=new Date().toISOString()}={}){
 if(!Array.isArray(rows)||!rows.length)return {revisions:[],updates:[],count:{done:0,review:0,skip:0}};
 if(C.canonical(rows[0].slice(0,HEADERS.length).map(v=>String(v??'').trim()))!==C.canonical(HEADERS))fail(TAB+'の見出しが違います。取り込みを止めました（台帳は変えていません）');
 const revisions=[],updates=[],count={done:0,review:0,skip:0},ids=new Map();let cur=state;const known=new Set(state.revisions.map(r=>r.revisionId));
 for(let i=1;i<rows.length;i++){const r=rows[i];if(!Array.isArray(r)||!r.some(v=>v!==''&&v!==null&&v!==undefined))continue;const id=cell(r,'入力ID');if(id)ids.set(id,(ids.get(id)||0)+1);}
 for(let i=1;i<rows.length;i++){
  const r=rows[i];if(!Array.isArray(r)||!r.some(v=>v!==''&&v!==null&&v!==undefined))continue;
  if(cell(r,'取込状態')){count.skip++;continue;}
  const sheetRow=i+1,mark=(state,memo)=>{updates.push({row:sheetRow,values:[state,now,memo]});count[state==='取込済'?'done':'review']++;};
  try{
   const id=cell(r,'入力ID');if(!/^[A-Za-z0-9_.-]{1,100}$/.test(id))fail('入力IDは英数字・-・_・. で100文字まで');if(ids.get(id)>1)fail('同じ入力IDの行が複数あります');
   const type=cell(r,'種類');if(!TYPES.includes(type))fail('種類は「新規予定」か「消込」にしてください');
   const by=cell(r,'書いた人');if(!by||by.length>40)fail('書いた人を書いてください');
   const at=writtenAt(cell(r,'書いた日時')),reason=('AIの入力（'+by+'・入力ID '+id+'）').slice(0,2000);
   const createId='ai-input:'+id,settleId='ai-input:'+id+':settle';
   if(type==='新規予定'){
    if(known.has(createId)){mark('取込済','台帳に取り込み済み');continue;}
    const title=cell(r,'件名'),kind=KINDS[cell(r,'入出金')];if(!title)fail('件名を書いてください');if(!kind)fail('入出金は「入金」か「支払」にしてください');
    const value={kind,title,subjectMonth:monthOf(cell(r,'対象月')),plannedDate:day(cell(r,'予定日'),'予定日'),plannedAmount:amount(cell(r,'予定額'),'予定額'),actuals:[],done:false,businessKey:null,source:{type:'ai-input',inputId:id,by,writtenAt:at},note:''};
    const rec='ai:'+id,made=[];made.push(await C.change(cur,{recordId:rec,revisionId:createId,parents:[],action:'create',device:DEVICE,at,reason,value}));
    if(hasActual(r)){const a=actual(r,id),after=await C.audit([...cur.revisions,...made]);made.push(await C.change(after,{recordId:rec,revisionId:settleId,parents:C.current(after,rec).heads,action:'settle',device:DEVICE,at,reason,value:{...value,done:true,actuals:[a]}}));}
    revisions.push(...made);cur=await C.audit([...cur.revisions,...made]);mark('取込済',made.length===2?'新規予定と消込を台帳へ':'新規予定を台帳へ');
   }else{
    if(known.has(settleId)){mark('取込済','台帳に取り込み済み');continue;}
    const rec=cell(r,'記録ID');if(!C.safeId(rec))fail('消込は記録ID（照合表示の記録ID）を書いてください');
    const row=C.current(cur,rec);if(!row)fail('その記録IDの記録が台帳にありません');if(row.status!=='ready')fail('その記録は確認待ち・競合中です。本人の端末で確かめてください');if(row.value.done)fail('その記録はもう消込済みです');
    if(row.value.kind==='transfer')fail('振替は専用の手順で入れてください');
    const a=actual(r,id);if(row.value.actuals.some(x=>x.id===a.id))fail('同じ実績がもうあります');
    const made=await C.change(cur,{recordId:rec,revisionId:settleId,parents:row.heads,action:'settle',device:DEVICE,at,reason,value:{...row.value,done:true,actuals:[...row.value.actuals,a]}});
    revisions.push(made);cur=await C.audit([...cur.revisions,made]);mark('取込済','消込を台帳へ');
   }
  }catch(e){mark('要確認',String(e.message||e).slice(0,300));}
 }
 return {revisions,updates,count};
}
// 取込状態の列（Q〜S）に書き返す範囲
const updateRanges=updates=>updates.map(u=>({range:"'"+TAB+"'!Q"+u.row+':S'+u.row,values:[u.values]}));
return {TAB,HEADERS,DEVICE,STATE_COL,plan,updateRanges};
});
