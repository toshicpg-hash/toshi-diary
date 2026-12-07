/* Read-only recovery history verifier. No planning, transport or execution capability. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./hub-money-ledger.js'):root.HubMoneyLedger);if(typeof module==='object'&&module.exports)module.exports=api;else root.HubMoneyRecovery=api;})(globalThis,function(C){
'use strict';const FORMAT='papa-money-recovery-v1',CHAIN='papa-money-recovery-chain-v2',same=(a,b)=>C.canonical(a)===C.canonical(b),fail=m=>{throw Error(m);};
function readersCheck(readers,snapshotHash,capability=FORMAT){if(!Array.isArray(readers)||readers.length!==2||new Set(readers.map(x=>x.deviceId)).size!==2||readers.some(x=>!C.safeId(x.deviceId)||x.capability!==capability||!x.evidence?.trim()||!Number.isFinite(Date.parse(x.checkedAt))||x.snapshotHash!==snapshotHash||x.pendingPreserved!==true))fail('両端末の対応版・基準履歴・保全の実確認が必要です');}
const sorted=rs=>[...rs].sort((a,b)=>a.revisionId.localeCompare(b.revisionId));
function decode(rows){if(!Array.isArray(rows)||!same(rows[0],C.HEADERS))fail('復旧台帳の列が違います');return rows.slice(1).filter(r=>r.some(v=>v!==''&&v!==null)).map(raw=>{try{return C.fromRow(raw);}catch(e){return {recordId:C.safeId(String(raw[1]))?String(raw[1]):null,revisionId:C.safeId(String(raw[0]))?String(raw[0]):null,invalidRow:C.copy(raw),problem:e.message};}});}
async function rawEvents(rows){const result=[];for(const [i,raw]of rows.slice(1).entries()){if(!raw.some(v=>v!==''&&v!==null))continue;try{const r=C.fromRow(raw);await C.verify(r);result.push(r);}catch(e){result.push({recordId:C.safeId(String(raw[1]))?String(raw[1]):null,revisionId:C.safeId(String(raw[0]))?String(raw[0]):null,invalidRow:C.copy(raw),problem:e.message});}}return result;}
function body(raw){if(!Array.isArray(raw)||raw.length!==8)fail('対象原本は8列が必要です');const b=JSON.parse(raw[6]);if(!b||b.format!==C.FORMAT||!b.value||!['settle','edit'].includes(raw[3]))fail('復旧対象の意味を確認できません');return b;}
function draftValue(raw,request,parent){const b=body(raw),v=C.copy(b.value);if(parent.value.done||parent.value.actuals.length||v.kind!==parent.value.kind||v.subjectMonth!==parent.value.subjectMonth||v.done!==true||v.actuals?.length!==1)fail('親の状態・対象月・単一実績を確認してください');const a=v.actuals[0];
 if(!C.date(a.date)||!C.integer(a.amount)||!a.account?.label?.trim()||!['bank-verified','ledger-verified','reported'].includes(a.evidence?.status)||!a.evidence?.note?.trim())fail('実績の根拠が不明です');
 if(!request.accountReference?.trim()||request.accountReference.length>160||!request.evidenceRef?.trim()||request.evidenceRef.length>2000||request.accountLabel!==a.account.label||!['preserve','unconfirmed'].includes(request.subjectMonthReview))fail('口座の根拠・対象月の扱いを明示してください');
 if(a.account.reference&&a.account.reference!==request.accountReference)fail('元の口座参照を変更できません');a.account.reference=request.accountReference;
 if(request.subjectMonthReview==='unconfirmed')v.subjectMonthReview={status:'unconfirmed',note:'既存の対象月は保持。銀行実績だけでは対象月を確定していません。'};
 C.valueCheck(v);return v;
}
// 1.2.63: 手で書かれて形がずれた履歴（列の不足・SHAの不一致）を、中身はそのまま正式な形で入れ直す（request.mode==='reseal'）。
// 版2の封筒だけ。作成・消込・編集。親は基準履歴か、同じ封筒の前の入れ直し。口座の参照が抜けていれば本人確認済みの参照を足せる。
function resealValue(raw,request,parent){
 if(!Array.isArray(raw)||raw.length<7||raw.length>8)fail('対象原本の列を確認できません');const action=raw[3];if(!['create','settle','edit'].includes(action))fail('入れ直せる操作は作成・消込・編集だけです');
 let b;try{b=JSON.parse(raw[6]);}catch{fail('入出金JSONを読めません');}if(!b||b.format!==C.FORMAT||b.version!==1||!b.value)fail('入出金JSONの形式を確認できません');const v=C.copy(b.value);
 if(action==='create'){if(parent)fail('作成の対象の記録がもうあります');}
 else{if(!parent)fail('親の記録がありません');if(v.kind!==parent.value.kind)fail('親と入出金の種類が違います');if(action==='settle'&&(parent.value.done||parent.value.actuals.length))fail('親がもう消込済みです');}
 if(request.accountReference!==undefined){if(!request.accountReference?.trim()||request.accountReference.length>160||!request.evidenceRef?.trim()||request.evidenceRef.length>2000||!request.accountLabel)fail('口座の根拠を明示してください');let n=0;for(const a of v.actuals||[])if(a.account?.label===request.accountLabel&&!a.account.reference){a.account.reference=request.accountReference;n++;}if(!n)fail('参照を足す実績がありません');}
 C.valueCheck(v);return v;
}
// 1.2.62: 復旧封筒は「前の封筒に続ける」形で順番に使える（版2は previous で一つ前の封筒を指す）。分岐・切れ目・重複は止める。
function chainOf(envelopes){
 const byId=new Map();for(const e of envelopes){if(byId.has(e.revisionId))fail('同じIDの違う復旧封筒があります');byId.set(e.revisionId,e);}
 const next=new Map();let root=null;
 for(const e of envelopes){const m=e.recovery,prev=m?.version===2?m.previous:null;
  if(m?.version===1||(m?.version===2&&prev===null)){if(root)fail('復旧封筒の始まりが複数あります');root=e;continue;}
  if(m?.version!==2||typeof prev!=='string'||!byId.has(prev))fail('一つ前の復旧封筒が見つかりません');if(next.has(prev))fail('復旧封筒が分かれています（同じ封筒の続きが複数）');next.set(prev,e);}
 if(!root)fail('復旧封筒の始まりがありません');const chain=[root];while(next.has(chain.at(-1).revisionId))chain.push(next.get(chain.at(-1).revisionId));
 if(chain.length!==envelopes.length)fail('つながっていない復旧封筒があります');return chain;
}
async function applyEnvelope(e,activeOthers,applied,covered,archives,records,replaced=new Map()){
 const m=e.recovery;await C.verify(e);if(e.action!=='batch'||m?.format!==FORMAT||![1,2].includes(m.version)||!Array.isArray(m.baselineIds)||new Set(m.baselineIds).size!==m.baselineIds.length||!Array.isArray(m.entries)||m.entries.length!==e.value.operations.length)fail('復旧封筒が不正です');
 readersCheck(m.readers,m.snapshotHash,m.version===1?FORMAT:CHAIN);if(!/^[a-f0-9]{64}$/.test(m.snapshotHash)||C.toRow(e)[6].length>40000)fail('復旧封筒の基準・容量が不正です');
 const base=await C.audit([...activeOthers.filter(r=>!covered.has(C.canonical(r))),...applied]),pins=sorted(base.revisions.filter(r=>m.baselineIds.includes(r.revisionId)));
 if(pins.length!==m.baselineIds.length||await C.hash(pins)!==m.baselineHash)fail('復旧の基準履歴が一致しません');const baseline=await C.audit(pins),local=new Set(),localHeads=new Map();
 for(const [i,entry]of m.entries.entries()){
  const matches=[];for(const q of base.quarantine)if(q.raw.invalidRow&&await C.hash(q.raw.invalidRow)===entry.rawHash)matches.push(q);
  const reseal=entry.request?.mode==='reseal';if(reseal&&m.version!==2)fail('入れ直しは版2の復旧封筒だけです');
  if(!matches.length||(local.has(entry.recordId)&&!(reseal&&localHeads.has(entry.recordId)))||records.has(entry.revisionId))fail('隔離原本がないか対応が重複しています');local.add(entry.recordId);records.add(entry.revisionId);const raw=matches[0].raw.invalidRow,child=e.value.operations[i];
  if(reseal){
   const prior=localHeads.get(entry.recordId),parent=prior?{heads:[prior.revisionId],value:prior.value}:C.current(baseline,entry.recordId),heads=raw[3]==='create'?[]:(parent?.heads||null);
   let rawParents;try{rawParents=JSON.parse(raw[2]);}catch{fail('元の履歴IDを読めません');}const mapped=Array.isArray(rawParents)?rawParents.map(p=>replaced.get(p)||p):null;
   if(raw[0]!==entry.revisionId||raw[1]!==entry.recordId||!heads||child.recordId!==entry.recordId||child.action!==raw[3]||!same(child.parents,heads)||(!same(mapped,heads)&&entry.request.parentsReviewed!==true)||!same(child.value,resealValue(raw,entry.request,raw[3]==='create'?((base.revisions.some(r=>r.recordId===entry.recordId)||localHeads.has(entry.recordId))?{value:{}}:null):parent)))fail('原本・親・入れ直しの対応が不一致です');
   localHeads.set(entry.recordId,{revisionId:child.revisionId,value:child.value});replaced.set(entry.revisionId,child.revisionId);
  }else{const parent=C.current(baseline,entry.recordId);
  if(raw[0]!==entry.revisionId||raw[1]!==entry.recordId||!parent||!same(JSON.parse(raw[2]),parent.heads)||child.recordId!==entry.recordId||child.action!=='settle'||!same(child.parents,parent.heads)||!same(child.value,draftValue(raw,entry.request,parent)))fail('原本・親・正式実績の対応が不一致です');}
  for(const q of matches)covered.add(C.canonical(q.raw));
  // Old clients may have retained the same invalid revision as a parsed object.
  let parsed;try{parsed=C.fromRow(raw);}catch{}if(parsed)for(const q of base.quarantine)if(same(q.raw,parsed))covered.add(C.canonical(q.raw));
  archives.push({raw:C.copy(raw),rawHash:entry.rawHash,recordId:entry.recordId,originalRevisionId:entry.revisionId,replacementRevisionId:child.revisionId,operationId:e.revisionId,...(reseal?{mode:'reseal'}:{})});
 }
 applied.push(e);
}
async function auditEvents(input){
 const envelopes=[...new Map(input.filter(r=>r?.recovery).map(r=>[C.canonical(r),r])).values()];if(!envelopes.length)return {...await C.audit(input),recoveryArchives:[]};
 const chain=chainOf(envelopes),others=input.filter(r=>!r.recovery),applied=[],covered=new Set(),archives=[],records=new Set();
 const replaced=new Map();for(const e of chain)await applyEnvelope(e,others,applied,covered,archives,records,replaced);
 const active=input.filter(r=>!covered.has(C.canonical(r))),state=await C.audit(active);
 for(const e of chain)if(e.value.operations.some(c=>C.current(state,c.recordId)?.status!=='ready'))fail('復旧対象に想定外の編集・競合があります');
 return {...state,recoveryArchives:archives};
}
async function inspect(rows){decode(rows);const events=await rawEvents(rows);return {events,state:await auditEvents(events)};}
return {FORMAT,CHAIN,inspect,auditEvents};
});
