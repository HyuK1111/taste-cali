const {test}=require('node:test');
const assert=require('node:assert/strict');
const {gzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const {SOURCE_ID,HEADERS,TC_C31_RELEASED_IDS,EDITORIAL_SNAPSHOT_VERSION}=require('../scripts/preparation/contract.cjs');
function source(){
 const r=Object.fromEntries(HEADERS.Agenda_2026.map(k=>[k,'']));
 Object.assign(r,{sheet:'Agenda_2026',row:3,Date:'12/12/2026','Event Title':'Example salsa event',Venue:'La Topa Tolondra',Address:'Calle 5 #13-27','Type of Event':'Dancing & parties','Estado de la actividad':'Confirmada','Decisión de Yvonne':'Aprobada','Taste Cali ID':'tc-11111111-1111-4111-8111-111111111111','Start time · Cali':'21:00','End time · Cali':'03:00'});
 return {spreadsheetId:SOURCE_ID,readAt:new Date().toISOString(),completeRead:true,sheets:Object.keys(HEADERS),records:[r]};
}
const payload=s=>{const bytes=Buffer.from(JSON.stringify(s));return {request_id:'tc-'+'a'.repeat(32),baseline_sha:'b'.repeat(40),snapshot_gzip:gzipSync(bytes).toString('base64'),digest:createHash('sha256').update(bytes).digest('hex')};};
test('a valid public snapshot is accepted and a tampered or stale packet is rejected',async()=>{
 const {decodeEnvelope}=await import('../scripts/preparation/receiver.mjs');
 const s=source();assert.equal(decodeEnvelope(payload(s)).records.length,1);
 const bad=payload(s);bad.digest='0'.repeat(64);assert.throws(()=>decodeEnvelope(bad),/huella/);
 s.readAt='2020-01-01T00:00:00Z';assert.throws(()=>decodeEnvelope(payload(s)),/reciente/);
});
test('unknown/private fields, unapproved rows, invalid IDs and duplicate IDs fail before projection',async()=>{
 const {validateSource}=await import('../scripts/preparation/receiver.mjs');
 for(const change of [s=>s.records[0]['Booking / contact']='PRIVATE',s=>s.records[0]['Decisión de Yvonne']='Pendiente',s=>s.records[0]['Taste Cali ID']='invalid',s=>s.records.push(structuredClone(s.records[0]))]){
  const s=source();change(s);assert.throws(()=>validateSource(s));
 }
 const s=source();s.completeRead=false;assert.throws(()=>validateSource(s),/incompleta/);
});
test('legacy Sheets snapshots cannot withdraw concerts released from TC-C31',async()=>{
 const {makeCandidate}=await import('../scripts/preparation/receiver.mjs');
 const s=source();
 const released={id:TC_C31_RELEASED_IDS[0],title:'Released event'};
 const baseline={year:2026,events:[released]};
 assert.ok(makeCandidate(s,baseline,[]).data.events.some(e=>e.id===released.id));
 s.editorialSnapshotVersion=EDITORIAL_SNAPSHOT_VERSION;
 assert.ok(!makeCandidate(s,baseline,[]).data.events.some(e=>e.id===released.id));
});

test('a changed end time produces a candidate and Calendar uses the next-day end',async()=>{
 const {makeCandidate,validateOccurrenceActions}=await import('../scripts/preparation/receiver.mjs');
 const api=require('../agenda.js');
 const baseline={year:2026,events:[]};
 const first=makeCandidate(source(),baseline,[]);
 assert.equal(first.data.events[0].endDate,'2026-12-13');
 const calendar=new URL(api.calendarLink(first.data.events[0]));assert.equal(calendar.searchParams.get('dates'),'20261213T020000Z/20261213T080000Z');
 const s=source();s.records[0]['End time · Cali']='04:00';
 const next=makeCandidate(s,first.data,[]);assert.equal(next.diff.changed.length,1);assert.ok(next.diff.changed[0].fields.includes('endTime'));
 assert.equal(new URL(api.calendarLink(next.data.events[0])).searchParams.get('dates'),'20261213T020000Z/20261213T090000Z');
 assert.equal(validateOccurrenceActions(api,next.data,new Date('2026-12-09T12:00:00-05:00')).calendar,1);
});
test('read timestamps alone do not create changes and missing hours keep Calendar enabled',async()=>{
 const {makeCandidate}=await import('../scripts/preparation/receiver.mjs');
 const api=require('../agenda.js');const s=source();s.records[0]['Start time · Cali']='';s.records[0]['End time · Cali']='';
 const first=makeCandidate(s,{year:2026,events:[]},[]);s.readAt=new Date(Date.now()+1000).toISOString();
 assert.equal(makeCandidate(s,first.data,[]).unchanged,true);
 assert.equal(new URL(api.calendarLink(first.data.events[0])).searchParams.get('dates'),'20261212/20261213');
});


test('Sheets preparation authenticates the public baseline read when anonymous requests are rate limited',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const calls=[],fixture=source(),credential='fixture-not-a-real-token';
 const response=(status,data)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(data)});
 const context={
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>credential,setProperty(){}})},
  Utilities:{Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},
   computeDigest:(_,value)=>[...createHash('sha256').update(value).digest()],
   newBlob:value=>value,gzip:value=>({getBytes:()=>gzipSync(Buffer.from(value))}),
   base64Encode:value=>Buffer.from(value).toString('base64')},
  UrlFetchApp:{fetch:(url,options)=>{
   calls.push({url,options});
   if(url.endsWith('/branches/main'))return options.headers.Authorization==='Bearer '+credential?response(200,{commit:{sha:'b'.repeat(40)}}):response(429,{});
   if(url.includes('/runs?'))return response(200,{workflow_runs:[]});
   if(url.endsWith('/dispatches'))return response(204,{});
   return response(200,{});
  }}
 };
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('integrations/google-sheets/TasteCali.gs','utf8'),context);
 context.stableTasteCaliCapture_=()=>structuredClone(fixture);
 const result=context.prepareTasteCaliUpdate();
 assert.equal(result.status,'pending');assert.equal(result.published,false);
 const baseline=calls.find(c=>c.url.endsWith('/branches/main'));
 assert.equal(baseline.options.headers.Authorization,'Bearer '+credential);
 const dispatch=calls.find(c=>c.url.endsWith('/dispatches'));
 assert.ok(dispatch);assert.ok(!dispatch.options.payload.includes(credential));
});
