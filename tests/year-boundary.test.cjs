const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=require('../agenda.js');
const {shortSharePath}=require('../agenda-seo.js');
const {translate}=require('../agenda-language.js');
const {SOURCE_ID,HEADERS}=require('../scripts/preparation/contract.cjs');
const data=require('../agenda-data.json');
const at=iso=>new Date(iso+'-05:00');
const fixture=events=>({year:2026,events});
const dates=row=>new URL(api.calendarLink(row)).searchParams.get('dates');
const known=data.events.find(e=>e.weekly&&e.locationVerified&&e.status==='confirmed'&&api.uberLink(e));
const plan={...data.events.find(e=>e.locationVerified&&!e.weekly&&e.status==='confirmed'&&api.uberLink(e)),
 date:'2027-01-01',endDate:'2027-01-01',startTime:'18:00',endTime:'20:00',feriaProgramme:'',officialFeriaEvent:false};
const now=at('2027-01-01T00:01:00');

function single(){
 const r=Object.fromEntries(HEADERS.Agenda_2026.map(k=>[k,'']));
 Object.assign(r,{sheet:'Agenda_2026',row:3,Date:'12/12/2026','Event Title':'Example salsa event',Venue:'La Topa Tolondra',Address:'Calle 5 #13-27','Type of Event':'Dancing & parties','Estado de la actividad':'Confirmada','Decisión de Yvonne':'Aprobada','Taste Cali ID':'tc-11111111-1111-4111-8111-111111111111','Start time · Cali':'21:00','End time · Cali':'03:00'});
 return {spreadsheetId:SOURCE_ID,readAt:new Date().toISOString(),completeRead:true,sheets:Object.keys(HEADERS),records:[r]};
}

test('Calendar, Maps and visible activity rows work with either year envelope, while approval is mandatory',()=>{
 for(const year of [2026,2027]){
  const agenda={year,events:[plan,{...plan,id:'pending',approvedForPublication:false},{...plan,id:'invalid',date:'2027-02-29'},
   {...plan,id:'held',status:'proposed'},{...plan,id:'ended',date:'2026-12-30',endDate:'2026-12-30'}]};
  const rows=api.visibleEvents(agenda,now);
  assert.deepEqual(rows.map(e=>e.id),[plan.id]);
  for(const language of ['es','en']){
   const url=new URL(api.calendarLink(rows[0],{language}));
   assert.equal(url.searchParams.get('dates'),'20270101T230000Z/20270102T010000Z');
   assert.equal(url.searchParams.get('stz'),'America/Bogota');
   assert.ok(new URL(api.directionsLink(rows[0])).searchParams.get('destination').includes(plan.address));
   assert.ok(api.uberLink(rows[0]));
   assert.equal(api.calendarLink(agenda.events[1],{language}),null);
   assert.equal(api.directionsLink(agenda.events[1]),null);
   assert.equal(api.uberLink(agenda.events[1]),null);
  }
 }
 assert.deepEqual(api.visibleEvents({year:2028,events:[plan]},now),[]);
 assert.equal(api.filterEvents(fixture([plan]),{view:'feria'},now).length,0);
 assert.equal(api.filterEvents(fixture([plan]),{mode:'day',date:'2027-01-01'},now).length,1);
 assert.equal(api.filterEvents(fixture([plan]),{mode:'week',date:'2026-12-28'},now).length,1);
 assert.equal(api.availableWeeks(2026,'2027-01-04',[{...plan,date:'2027-01-04'}])[0].start,'2027-01-04');
 assert.equal(api.availableWeeks(2027,'2027-01-04')[0].start,'2027-01-04');
});

test('An overnight event stays until its actual closing in Cali, with the original occurrence and Calendar dates',()=>{
 const eve={...plan,date:'2026-12-31',startTime:'23:00',endTime:'01:00'};
 assert.equal(api.caliToday(at('2026-12-31T23:59:59')),'2026-12-31');
 assert.equal(api.caliToday(now),'2027-01-01');
 assert.equal(api.visibleEvents(fixture([eve]),at('2026-12-31T23:59:00')).length,1);
 assert.equal(api.visibleEvents(fixture([eve]),at('2027-01-01T00:59:59')).length,1);
 assert.equal(api.visibleEvents(fixture([eve]),at('2027-01-01T01:00:00')).length,0);
 assert.deepEqual(api.filterEvents(fixture([eve]),{mode:'day',date:'2027-01-01'},now),[eve]);
 assert.equal(dates(eve),'20270101T040000Z/20270101T060000Z');
 assert.equal(api.visibleEvents(fixture([{...eve,endTime:'00:00'}]),now).length,0);
 assert.equal(dates({...plan,startTime:null,endTime:null}),'20270101/20270102');
 assert.equal(dates({...plan,startTime:'20:00',endTime:null}),'20270102T010000Z/20270102T050000Z');
});

test('Source accepts valid 2027 dates, rejects impossible dates and ignores pending decisions',async()=>{
 const {projectSnapshot}=await import('../scripts/preparation/projector.mjs');
 const make=s=>projectSnapshot(s,fixture([]),[]).data.events;
 const s=single(),r=s.records[0];
 r.Date='01/01/2027';
 const [e]=make(s);
 assert.equal(e.date,'2027-01-01');assert.equal(e.endDate,'2027-01-02');
 r.Date='31/02/2027';assert.throws(()=>make(s));
 r.Date='01/01/2027';r['Decisión de Yvonne']='Pendiente';assert.equal(make(s).length,0);
 r['Decisión de Yvonne']='Aprobada';r['Estado de la actividad']='Por confirmar';assert.equal(make(s).length,0);
});

test('Only an explicitly confirmed January class is offered, with a unique share link and no weekly recurrence',async()=>{
 const {projectSnapshot}=await import('../scripts/preparation/projector.mjs');
 const id='tc-13a6bd0c-1200-4000-8000-000000000001';
 const source={spreadsheetId:'1DIkgE3TcIn8df2TVYBbGU433p2RbXkAmmsB5b88kIdE',completeRead:true,readAt:'2026-12-13T15:00:00Z',records:[{sheet:'Salsa Classes Schedule',row:3,'Taste Cali ID':id,'Decisión de Yvonne':'Aprobada','Estado de la actividad':'Confirmada','Day':'Monday','Time · Cali':'19:30–20:30','School':'Example','Class / style':'Salsa','Special remarks':'December classes at SaBaki (Cali time):\n14 Dec: 19:30–20:30\n26 Dec: 14:30–15:30','Última verificación':'13/12/2026 00:00'}]};

 const row=source.records[0];
 row['Special remarks']='14 Dec: 19:30–20:30\n2027-01-04: 18:00–19:30';
 const read=()=>projectSnapshot(source,fixture([]),[]).data.events[0];
 const school={...known,...read(),venue:known.venue,address:known.address,
   locationVerified:true,locationCheckedAt:known.locationCheckedAt,uberLocationVerified:true,uberDestinationKey:known.uberDestinationKey};
 const selection={view:'classes',mode:'day',date:'2027-01-04',school:school.school};
 const agenda=fixture([school]);
 const cards=api.filterEvents(agenda,selection,now);
 assert.equal(cards.length,1);assert.equal(cards[0].startTime,'18:00');
 assert.deepEqual(api.visibleEvents(agenda,now).map(e=>e.date),['2027-01-04']);
 assert.equal(api.filterEvents(agenda,{...selection,mode:'week'},now).length,1);
 assert.equal(api.filterEvents(agenda,{...selection,school:'Elsewhere'},now).length,0);
 assert.equal(api.filterEvents(agenda,{...selection,date:'2027-01-11'},now).length,0);
 assert.equal(api.visibleEvents(agenda,at('2027-01-04T19:30:00')).length,0);
 assert.equal(api.visibleEvents(fixture([{...school,status:'proposed'}]),now).length,0);
 assert.equal(api.visibleEvents(fixture([{...school,approvedForPublication:false}]),now).length,0);
 assert.equal(api.visibleEvents(fixture([{...known,regularEndDate:'2027-01-31'}]),now).length,0);
 for(const language of ['en','es']){
  const u=new URL(api.calendarLink(cards[0],{language}));
  assert.equal(u.searchParams.get('dates'),'20270104T230000Z/20270105T003000Z');
  assert.equal(u.searchParams.has('recur'),false);
  assert.ok(api.directionsLink(cards[0]));assert.ok(api.uberLink(cards[0]));
  assert.equal(shortSharePath(id+'-2027-01-04',language),'p/'+language+'/'+id.slice(3).replaceAll('-','').slice(0,12)+'-270104/');
 }
 row['Estado de la actividad']='Por confirmar';assert.equal(api.visibleEvents(fixture([read()]),now).length,0);
 row['Estado de la actividad']='Confirmada';row['Special remarks']='2027-01-04: 24:00–25:30';assert.throws(read);
 assert.equal(translate('Jan','es'),'Ene');assert.equal(translate('Dec','es'),'Dic');
});

test('A single all-day plan that spans New Year stays in both January weekends through its last day in Cali',()=>{
 const span={...plan,title:'Example spanning both years',date:'2026-12-01',endDate:'2027-01-10',
  allDay:true,startTime:null,endTime:null};
 const agenda=fixture([span]);
 assert.deepEqual(api.availableWeeks(2026,'2027-01-02',[span]).map(w=>w.start),['2026-12-28','2027-01-04']);
 for(const date of ['2027-01-02','2027-01-03','2027-01-09','2027-01-10','2027-01-11']){
  for(const mode of ['day','week']){
   const found=api.filterEvents(agenda,{mode,date},at(date+'T12:00:00'));
   assert.deepEqual(found,date==='2027-01-11'?[]:[span]);
  }
 }
 for(const language of ['es','en']){
  const link=new URL(api.calendarLink(span,{language}));
  assert.equal(link.searchParams.get('dates'),'20261201/20270111');
  assert.equal(link.searchParams.has('recur'),false);
  assert.ok(shortSharePath(span.id,language).startsWith('p/'+language+'/'));
 }
 assert.equal(api.visibleEvents(agenda,at('2027-01-10T23:59:59')).length,1);
 assert.equal(api.visibleEvents(agenda,at('2027-01-11T00:00:00')).length,0);
 assert.equal(api.visibleEvents(fixture([{...span,approvedForPublication:false}]),now).length,0);
});

test('January previews require both an approved ID and an approved editorial decision; confirmation removes the notice',async()=>{
 const {projectSnapshot}=await import('../scripts/preparation/projector.mjs');
 const source=single(), row=source.records[0];
 const evaluate=patch=>projectSnapshot({...source,records:[{...row,...patch}]},fixture([]),[]).data.events;
 const candidate={Date:'01/01/2027','Estado de la actividad':'Por confirmar','Taste Cali ID':'tc-56f3ad31-1e24-4f11-bdff-b9806fb99484'};
 const [entry]=evaluate(candidate);
 assert.equal(entry.status,'proposed');
 assert.equal(entry.provisionalNotice,true);
 assert.equal(api.calendarLink(entry),null);
 assert.equal(evaluate({...candidate,'Decisión de Yvonne':'Pendiente'}).length,0);
 assert.equal(evaluate({...candidate,'Taste Cali ID':row['Taste Cali ID']}).length,0);
 assert.equal(evaluate({...candidate,Date:'01/02/2027'}).length,0);
 const [confirmed]=evaluate({...candidate,'Estado de la actividad':'Confirmada'});
 assert.equal(confirmed.status,'confirmed');
 assert.equal(confirmed.provisionalNotice,undefined);
 assert.ok(api.calendarLink(confirmed));
});
