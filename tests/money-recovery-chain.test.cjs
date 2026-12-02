'use strict';
// 1.2.62：復旧封筒を順番に使う（架空のデータだけ）
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../hub-money-ledger.js'),R=require('../hub-money-recovery.js');
const device={id:'synthetic-device',name:'Fold8'},base={kind:'income',title:'架空の記録',subjectMonth:null,plannedDate:'2026-11-01',plannedAmount:100,actuals:[],done:false,businessKey:null,source:{type:'hub'},note:''};
const sorted=rs=>[...rs].sort((a,b)=>a.revisionId.localeCompare(b.revisionId));
async function create(i){return C.seal({format:C.FORMAT,version:1,revisionId:'parent'+i,recordId:'record'+i,parents:[],action:'create',at:'2026-11-01T00:00:00Z',device,reason:'synthetic',value:base});}
// 実際の不具合と同じ形：口座の名前はあるが参照がない消込。列とSHAは正しい。
async function missingReference(parent,i){
 const value={...base,done:true,actuals:[{id:'actual'+i,date:'2026-11-02',amount:100,account:{label:'架空の口座'},evidence:{status:'bank-verified',note:'架空の根拠'}}]};
 const r={format:C.FORMAT,version:1,revisionId:'bad'+i,recordId:parent.recordId,parents:[parent.revisionId],action:'settle',at:'2026-11-03T00:00:00Z',device:{id:'synthetic-writer',name:'架空'},reason:'synthetic',value};
 const fingerprint=await C.hash(r);
 return [r.revisionId,r.recordId,C.canonical(r.parents),r.action,r.at,C.canonical(r.device),C.canonical({format:r.format,version:r.version,value,reason:r.reason}),fingerprint];
}
// 読み込みだけ（判定は各試験の auditEvents で行う）
async function rawEvents(rows){const out=[];for(const raw of rows){try{const r=C.fromRow(raw);await C.verify(r);out.push(r);}catch(e){out.push({recordId:C.safeId(String(raw[1]))?String(raw[1]):null,revisionId:C.safeId(String(raw[0]))?String(raw[0]):null,invalidRow:C.copy(raw),problem:e.message});}}return out;}
async function envelope(id,rows,raws,{version,previous,capability,stateEvents}){
 const pinsState=await R.auditEvents(stateEvents),pins=sorted(pinsState.revisions.filter(r=>!r.recovery)),baseline=await C.audit(pins),entries=[],operations=[];
 for(const [n,raw]of raws.entries()){const v=C.copy(JSON.parse(raw[6]).value),parent=C.current(baseline,raw[1]);v.actuals[0].account.reference='synthetic-ref-'+n;entries.push({rawHash:await C.hash(raw),recordId:raw[1],revisionId:raw[0],request:{accountLabel:'架空の口座',accountReference:'synthetic-ref-'+n,evidenceRef:'synthetic-evidence',subjectMonthReview:'preserve'}});operations.push({format:C.FORMAT,version:1,recordId:raw[1],parents:parent.heads,action:'settle',value:v});}
 const batch=await C.sealBatch({id,at:'2026-11-04T00:00:00Z',device:{id:'synthetic-reviewer',name:'架空'},reason:'synthetic',operations}),snapshotHash=await C.hash(rows);
 const recovery={format:R.FORMAT,version,...(version===2?{previous}:{}),snapshotHash,baselineIds:pins.map(r=>r.revisionId),baselineHash:await C.hash(pins),entries,readers:['flip','fold'].map(deviceId=>({deviceId,capability,snapshotHash,pendingPreserved:true,evidence:'synthetic only',checkedAt:'2026-11-04T00:00:00Z'}))};
 return C.seal({...batch,recovery});
}
async function fixture(){
 const creates=[];for(let i=0;i<4;i++)creates.push(await create(i));
 const first=[await missingReference(creates[0],0),await missingReference(creates[1],1)],second=[await missingReference(creates[2],2),await missingReference(creates[3],3)];
 const rows1=[...creates.map(C.toRow),...first],ev1=await rawEvents(rows1),e1=await envelope('synthetic-recovery-1',rows1,first,{version:1,capability:R.FORMAT,stateEvents:ev1});
 const rows2=[...rows1,C.toRow(e1),...second],ev2=await rawEvents(rows2);
 return {creates,first,second,e1,rows2,ev2,make:(opts)=>envelope('synthetic-recovery-2',rows2,second,{version:2,previous:e1.revisionId,capability:R.CHAIN,stateEvents:ev2,...opts})};
}
const reference=(state,id)=>C.current(state,id).value.actuals[0].account.reference;

test('the real failure shape (account label without reference) is quarantined',async()=>{const f=await fixture(),s=await R.auditEvents(f.ev2);assert.equal(s.quarantine.length,2);assert.equal(s.recoveryArchives.length,2);});
test('a single 1.2.60 envelope keeps working unchanged',async()=>{const f=await fixture(),s=await R.auditEvents(await rawEvents([...f.creates.map(C.toRow),...f.first,C.toRow(f.e1)]));assert.equal(s.quarantine.length,0);assert.equal(s.recoveryArchives.length,2);assert.equal(reference(s,'record0'),'synthetic-ref-0');});
test('a second envelope that follows the first repairs the new rows',async()=>{
 const f=await fixture(),e2=await f.make(),rows=[...f.rows2,C.toRow(e2)],s=await R.auditEvents(await rawEvents(rows));
 assert.equal(s.quarantine.length,0);assert.equal(s.recoveryArchives.length,4);for(let i=0;i<4;i++)assert.equal(C.current(s,'record'+i).status,'ready');assert.equal(reference(s,'record2'),'synthetic-ref-0');assert.equal(reference(s,'record3'),'synthetic-ref-1');
 const shuffled=await rawEvents([...rows].reverse());assert.equal((await R.auditEvents(shuffled)).checkpoint,s.checkpoint);
 assert((await R.inspect([C.HEADERS,...rows])).state.recoveryArchives.length===4);
});
test('chain breaks are refused, not merged',async()=>{
 const f=await fixture();
 await assert.rejects(R.auditEvents(await rawEvents([...f.creates.map(C.toRow),...f.first,...f.second,C.toRow(await f.make())])),/一つ前の復旧封筒が見つかりません/);
 await assert.rejects(R.auditEvents(await rawEvents([...f.rows2,C.toRow(await f.make({previous:'nothing'}))])),/一つ前の復旧封筒が見つかりません/);
 await assert.rejects(R.auditEvents(await rawEvents([...f.rows2,C.toRow(await f.make({version:1,capability:R.FORMAT}))])),/始まりが複数/);
 const a=await f.make(),b=await envelope('synthetic-recovery-3',f.rows2,f.second,{version:2,previous:f.e1.revisionId,capability:R.CHAIN,stateEvents:f.ev2});
 await assert.rejects(R.auditEvents(await rawEvents([...f.rows2,C.toRow(a),C.toRow(b)])),/分かれています/);
});
test('a chained envelope needs readers that understand the chain',async()=>{const f=await fixture();await assert.rejects(R.auditEvents(await rawEvents([...f.rows2,C.toRow(await f.make({capability:R.FORMAT}))])),/両端末の対応版/);});
test('an already repaired original cannot be repaired again',async()=>{
 const f=await fixture(),again=await envelope('synthetic-recovery-2',f.rows2,[f.first[0]],{version:2,previous:f.e1.revisionId,capability:R.CHAIN,stateEvents:f.ev2});
 await assert.rejects(R.auditEvents(await rawEvents([...f.rows2,C.toRow(again)])),/隔離原本がないか対応が重複/);
});
test('a new bad row on an already repaired record stays blocked',async()=>{
 const f=await fixture(),late=await missingReference(f.creates[0],9),rows=[...f.rows2,late];
 await assert.rejects((async()=>{const ev=await rawEvents(rows),e2=await envelope('synthetic-recovery-2',rows,[late],{version:2,previous:f.e1.revisionId,capability:R.CHAIN,stateEvents:ev});return R.auditEvents(await rawEvents([...rows,C.toRow(e2)]));})(),/原本・親・正式実績の対応が不一致|想定外の編集・競合/);
});
