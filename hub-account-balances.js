/* Confirmed bank snapshots: read-only, separate from money events and totals. */
(function(root){
 'use strict';
 const TAB='口座残高',HEADERS=['確認ID','口座枠','銀行名','口座の参照','口座末尾4桁','確認残高（円）','残高確認日時','確認根拠'];
 const EXTENDED_HEADERS=[...HEADERS,'支店名','口座番号'];
 const AVAILABLE_HEADERS=[...EXTENDED_HEADERS,'引出可能額（円）','引出可能額確認日時','引出可能額確認根拠'];
 const SLOTS=[...Array.from({length:4},(_,i)=>({id:'tama-'+(i+1),bank:'多摩信用金庫',label:'多摩信用金庫 '+(i+1)})),{id:'mizuho-1',bank:'みずほ銀行',label:'みずほ銀行'},{id:'ryukyu-1',bank:'琉球銀行',label:'琉球銀行'}];
 const fail=m=>{throw Error(m);};
 function parse(rows,{now=Date.now()}={}){
  const available=Array.isArray(rows)&&JSON.stringify(rows[0])===JSON.stringify(AVAILABLE_HEADERS);
  const extended=available||Array.isArray(rows)&&JSON.stringify(rows[0])===JSON.stringify(EXTENDED_HEADERS);
  if(!Array.isArray(rows)||!extended&&JSON.stringify(rows[0])!==JSON.stringify(HEADERS))fail('口座残高の列を確認できません');
  const groups=new Map(),ids=new Map(),references=new Map();
  rows.slice(1).forEach((row,i)=>{
   if(!Array.isArray(row))fail('口座残高の行形式が違います');if(row.every(x=>x===''||x===null))return;
   if(available?(row.length<10||row.length>13):row.length!==(extended?10:8))fail('口座残高 '+(i+2)+'行目の列数が違います');
   const [id,slot,bank,reference,last4,raw,at,evidence]=row,def=SLOTS.find(s=>s.id===slot);
   if(!def||bank!==def.bank)fail('口座枠と銀行の対応を確認してください');
   if(typeof id!=='string'||! /^[A-Za-z0-9:_-]{1,150}$/.test(id)||typeof reference!=='string'||!reference.trim()||reference.length>200||typeof last4!=='string'||!/^\d{4}$/.test(last4))fail('確認ID・口座の参照・末尾4桁を確認してください');
   if(typeof evidence!=='string'||!evidence.trim()||evidence.length>1000)fail('残高の確認根拠が必要です');
   if(typeof raw!=='number'&&!(typeof raw==='string'&&/^-?(0|[1-9]\d*)$/.test(raw)))fail('残高は円単位の整数で確認してください');
   const amount=Number(raw);if(!Number.isSafeInteger(amount))fail('残高は円単位の整数で確認してください');
   if(typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(at)||!Number.isFinite(Date.parse(at))||Date.parse(at)>now||new Date(at.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==at.slice(0,10))fail('残高確認日時は実際に確認した日時と時差が必要です');
   const branch=extended?row[8]:'',accountNumber=extended?row[9]:'';
   if(extended&&(typeof branch!=='string'||!branch.trim()||branch.length>80||typeof accountNumber!=='string'||!/^\d{7}$/.test(accountNumber)||accountNumber.slice(-4)!==last4))fail('支店名・7桁の口座番号・末尾の一致を確認してください');
   const key=JSON.stringify(row);if(ids.has(id)){if(ids.get(id)!==key)fail('同じ確認IDに異なる残高があります');return;}ids.set(id,key);
   const ref=reference.trim();if(references.has(ref)&&references.get(ref)!==slot)fail('同じ口座が複数の枠にあります');references.set(ref,slot);
   const group=groups.get(slot)||[];if(group.some(s=>s.reference!==ref||s.last4!==last4||s.branch!==branch||s.accountNumber!==accountNumber))fail('同じ口座枠の識別情報が変わっています');
   group.push({id,slot,reference:ref,last4,branch,accountNumber,amount,at,evidence,...(slot==='mizuho-1'?{availableInput:available?row.slice(10):[]}: {})});groups.set(slot,group);
  });
  return SLOTS.map(s=>{const group=(groups.get(s.id)||[]).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));if(!group.length)return {...s,confirmed:false,...(s.id==='mizuho-1'?{available:{confirmed:false}}:{})};const latest=group[0];if(group.some(x=>Date.parse(x.at)===Date.parse(latest.at)&&x.amount!==latest.amount))fail('同じ確認日時の残高が一致しません');const {availableInput,...snapshot}=latest;return {...s,...snapshot,confirmed:true,...(s.id==='mizuho-1'?{available:availableSnapshot(group,now)}:{})};});
 }
 // Supplemental observations never change the deposit snapshot or other accounts.
 function availableSnapshot(group,now){
  const observations=[];
  for(const r of group){
   const fields=r.availableInput||[];if(fields.every(v=>v===''||v===null||v===undefined))continue;
   const [raw,at,evidence]=fields,amount=Number(raw);
   if(!(typeof raw==='number'||typeof raw==='string'&&/^(0|[1-9]\d*)$/.test(raw))||!Number.isSafeInteger(amount)||amount<0||typeof evidence!=='string'||!evidence.trim()||evidence.length>1000||typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(at)||!Number.isFinite(Date.parse(at))||Date.parse(at)>now||new Date(at.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==at.slice(0,10))return {confirmed:false,issue:'引出可能額・確認日時・根拠を確認してください'};
   observations.push({amount,at,evidence});
  }
  if(!observations.length)return {confirmed:false};observations.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));const latest=observations[0];
  if(observations.some(x=>Date.parse(x.at)===Date.parse(latest.at)&&x.amount!==latest.amount))return {confirmed:false,issue:'同じ確認日時の引出可能額が一致しません'};
  return {...latest,confirmed:true};
 }
 root.HubAccountBalances={TAB,HEADERS,EXTENDED_HEADERS,AVAILABLE_HEADERS,SLOTS,parse};if(typeof module!=='undefined')module.exports=root.HubAccountBalances;
})(globalThis);
