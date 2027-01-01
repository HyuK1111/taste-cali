const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {SOURCE_ID,HEADERS,JANUARY_CANDIDATE_IDS,EDITORIAL_SNAPSHOT_VERSION}=require('../scripts/preparation/contract.cjs');
const api=require('../agenda.js');
const script={};
vm.runInNewContext(fs.readFileSync('integrations/google-sheets/TasteCali.gs','utf8'),script);
const row=(id,overrides={})=>({
 ...Object.fromEntries(HEADERS.Agenda_2026.map(k=>[k,''])),sheet:'Agenda_2026',row:3,Date:'01/01/2027',
 'Taste Cali ID':id,'Estado de la actividad':'Por confirmar','Decisión de Yvonne':'Aprobada',
 'Event Title':'Test event',Venue:'Test venue','Type of Event':'Dancing & parties',...overrides
});
const snapshot=records=>script.tcPublicSnapshot_({spreadsheetId:SOURCE_ID,readAt:new Date().toISOString(),completeRead:true,records});
const confirmed=row('tc-12345678-1234-4321-8899-123456789012',{'Estado de la actividad':'Confirmada','Start time · Cali':'19:00','End time · Cali':'03:00'});
test('January candidates must be approved, dated and listed at both ends of the button',async()=>{
 const {makeCandidate,validateSource}=await import('../scripts/preparation/receiver.mjs');
 assert.deepEqual([...script.TC_JANUARY_CANDIDATES],JANUARY_CANDIDATE_IDS);
 const src=snapshot([confirmed,...JANUARY_CANDIDATE_IDS.map((id,i)=>row(id,{row:4+i}))]);
 assert.equal(src.editorialSnapshotVersion,EDITORIAL_SNAPSHOT_VERSION);
 assert.equal(validateSource(src).records.length,17);
 const {data}=makeCandidate(src,{year:2027,events:[]},[]);
 assert.equal(data.events.filter(e=>e.provisionalNotice).length,16);
 for(const r of [row(confirmed['Taste Cali ID']),row(JANUARY_CANDIDATE_IDS[0],{Date:'01/02/2027'}),row(JANUARY_CANDIDATE_IDS[0],{'Decisión de Yvonne':'Pendiente'})]){
  assert.equal(snapshot([confirmed,r]).records.length,1);
  assert.throws(()=>validateSource({...src,records:[r]}),/aprobación/);
 }
 assert.throws(()=>makeCandidate({...snapshot([confirmed]),editorialSnapshotVersion:2},data,[]),/Actualizar el botón/);
});
test('Retain past season links and reject an unexpected missing Calendar',async()=>{
 const {makeCandidate,validateOccurrenceActions}=await import('../scripts/preparation/receiver.mjs');
 const old={id:'tc-87654321-4321-4321-8123-012345678912',approvedForPublication:true,title:'Archived',date:'2026-12-31',endDate:'2027-01-01',startTime:'22:00',endTime:'03:00',status:'confirmed'};
 const baseline={year:2027,events:[old]};
 const src=snapshot([confirmed,row(JANUARY_CANDIDATE_IDS[0])]);
 const {data,diff}=makeCandidate(src,baseline,[]);
 assert.equal(diff.removed.length,0);
 assert.deepEqual(data.events.find(e=>e.id===old.id),old);
 const today=new Date('2027-01-01T12:00:00-05:00');
 assert.equal(validateOccurrenceActions(api,data,today).calendar,1);
 assert.throws(()=>validateOccurrenceActions({...api,calendarLink:()=>null},data,today),/Falta Add Calendar/);
 assert.throws(()=>validateOccurrenceActions({...api,calendarLink:()=> 'https://calendar.google.com/'},{...data,events:data.events.filter(e=>e.provisionalNotice)},today),/Calendar activo/);
 assert.equal(makeCandidate(src,data,[]).unchanged,true);
});

test('Connection rejection and pre-merge check never send content or change the saved request',()=>{
 const snap=snapshot([confirmed,row(JANUARY_CANDIDATE_IDS[0])]);
 const methods=[];
 const context={
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'test-double',setProperty(){assert.fail('Unexpected write')}})},
  Utilities:{Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},
   computeDigest:(_,v)=>[...require('node:crypto').createHash('sha256').update(v).digest()],
   newBlob:v=>v,gzip:v=>({getBytes:()=>require('node:zlib').gzipSync(v)}),base64Encode:v=>Buffer.from(v).toString('base64')},
  UrlFetchApp:{fetch:(_route,options)=>{methods.push(options.method);return {getResponseCode:()=>401}}}
 };
 vm.runInNewContext(fs.readFileSync('integrations/google-sheets/TasteCali.gs','utf8'),context);
 context.stableTasteCaliCapture_=()=>structuredClone(snap);
 const failure=context.prepareTasteCaliUpdate();
 assert.equal(failure.status,'blocked');
 assert.match(failure.message,/vigencia/);
 assert.deepEqual(methods,['get']);
 context.tcGithub_=(route,method='get')=>{
  assert.equal(method,'get');
  if(route==='/branches/main')return {commit:{sha:'d784bd6e'+'0'.repeat(32)}};
  return {workflow_runs:[]};
 };
 const check=context.prepareTasteCaliUpdate();
 assert.equal(check.status,'blocked');
 assert.match(check.message,/GitHub conectado.*2 registros elegibles.*1 planes por confirmar/);
 assert.equal(check.remoteSubmitted,false);
 assert.equal(check.published,false);
});
test('The new baseline requests a draft only, reuses prior results and keeps the January status',()=>{
 const plan=snapshot([confirmed,row(JANUARY_CANDIDATE_IDS[0])]);
 const digest=require('node:crypto').createHash;
 const sent=[];
 const context={
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({setProperty(n,id){assert.equal(n,'TC_LAST_REQUEST_ID');assert.match(id,/^tc-[a-f0-9]{32}$/)}})},
  Utilities:{Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},
   computeDigest:(_,v)=>[...digest('sha256').update(v).digest()],
   newBlob:v=>v,gzip:v=>({getBytes:()=>require('node:zlib').gzipSync(v)}),base64Encode:v=>Buffer.from(v).toString('base64')}
 };
 vm.runInNewContext(fs.readFileSync('integrations/google-sheets/TasteCali.gs','utf8'),context);
 context.stableTasteCaliCapture_=()=>structuredClone(plan);
 context.tcGithub_=(route,method='get',payload)=>{
  if(method==='post'){
   assert.equal(route,'/actions/workflows/taste-cali-prepare.yml/dispatches');
   assert.equal(payload.ref,'main');
   sent.push(payload.inputs);
   return null;
  }
  if(route==='/branches/main')return {commit:{sha:'3'.repeat(40)}};
  return {workflow_runs:[]};
 };
 const first=context.prepareTasteCaliUpdate();
 assert.equal(first.status,'pending');assert.equal(first.published,false);
 assert.equal(sent.length,1);
 const decoded=JSON.parse(require('node:zlib').gunzipSync(Buffer.from(sent[0].snapshot_gzip,'base64')));
 assert.equal(decoded.records.length,2);
 assert.equal(decoded.records[1]['Estado de la actividad'],'Por confirmar');
 context.tcStatus_=id=>id===first.requestId?{status:'prepared',published:false}:null;
 const next=context.prepareTasteCaliUpdate();
 assert.equal(next.reused,true);assert.equal(sent.length,1);
});
