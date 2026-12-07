'use strict';
// 1.2.63：手で書かれて形がずれた履歴（列の不足・SHAの不一致）を、中身はそのまま正式な形で入れ直す（架空のデータだけ）
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../hub-money-ledger.js'),R=require('../hub-money-recovery.js');
const device={id:'synthetic-device',name:'Fold8'},writer={id:'synthetic-writer',name:'架空'};
const base={kind:'income',title:'架空の記録',subjectMonth:null,plannedDate:'2026-11-01',plannedAmount:100,actuals:[],done:false,businessKey:null,source:{type:'hub'},note:''};
const sorted=rs=>[...rs].sort((a,b)=>a.revisionId.localeCompare(b.revisionId));
const settled=(ref)=>({...base,done:true,actuals:[{id:'actual-x',date:'2026-11-02',amount:100,account:{label:'架空の口座',...(ref?{reference:ref}:{})},evidence:{status:'reported',note:'架空の根拠'}}]});
async function create(i){return C.seal({format:C.FORMAT,version:1,revisionId:'parent'+i,recordId:'record'+i,parents:[],action:'create',at:'2026-11-01T00:00:00Z',device,reason:'synthetic',value:base});}
// 手書きの行：7列（SHAの列がない）か、8列でSHAが合わない
function handRow({revisionId,recordId,parents,action,value},{dropSha=false,badSha=false}={}){
 const r=[revisionId,recordId,C.canonical(parents),action,'2026-11-03T00:00:00.000Z',C.canonical(writer),C.canonical({format:C.FORMAT,version:1,value,reason:'手書き'})];
 return dropSha?r:[...r,badSha?'0'.repeat(64):'x'];
}
async function rawEvents(rows){const out=[];for(const raw of rows){try{const r=C.fromRow(raw);await C.verify(r);out.push(r);}catch(e){out.push({recordId:C.safeId(String(raw[1]))?String(raw[1]):null,revisionId:C.safeId(String(raw[0]))?String(raw[0]):null,invalidRow:C.copy(raw),problem:e.message});}}return out;}
async function envelope(id,rows,raws,{previous=null,version=2,requests=[],values=[],parentsOf=[],pinFilter}){
 const st=await R.auditEvents(await rawEvents(rows)).catch(()=>null)||await C.audit((await rawEvents(rows)).filter(e=>!e.invalidRow));
 const rids=new Set(raws.map(r=>r[1])),pins=sorted(st.revisions.filter(pinFilter||(r=>rids.has(r.recordId)||(r.action==='batch'&&r.value.operations.some(c=>rids.has(c.recordId)))))),baseline=await C.audit(pins),entries=[],operations=[];
 for(const [n,raw]of raws.entries()){const req=requests[n]||{mode:'reseal',reviewNote:'synthetic'},v=values[n]||C.copy(JSON.parse(raw[6]).value);if(req.accountReference)for(const a of v.actuals)if(!a.account.reference)a.account.reference=req.accountReference;
  const heads=parentsOf[n]||(raw[3]==='create'?[]:C.current(baseline,raw[1]).heads);entries.push({rawHash:await C.hash(raw),recordId:raw[1],revisionId:raw[0],request:req});operations.push({format:C.FORMAT,version:1,recordId:raw[1],parents:heads,action:raw[3],value:v});}
 const batch=await C.sealBatch({id,at:'2026-11-04T00:00:00Z',device:{id:'synthetic-reviewer',name:'架空'},reason:'synthetic',operations}),snapshotHash=await C.hash(rows);
 const recovery={format:R.FORMAT,version,...(version===2?{previous}:{}),snapshotHash,baselineIds:pins.map(r=>r.revisionId),baselineHash:await C.hash(pins),entries,readers:['flip','fold'].map(deviceId=>({deviceId,capability:version===2?R.CHAIN:R.FORMAT,snapshotHash,pendingPreserved:true,evidence:'synthetic only',checkedAt:'2026-11-04T00:00:00Z'}))};
 return C.toRow(await C.seal({...batch,recovery}));
}
test('SHAが合わない消込（8列）を入れ直すと、要復旧が0件・記録は消込済みになり、原本は保管される',async()=>{
 const p=await create(1),bad=handRow({revisionId:'hand-settle-1',recordId:'record1',parents:['parent1'],action:'settle',value:settled('架空の参照')},{badSha:true});
 const rows=[C.toRow(p),bad];assert.equal((await R.auditEvents(await rawEvents(rows))).quarantine.length,1);
 const env=await envelope('reseal-1',rows,[bad],{});const st=await R.auditEvents(await rawEvents([...rows,env]));
 assert.equal(st.quarantine.length,0);assert.equal(C.current(st,'record1').status,'ready');assert.equal(C.current(st,'record1').value.done,true);
 assert.deepEqual(st.recoveryArchives.map(a=>[a.originalRevisionId,a.mode]),[['hand-settle-1','reseal']]);
});
test('7列の作成と、その作成への消込（口座の参照なし）を、続けて2つの封筒で入れ直す。参照は本人確認の値を足す',async()=>{
 const c=handRow({revisionId:'hand-create-2',recordId:'record2',parents:[],action:'create',value:base},{dropSha:true}),s=handRow({revisionId:'hand-settle-2',recordId:'record2',parents:['hand-create-2'],action:'settle',value:settled()},{dropSha:true});
 const rows=[C.toRow(await create(9)),c,s];assert.equal((await R.auditEvents(await rawEvents(rows))).quarantine.length,2);
 const e1=await envelope('reseal-2a',rows,[c],{});
 const firstChild='batch:reseal-2a:0';
 const e2=await envelope('reseal-2b',[...rows,e1],[s],{previous:'batch:reseal-2a',requests:[{mode:'reseal',reviewNote:'synthetic',accountLabel:'架空の口座',accountReference:'架空の末尾0000',evidenceRef:'本人確認（架空）'}],parentsOf:[[firstChild]],pinFilter:r=>r.revisionId==='batch:reseal-2a'});
 const st=await R.auditEvents(await rawEvents([...rows,e1,e2]));
 assert.equal(st.quarantine.length,0);const x=C.current(st,'record2');assert.equal(x.status,'ready');assert.equal(x.value.actuals[0].account.reference,'架空の末尾0000');assert.equal(st.recoveryArchives.length,2);
});
test('止める：中身を変えた入れ直し・版1の封筒・すでにある記録の作成・元の親と違う親（確認の印なし）',async()=>{
 const p=await create(3),bad=handRow({revisionId:'hand-settle-3',recordId:'record3',parents:['parent3'],action:'settle',value:settled('架空の参照')},{badSha:true}),rows=[C.toRow(p),bad];
 const changed=settled('架空の参照');changed.actuals[0].amount=999;
 await assert.rejects(async()=>R.auditEvents(await rawEvents([...rows,await envelope('x1',rows,[bad],{values:[changed]})])),/不一致/);
 await assert.rejects(async()=>R.auditEvents(await rawEvents([...rows,await envelope('x2',rows,[bad],{version:1})])),/版2/);
 const dup=handRow({revisionId:'hand-create-3',recordId:'record3',parents:[],action:'create',value:base},{dropSha:true}),rows2=[C.toRow(p),dup];
 await assert.rejects(async()=>R.auditEvents(await rawEvents([...rows2,await envelope('x3',rows2,[dup],{})])),/作成の対象の記録がもうあります|不一致/);
 const p4=await create(4),edit=await C.seal({format:C.FORMAT,version:1,revisionId:'edit4',recordId:'record4',parents:['parent4'],action:'edit',at:'2026-11-02T00:00:00Z',device,reason:'synthetic',value:{...base,title:'架空の記録（直し）'}});
 const stale=handRow({revisionId:'hand-settle-4',recordId:'record4',parents:['parent4'],action:'settle',value:{...settled('架空の参照'),title:'架空の記録（直し）'}},{badSha:true}),rows4=[C.toRow(p4),C.toRow(edit),stale];
 await assert.rejects(async()=>R.auditEvents(await rawEvents([...rows4,await envelope('x4',rows4,[stale],{})])),/不一致/);
 const ok=await envelope('x5',rows4,[stale],{requests:[{mode:'reseal',reviewNote:'synthetic',parentsReviewed:true}]});
 const st=await R.auditEvents(await rawEvents([...rows4,ok]));assert.equal(st.quarantine.length,0);assert.equal(C.current(st,'record4').status,'ready');
});
test('前の版の直し方（口座の参照を足す消込）はそのまま使える',async()=>{
 const p=await create(5),value=settled(),r={format:C.FORMAT,version:1,revisionId:'bad5',recordId:'record5',parents:['parent5'],action:'settle',at:'2026-11-03T00:00:00Z',device:writer,reason:'synthetic',value};
 const raw=[r.revisionId,r.recordId,C.canonical(r.parents),r.action,r.at,C.canonical(r.device),C.canonical({format:r.format,version:r.version,value,reason:r.reason}),await C.hash(r)],rows=[C.toRow(p),raw];
 const env=await envelope('old5',rows,[raw],{requests:[{accountLabel:'架空の口座',accountReference:'架空の末尾1111',evidenceRef:'架空',subjectMonthReview:'preserve'}]});
 const st=await R.auditEvents(await rawEvents([...rows,env]));assert.equal(st.quarantine.length,0);assert.equal(C.current(st,'record5').value.actuals[0].account.reference,'架空の末尾1111');
});
